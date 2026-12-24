const TOSS_CONFIRM_URL = 'https://api.tosspayments.com/v1/payments/confirm';
const TOSS_PAYMENT_URL = 'https://api.tosspayments.com/v1/payments/';

const TOSS_ERROR_MESSAGES = {
  ALREADY_PROCESSED_PAYMENT: '이미 처리된 결제입니다.',
  NOT_FOUND_PAYMENT: '결제 정보를 찾지 못했습니다.',
  REJECT_CARD_COMPANY: '카드사에서 결제를 거절했습니다.',
  INVALID_STOPPED_CARD: '정지된 카드입니다.',
  EXCEED_MAX_AMOUNT: '결제 한도를 초과했습니다.',
  INVALID_API_KEY: '결제 설정에 문제가 있습니다. 고객센터로 문의해 주세요.',
  UNAUTHORIZED_KEY: '결제 설정에 문제가 있습니다. 고객센터로 문의해 주세요.',
  FORBIDDEN_REQUEST: '결제 요청이 거절되었습니다.',
  PROVIDER_ERROR: '결제사 응답이 지연되고 있습니다. 잠시 후 다시 시도해 주세요.',
};

function publicMessage(body) {
  if (body && TOSS_ERROR_MESSAGES[body.code]) return TOSS_ERROR_MESSAGES[body.code];
  const message = typeof body?.message === 'string' ? body.message.trim() : '';
  if (message && message.length <= 120 && !/key|secret|sk_|ck_|gsk_|gck_/i.test(message)) return message;
  return '결제 승인에 실패했습니다.';
}

function tossError(body, status = 400) {
  const error = new Error(publicMessage(body));
  error.status = status;
  error.code = body?.code || 'TOSS_CONFIRM_FAILED';
  return error;
}

function basicAuth(secretKey) {
  const bytes = new TextEncoder().encode(`${secretKey}:`);
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return `Basic ${btoa(binary)}`;
}

function toResult(body, orderId, amount) {
  if (
    body?.orderId !== orderId
    || body?.totalAmount !== amount
    || body?.status !== 'DONE'
    || (body.currency && body.currency !== 'KRW')
  ) {
    throw tossError({ message: '결제금액 검증에 실패했습니다.' });
  }
  const method = typeof body.method === 'string' && body.method.trim()
    ? body.method.trim().slice(0, 40)
    : '카드';
  return {
    provider: 'TOSS',
    paymentKey: body.paymentKey,
    method,
    amount: body.totalAmount,
    orderId: body.orderId,
  };
}

async function requestJson(url, options) {
  const response = await fetch(url, {
    ...options,
    signal: AbortSignal.timeout(15000),
  });
  const body = await response.json().catch(() => ({}));
  return { response, body };
}

async function readApprovedPayment(secretKey, paymentKey, orderId, amount) {
  const { response, body } = await requestJson(
    `${TOSS_PAYMENT_URL}${encodeURIComponent(paymentKey)}`,
    { method: 'GET', headers: { Authorization: basicAuth(secretKey) } },
  );
  if (!response.ok) throw tossError(body, response.status);
  return toResult(body, orderId, amount);
}

async function confirmTossPayment({ secretKey, paymentKey, orderId, amount }) {
  secretKey = String(secretKey || '').replace(/\u0000/g, '').trim().replace(/^\uFEFF/, '');
  if (
    (secretKey.startsWith('"') && secretKey.endsWith('"'))
    || (secretKey.startsWith("'") && secretKey.endsWith("'"))
  ) {
    secretKey = secretKey.slice(1, -1).trim();
  }
  if (!secretKey.startsWith('test_sk_') && !secretKey.startsWith('live_sk_')) {
    throw tossError({ code: 'INVALID_API_KEY' }, 500);
  }
  const { response, body } = await requestJson(TOSS_CONFIRM_URL, {
    method: 'POST',
    headers: {
      Authorization: basicAuth(secretKey),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ paymentKey, orderId, amount }),
  });
  if (!response.ok) {
    if (body?.code === 'ALREADY_PROCESSED_PAYMENT') {
      return readApprovedPayment(secretKey, paymentKey, orderId, amount);
    }
    throw tossError(body, response.status);
  }
  return toResult(body, orderId, amount);
}

export { confirmTossPayment };
