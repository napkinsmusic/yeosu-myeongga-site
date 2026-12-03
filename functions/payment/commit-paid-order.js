const { HttpsError } = require('firebase-functions/v2/https');

function statsNames(testOrder) {
  if (testOrder) {
    return {
      overall: 'testStats',
      daily: 'testDailyStats',
      product: 'testProductStats',
      dailyProduct: 'testDailyProductStats',
    };
  }
  return {
    overall: 'stats',
    daily: 'dailyStats',
    product: 'productStats',
    dailyProduct: 'dailyProductStats',
  };
}

async function commitPaidOrder(transaction, {
  db,
  FieldValue,
  orderRef,
  order,
  orderId,
  paymentResult,
  testOrder,
  dateKey,
}) {
  if (order.orderStatus !== 'PENDING_PAYMENT' || order.payment?.status !== 'PENDING') {
    throw new HttpsError('failed-precondition', '결제할 수 없는 주문 상태입니다.');
  }
  if (paymentResult.amount !== order.pricing.paidAmount) {
    throw new HttpsError('failed-precondition', '주문금액과 결제금액이 일치하지 않습니다.');
  }

  const productRefs = order.items.map((item) => db.collection('products').doc(item.productId));
  const names = statsNames(testOrder);
  const productSnapshots = await Promise.all(
    productRefs.map((productRef) => transaction.get(productRef)),
  );
  const inventoryUpdates = order.items.map((item, index) => {
    const productSnapshot = productSnapshots[index];
    if (!productSnapshot.exists) {
      throw new HttpsError('failed-precondition', '상품 재고 정보를 찾을 수 없습니다.');
    }
    const product = productSnapshot.data();
    if (!Number.isInteger(product.stock) || product.stock < item.quantity) {
      throw new HttpsError(
        'failed-precondition',
        `${item.productName}의 결제 가능한 재고가 부족합니다.`,
      );
    }
    return {
      item,
      productRef: productRefs[index],
      remainingStock: product.stock - item.quantity,
    };
  });

  const now = FieldValue.serverTimestamp();
  inventoryUpdates.forEach(({ item, productRef, remainingStock }) => {
    transaction.update(productRef, {
      stock: remainingStock,
      isSoldOut: remainingStock === 0,
      updatedAt: now,
    });

    const logRef = db.collection('inventoryLogs').doc(`${orderId}_${item.productId}`);
    transaction.create(logRef, {
      orderId,
      orderNumber: order.orderNumber,
      productId: item.productId,
      type: 'SALE',
      quantity: -item.quantity,
      remainingStock,
      createdAt: now,
    });
  });

  const productsSold = order.items.reduce((sum, item) => sum + item.quantity, 0);
  transaction.set(db.collection(names.overall).doc('overall'), {
    orderCount: FieldValue.increment(1),
    revenue: FieldValue.increment(order.pricing.paidAmount),
    productsSold: FieldValue.increment(productsSold),
    updatedAt: now,
  }, { merge: true });
  transaction.set(db.collection(names.daily).doc(dateKey), {
    dateKey,
    orderCount: FieldValue.increment(1),
    revenue: FieldValue.increment(order.pricing.paidAmount),
    productsSold: FieldValue.increment(productsSold),
    updatedAt: now,
  }, { merge: true });
  order.items.forEach((item) => {
    transaction.set(db.collection(names.product).doc(item.productId), {
      productId: item.productId,
      productName: item.productName,
      quantity: FieldValue.increment(item.quantity),
      revenue: FieldValue.increment(item.subtotal),
      updatedAt: now,
    }, { merge: true });
    transaction.set(
      db.collection(names.dailyProduct).doc(`${dateKey}_${item.productId}`),
      {
        dateKey,
        productId: item.productId,
        productName: item.productName,
        quantity: FieldValue.increment(item.quantity),
        revenue: FieldValue.increment(item.subtotal),
        updatedAt: now,
      },
      { merge: true },
    );
  });

  transaction.update(orderRef, {
    'payment.provider': paymentResult.provider,
    'payment.paymentKey': paymentResult.paymentKey,
    'payment.method': paymentResult.method,
    'payment.status': 'PAID',
    'payment.approvedAt': now,
    orderStatus: 'PAID',
    inventoryCommitted: true,
    testOrder,
    expiresAt: FieldValue.delete(),
    updatedAt: now,
  });

  return {
    orderId,
    orderNumber: order.orderNumber,
    status: 'PAID',
    duplicated: false,
    testOrder,
  };
}

module.exports = {
  commitPaidOrder,
};
