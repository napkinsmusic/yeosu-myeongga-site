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

  async function createServerOrder(orderInput) {
    const method = orderInput.paymentMethod === 'TOSS' ? 'TOSS' : 'BANK';
    const base = workerBase();
    if (!base) {
      const error = new Error(
        method === 'TOSS'
          ? '카드 결제가 아직 열려 있지 않습니다.'
          : '주문을 저장할 서버가 아직 열려 있지 않습니다.',
      );
      error.code = method === 'TOSS' ? 'payment/disabled' : 'order/unavailable';
      throw error;
    }

    const customer = orderInput.customer || {};
    const address = orderInput.shippingAddress || {};
    const response = await fetch(`${base}/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        clientOrderKey: getClientOrderKey(),
        paymentMethod: method,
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
      customer,
      shippingAddress: address,
      items: orderInput.items || [],
      pricing: {
        paidAmount: data.paidAmount,
        shippingFee: wholeWon(orderInput.pricing?.shippingFee),
      },
      payment: {
        provider: method,
        method,
        status: data.paymentStatus || 'PENDING',
      },
    };
    rememberOrderProof(result);
    return result;
  }

  async function createOrder(orderInput) {
    return createServerOrder(orderInput);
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

  global.YEOSU_ORDER_SERVICE = Object.freeze({
    createOrder,
    getOrderReceipt,
    resetClientOrderKey,
    pendingOrderKey: PENDING_ORDER_KEY,
  });
})(window);
