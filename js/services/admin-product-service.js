(function initializeAdminProductService(global) {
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

  function requireInteger(value, fieldName) {
    const number = Number(value);
    if (!Number.isSafeInteger(number) || number < 0) {
      throw new Error(`${fieldName} 값을 확인해 주세요.`);
    }
    return number;
  }

  function normalizeProduct(data) {
    const categories = ['gajang', 'jeonbok', 'kimchi', 'fish', 'jeotgal', 'gift-set'];
    if (!categories.includes(data.category)) throw new Error('지원하지 않는 상품 카테고리입니다.');
    const price = requireInteger(data.price, '판매가격');
    const originalPrice = requireInteger(data.originalPrice, '정상가격');
    const salePrice = data.salePrice === null || data.salePrice === undefined || data.salePrice === ''
      ? null
      : requireInteger(data.salePrice, '할인가격');
    const costPrice = data.costPrice === null || data.costPrice === undefined || data.costPrice === ''
      ? null
      : requireInteger(data.costPrice, '상품원가');
    if (salePrice !== null && salePrice > originalPrice) {
      throw new Error('할인가격은 정상가격보다 클 수 없습니다.');
    }
    const stock = requireInteger(data.stock, '재고');
    const images = Array.isArray(data.images) ? data.images.slice(0, 10) : [];
    const productInfo = data.productInfo || {};
    return {
      productCode: String(data.productCode || '').trim().toUpperCase(),
      name: String(data.name || '').trim(),
      category: data.category,
      price: salePrice ?? price,
      originalPrice,
      salePrice,
      costPrice,
      description: data.description || '',
      shortDescription: data.shortDescription || '',
      images,
      thumbnail: data.thumbnail || images[0] || '',
      stock,
      isSoldOut: stock === 0 || data.isSoldOut === true,
      isFeatured: data.isFeatured === true,
      shippingFee: requireInteger(data.shippingFee, '배송비'),
      origin: data.origin || '',
      manufacturer: data.manufacturer || '',
      storageMethod: data.storageMethod || '',
      productInfo,
      displayOrder: requireInteger(data.displayOrder, '노출순서'),
      isVisible: data.isVisible === true,
      isDeleted: false,
      deletedAt: null,
    };
  }

  async function listProducts() {
    const firebase = await database();
    const { collection, query, limit, getDocs } = firebase.sdk.firestore;
    const [productsSnapshot, statsSnapshot] = await Promise.all([
      getDocs(query(collection(firebase.db, 'products'), limit(1000))),
      getDocs(query(collection(firebase.db, 'productStats'), limit(1000))),
    ]);
    const stats = new Map(statsSnapshot.docs.map((snapshot) => [snapshot.id, snapshot.data()]));
    return {
      products: productsSnapshot.docs
        .map((snapshot) => {
          const product = snapshot.data();
          return {
            id: snapshot.id,
            ...product,
            createdAt: timestampToIso(product.createdAt),
            updatedAt: timestampToIso(product.updatedAt),
            deletedAt: timestampToIso(product.deletedAt),
            cumulativeSales: Number(stats.get(snapshot.id)?.quantity) || 0,
            cumulativeRevenue: Number(stats.get(snapshot.id)?.revenue) || 0,
          };
        })
        .sort((a, b) => {
          const orderA = Number.isFinite(Number(a.displayOrder)) ? Number(a.displayOrder) : Number.MAX_SAFE_INTEGER;
          const orderB = Number.isFinite(Number(b.displayOrder)) ? Number(b.displayOrder) : Number.MAX_SAFE_INTEGER;
          if (orderA !== orderB) return orderA - orderB;
          return String(a.name || '').localeCompare(String(b.name || ''), 'ko');
        }),
    };
  }

  async function saveProduct(payload) {
    const firebase = await database();
    const { doc, getDoc, setDoc, serverTimestamp } = firebase.sdk.firestore;
    const product = normalizeProduct(payload.product || {});
    if (!product.productCode || !product.name) throw new Error('상품명과 상품코드를 입력해 주세요.');
    const productRef = doc(firebase.db, 'products', payload.productId);
    const existing = await getDoc(productRef);
    if (existing.exists() && payload.createOnly === true) {
      throw new Error('이미 등록된 상품입니다.');
    }
    const now = serverTimestamp();
    const userId = firebase.auth.currentUser?.uid || 'admin';
    await setDoc(productRef, {
      ...product,
      createdAt: existing.exists() ? existing.data().createdAt || now : now,
      createdBy: existing.exists() ? existing.data().createdBy || userId : userId,
      updatedAt: now,
      updatedBy: userId,
    });
    await setDoc(doc(firebase.db, 'settings', 'storefront'), {
      catalogInitialized: true,
      updatedAt: now,
      updatedBy: userId,
    }, { merge: true });
    return { productId: payload.productId };
  }

  async function hideProduct(productId) {
    const firebase = await database();
    const { doc, updateDoc, serverTimestamp } = firebase.sdk.firestore;
    await updateDoc(doc(firebase.db, 'products', productId), {
      isVisible: false,
      isDeleted: true,
      deletedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      updatedBy: firebase.auth.currentUser?.uid || 'admin',
    });
    return { productId };
  }

  async function updateOrder(productIds) {
    const firebase = await database();
    const { doc, writeBatch, serverTimestamp } = firebase.sdk.firestore;
    const batch = writeBatch(firebase.db);
    const now = serverTimestamp();
    productIds.forEach((productId, index) => {
      batch.update(doc(firebase.db, 'products', productId), {
        displayOrder: index + 1,
        updatedAt: now,
      });
    });
    await batch.commit();
    return { updatedCount: productIds.length };
  }

  async function getInventory() {
    const firebase = await database();
    const { doc, getDoc } = firebase.sdk.firestore;
    const [productResult, settingsSnapshot] = await Promise.all([
      listProducts(),
      getDoc(doc(firebase.db, 'settings', 'inventory')),
    ]);
    return {
      lowStockThreshold: Number(settingsSnapshot.data()?.lowStockThreshold) || 5,
      products: productResult.products.map((product) => ({
        id: product.id,
        name: product.name,
        thumbnail: product.thumbnail || '',
        stock: Number(product.stock) || 0,
        isSoldOut: product.isSoldOut === true,
        isVisible: product.isVisible === true,
        isDeleted: product.isDeleted === true,
        cumulativeSales: product.cumulativeSales || 0,
      })),
    };
  }

  async function updateStock(productId, stock) {
    const firebase = await database();
    const { doc, getDoc, updateDoc, setDoc, serverTimestamp } = firebase.sdk.firestore;
    const nextStock = requireInteger(stock, '재고');
    const productRef = doc(firebase.db, 'products', productId);
    const snapshot = await getDoc(productRef);
    if (!snapshot.exists()) throw new Error('상품을 찾을 수 없습니다.');
    const previousStock = Number(snapshot.data().stock) || 0;
    const userId = firebase.auth.currentUser?.uid || 'admin';
    await updateDoc(productRef, {
      stock: nextStock,
      isSoldOut: nextStock === 0,
      updatedAt: serverTimestamp(),
      updatedBy: userId,
    });
    await setDoc(doc(firebase.db, 'inventoryLogs', `${productId}_${Date.now()}`), {
      productId,
      productName: snapshot.data().name,
      type: 'ADMIN_ADJUSTMENT',
      previousStock,
      quantity: nextStock - previousStock,
      remainingStock: nextStock,
      changedBy: userId,
      createdAt: serverTimestamp(),
    });
    return { productId, stock: nextStock, isSoldOut: nextStock === 0 };
  }

  async function updateOptionCost(productId, optionId, costPrice) {
    const firebase = await database();
    const { doc, getDoc, updateDoc, serverTimestamp } = firebase.sdk.firestore;
    const productRef = doc(firebase.db, 'products', productId);
    const snapshot = await getDoc(productRef);
    if (!snapshot.exists()) throw new Error('상품을 찾을 수 없습니다.');
    const options = Array.isArray(snapshot.data().options) ? snapshot.data().options : [];
    if (!options.length) throw new Error('원가를 저장할 옵션이 없습니다.');
    const nextCost = costPrice === null || costPrice === undefined || costPrice === ''
      ? null
      : requireInteger(costPrice, '상품원가');
    let matched = false;
    const nextOptions = options.map((option) => {
      if (String(option.id) !== String(optionId)) return option;
      matched = true;
      return { ...option, costPrice: nextCost };
    });
    if (!matched) throw new Error('상품 옵션을 찾을 수 없습니다.');
    await updateDoc(productRef, {
      options: nextOptions,
      updatedAt: serverTimestamp(),
      updatedBy: firebase.auth.currentUser?.uid || 'admin',
    });
    return { productId, optionId, costPrice: nextCost, options: nextOptions };
  }

  async function updateInventorySettings(lowStockThreshold) {
    const firebase = await database();
    const { doc, setDoc, serverTimestamp } = firebase.sdk.firestore;
    const threshold = requireInteger(lowStockThreshold, '재고 부족 기준');
    if (threshold < 1) throw new Error('재고 부족 기준은 1개 이상이어야 합니다.');
    await setDoc(doc(firebase.db, 'settings', 'inventory'), {
      lowStockThreshold: threshold,
      updatedAt: serverTimestamp(),
      updatedBy: firebase.auth.currentUser?.uid || 'admin',
    }, { merge: true });
    return { lowStockThreshold: threshold };
  }

  async function uploadProductImage(productId, file) {
    if (!file.type.startsWith('image/')) throw new Error('이미지 파일만 업로드할 수 있습니다.');
    if (file.size > 10 * 1024 * 1024) throw new Error('이미지 파일은 10MB 이하여야 합니다.');
    const firebase = await database();
    const extension = file.name.split('.').pop()?.toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';
    const fileId = global.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const storageRef = firebase.sdk.storage.ref(
      firebase.storage,
      `products/${productId}/${fileId}.${extension}`,
    );
    const snapshot = await firebase.sdk.storage.uploadBytes(storageRef, file, {
      contentType: file.type,
      customMetadata: { productId },
    });
    return firebase.sdk.storage.getDownloadURL(snapshot.ref);
  }

  global.YEOSU_ADMIN_PRODUCT_SERVICE = Object.freeze({
    listProducts,
    saveProduct,
    hideProduct,
    updateOrder,
    getInventory,
    updateOptionCost,
    updateStock,
    updateInventorySettings,
    uploadProductImage,
  });
})(window);
