import {
  FirestoreClient,
  encodeFields,
  googleAccessToken,
  timestamp,
} from './firestore.js';
import {
  alreadyNotified,
  buildOrderMessage,
  deliverOrderNotification,
  notificationEventFor,
} from './notify.js';
import { assessConfirm, buildOrderName, quoteOrder } from './pricing.js';
import { syncOrderSheet } from './sheets.js';
import { confirmTossPayment } from './toss.js';

const MAX_BODY_BYTES = 20000;

function seoulDateKey(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Seoul',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return `${values.year}${values.month}${values.day}`;
}

function randomId(length = 20) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return [...bytes].map((value) => alphabet[value % alphabet.length]).join('');
}

async function sha256Hex(value) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

function text(value, maximum) {
  const normalized = typeof value === 'string' ? value.trim() : '';
  if (!normalized || normalized.length > maximum) return '';
  return normalized;
}

function phone(value) {
  const normalized = text(value, 20);
  const digits = normalized.replace(/\D/g, '');
  if (digits.length < 9 || digits.length > 12) return '';
  return normalized;
}

function normalizeRequest(data) {
  const customer = data?.customer || {};
  const address = data?.shippingAddress || {};
  const clientOrderKey = text(data?.clientOrderKey, 80);
  if (!/^[a-zA-Z0-9-]{20,80}$/.test(clientOrderKey)) {
    const error = new Error('주문 요청 ID가 올바르지 않습니다.');
    error.status = 400;
    throw error;
  }
  const items = Array.isArray(data?.items) ? data.items : [];
  if (items.length < 1 || items.length > 20) {
    const error = new Error('주문상품을 확인해 주세요.');
    error.status = 400;
    throw error;
  }
  const requestedMethod = String(data?.paymentMethod || 'TOSS').trim().toUpperCase();
  if (requestedMethod !== 'TOSS' && requestedMethod !== 'BANK') {
    const error = new Error('결제수단을 확인해 주세요.');
    error.status = 400;
    throw error;
  }
  return {
    clientOrderKey,
    paymentMethod: requestedMethod,
    customer: {
      name: text(customer.name, 50),
      phone: phone(customer.phone),
    },
    shippingAddress: {
      receiver: text(address.receiver, 50),
      phone: phone(address.phone),
      zipcode: text(address.zipcode, 10),
      address1: text(address.address1, 200),
      address2: text(address.address2, 200),
      request: typeof address.request === 'string' ? address.request.trim().slice(0, 100) : '',
    },
    items: items.map((item) => {
      const quantity = Number(item?.quantity);
      const productId = text(item?.productId, 120);
      if (!productId || !Number.isInteger(quantity) || quantity < 1 || quantity > 99) {
        const error = new Error('주문상품을 확인해 주세요.');
        error.status = 400;
        throw error;
      }
      return {
        productId,
        quantity,
        optionId: item?.optionId ? text(item.optionId, 120) : '',
      };
    }),
  };
}

function assertAddress(payload) {
  const address = payload.shippingAddress;
  if (!payload.customer.name || !payload.customer.phone || !address.receiver || !address.phone) {
    const error = new Error('주문자 정보를 확인해 주세요.');
    error.status = 400;
    throw error;
  }
  if (!address.zipcode || !address.address1 || !address.address2) {
    const error = new Error('배송지를 확인해 주세요.');
    error.status = 400;
    throw error;
  }
}

function serviceAccount(env) {
  if (!env.FIREBASE_SERVICE_ACCOUNT) {
    const error = new Error('결제 서버 설정이 아직 끝나지 않았습니다.');
    error.status = 500;
    throw error;
  }
  try {
    const account = JSON.parse(env.FIREBASE_SERVICE_ACCOUNT);
    const projectId = env.FIREBASE_PROJECT_ID || 'yeosu-myeonga';
    const email = String(account.client_email || '');
    const privateKey = String(account.private_key || '');
    if (
      account.project_id !== projectId
      || !email.endsWith(`@${projectId}.iam.gserviceaccount.com`)
      || !privateKey.includes('BEGIN PRIVATE KEY')
    ) {
      throw new Error('invalid');
    }
    return account;
  } catch {
    const error = new Error('결제 서버 설정이 아직 끝나지 않았습니다.');
    error.status = 500;
    throw error;
  }
}

function normalizeKey(value) {
  let key = String(value || '').replace(/\u0000/g, '').replace(/^\uFEFF/, '').trim();
  if (
    (key.startsWith('"') && key.endsWith('"'))
    || (key.startsWith("'") && key.endsWith("'"))
  ) {
    key = key.slice(1, -1).trim();
  }
  return key;
}

