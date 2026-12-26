const BANK_NAME = '기업은행';
const BANK_ACCOUNT = '193-121204-04-015';
const BANK_HOLDER = '(주)전남산업콘텐츠연구원';

function smsApiReady(env) {
  return Boolean(
    String(env?.SMS_API_KEY || '').trim()
    && String(env?.SMS_API_SECRET || '').trim()
    && String(env?.SMS_SENDER || '').trim(),
  );
}

function shippingText(message) {
  const fee = String(message?.shippingFee || '').trim();
  if (!fee || fee === '0원') return '무료배송';
  return fee;
}

function buildSmsText(message) {
  if (message?.event === 'TOSS_PAID') {
    return [
      '[여수명가] 결제가 완료되었습니다.',
      `주문번호 ${message.orderNumber || ''}`.trim(),
      message.itemsText || '',
      `결제금액 ${message.paidAmount || ''}`.trim(),
    ].filter(Boolean).join('\n');
  }
  return [
    '[여수명가] 주문이 접수되었습니다.',
    '',
    `입금할 금액 ${message.paidAmount || ''}`.trim(),
    `은행명 ${BANK_NAME}`,
    `법인 계좌번호 ${BANK_ACCOUNT}`,
    `예금주 ${BANK_HOLDER}`,
    '',
    `주문번호 ${message.orderNumber || ''}`.trim(),
    `상품 ${message.itemsText || ''}`.trim(),
    `수량 ${message.quantityText || ''}`.trim(),
    `이름 ${message.customerName || ''}`.trim(),
    `연락처 ${message.customerPhone || message.phone || ''}`.trim(),
    `배송지 ${message.address || ''}`.trim(),
    `요청사항 ${message.request || ''}`.trim(),
    `배송비 ${shippingText(message)}`,
    `총액 ${message.paidAmount || ''}`.trim(),
    '',
    '입금이 확인되면 상품을 보내드립니다.',
  ].join('\n');
}

async function deliverSms(env, message) {
  if (!message?.phone) {
    return { status: 'SKIPPED', reason: 'NO_PHONE' };
  }
  if (!smsApiReady(env)) {
    return { status: 'WAITING_API', reason: 'API_NOT_CONNECTED' };
  }
  // 문자 업체 API를 받으면 이 자리에서 실제 발송을 연결합니다.
  return { status: 'WAITING_API', reason: 'API_NOT_CONNECTED' };
}

export {
  buildSmsText,
  deliverSms,
  smsApiReady,
};
