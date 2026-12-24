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
    `주문번호 ${message.orderNumber || ''}`.trim(),
    message.itemsText || '',
    `입금금액 ${message.paidAmount || ''}`.trim(),
    `${BANK_NAME} ${BANK_ACCOUNT}`,
    BANK_HOLDER,
    '입금이 확인되면 상품을 보내드립니다.',
  ].filter(Boolean).join('\n');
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