function clientKey(env) {
  const key = normalizeKey(env.TOSS_CLIENT_KEY);
  if (key.startsWith('test_ck_') || key.startsWith('live_ck_')) return key;
  return '';
}

function secretMatchesClient(client, secret) {
  if (client.startsWith('live_ck_')) return secret.startsWith('live_sk_');
  if (client.startsWith('test_ck_')) return secret.startsWith('test_sk_');
  return false;
}

async function database(env) {
  const account = serviceAccount(env);
  const token = await googleAccessToken(account);
  return new FirestoreClient(env.FIREBASE_PROJECT_ID || 'yeosu-myeonga', token);
}

async function publishOrder(env, orderId) {
  try {
    await syncOrderSheet(env, serviceAccount(env), orderId);
  } catch {
    console.error('order sheet sync failed');
  }
}

async function queueOrderNotification(env, orderId) {
  const db = await database(env);
  const existing = await db.getDocument('orders', orderId);
  if (!existing) {
    const error = new Error('주문을 찾을 수 없습니다.');
    error.status = 404;
    throw error;
  }
  const event = notificationEventFor(existing.data);
  if (!event) return { ok: true, skipped: true, reason: 'NOT_READY' };
  if (alreadyNotified(existing.data, event, env)) {
    const current = existing.data.notification || existing.data.alimtalk || {};
    return { ok: true, duplicated: true, status: current.status, event };
  }

  const message = buildOrderMessage(existing.data, event);
  const delivery = await deliverOrderNotification(env, message);
  const now = timestamp();
  await db.commit(undefined, [{
    update: {
      name: db.name('orders', orderId),
      fields: encodeFields({
        notification: {
          status: delivery.status,
          event,
          channel: delivery.channel,
          fallback: Boolean(delivery.fallback),
          phone: message.phone,
          reason: delivery.reason || '',
          payload: message,
          updatedAt: now,
        },
        updatedAt: now,
      }),
    },
    updateMask: { fieldPaths: ['notification', 'updatedAt'] },
    currentDocument: { exists: true },
  }]);
  return { ok: true, status: delivery.status, event, channel: delivery.channel, fallback: Boolean(delivery.fallback) };
}

async function requestOrderNotification(env, data) {
  const orderId = text(data?.orderId, 64);
  if (!/^[A-Za-z0-9_-]{6,64}$/.test(orderId)) {
    const error = new Error('주문을 확인해 주세요.');
    error.status = 400;
    throw error;
  }
  return queueOrderNotification(env, orderId);
}

function orderPaymentMethod(order) {
  const provider = String(order?.payment?.provider || '').trim().toUpperCase();
  const method = String(order?.payment?.method || '').trim().toUpperCase();
  if (provider === 'BANK' || method === 'BANK' || method === '계좌이체') return 'BANK';
  return 'TOSS';
}

function orderResponse(orderId, order, duplicated) {
  return {
    orderId,
    orderNumber: order.orderNumber,
    status: order.orderStatus || 'PENDING_PAYMENT',
    paymentStatus: order.payment?.status || 'PENDING',
    paymentMethod: orderPaymentMethod(order),
    duplicated,
    paidAmount: order.pricing?.paidAmount ?? null,
    orderName: buildOrderName(order.items || []),
  };
}

async function finishCreatedOrder(env, orderId, paymentMethod) {
  await publishOrder(env, orderId);
  if (paymentMethod === 'BANK') {
    try {
      await queueOrderNotification(env, orderId);
    } catch {
      console.error('order notification failed');
    }
  }
}

