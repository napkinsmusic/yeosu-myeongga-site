import { assessConfirm, quoteOrder } from './pricing.js';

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
assert(small.shippingFee === 3000, 'shipping fee');
assert(small.paidAmount === 35000, 'paid amount');

const free = quoteOrder([{
  name: '세트',
  price: 70000,
  salePrice: null,
  options: [],
  thumbnail: '',
}], [{ productId: 'set', quantity: 1, optionId: '' }]);
assert(free.shippingFee === 0, 'free shipping');
assert(free.paidAmount === 70000, 'free shipping total');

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
assert(noStockField.shippingFee === 3000, 'shipping still applies without stock');

console.log('worker payment checks passed');
