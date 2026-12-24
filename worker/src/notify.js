import { alimtalkApiReady, deliverAlimtalk } from './alimtalk.js';
import { buildOrderMessage, notificationEventFor } from './order-message.js';
import { deliverSms, smsApiReady } from './sms.js';

function notifyChannel(env) {
  return String(env?.NOTIFY_CHANNEL || 'SMS').trim().toUpperCase() === 'ALIMTALK'
    ? 'ALIMTALK'
    : 'SMS';
}

function notifyReady(env) {
  if (notifyChannel(env) === 'ALIMTALK') {
    return alimtalkApiReady(env) || smsApiReady(env);
  }
  return smsApiReady(env);
}

function alreadyNotified(order, event, env) {
  const current = order?.notification || order?.alimtalk || {};
  if (current.event !== event) return false;
  if (current.status === 'SENT') return true;
  return current.status === 'WAITING_API' && !notifyReady(env);
}

async function deliverOrderNotification(env, message, senders = {}) {
  const sendAlimtalk = senders.deliverAlimtalk || deliverAlimtalk;
  const sendSms = senders.deliverSms || deliverSms;
  const channel = notifyChannel(env);

  if (!message?.phone) {
    return { status: 'SKIPPED', reason: 'NO_PHONE', channel, fallback: false };
  }

  if (channel === 'SMS') {
    const sms = await sendSms(env, message);
    return {
      status: sms.status,
      reason: sms.reason || '',
      channel: 'SMS',
      fallback: false,
      sms,
    };
  }

  const alimtalk = await sendAlimtalk(env, message);
  if (alimtalk.status === 'SENT') {
    return {
      status: 'SENT',
      reason: '',
      channel: 'ALIMTALK',
      fallback: false,
      alimtalk,
    };
  }

  const sms = await sendSms(env, message);
  if (sms.status === 'SENT') {
    return {
      status: 'SENT',
      reason: alimtalk.reason || alimtalk.status || 'ALIMTALK_FAILED',
      channel: 'SMS',
      fallback: true,
      alimtalk,
      sms,
    };
  }

  const waiting = alimtalk.status === 'WAITING_API' || sms.status === 'WAITING_API';
  return {
    status: waiting ? 'WAITING_API' : (sms.status || alimtalk.status || 'FAILED'),
    reason: sms.reason || alimtalk.reason || '',
    channel: 'ALIMTALK',
    fallback: true,
    alimtalk,
    sms,
  };
}

export {
  alreadyNotified,
  buildOrderMessage,
  deliverOrderNotification,
  notificationEventFor,
  notifyChannel,
  notifyReady,
};