async function createOrder(env, data) {
  const payload = normalizeRequest(data);
  assertAddress(payload);
  const db = await database(env);
  const requestId = await sha256Hex(payload.clientOrderKey);
  const dateKey = seoulDateKey();

  for (let attempt = 0; attempt < 2; attempt += 1) {
    const orderId = randomId();
    const transaction = await db.beginTransaction();
    const names = [
      db.name('orderRequests', requestId),
      db.name('orderCounters', dateKey),
      ...payload.items.map((item) => db.name('products', item.productId)),
    ];
    const [requestDoc, counterDoc, ...productDocs] = await db.readTransaction(transaction, names);
    if (requestDoc?.data?.orderId) {
      const existing = await db.getDocument('orders', requestDoc.data.orderId);
      if (!existing) {
        const error = new Error('이미 사용된 주문 요청입니다.');
        error.status = 409;
        throw error;
      }
      if (orderPaymentMethod(existing.data) !== payload.paymentMethod) {
        const error = new Error('결제수단이 변경되었습니다. 이전 단계로 돌아가 다시 주문해 주세요.');
        error.status = 409;
        throw error;
      }
      await finishCreatedOrder(env, existing.id, payload.paymentMethod);
      return orderResponse(existing.id, existing.data, true);
    }

    const quote = quoteOrder(
      productDocs.map((doc) => doc?.data || null),
      payload.items,
      { requireCardMinimum: payload.paymentMethod !== 'BANK' },
    );
    const sequence = Number(counterDoc?.data?.sequence || 0) + 1;
    const orderNumber = `YM-${dateKey}-${String(sequence).padStart(5, '0')}`;
    const now = timestamp();
    const bankOrder = payload.paymentMethod === 'BANK';
    const order = {
      orderId,
      orderNumber,
      customer: { uid: null, name: payload.customer.name, phone: payload.customer.phone, email: '' },
      shippingAddress: payload.shippingAddress,
      items: quote.items,
      pricing: {
        productsTotal: quote.productsTotal,
        shippingFee: quote.shippingFee,
        discount: quote.discount,
        paidAmount: quote.paidAmount,
      },
      payment: {
        provider: bankOrder ? 'BANK' : 'TOSS',
        paymentKey: null,
        method: bankOrder ? 'BANK' : 'TOSS',
        status: 'PENDING',
        approvedAt: null,
      },
      orderStatus: 'PENDING_PAYMENT',
      shipping: { courier: null, trackingNumber: null, shippedAt: null, deliveredAt: null },
      inventoryCommitted: false,
      testOrder: false,
      createdAt: now,
      updatedAt: now,
    };
    if (!bankOrder) {
      order.expiresAt = timestamp(new Date(Date.now() + 24 * 60 * 60 * 1000));
    }
    try {
      await db.commit(transaction, [
        {
          update: { name: db.name('orders', orderId), fields: encodeFields(order) },
          currentDocument: { exists: false },
        },
        {
          update: {
            name: db.name('orderCounters', dateKey),
            fields: encodeFields({ sequence, updatedAt: now }),
          },
          updateMask: { fieldPaths: ['sequence', 'updatedAt'] },
        },
        {
          update: {
            name: db.name('orderRequests', requestId),
            fields: encodeFields({
              orderId,
              orderNumber,
              uid: null,
              createdAt: now,
            }),
          },
          currentDocument: { exists: false },
        },
      ]);
      await finishCreatedOrder(env, orderId, payload.paymentMethod);
      return orderResponse(orderId, order, false);
    } catch (error) {
      if (error.retry && attempt === 0) continue;
      throw error;
    }
  }
  const error = new Error('주문을 저장하지 못했습니다. 잠시 후 다시 시도해 주세요.');
  error.status = 503;
  throw error;
}

function quotedAmountFor(order, products) {
  const requested = (order.items || []).map((item) => ({
    productId: item.productId,
    quantity: item.quantity,
    optionId: item.optionId || '',
  }));
  return quoteOrder(products, requested).paidAmount;
}

async function commitInventory(db, orderId, paymentResult) {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const transaction = await db.beginTransaction();
    const orderName = db.name('orders', orderId);
    const [orderDoc] = await db.readTransaction(transaction, [orderName]);
    const order = orderDoc?.data;
    if (!order) {
      const error = new Error('주문을 찾을 수 없습니다.');
      error.status = 404;
      throw error;
    }
    if (order.payment?.status === 'PAID' && order.inventoryCommitted === true) {
      if (order.payment.paymentKey && order.payment.paymentKey !== paymentResult.paymentKey) {
        const error = new Error('이미 결제가 완료된 주문입니다.');
        error.status = 409;
        throw error;
      }
      return { order, duplicate: true };
    }
    if (order.orderStatus !== 'PENDING_PAYMENT' || order.payment?.status !== 'PENDING') {
      const error = new Error('결제할 수 없는 주문 상태입니다.');
      error.status = 409;
      throw error;
    }
    if (paymentResult.amount !== order.pricing?.paidAmount) {
      const error = new Error('주문금액과 결제금액이 일치하지 않습니다.');
      error.status = 400;
      throw error;
    }

    const now = timestamp();
    const writes = [{
      update: {
        name: orderName,
        fields: encodeFields({
          payment: {
            provider: paymentResult.provider,
            paymentKey: paymentResult.paymentKey,
            method: paymentResult.method,
            status: 'PAID',
            approvedAt: now,
          },
          orderStatus: 'PAID',
          inventoryCommitted: true,
          testOrder: false,
          updatedAt: now,
        }),
      },
      updateMask: {
        fieldPaths: [
          'payment',
          'orderStatus',
          'inventoryCommitted',
          'testOrder',
          'updatedAt',
          'expiresAt',
        ],
      },
      currentDocument: { updateTime: orderDoc.updateTime },
    }];

    try {
      await db.commit(transaction, writes);
      return {
        order: {
          ...order,
          orderStatus: 'PAID',
          inventoryCommitted: true,
        },
        duplicate: false,
      };
    } catch (error) {
      if (error.retry && attempt < 2) continue;
      throw error;
    }
  }
  const error = new Error('결제 확인을 마치지 못했습니다. 잠시 후 다시 시도해 주세요.');
  error.status = 503;
  throw error;
}

