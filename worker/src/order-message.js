function digits(value) {
  return String(value || '').replace(/\D/g, '');
}

function won(value) {
  const amount = Math.round(Number(value) || 0);
  return `${amount.toLocaleString('ko-KR')}원`;
}

function itemLine(item) {
  const name = String(item?.productName || '상품').trim() || '상품';
  const option = String(item?.optionLabel || '').trim();
  const quantity = Math.max(1, Math.round(Number(item?.quantity) || 1));
  return option ? `${name} / ${option} · ${quantity}개` : `${name} · ${quantity}개`;
}

function addressText(address) {
  const zipcode = String(address?.zipcode || '').trim();
  const line = [address?.address1, address?.address2]
    .map((part) => String(part || '').trim())
    .filter(Boolean)
    .join(' ');
  return zipcode ? `(${zipcode}) ${line}`.trim() : line;
}

function paymentMethod(order) {
  return String(order?.payment?.provider || order?.payment?.method || '').trim().toUpperCase();
}

function notificationEventFor(order) {
  const method = paymentMethod(order);
  const paid = order?.orderStatus === 'PAID' || order?.payment?.status === 'PAID';
  if ((method === 'BANK' || method === '계좌이체') && order?.orderStatus === 'PENDING_PAYMENT' && !paid) {
    return 'BANK_RECEIVED';
  }
  if ((method === 'TOSS' || method === '카드') && paid) {
    return 'TOSS_PAID';
  }
  return '';
}

function buildOrderMessage(order, event) {
  const items = Array.isArray(order?.items) ? order.items : [];
  const quantity = items.reduce((sum, item) => sum + Math.max(1, Math.round(Number(item?.quantity) || 1)), 0);
  const phone = digits(order?.customer?.phone || order?.shippingAddress?.phone);
  return {
    event,
    phone,
    orderNumber: String(order?.orderNumber || '').trim(),
    customerName: String(order?.customer?.name || '').trim(),
    customerPhone: String(order?.customer?.phone || order?.shippingAddress?.phone || '').trim(),
    itemsText: items.map(itemLine).join(', '),
    quantityText: `${quantity}개`,
    address: addressText(order?.shippingAddress),
    request: String(order?.shippingAddress?.request || '').trim() || '요청사항 없어요',
    shippingFee: won(order?.pricing?.shippingFee),
    paidAmount: won(order?.pricing?.paidAmount),
    paymentLabel: event === 'TOSS_PAID' ? '카드 결제완료' : '계좌이체 입금대기',
  };
}

export {
  buildOrderMessage,
  notificationEventFor,
};
