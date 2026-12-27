(function initializeSetPurchase() {
  const root = document.querySelector('[data-set-purchase]');
  if (!root) return;

  const product = (window.YEOSU_STORE?.products || []).find((item) => item.id === 'seollal-hyodo-hansang');
  if (!product) return;

  const quantityInput = root.querySelector('[data-quantity]');
  const totalElement = root.querySelector('[data-product-total]');
  const shippingStatus = root.querySelector('[data-product-shipping-status]');
  const shippingFeeElement = root.querySelector('[data-product-shipping-fee]');
  const minusButton = root.querySelector('[data-quantity-minus]');
  const plusButton = root.querySelector('[data-quantity-plus]');
  const actionMessage = root.querySelector('[data-action-message]');
  const shopConfig = window.SHOP_CONFIG ?? {};
  let quantity = 1;

  const formatWon = (value) => `${new Intl.NumberFormat('ko-KR').format(value)}원`;

  function getShippingFee() {
    return 0;
  }

  function updateQuantity(nextQuantity) {
    quantity = Math.max(Number.parseInt(nextQuantity, 10) || 1, 1);
    quantityInput.value = String(quantity);
    const productAmount = product.salePrice * quantity;
    const shippingFee = getShippingFee();
    shippingStatus.hidden = false;
    shippingFeeElement.textContent = shippingFee === 0 ? '무료배송' : formatWon(shippingFee);
    shippingFeeElement.classList.toggle('is-free', shippingFee === 0);
    totalElement.textContent = formatWon(productAmount + shippingFee);
    minusButton.disabled = quantity <= 1;
  }

  minusButton.addEventListener('click', () => updateQuantity(quantity - 1));
  plusButton.addEventListener('click', () => updateQuantity(quantity + 1));
  quantityInput.addEventListener('change', () => updateQuantity(quantityInput.value));
  updateQuantity(1);

  const currentItem = () => ({
    productId: product.id,
    optionId: null,
    quantity,
  });

  root.querySelector('[data-add-cart]')?.addEventListener('click', () => {
    window.YEOSU_CART.add(currentItem());
    const message = '장바구니에 담았습니다.';
    actionMessage.textContent = message;
    window.YEOSU_UI?.showMessage(message, 'success');
  });

  root.querySelector('[data-buy-now]')?.addEventListener('click', (event) => {
    const setWindow = document.querySelector('[data-set-window]');
    if (setWindow) setWindow.hidden = true;
    document.body.classList.remove('no-scroll');
    window.YEOSU_PURCHASE.setItem(currentItem());
    window.YEOSU_ORDER_FLOW.open({
      trigger: event.currentTarget,
      product,
      option: null,
      quantity,
    });
  });

  root.querySelector('[data-kakao-inquiry]')?.addEventListener('click', () => {
    const channelUrl = shopConfig.kakaoChannelUrl;
    if (!channelUrl) {
      const message = '카카오톡 채널 URL을 연결한 뒤 이용할 수 있습니다.';
      actionMessage.textContent = message;
      window.YEOSU_UI?.showMessage(message, 'info');
      return;
    }
    window.open(channelUrl, '_blank', 'noopener,noreferrer');
  });
})();