async function confirmOrder(env, data) {
  const orderId = text(data?.orderId, 64);
  const paymentKey = text(data?.paymentKey, 300);
  const requestedAmount = Number(data?.amount);
  if (!/^[A-Za-z0-9_-]{6,64}$/.test(orderId) || !/^[\w.-]{8,300}$/.test(paymentKey)) {
    const error = new Error('결제 정보를 확인해 주세요.');
    error.status = 400;
    throw error;
  }
  if (!Number.isSafeInteger(requestedAmount)) {
    const error = new Error('결제금액을 확인해 주세요.');
    error.status = 400;
    throw error;
  }

  const db = await database(env);
  const existing = await db.getDocument('orders', orderId);
  if (!existing) {
    const error = new Error('주문을 찾을 수 없습니다.');
    error.status = 404;
    throw error;
  }
  const productDocs = await Promise.all(
    (existing.data.items || []).map((item) => db.getDocument('products', item.productId)),
  );
  let quotedAmount = null;
  try {
    quotedAmount = quotedAmountFor(existing.data, productDocs.map((doc) => doc?.data || null));
  } catch (error) {
    error.status = error.status || 409;
    throw error;
  }
  const decision = assessConfirm({
    order: existing.data,
    requestedAmount,
    quotedAmount,
    paymentKey,
  });
  if (!decision.ok) {
    const error = new Error(decision.message);
    error.status = decision.status;
    throw error;
  }
  if (decision.duplicate) {
    await publishOrder(env, orderId);
    try {
      await queueOrderNotification(env, orderId);
    } catch {
      console.error('order notification failed');
    }
    return {
      orderId,
      orderNumber: existing.data.orderNumber,
      status: 'PAID',
      duplicated: true,
      testOrder: false,
    };
  }

  const paymentResult = await confirmTossPayment({
    secretKey: String(env.TOSS_SECRET_KEY || '').trim(),
    paymentKey,
    orderId,
    amount: existing.data.pricing.paidAmount,
  });
  if (paymentResult.amount !== existing.data.pricing.paidAmount || paymentResult.orderId !== orderId) {
    const error = new Error('결제금액 검증에 실패했습니다.');
    error.status = 400;
    throw error;
  }

  const committed = await commitInventory(db, orderId, paymentResult);
  await publishOrder(env, orderId);
  try {
    await queueOrderNotification(env, orderId);
  } catch {
    console.error('order notification failed');
  }
  return {
    orderId,
    orderNumber: committed.order.orderNumber,
    status: 'PAID',
    duplicated: committed.duplicate,
    testOrder: false,
  };
}

async function syncSavedOrder(env, data) {
  const orderId = text(data?.orderId, 64);
  if (!/^[A-Za-z0-9_-]{6,64}$/.test(orderId)) {
    const error = new Error('주문을 확인해 주세요.');
    error.status = 400;
    throw error;
  }
  const db = await database(env);
  const existing = await db.getDocument('orders', orderId);
  if (!existing) {
    const error = new Error('주문을 찾을 수 없습니다.');
    error.status = 404;
    throw error;
  }
  await syncOrderSheet(env, serviceAccount(env), orderId);
  try {
    await queueOrderNotification(env, orderId);
  } catch {
    console.error('order notification failed');
  }
  return { ok: true };
}

