import { deliverOrderNotification, notificationEventFor, buildOrderMessage } from './notify.js';
import { buildSmsText } from './sms.js';
import { assessConfirm, quoteOrder } from './pricing.js';
import { HEADERS, orderToRow } from './sheets.js';

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

const products = [{
  name: '민어곰탕',
  options: [
    { id: '1pack', label: '1팩', price: 32000 },
    { id: '2pack', label: '2팩', price: 60000 },
  ],
  thumbnail: 'thumb.png',
}];

const small = quoteOrder(products, [{ productId: 'soup', quantity: 1, optionId: '1pack' }]);
assert(small.productsTotal === 32000, 'product total');
assert(small.shippingFee === 4000, 'shipping fee');
assert(small.paidAmount === 36000, 'paid amount');

const free = quoteOrder([{
  name: '세트',
  price: 70000,
  salePrice: null,
  options: [],
  thumbnail: '',
}], [{ productId: 'set', quantity: 1, optionId: '' }]);
assert(free.shippingFee === 0, 'free shipping');
assert(free.paidAmount === 70000, 'free shipping total');

const testProduct = quoteOrder([{
  name: '700원 테스트 상품',
  price: 700,
  salePrice: null,
  options: [],
  thumbnail: '',
}], [{ productId: 'payment-test-700', quantity: 1, optionId: '' }]);
assert(testProduct.productsTotal === 700, 'test product total');
assert(testProduct.shippingFee === 0, 'test product has no shipping');
assert(testProduct.paidAmount === 700, 'test product paid amount');

const bankQuote = quoteOrder([{
  name: '700원 테스트 상품',
  price: 700,
  salePrice: null,
  options: [],
  thumbnail: '',
}], [{ productId: 'payment-test-700', quantity: 1, optionId: '' }], { requireCardMinimum: false });
assert(bankQuote.paidAmount === 700, 'bank quote keeps server price');

const pending = {
  inventoryCommitted: false,
  orderStatus: 'PENDING_PAYMENT',
  payment: { provider: 'TOSS', method: 'TOSS', status: 'PENDING', paymentKey: null },
  pricing: { paidAmount: 35000 },
};
const ready = assessConfirm({
  order: pending,
  requestedAmount: 35000,
  quotedAmount: 35000,
  paymentKey: 'pay_12345678',
});
assert(ready.ok === true && ready.duplicate === false, 'pending order can be confirmed');

const tampered = assessConfirm({
  order: pending,
  requestedAmount: 100,
  quotedAmount: 35000,
  paymentKey: 'pay_12345678',
});
assert(tampered.ok === false, 'client amount is rejected');

const catalogChanged = assessConfirm({
  order: pending,
  requestedAmount: 35000,
  quotedAmount: 36000,
  paymentKey: 'pay_12345678',
});
assert(catalogChanged.ok === false, 'catalog mismatch is rejected');

const forged = assessConfirm({
  order: {
    orderStatus: 'PENDING_PAYMENT',
    payment: { provider: 'TOSS', method: 'TOSS', status: 'PENDING' },
    pricing: { paidAmount: 100 },
  },
  requestedAmount: 100,
  quotedAmount: 100,
  paymentKey: 'pay_12345678',
});
assert(forged.ok === false, 'client-created order is rejected');

const paid = assessConfirm({
  order: {
    inventoryCommitted: true,
    orderStatus: 'PAID',
    payment: { provider: 'TOSS', method: '카드', status: 'PAID', paymentKey: 'pay_12345678' },
    pricing: { paidAmount: 35000 },
  },
  requestedAmount: 35000,
  quotedAmount: 35000,
  paymentKey: 'pay_12345678',
});
assert(paid.ok === true && paid.duplicate === true, 'same payment is duplicate');

const otherKey = assessConfirm({
  order: {
    inventoryCommitted: true,
    orderStatus: 'PAID',
    payment: { provider: 'TOSS', method: '카드', status: 'PAID', paymentKey: 'pay_12345678' },
    pricing: { paidAmount: 35000 },
  },
  requestedAmount: 35000,
  quotedAmount: 35000,
  paymentKey: 'pay_99999999',
});
assert(otherKey.ok === false, 'different payment key is rejected');

const noStockField = quoteOrder([{
  name: '민어곰탕',
  options: [{ id: '1pack', label: '1팩', price: 32000 }],
}], [{ productId: 'soup', quantity: 2, optionId: '1pack' }]);
assert(noStockField.productsTotal === 64000, 'price is checked without stock');
assert(noStockField.shippingFee === 4000, 'shipping still applies without stock');

