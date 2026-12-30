(function initializeSetPurchase() {
  const root = document.querySelector('[data-set-purchase]');
  const setWindow = document.querySelector('[data-set-window]');
  if (!root || !setWindow) return;

  const SET_PRODUCT_IDS = {
    a: 'seollal-hyodo-hansang',
    b: 'seollal-bapduduk-4',
    c: 'seollal-gamsa-silsok',
  };

  const quantityInput = root.querySelector('[data-quantity]');
  const totalElement = root.querySelector('[data-product-total]');
  const shippingStatus = root.querySelector('[data-product-shipping-status]');
  const shippingFeeElement = root.querySelector('[data-product-shipping-fee]');
  const minusButton = root.querySelector('[data-quantity-minus]');
  const plusButton = root.querySelector('[data-quantity-plus]');
  const actionMessage = root.querySelector('[data-action-message]');
  const optionSelect = document.querySelector('[data-set-option-select]');
  const optionToggle = document.querySelector('[data-set-option-toggle]');
  const infoToggle = document.querySelector('[data-set-info-toggle]');
  const infoPanel = document.querySelector('[data-set-info-panel]');
  const infoLabel = document.querySelector('[data-set-info-label]');
  const mobilePurchaseBar = document.querySelector('[data-mobile-purchase]');
  const kakaoFab = document.querySelector('.kakao-fab');
  const shopConfig = window.SHOP_CONFIG ?? {};
  let currentProduct = null;
  let quantity = 1;

  const formatWon = (value) => `${new Intl.NumberFormat('ko-KR').format(value)}원`;

  function findProduct(productId) {
    return (window.YEOSU_STORE?.products || []).find(
      (item) => item.id === productId && item.isVisible && !item.isDeleted,
    ) ?? null;
  }

  function getOptions() {
    return Array.isArray(currentProduct?.options) ? currentProduct.options : [];
  }

  function getSelectedOption() {
    const optionId = optionSelect?.value || '';
    return getOptions().find((option) => option.id === optionId) ?? null;
  }

  function getUnitPrice() {
    const options = getOptions();
    if (options.length) {
      const option = getSelectedOption();
      return option && Number.isFinite(option.price) ? option.price : null;
    }
    const price = currentProduct?.salePrice ?? currentProduct?.price;
    return Number.isFinite(price) ? price : null;
  }

  function getShippingFee(productAmount) {
    const freeFrom = Number(shopConfig.shippingFreeFrom) || 70000;
    const configuredFee = Number(shopConfig.shippingFee);
    const shippingFee = Number.isFinite(configuredFee) ? configuredFee : 4000;
    return productAmount >= freeFrom ? 0 : shippingFee;
  }

  function setMobileBarVisible(visible) {
    if (!mobilePurchaseBar) return;
    mobilePurchaseBar.hidden = !visible;
    mobilePurchaseBar.classList.toggle('is-visible', visible);
    mobilePurchaseBar.setAttribute('aria-hidden', visible ? 'false' : 'true');
    kakaoFab?.setAttribute('aria-hidden', visible ? 'false' : 'true');
  }

  function updateQuantity(nextQuantity) {
    quantity = Math.max(Number.parseInt(nextQuantity, 10) || 1, 1);
    if (quantityInput) quantityInput.value = String(quantity);
    const unitPrice = getUnitPrice();
    const options = getOptions();
    const option = getSelectedOption();
    if (options.length && !option) {
      if (shippingStatus) shippingStatus.hidden = true;
      if (totalElement) totalElement.textContent = '선택해 주세요';
    } else if (unitPrice === null) {
      if (shippingStatus) shippingStatus.hidden = true;
      if (totalElement) totalElement.textContent = '가격 준비 중';
    } else {
      const productAmount = unitPrice * quantity;
      const shippingFee = getShippingFee(productAmount);
      if (shippingStatus) shippingStatus.hidden = false;
      if (shippingFeeElement) {
        shippingFeeElement.textContent = shippingFee === 0 ? '무료배송' : formatWon(shippingFee);
        shippingFeeElement.classList.toggle('is-free', shippingFee === 0);
      }
      if (totalElement) totalElement.textContent = formatWon(productAmount + shippingFee);
    }
    if (minusButton) minusButton.disabled = quantity <= 1;
  }

  function showActionMessage(message) {
    if (actionMessage) actionMessage.textContent = message;
    window.YEOSU_UI?.showMessage(message, 'info');
  }

  function requireReady() {
    const options = getOptions();
    const option = getSelectedOption();
    if (options.length && !option) {
      optionSelect?.classList.add('is-invalid');
      optionToggle?.classList.add('is-invalid');
      (optionToggle || optionSelect)?.focus();
      showActionMessage('옵션을 선택해 주세요.');
      return false;
    }
    if (getUnitPrice() === null) {
      showActionMessage('가격 준비 중인 상품입니다.');
      return false;
    }
    optionSelect?.classList.remove('is-invalid');
    optionToggle?.classList.remove('is-invalid');
    return true;
  }

  function currentItem() {
    return {
      productId: currentProduct.id,
      optionId: getSelectedOption()?.id || null,
      quantity,
    };
  }

  function closeSetWindow() {
    setWindow.hidden = true;
    document.body.classList.remove('no-scroll');
    setMobileBarVisible(false);
    window.dispatchEvent(new CustomEvent('yeosu:set-window', { detail: { open: false } }));
  }

  function addToCart(event) {
    if (!currentProduct || !requireReady()) return;
    window.YEOSU_CART.add(currentItem());
    if (actionMessage) actionMessage.textContent = '';
    window.YEOSU_UI?.showCartAdded(event?.currentTarget);
  }

  function buyNow(event) {
    if (!currentProduct || !requireReady()) return;
    const product = currentProduct;
    const option = getSelectedOption();
    const item = currentItem();
    const orderQuantity = quantity;
    closeSetWindow();
    window.YEOSU_PURCHASE.setItem(item);
    window.YEOSU_ORDER_FLOW.open({
      trigger: event.currentTarget,
      product,
      option,
      quantity: orderQuantity,
    });
  }

  function openKakaoInquiry() {
    const channelUrl = shopConfig.kakaoChannelUrl;
    if (!channelUrl) {
      showActionMessage('카카오톡 채널 URL을 연결한 뒤 이용할 수 있습니다.');
      return;
    }
    window.open(channelUrl, '_blank', 'noopener,noreferrer');
  }

  function loadSet(setId) {
    currentProduct = findProduct(SET_PRODUCT_IDS[setId]);
    quantity = 1;
    updateQuantity(1);
    setMobileBarVisible(Boolean(currentProduct));
  }

  minusButton?.addEventListener('click', () => updateQuantity(quantity - 1));
  plusButton?.addEventListener('click', () => updateQuantity(quantity + 1));
  quantityInput?.addEventListener('change', () => updateQuantity(quantityInput.value));

  [
    root.querySelector('[data-add-cart]'),
    document.querySelector('[data-mobile-cart]'),
  ].filter(Boolean).forEach((button) => {
    button.addEventListener('click', addToCart);
  });
  [
    root.querySelector('[data-buy-now]'),
    document.querySelector('[data-mobile-buy]'),
  ].filter(Boolean).forEach((button) => {
    button.addEventListener('click', buyNow);
  });
  [
    root.querySelector('[data-kakao-inquiry]'),
    document.querySelector('[data-mobile-kakao]'),
  ].filter(Boolean).forEach((button) => {
    button.addEventListener('click', openKakaoInquiry);
  });

  infoToggle?.addEventListener('click', () => {
    const open = infoToggle.getAttribute('aria-expanded') !== 'true';
    infoToggle.setAttribute('aria-expanded', String(open));
    if (infoPanel) infoPanel.hidden = !open;
    if (infoLabel) infoLabel.textContent = open ? '상품정보 접기' : '상품정보 더보기';
  });

  window.addEventListener('yeosu:set-window', (event) => {
    if (event.detail?.open) {
      loadSet(event.detail.setId);
      return;
    }
    currentProduct = null;
    setMobileBarVisible(false);
  });
  window.addEventListener('yeosu:set-option', () => {
    if (actionMessage) actionMessage.textContent = '';
    updateQuantity(quantity);
  });
})();
