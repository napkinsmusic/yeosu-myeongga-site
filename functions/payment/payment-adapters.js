const { HttpsError } = require('firebase-functions/v2/https');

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

function publicTossMessage(body) {
  if (body && TOSS_ERROR_MESSAGES[body.code]) return TOSS_ERROR_MESSAGES[body.code];
  const message = typeof body?.message === 'string' ? body.message.trim() : '';
  if (message && message.length <= 120 && !/key|secret|sk_|ck_/i.test(message)) return message;
  return '결제 승인에 실패했습니다.';
}

function tossError(body) {
  const error = new Error(publicTossMessage(body));
  error.code = body?.code || 'TOSS_CONFIRM_FAILED';
  return error;
}

class TestPaymentAdapter {
  async confirm({ orderId, amount }) {
    return {
      provider: 'TEST',
      paymentKey: `TEST-${orderId}`,
      method: 'TEST',
      amount,
      orderId,
      approved: true,
      testOrder: true,
    };
  }
}

class TossPaymentAdapter {
  constructor({ secretKey, fetchImpl = fetch } = {}) {
    this.secretKey = typeof secretKey === 'string' ? secretKey.trim() : '';
    this.fetchImpl = fetchImpl;
  }

  authorizationHeader() {
    if (!this.secretKey.startsWith('test_sk_') && !this.secretKey.startsWith('live_sk_')) {
      throw tossError({ code: 'INVALID_API_KEY' });
    }
    return `Basic ${Buffer.from(`${this.secretKey}:`, 'utf8').toString('base64')}`;
  }

  async requestJson(url, options) {
    const response = await this.fetchImpl(url, {
      ...options,
      signal: AbortSignal.timeout(15000),
    });
    const body = await response.json().catch(() => ({}));
    return { response, body };
  }

  toResult(body, orderId, amount) {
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
      approved: true,
      testOrder: false,
    };
  }

  async readApprovedPayment(paymentKey, orderId, amount) {
    const { response, body } = await this.requestJson(
      `${TOSS_PAYMENT_URL}${encodeURIComponent(paymentKey)}`,
      {
        method: 'GET',
        headers: { Authorization: this.authorizationHeader() },
      },
    );
    if (!response.ok) throw tossError(body);
    return this.toResult(body, orderId, amount);
  }

  async confirm({ paymentKey, orderId, amount }) {
    const { response, body } = await this.requestJson(TOSS_CONFIRM_URL, {
      method: 'POST',
      headers: {
        Authorization: this.authorizationHeader(),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ paymentKey, orderId, amount }),
    });

    if (!response.ok) {
      if (body?.code === 'ALREADY_PROCESSED_PAYMENT') {
        return this.readApprovedPayment(paymentKey, orderId, amount);
      }
      throw tossError(body);
    }

    return this.toResult(body, orderId, amount);
  }
}

class ProductionPaymentAdapter {
  async confirm() {
    throw new HttpsError(
      'failed-precondition',
      '운영 PG Provider가 연결되지 않았습니다.',
    );
  }
}

function getPaymentAdapter(mode, options = {}) {
  if (mode === 'TEST') return new TestPaymentAdapter();
  if (mode === 'TOSS') return new TossPaymentAdapter(options);
  return new ProductionPaymentAdapter();
}

module.exports = {
  getPaymentAdapter,
  TossPaymentAdapter,
};