async function receipt(env, data) {
  const orderId = text(data?.orderId, 64);
  const clientOrderKey = text(data?.clientOrderKey, 80);
  if (!orderId || !/^[a-zA-Z0-9-]{20,80}$/.test(clientOrderKey)) {
    const error = new Error('주문을 확인할 권한이 없습니다.');
    error.status = 403;
    throw error;
  }
  const db = await database(env);
  const requestDoc = await db.getDocument('orderRequests', await sha256Hex(clientOrderKey));
  if (!requestDoc || requestDoc.data.orderId !== orderId) {
    const error = new Error('주문을 확인할 권한이 없습니다.');
    error.status = 403;
    throw error;
  }
  const orderDoc = await db.getDocument('orders', orderId);
  const order = orderDoc?.data;
  if (!order || order.payment?.status !== 'PAID') {
    const error = new Error('결제가 완료되지 않은 주문입니다.');
    error.status = 409;
    throw error;
  }
  return {
    orderId,
    orderNumber: order.orderNumber,
    customer: order.customer,
    shippingAddress: order.shippingAddress,
    items: order.items,
    pricing: order.pricing,
    payment: {
      provider: order.payment.provider,
      method: order.payment.method,
      status: order.payment.status,
      approvedAt: order.payment.approvedAt || null,
    },
    orderStatus: order.orderStatus,
    testOrder: order.testOrder === true,
    createdAt: order.createdAt || null,
  };
}

function allowedOrigin(request, env) {
  const origin = request.headers.get('Origin');
  const allowed = String(env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
  if (!origin || !allowed.includes(origin)) return '';
  return origin;
}

function jsonResponse(request, env, body, status = 200) {
  const origin = allowedOrigin(request, env);
  const headers = {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  };
  if (origin) {
    headers['Access-Control-Allow-Origin'] = origin;
    headers.Vary = 'Origin';
  }
  return new Response(JSON.stringify(body), { status, headers });
}

function preflight(request, env) {
  const origin = allowedOrigin(request, env);
  if (!origin) return new Response(null, { status: 403 });
  return new Response(null, {
    status: 204,
    headers: {
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Access-Control-Max-Age': '86400',
      Vary: 'Origin',
    },
  });
}

async function readJson(request) {
  const raw = await request.text();
  if (raw.length > MAX_BODY_BYTES) {
    const error = new Error('요청이 너무 큽니다.');
    error.status = 400;
    throw error;
  }
  try {
    return JSON.parse(raw || '{}');
  } catch {
    const error = new Error('요청 형식을 확인해 주세요.');
    error.status = 400;
    throw error;
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === 'OPTIONS') return preflight(request, env);
    if (!allowedOrigin(request, env)) {
      return jsonResponse(request, env, { error: '허용되지 않은 주소입니다.' }, 403);
    }

    try {
      if (request.method === 'GET' && url.pathname === '/config') {
        const key = clientKey(env);
        const secret = normalizeKey(env.TOSS_SECRET_KEY);
        if (!key || !secretMatchesClient(key, secret)) {
          return jsonResponse(request, env, {
            mode: 'DISABLED',
            productionReady: false,
            clientKey: null,
          });
        }
        return jsonResponse(request, env, {
          mode: 'TOSS',
          productionReady: key.startsWith('live_ck_'),
          clientKey: key,
        });
      }
      if (request.method === 'POST' && url.pathname === '/orders') {
        return jsonResponse(request, env, await createOrder(env, await readJson(request)));
      }
      if (request.method === 'POST' && url.pathname === '/confirm') {
        return jsonResponse(request, env, await confirmOrder(env, await readJson(request)));
      }
      if (request.method === 'POST' && url.pathname === '/receipt') {
        return jsonResponse(request, env, await receipt(env, await readJson(request)));
      }
      if (request.method === 'POST' && url.pathname === '/orders/sync') {
        return jsonResponse(request, env, await syncSavedOrder(env, await readJson(request)));
      }
      if (request.method === 'POST' && (url.pathname === '/orders/notify' || url.pathname === '/orders/alimtalk')) {
        return jsonResponse(request, env, await requestOrderNotification(env, await readJson(request)));
      }
      return jsonResponse(request, env, { error: '요청 주소를 확인해 주세요.' }, 404);
    } catch (error) {
      const status = Number.isInteger(error.status) ? error.status : 500;
      const message = status === 500
        ? '결제 처리 중 문제가 생겼습니다. 잠시 후 다시 시도해 주세요.'
        : (error.message || '결제 처리 중 문제가 생겼습니다.');
      return jsonResponse(request, env, { error: message }, status);
    }
  },
};
