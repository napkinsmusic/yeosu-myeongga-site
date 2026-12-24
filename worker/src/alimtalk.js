function alimtalkApiReady(env) {
  return Boolean(
    String(env?.ALIMTALK_API_KEY || '').trim()
    && String(env?.ALIMTALK_SENDER_KEY || '').trim()
    && String(env?.ALIMTALK_TEMPLATE_BANK || '').trim()
    && String(env?.ALIMTALK_TEMPLATE_PAID || '').trim(),
  );
}

async function deliverAlimtalk(env, message) {
  if (!message?.phone) {
    return { status: 'SKIPPED', reason: 'NO_PHONE' };
  }
  if (!alimtalkApiReady(env)) {
    return { status: 'WAITING_API', reason: 'API_NOT_CONNECTED' };
  }
  // 알림톡 업체 API를 받으면 이 자리에서 실제 발송을 연결합니다.
  return { status: 'WAITING_API', reason: 'API_NOT_CONNECTED' };
}

export {
  alimtalkApiReady,
  deliverAlimtalk,
};
