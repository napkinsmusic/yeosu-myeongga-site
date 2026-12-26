const SHIPPING_FEE = 4000;
const SHIPPING_FREE_FROM = 70000;
const CARD_MINIMUM_AMOUNT = 100;

function resolveProductPrice(product, optionId) {
  const options = Array.isArray(product.options) ? product.options : [];
  if (options.length > 0) {
    const option = options.find((item) => item.id === optionId);
    if (!option) {
      const error = new Error('상품 옵션을 선택해 주세요.');
      error.status = 400;
      throw error;
    }
    const price = Number(option.price);
    if (!Number.isSafeInteger(price) || price < 0) {
      const error = new Error('상품 가격 설정을 확인해 주세요.');
      error.status = 400;
      throw error;
    }
    return { price, optionLabel: option.label || '' };
  }

  const regularPrice = Number(product.price);
  const salePrice = product.salePrice === null || product.salePrice === undefined
    ? null
    : Number(product.salePrice);
  const price = salePrice ?? regularPrice;
  if (!Number.isSafeInteger(price) || price < 0) {
    const error = new Error('상품 가격 설정을 확인해 주세요.');
    error.status = 400;
    throw error;
  }
  return { price, optionLabel: '' };
}

function quoteOrder(products, requestedItems, options = {}) {
  let productsTotal = 0;
  const items = requestedItems.map((requested, index) => {
    const product = products[index];
    if (!product) {
      const error = new Error('판매하지 않는 상품이 포함되어 있습니다.');
      error.status = 400;
      throw error;
    }
    const { price, optionLabel } = resolveProductPrice(product, requested.optionId);
    const subtotal = price * requested.quantity;
    productsTotal += subtotal;
    return {
      productId: requested.productId,
      productName: product.name,
      optionId: requested.optionId || '',
      optionLabel,
      thumbnail: product.thumbnail || '',
      price,
      quantity: requested.quantity,
      subtotal,
    };
  });

  const testOnly = items.length > 0 && items.every((item) => item.productId === 'payment-test-700');
  const shippingFee = testOnly || productsTotal >= SHIPPING_FREE_FROM ? 0 : SHIPPING_FEE;
  const paidAmount = productsTotal + shippingFee;
  if (options.requireCardMinimum !== false && paidAmount < CARD_MINIMUM_AMOUNT) {
    const error = new Error('카드 결제 최소 금액은 100원입니다.');
    error.status = 400;
    throw error;
  }
  return {
    items,
    productsTotal,
    shippingFee,
    discount: 0,
    paidAmount,
  };
}

function buildOrderName(items) {
  const first = String(items[0]?.productName || '여수명가 상품').trim() || '여수명가 상품';
  const suffix = items.length > 1 ? ` 외 ${items.length - 1}건` : '';
  const name = `${first}${suffix}`;
  return name.length > 100 ? `${name.slice(0, 97)}...` : name;
}

function assessConfirm({ order, requestedAmount, quotedAmount, paymentKey }) {
  const provider = order?.payment?.provider;
  const method = order?.payment?.method;
  const serverOrder = order?.inventoryCommitted === true || order?.inventoryCommitted === false;
  if (!serverOrder || (provider !== 'TOSS' && method !== 'TOSS' && method !== '카드')) {
    return { ok: false, status: 400, message: '카드 결제 주문이 아닙니다.' };
  }
  if (order.payment?.status === 'PAID' && order.inventoryCommitted === true) {
    if (order.payment.paymentKey && paymentKey && order.payment.paymentKey !== paymentKey) {
      return { ok: false, status: 409, message: '이미 결제가 완료된 주문입니다.' };
    }
    return { ok: true, duplicate: true };
  }
  if (order.orderStatus !== 'PENDING_PAYMENT' || order.payment?.status !== 'PENDING') {
    return { ok: false, status: 409, message: '결제할 수 없는 주문 상태입니다.' };
  }
  if (
    requestedAmount !== order.pricing?.paidAmount
    || quotedAmount !== order.pricing?.paidAmount
  ) {
    return { ok: false, status: 400, message: '주문금액과 결제금액이 일치하지 않습니다.' };
  }
  return { ok: true, duplicate: false };
}

export {
  CARD_MINIMUM_AMOUNT,
  SHIPPING_FEE,
  SHIPPING_FREE_FROM,
  assessConfirm,
  buildOrderName,
  quoteOrder,
};
