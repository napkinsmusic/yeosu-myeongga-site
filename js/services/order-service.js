(function initializeOrderService(global) {
  const PENDING_ORDER_KEY = 'yeosuMyeongga.pendingOrder.v1';
  const ORDER_PROOFS_KEY = 'yeosuMyeongga.orderProofs.v1';

  function createClientOrderKey() {
    if (global.crypto?.randomUUID) return global.crypto.randomUUID();
    const randomPart = global.crypto
      ?.getRandomValues(new Uint32Array(4))
      .join('-');
    return `order-${Date.now()}-${randomPart || Math.random().toString(36).slice(2)}`;
  }

  function getClientOrderKey() {
    let key = sessionStorage.getItem('yeosuMyeongga.clientOrderKey.v1');
    if (!key) {
      key = createClientOrderKey();
      sessionStorage.setItem('yeosuMyeongga.clientOrderKey.v1', key);
    }
    return key;
  }

  function getOrderProofs() {
    try {
      const proofs = JSON.parse(sessionStorage.getItem(ORDER_PROOFS_KEY) || '{}');
      return proofs && typeof proofs === 'object' ? proofs : {};
    } catch {
      return {};
    }
  }

  function seoulDateKey() {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Seoul',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(new Date());
    const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
    return `${values.year}${values.month}${values.day}`;
  }

  function nextOrderNumber() {
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    const bytes = new Uint8Array(4);
    if (global.crypto?.getRandomValues) global.crypto.getRandomValues(bytes);
    else bytes.forEach((_, index) => {
      bytes[index] = Math.floor(Math.random() * 256);
    });
    const suffix = [...bytes].map((value) => alphabet[value % alphabet.length]).join('');
    return `YM-${seoulDateKey()}-${suffix}`;
  }

  function wholeWon(value) {
    const number = Math.round(Number(value) || 0);
    return number > 0 ? number : 0;
  }

  function workerBase() {
    return String(global.YEOSU_PAYMENT_PUBLIC?.workerUrl || '').replace(/\/$/, '');
  }

  async function readWorkerJson(response) {
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const error = new Error(data.error || '주문 요청에 실패했습니다.');
      error.status = response.status;
      throw error;
    }
    return data;
  }

  function rememberOrderProof(result) {
    try {
      const clientOrderKey = getClientOrderKey();
      sessionStorage.setItem(PENDING_ORDER_KEY, JSON.stringify(result));
      const proofs = getOrderProofs();
      proofs[result.orderId] = clientOrderKey;
      sessionStorage.setItem(ORDER_PROOFS_KEY, JSON.stringify(proofs));
    } catch (error) {
      console.warn('주문은 저장됐지만 브라우저 임시 저장은 건너뜁니다.', error);
    }
  }

  async function createTossOrder(orderInput) {
    const base = workerBase();
    if (!base) {
      const error = new Error('카드 결제가 아직 열려 있지 않습니다.');
      error.code = 'payment/disabled';
      throw error;
    }

    const customer = orderInput.customer || {};
    const address = orderInput.shippingAddress || {};
    const response = await fetch(`${base}/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        clientOrderKey: getClientOrderKey(),
        paymentMethod: 'TOSS',
        customer: {
          name: String(customer.name || '').trim(),
          phone: String(customer.phone || '').trim(),
        },
        shippingAddress: {
          receiver: String(address.receiver || customer.name || '').trim(),
          phone: String(address.phone || customer.phone || '').trim(),
          zipcode: String(address.zipcode || '').trim(),
          address1: String(address.address1 || '').trim(),
          address2: String(address.address2 || '').trim(),
          request: String(address.request || '').trim(),
        },
        items: (orderInput.items || []).map((item) => ({
          productId: String(item.productId || ''),
          quantity: Math.max(1, Math.round(Number(item.quantity) || 1)),
          optionId: String(item.optionId || ''),
        })),
      }),
    });
    const data = await readWorkerJson(response);
    const result = {
      orderId: data.orderId,
      orderNumber: data.orderNumber,
      orderStatus: data.status || 'PENDING_PAYMENT',
      paymentStatus: data.paymentStatus || 'PENDING',
      paidAmount: data.paidAmount,
      orderName: data.orderName,
      duplicated: data.duplicated === true,
    };
    rememberOrderProof(result);
    return result;
  }

  async function createOrder(orderInput) {
    const method = orderInput.paymentMethod === 'TOSS' ? 'TOSS' : 'BANK';
    if (method === 'TOSS') return createTossOrder(orderInput);

    const firebase = await global.YEOSU_FIREBASE_READY;
    if (!firebase?.available) {
      const error = new Error('Firebase 연결 후 주문을 생성할 수 있습니다.');
      error.code = 'firebase/unavailable';
      throw error;
    }
    const items = (orderInput.items || []).map((item) => {
      const quantity = Math.max(1, Math.round(Number(item.quantity) || 1));
      const price = wholeWon(item.price);
      return {
        productId: String(item.productId || 'product'),
        productName: String(item.productName || '상품').slice(0, 80),
        optionId: String(item.optionId || ''),
        optionLabel: String(item.optionLabel || ''),
        quantity,
        price,
        subtotal: price * quantity,
      };
    });
    const productsTotal = items.reduce((sum, item) => sum + item.subtotal, 0);
    const shippingFee = wholeWon(orderInput.pricing?.shippingFee);
    const paidAmount = productsTotal + shippingFee;
    const customer = orderInput.customer || {};
    const address = orderInput.shippingAddress || {};
    const orderNumber = nextOrderNumber();
    const { collection, doc, setDoc, serverTimestamp } = firebase.sdk.firestore;
    const orderRef = doc(collection(firebase.db, 'orders'));
    const now = serverTimestamp();

    await setDoc(orderRef, {
      orderNumber,
      customer: {
        uid: null,
        name: String(customer.name || '').trim().slice(0, 40),
        phone: String(customer.phone || '').trim().slice(0, 16),
      },
      shippingAddress: {
        receiver: String(address.receiver || customer.name || '').trim().slice(0, 40),
        phone: String(address.phone || customer.phone || '').trim().slice(0, 16),
        zipcode: String(address.zipcode || '').trim().slice(0, 10),
        address1: String(address.address1 || '').trim().slice(0, 180),
        address2: String(address.address2 || '').trim().slice(0, 180),
        request: String(address.request || '').trim().slice(0, 100),
      },
      items,
      pricing: {
        productsTotal,
        shippingFee,
        discount: 0,
        paidAmount,
      },
      payment: {
        provider: method,
        paymentKey: null,
        method,
        status: 'PENDING',
        approvedAt: null,
      },
      orderStatus: 'PENDING_PAYMENT',
      shipping: {
        courier: null,
        trackingNumber: null,
        shippedAt: null,
        deliveredAt: null,
      },
      testOrder: false,
      createdAt: now,
      updatedAt: now,
    });
    await mirrorOrderToSheet(orderRef.id);
    await requestOrderNotification(orderRef.id);

    const result = {
      orderId: orderRef.id,
      orderNumber,
      orderStatus: 'PENDING_PAYMENT',
      customer,
      shippingAddress: address,
      items,
      pricing: {
        productsTotal,
        shippingFee,
        discount: 0,
        paidAmount,
      },
      payment: {
        provider: method,
        method,
        status: 'PENDING',
      },
    };
    rememberOrderProof(result);
    return result;
  }

  async function getOrderReceipt(orderId) {
    const base = workerBase();
    if (base) {
      const proofs = getOrderProofs();
      const response = await fetch(`${base}/receipt`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          orderId,
          clientOrderKey: proofs[orderId] || getClientOrderKey(),
        }),
      });
      return readWorkerJson(response);
    }

    const firebase = await global.YEOSU_FIREBASE_READY;
    if (!firebase?.available) {
      throw new Error('Firebase 연결 후 주문을 확인할 수 있습니다.');
    }

    const getReceiptCall = firebase.sdk.functions.httpsCallable(
      firebase.functions,
      'getOrderReceipt',
    );
    const proofs = getOrderProofs();
    const response = await getReceiptCall({
      orderId,
      clientOrderKey: proofs[orderId] || getClientOrderKey(),
    });
    return response.data;
  }

  function resetClientOrderKey() {
    sessionStorage.removeItem('yeosuMyeongga.clientOrderKey.v1');
  }

  async function mirrorOrderToSheet(orderId) {
    const workerUrl = global.YEOSU_PAYMENT_PUBLIC?.workerUrl
      || 'https://yeosu-toss-confirm.napkinsmusic0324.workers.dev';
    try {
      await fetch(`${workerUrl}/orders/sync`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ orderId }),
      });
    } catch {
      // 주문 저장은 유지하고, 시트 반영 실패만 넘깁니다.
    }
  }

  async function requestOrderNotification(orderId) {
    const workerUrl = global.YEOSU_PAYMENT_PUBLIC?.workerUrl
      || 'https://yeosu-toss-confirm.napkinsmusic0324.workers.dev';
    try {
      await fetch(`${workerUrl}/orders/notify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ orderId }),
      });
    } catch {
      // 주문 저장은 유지하고, 알림 발송 실패만 넘깁니다.
    }
  }

  global.YEOSU_ORDER_SERVICE = Object.freeze({
    createOrder,
    getOrderReceipt,
    resetClientOrderKey,
    pendingOrderKey: PENDING_ORDER_KEY,
  });
})(window);
