(function initializePaymentService(global) {
  const TOSS_SDK_URL = 'https://js.tosspayments.com/v2/standard';

  class DisabledPaymentAdapter {
    async pay() {
      const error = new Error('운영 결제 Provider가 연결되지 않았습니다.');
      error.code = 'payment/disabled';
      throw error;
    }
  }

  class TestPaymentAdapter {
    constructor(firebase) {
      this.firebase = firebase;
    }

    async pay({ orderId }) {
      const confirmPayment = this.firebase.sdk.functions.httpsCallable(
        this.firebase.functions,
        'confirmTestPayment',
      );
      const response = await confirmPayment({ orderId });
      return response.data;
    }
  }

  function disabledConfig() {
    return { mode: 'DISABLED', productionReady: false, clientKey: null };
  }

  function workerBase() {
    return String(global.YEOSU_PAYMENT_PUBLIC?.workerUrl || '').replace(/\/$/, '');
  }

  function sitePageUrl(fileName) {
    const inMobile = /\/m\//.test(global.location.pathname);
    const url = new URL(inMobile ? `../${fileName}` : fileName, global.location.href);
    url.search = '';
    url.hash = '';
    return url.href;
  }

  async function getConfig() {
    const base = workerBase();
    if (!base) return disabledConfig();
    try {
      const response = await fetch(`${base}/config`, { headers: { Accept: 'application/json' } });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || data.mode !== 'TOSS' || typeof data.clientKey !== 'string' || !data.clientKey) {
        return disabledConfig();
      }
      return {
        mode: 'TOSS',
        productionReady: data.productionReady === true,
        clientKey: data.clientKey,
      };
    } catch {
      return disabledConfig();
    }
  }

  async function getAdapter() {
    const firebase = await global.YEOSU_FIREBASE_READY;
    const config = await getConfig();
    if (firebase?.available && config.mode === 'TEST') {
      return { adapter: new TestPaymentAdapter(firebase), config };
    }
    return { adapter: new DisabledPaymentAdapter(), config };
  }

  async function pay(order) {
    const { adapter, config } = await getAdapter();
    const result = await adapter.pay(order);
    return { ...result, mode: config.mode };
  }

  function loadTossSdk() {
    if (global.TossPayments) return Promise.resolve();
    const existing = document.querySelector('script[data-toss-sdk]');
    if (existing) {
      return new Promise((resolve, reject) => {
        existing.addEventListener('load', () => resolve(), { once: true });
        existing.addEventListener('error', () => reject(new Error('토스페이먼츠 결제창을 불러오지 못했습니다.')), { once: true });
      });
    }

    return new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = TOSS_SDK_URL;
      script.async = true;
      script.dataset.tossSdk = '';
      script.addEventListener('load', () => resolve(), { once: true });
      script.addEventListener('error', () => reject(new Error('토스페이먼츠 결제창을 불러오지 못했습니다.')), { once: true });
      document.head.append(script);
    });
  }

  async function startTossPayment({ orderId, amount, orderName, customerName, customerPhone }) {
    const config = await getConfig();
    if (config.mode !== 'TOSS' || !config.clientKey) {
      const error = new Error('카드 결제가 아직 열려 있지 않습니다.');
      error.code = 'payment/disabled';
      throw error;
    }
    if (!Number.isSafeInteger(amount) || amount < 100) {
      throw new Error('결제금액을 확인해 주세요.');
    }

    await loadTossSdk();
    if (typeof global.TossPayments !== 'function') {
      throw new Error('토스페이먼츠 결제창을 불러오지 못했습니다.');
    }

    const tossPayments = global.TossPayments(config.clientKey);
    const payment = tossPayments.payment({
      customerKey: global.TossPayments.ANONYMOUS,
    });
    const phone = String(customerPhone || '').replace(/\D/g, '');
    const request = {
      method: 'CARD',
      amount: {
        currency: 'KRW',
        value: amount,
      },
      orderId,
      orderName: String(orderName || '여수명가 상품').slice(0, 100),
      successUrl: sitePageUrl('payment-success.html'),
      failUrl: sitePageUrl('payment-fail.html'),
      customerName: String(customerName || '').slice(0, 50),
    };
    if (/^01[016789]\d{7,8}$/.test(phone)) request.customerMobilePhone = phone;
    await payment.requestPayment(request);
  }

  async function confirmTossPayment({ paymentKey, orderId, amount }) {
    const base = workerBase();
    if (!base) throw new Error('카드 결제가 아직 열려 있지 않습니다.');
    const response = await fetch(`${base}/confirm`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ paymentKey, orderId, amount: Number(amount) }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || '결제 확인에 실패했습니다.');
    return data;
  }

  global.YEOSU_PAYMENT_SERVICE = Object.freeze({
    getConfig,
    pay,
    startTossPayment,
    confirmTossPayment,
  });
})(window);
