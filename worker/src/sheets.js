import { FirestoreClient, googleAccessToken } from './firestore.js';

const SHEETS_SCOPE = 'https://www.googleapis.com/auth/spreadsheets';
const SHEET_TITLE = '주문';

const ORDER_STATUS_LABELS = {
  PENDING_PAYMENT: '입금 대기',
  PAID: '결제완료',
  PREPARING: '배송준비',
  SHIPPED: '배송중',
  DELIVERED: '배송완료',
  CANCEL_REQUESTED: '취소요청',
  CANCELLED: '취소완료',
  REFUND_REQUESTED: '환불요청',
  REFUNDED: '환불완료',
};

const COURIER_LABELS = {
  CJ: 'CJ대한통운',
  LOTTE: '롯데택배',
  HANJIN: '한진택배',
  LOGEN: '로젠택배',
  POST: '우체국택배',
  OTHER: '기타',
};

const HEADERS = [
  '주문번호',
  '주문일시',
  '구매자',
  '전화번호',
  '상품',
  '옵션',
  '수량',
  '상품금액',
  '배송비',
  '결제금액',
  '결제수단',
  '결제상태',
  '주문상태',
  '배송상태',
  '받는 사람',
  '배송 연락처',
  '우편번호',
  '주소',
  '상세주소',
  '요청사항',
  '택배사',
  '송장번호',
  '주문ID',
];

function columnLetter(index) {
  let number = index + 1;
  let letters = '';
  while (number > 0) {
    const remainder = (number - 1) % 26;
    letters = String.fromCharCode(65 + remainder) + letters;
    number = Math.floor((number - 1) / 26);
  }
  return letters;
}

function text(value) {
  return String(value || '').trim();
}

function amount(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
}

function formatSeoul(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Seoul',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const part = (type) => parts.find((item) => item.type === type)?.value || '';
  return `${part('year')}-${part('month')}-${part('day')} ${part('hour')}:${part('minute')}`;
}

function methodLabel(method) {
  if (method === 'BANK' || method === '계좌이체') return '계좌이체';
  if (method === '카드' || method === 'CARD' || method === 'TOSS') return '카드';
  return text(method) || '-';
}

function shippingLabel(status) {
  if (status === 'PREPARING') return '배송준비';
  if (status === 'SHIPPED') return '배송중';
  if (status === 'DELIVERED') return '배송완료';
  return '배송대기';
}

function orderToRow(order, orderId) {
  const items = Array.isArray(order?.items) ? order.items : [];
  const address = order?.shippingAddress || {};
  const customer = order?.customer || {};
  const pricing = order?.pricing || {};
  const payment = order?.payment || {};
  const shipping = order?.shipping || {};
  const courier = text(shipping.courier);
  return [
    text(order?.orderNumber),
    formatSeoul(order?.createdAt),
    text(customer.name),
    text(customer.phone),
    items.map((item) => text(item.productName)).filter(Boolean).join(', '),
    items.map((item) => {
      const option = text(item.optionLabel);
      const quantity = amount(item.quantity);
      return option ? `${option} x ${quantity}` : `x ${quantity}`;
    }).join(', '),
    items.reduce((sum, item) => sum + amount(item.quantity), 0),
    amount(pricing.productsTotal),
    amount(pricing.shippingFee),
    amount(pricing.paidAmount),
    methodLabel(payment.method),
    payment.status === 'PAID' ? '결제완료' : '결제대기',
    ORDER_STATUS_LABELS[order?.orderStatus] || text(order?.orderStatus) || '-',
    shippingLabel(order?.orderStatus),
    text(address.receiver),
    text(address.phone),
    text(address.zipcode),
    text(address.address1),
    text(address.address2),
    text(address.request),
    COURIER_LABELS[courier] || courier,
    text(shipping.trackingNumber),
    text(orderId),
  ];
}

function quotedTitle(title) {
  return `'${String(title).replace(/'/g, "''")}'`;
}

function sheetBase(spreadsheetId) {
  return `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}`;
}