const sheetRow = orderToRow({
  orderNumber: 'YM-20261203-00001',
  createdAt: '2026-12-03T07:00:00.000Z',
  customer: { name: '홍길동', phone: '010-0000-0000' },
  items: [{ productName: '민어곰탕', optionLabel: '1팩', quantity: 1 }],
  pricing: { productsTotal: 32000, shippingFee: 4000, paidAmount: 36000 },
  payment: { method: '카드', status: 'PAID' },
  orderStatus: 'PAID',
  shippingAddress: {
    receiver: '홍길동',
    phone: '010-0000-0000',
    zipcode: '59787',
    address1: '전라남도 여수시',
    address2: '4층',
    request: '문 앞',
  },
  shipping: { courier: 'CJ', trackingNumber: '' },
}, 'abc123def456');
assert(sheetRow.length === HEADERS.length, 'sheet column count');
assert(sheetRow[0] === 'YM-20261203-00001', 'sheet order number');
assert(sheetRow[1] === '2026-12-03 16:00', 'sheet seoul time');
assert(sheetRow[4] === '민어곰탕', 'sheet product');
assert(sheetRow[5] === '1팩 x 1', 'sheet option');
assert(sheetRow[9] === 36000, 'sheet paid amount');
assert(sheetRow[10] === '카드', 'sheet card method');
assert(sheetRow[12] === '결제완료', 'sheet order status');
assert(sheetRow[20] === 'CJ대한통운', 'sheet courier');
assert(sheetRow[22] === 'abc123def456', 'sheet order id');
assert(orderToRow({ payment: { method: 'BANK' }, items: [] }, 'bank1234')[10] === '계좌이체', 'sheet bank method');

const bankOrder = {
  orderNumber: 'YM-20261225-AB12',
  orderStatus: 'PENDING_PAYMENT',
  customer: { name: '정재민', phone: '010-1234-5678' },
  shippingAddress: {
    zipcode: '04208',
    address1: '서울 마포구 만리재로 101',
    address2: '101',
    request: '',
  },
  items: [{ productName: '백명란', optionLabel: '200g', quantity: 1 }],
  pricing: { shippingFee: 4000, paidAmount: 14000 },
  payment: { provider: 'BANK', method: 'BANK', status: 'PENDING' },
};
assert(notificationEventFor(bankOrder) === 'BANK_RECEIVED', 'bank order queues notification');
assert(notificationEventFor({
  ...bankOrder,
  orderStatus: 'PENDING_PAYMENT',
  payment: { provider: 'TOSS', method: 'TOSS', status: 'PENDING' },
}) === '', 'toss pending waits for payment');
assert(notificationEventFor({
  ...bankOrder,
  orderStatus: 'PAID',
  payment: { provider: 'TOSS', method: 'TOSS', status: 'PAID' },
}) === 'TOSS_PAID', 'toss paid queues notification');
const bankMessage = buildOrderMessage(bankOrder, 'BANK_RECEIVED');
assert(bankMessage.phone === '01012345678', 'notification phone');
assert(bankMessage.itemsText === '백명란 / 200g · 1개', 'notification items');
assert(bankMessage.address === '(04208) 서울 마포구 만리재로 101 101', 'notification address');
assert(bankMessage.paidAmount === '14,000원', 'notification amount');
assert(bankMessage.request === '요청사항 없어요', 'notification empty request');
const bankSms = buildSmsText(bankMessage);
assert(bankSms.includes('입금할 금액 14,000원'), 'sms bank amount');
assert(bankSms.includes('은행명 기업은행'), 'sms bank name');
assert(bankSms.includes('법인 계좌번호 193-121204-04-015'), 'sms bank account');
assert(bankSms.includes('예금주 (주)전남산업콘텐츠연구원'), 'sms bank holder');
assert(bankSms.includes('배송지 (04208) 서울 마포구 만리재로 101 101'), 'sms bank address');
assert(bankSms.includes('상품 백명란 / 200g · 1개'), 'sms bank items');

const smsOnly = await deliverOrderNotification({ NOTIFY_CHANNEL: 'SMS' }, bankMessage, {
  deliverAlimtalk: async () => ({ status: 'SENT' }),
  deliverSms: async () => ({ status: 'SENT' }),
});
assert(smsOnly.channel === 'SMS' && smsOnly.fallback === false, 'sms channel stays on sms');

const alimtalkSent = await deliverOrderNotification({ NOTIFY_CHANNEL: 'ALIMTALK' }, bankMessage, {
  deliverAlimtalk: async () => ({ status: 'SENT' }),
  deliverSms: async () => ({ status: 'SENT' }),
});
assert(alimtalkSent.channel === 'ALIMTALK' && alimtalkSent.fallback === false, 'alimtalk success skips sms');

const alimtalkFallback = await deliverOrderNotification({ NOTIFY_CHANNEL: 'ALIMTALK' }, bankMessage, {
  deliverAlimtalk: async () => ({ status: 'FAILED', reason: 'SEND_FAILED' }),
  deliverSms: async () => ({ status: 'SENT' }),
});
assert(alimtalkFallback.channel === 'SMS' && alimtalkFallback.fallback === true, 'alimtalk failure falls back to sms');

console.log('worker payment checks passed');
