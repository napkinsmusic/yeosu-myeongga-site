(function initializeAdminOrderService(global) {
  const ORDER_STATUS_LABELS = Object.freeze({
    PENDING_PAYMENT: '입금 대기',
    PAID: '결제완료',
    PREPARING: '배송준비',
    SHIPPED: '배송중',
    DELIVERED: '배송완료',
    CANCEL_REQUESTED: '취소요청',
    CANCELLED: '취소완료',
    REFUND_REQUESTED: '환불요청',
    REFUNDED: '환불완료',
  });

  const COURIERS = Object.freeze([
    { code: 'CJ', name: 'CJ대한통운' },
    { code: 'LOTTE', name: '롯데택배' },
    { code: 'HANJIN', name: '한진택배' },
    { code: 'LOGEN', name: '로젠택배' },
    { code: 'POST', name: '우체국택배' },
    { code: 'OTHER', name: '기타' },
  ]);

  const STATUS_GROUPS = Object.freeze({
    PAID: ['PAID'],
    PREPARING: ['PREPARING'],
    SHIPPED: ['SHIPPED'],
    DELIVERED: ['DELIVERED'],
    CANCEL: ['CANCEL_REQUESTED', 'CANCELLED'],
    REFUND: ['REFUND_REQUESTED', 'REFUNDED'],
  });

  const COUNTED_STATUSES = new Set(['PAID', 'PREPARING', 'SHIPPED', 'DELIVERED']);

  async function database() {
    const firebase = await global.YEOSU_FIREBASE_READY;
    if (!firebase?.available) throw new Error('Firebase 연결이 필요합니다.');
    return firebase;
  }

  function timestampToIso(value) {
    if (!value) return null;
    if (typeof value.toDate === 'function') return value.toDate().toISOString();
    return null;
  }

  function serializeOrder(snapshot) {
    const order = snapshot.data();
    return {
      orderId: snapshot.id,
      orderNumber: order.orderNumber,
      customer: order.customer,
      items: order.items || [],
      pricing: order.pricing,
      payment: {
        provider: order.payment?.provider || null,
        method: order.payment?.method || null,
        status: order.payment?.status || 'PENDING',
        approvedAt: timestampToIso(order.payment?.approvedAt),
      },
      orderStatus: order.orderStatus,
      shipping: {
        courier: order.shipping?.courier || null,
        trackingNumber: order.shipping?.trackingNumber || null,
        shippedAt: timestampToIso(order.shipping?.shippedAt),
        deliveredAt: timestampToIso(order.shipping?.deliveredAt),
      },
      shippingAddress: order.shippingAddress,
      testOrder: order.testOrder === true,
      createdAt: timestampToIso(order.createdAt),
      updatedAt: timestampToIso(order.updatedAt),
    };
  }

  function seoulDateKey(iso) {
    if (!iso) return '';
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Seoul',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date(iso));
  }

  function isCounted(order) {
    return COUNTED_STATUSES.has(order.orderStatus) || order.payment?.status === 'PAID';
  }

  async function listOrders(filters = {}) {
    const firebase = await database();
    const { collection, query, orderBy, where, limit, getDocs, Timestamp } = firebase.sdk.firestore;
    const maximumResults = Math.min(Math.max(Number.parseInt(filters.limit, 10) || 200, 1), 500);
    const constraints = [orderBy('createdAt', 'desc')];
    if (filters.startDate) {
      const startDate = new Date(filters.startDate);
      if (Number.isNaN(startDate.getTime())) throw new Error('조회 시작일이 올바르지 않습니다.');
      constraints.push(where('createdAt', '>=', Timestamp.fromDate(startDate)));
    }
    if (filters.endDate) {
      const endDate = new Date(filters.endDate);
      if (Number.isNaN(endDate.getTime())) throw new Error('조회 종료일이 올바르지 않습니다.');
      constraints.push(where('createdAt', '<=', Timestamp.fromDate(endDate)));
    }
    constraints.push(limit(500));

    const snapshot = await getDocs(query(collection(firebase.db, 'orders'), ...constraints));
    const allowedStatuses = STATUS_GROUPS[filters.status] || null;
    const keyword = String(filters.keyword || '').trim().toLowerCase();
    const phoneKeyword = keyword.replace(/\D/g, '');
    const searchType = filters.searchType || 'all';

    const matchesKeyword = (order) => {
      if (!keyword) return true;
      const fields = {
        orderNumber: [order.orderNumber],
        customerName: [order.customer?.name],
        phone: [order.customer?.phone, order.customer?.phone?.replace(/\D/g, '')],
        productName: (order.items || []).map((item) => item.productName),
      };
      const values = searchType === 'all' ? Object.values(fields).flat() : fields[searchType] || [];
      return values.some((value) => {
        const normalized = String(value || '').toLowerCase();
        return normalized.includes(keyword)
          || Boolean(phoneKeyword && normalized.includes(phoneKeyword));
      });
    };

    const orders = snapshot.docs
      .map(serializeOrder)
      .filter((order) => (!allowedStatuses || allowedStatuses.includes(order.orderStatus))
        && matchesKeyword(order))
      .slice(0, maximumResults);

    return {
      orders,
      scannedCount: snapshot.size,
      truncated: snapshot.size === 500,
    };
  }

  async function getOrder(orderId) {
    const firebase = await database();
    const { doc, getDoc } = firebase.sdk.firestore;
    const snapshot = await getDoc(doc(firebase.db, 'orders', orderId));
    if (!snapshot.exists()) throw new Error('주문을 찾을 수 없습니다.');
    return serializeOrder(snapshot);
  }

  async function updateStatus(payload) {
    const firebase = await database();
    const { doc, getDoc, updateDoc, serverTimestamp, arrayUnion, Timestamp } = firebase.sdk.firestore;
    const orderRef = doc(firebase.db, 'orders', payload.orderId);
    const snapshot = await getDoc(orderRef);
    if (!snapshot.exists()) throw new Error('주문을 찾을 수 없습니다.');

    const order = snapshot.data();
    const allowedTransitions = {
      PAID: ['PREPARING'],
      PREPARING: ['SHIPPED'],
      SHIPPED: ['DELIVERED'],
    };
    if (!(allowedTransitions[order.orderStatus] || []).includes(payload.orderStatus)) {
      throw new Error('허용되지 않는 주문 상태 변경입니다.');
    }

    const user = firebase.auth.currentUser;
    const updates = {
      orderStatus: payload.orderStatus,
      updatedAt: serverTimestamp(),
      statusHistory: arrayUnion({
        from: order.orderStatus,
        to: payload.orderStatus,
        changedBy: user?.uid || 'admin',
        changedAt: Timestamp.now(),
      }),
    };

    if (payload.orderStatus === 'SHIPPED') {
      const allowedCouriers = COURIERS.map((courier) => courier.code);
      if (!allowedCouriers.includes(payload.courier)) throw new Error('지원하지 않는 택배사입니다.');
      if (!String(payload.trackingNumber || '').trim()) throw new Error('송장번호를 입력해 주세요.');
      updates['shipping.courier'] = payload.courier;
      updates['shipping.trackingNumber'] = String(payload.trackingNumber).trim();
      updates['shipping.shippedAt'] = serverTimestamp();
    }
    if (payload.orderStatus === 'DELIVERED') {
      updates['shipping.deliveredAt'] = serverTimestamp();
    }

    await updateDoc(orderRef, updates);
    await mirrorOrderToSheet(payload.orderId);
    return { orderId: payload.orderId, orderStatus: payload.orderStatus };
  }

  async function confirmPayment(orderId) {
    const firebase = await database();
    const { doc, getDoc, updateDoc, serverTimestamp } = firebase.sdk.firestore;
    const orderRef = doc(firebase.db, 'orders', orderId);
    const snapshot = await getDoc(orderRef);
    if (!snapshot.exists()) throw new Error('주문을 찾을 수 없습니다.');
    if (snapshot.data().orderStatus !== 'PENDING_PAYMENT') {
      throw new Error('이미 확인된 주문입니다.');
    }
    await updateDoc(orderRef, {
      orderStatus: 'PAID',
      'payment.status': 'PAID',
      'payment.approvedAt': serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await mirrorOrderToSheet(orderId);
    return { orderId, orderStatus: 'PAID' };
  }

  async function mirrorOrderToSheet(orderId) {
    const workerUrl = global.YEOSU_PAYMENT_PUBLIC?.workerUrl
      || 'https://yeosu-toss-confirm.napkinsmusic0324.workers.dev';
    try {
      await fetch(`${workerUrl}/orders/sync`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ orderId }),
      });
    } catch {
      // 주문 상태 저장은 유지하고, 시트 반영 실패만 넘깁니다.
    }
  }

  async function getDashboard() {
    const result = await listOrders({ limit: 500 });
    const orders = result.orders;
    const counted = orders.filter(isCounted);
    const todayKey = seoulDateKey(new Date().toISOString());
    const todayOrders = counted.filter((order) =>
      seoulDateKey(order.payment?.approvedAt || order.createdAt) === todayKey);
    const weekStart = new Date();
    weekStart.setDate(weekStart.getDate() - 6);
    const weekKey = seoulDateKey(weekStart.toISOString());
    const weekOrders = counted.filter((order) =>
      seoulDateKey(order.payment?.approvedAt || order.createdAt) >= weekKey);

    const sum = (list) => list.reduce((total, order) =>
      total + (Number(order.pricing?.paidAmount) || 0), 0);

    const productTotals = new Map();
    counted.forEach((order) => {
      (order.items || []).forEach((item) => {
        const current = productTotals.get(item.productId) || {
          productId: item.productId,
          productName: item.productName,
          quantity: 0,
          revenue: 0,
        };
        current.quantity += Number(item.quantity) || 0;
        current.revenue += Number(item.subtotal) || 0;
        productTotals.set(item.productId, current);
      });
    });

    return {
      today: {
        orderCount: todayOrders.length,
        revenue: sum(todayOrders),
        preparingCount: orders.filter((order) => order.orderStatus === 'PREPARING').length,
        shippedCount: orders.filter((order) => order.orderStatus === 'SHIPPED').length,
      },
      recentSevenDays: {
        orderCount: weekOrders.length,
        revenue: sum(weekOrders),
      },
      overall: {
        orderCount: counted.length,
        revenue: sum(counted),
      },
      topProducts: [...productTotals.values()]
        .sort((a, b) => b.quantity - a.quantity)
        .slice(0, 5),
      recentOrders: orders.slice(0, 10),
    };
  }

  global.YEOSU_ADMIN_ORDER_SERVICE = Object.freeze({
    statusLabels: ORDER_STATUS_LABELS,
    couriers: COURIERS,
    getDashboard,
    listOrders,
    getOrder,
    updateStatus,
    confirmPayment,
  });
})(window);