async function sheetsRequest(token, spreadsheetId, path, options = {}) {
  const response = await fetch(`${sheetBase(spreadsheetId)}${path}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error('주문 시트를 업데이트하지 못했습니다.');
    error.status = 502;
    throw error;
  }
  return body;
}

async function values(token, spreadsheetId, range) {
  const body = await sheetsRequest(
    token,
    spreadsheetId,
    `/values/${encodeURIComponent(range)}`,
  );
  return body.values || [];
}

async function writeValues(token, spreadsheetId, range, rows) {
  await sheetsRequest(
    token,
    spreadsheetId,
    `/values/${encodeURIComponent(range)}?valueInputOption=USER_ENTERED`,
    {
      method: 'PUT',
      body: JSON.stringify({ values: rows }),
    },
  );
}

function sameHeader(row) {
  return HEADERS.every((header, index) => row?.[index] === header);
}

async function ensureSheet(token, spreadsheetId) {
  const meta = await sheetsRequest(token, spreadsheetId, '?fields=sheets.properties');
  const sheets = meta.sheets || [];
  const named = sheets.find((sheet) => sheet.properties?.title === SHEET_TITLE);
  let title = named?.properties?.title || '';
  if (!title) {
    const firstTitle = sheets[0]?.properties?.title || '';
    const firstCell = firstTitle ? await values(token, spreadsheetId, `${quotedTitle(firstTitle)}!A1`) : [];
    const current = firstCell[0]?.[0] || '';
    if (firstTitle && (!current || current === HEADERS[0])) {
      title = firstTitle;
    } else {
      await sheetsRequest(token, spreadsheetId, ':batchUpdate', {
        method: 'POST',
        body: JSON.stringify({
          requests: [{ addSheet: { properties: { title: SHEET_TITLE } } }],
        }),
      });
      title = SHEET_TITLE;
    }
  }

  const headerRange = `${quotedTitle(title)}!A1:${columnLetter(HEADERS.length - 1)}1`;
  const header = await values(token, spreadsheetId, headerRange);
  if (!sameHeader(header[0])) {
    await writeValues(token, spreadsheetId, headerRange, [HEADERS]);
  }
  return title;
}

async function upsertRow(token, spreadsheetId, title, row) {
  const lastColumn = columnLetter(HEADERS.length - 1);
  const idRange = `${quotedTitle(title)}!${lastColumn}:${lastColumn}`;
  const ids = await values(token, spreadsheetId, idRange);
  const orderId = row[row.length - 1];
  const rowNumber = ids.findIndex((item, index) => index > 0 && item?.[0] === orderId);
  if (rowNumber >= 0) {
    const target = `${quotedTitle(title)}!A${rowNumber + 1}:${lastColumn}${rowNumber + 1}`;
    await writeValues(token, spreadsheetId, target, [row]);
    return;
  }
  await sheetsRequest(
    token,
    spreadsheetId,
    `/values/${encodeURIComponent(`${quotedTitle(title)}!A:${lastColumn}`)}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,
    {
      method: 'POST',
      body: JSON.stringify({ values: [row] }),
    },
  );
}

async function syncOrderSheet(env, account, orderId) {
  const spreadsheetId = text(env.ORDER_SHEET_ID);
  if (!spreadsheetId) {
    const error = new Error('주문 시트를 업데이트하지 못했습니다.');
    error.status = 500;
    throw error;
  }
  const projectId = env.FIREBASE_PROJECT_ID || 'yeosu-myeonga';
  const databaseToken = await googleAccessToken(account);
  const db = new FirestoreClient(projectId, databaseToken);
  const existing = await db.getDocument('orders', orderId);
  if (!existing) return false;
  const sheetToken = await googleAccessToken(account, SHEETS_SCOPE);
  const title = await ensureSheet(sheetToken, spreadsheetId);
  await upsertRow(sheetToken, spreadsheetId, title, orderToRow(existing.data, orderId));
  return true;
}

export {
  HEADERS,
  formatSeoul,
  orderToRow,
  syncOrderSheet,
};
