(function initializeOrderFlow(global) {
  const DRAFT_KEY = 'yeosuMyeongga.orderSteps.v1';
  const LOCAL_ORDERS_KEY = 'yeosuMyeongga.localOrders.v1';
  const REQUEST_OPTIONS = [
    { id: 'door', label: '문 앞에 놓아주세요' },
    { id: 'call', label: '배송 전에 연락해 주세요' },
    { id: 'guard', label: '경비실에 맡겨 주세요' },
    { id: 'none', label: '요청사항 없어요', value: '' },
    { id: 'direct', label: '직접 입력할게요' },
  ];

  const formatWon = (value) => `${new Intl.NumberFormat('ko-KR').format(value)}원`;

  function $(selector, root = document) {
    return root.querySelector(selector);
  }

  function readDraft() {
    try {
      const raw = JSON.parse(sessionStorage.getItem(DRAFT_KEY) || 'null');
      return raw && typeof raw === 'object' ? raw : {};
    } catch {
      return {};
    }
  }

  function writeDraft(patch) {
    const next = { ...readDraft(), ...patch };
    sessionStorage.setItem(DRAFT_KEY, JSON.stringify(next));
    return next;
  }

  function getBank() {
    const shop = global.SHOP_CONFIG ?? {};
    return {
      bankName: shop.bankName || '기업은행',
      accountNumber: shop.bankAccountNumber || '193-121204-04-015',
      accountHolder: shop.bankAccountHolder || '(주)전남산업콘텐츠연구원',
    };
  }

  function getShippingFee(productAmount, items = []) {
    const shop = global.SHOP_CONFIG ?? {};
    const freeFrom = Number(shop.shippingFreeFrom) || 70000;
    const configuredFee = Number(shop.shippingFee);
    const shippingFee = Number.isFinite(configuredFee) ? configuredFee : 4000;
    const testOnly = items.length > 0 && items.every((item) => item.product?.id === 'payment-test-700');
    return testOnly || productAmount >= freeFrom ? 0 : shippingFee;
  }

  function saveLocalOrder(order) {
    let orders = [];
    try {
      orders = JSON.parse(localStorage.getItem(LOCAL_ORDERS_KEY) || '[]');
      if (!Array.isArray(orders)) orders = [];
    } catch {
      orders = [];
    }
    orders.unshift(order);
    localStorage.setItem(LOCAL_ORDERS_KEY, JSON.stringify(orders.slice(0, 50)));
    sessionStorage.setItem('yeosuMyeongga.pendingOrder.v1', JSON.stringify(order));
    return order;
  }

  function formatPhone(value) {
    const digits = String(value || '').replace(/\D/g, '').slice(0, 11);
    if (digits.length <= 3) return digits;
    if (digits.length <= 7) return `${digits.slice(0, 3)}-${digits.slice(3)}`;
    return `${digits.slice(0, 3)}-${digits.slice(3, 7)}-${digits.slice(7)}`;
  }

  function isValidPhone(value) {
    const digits = String(value || '').replace(/\D/g, '');
    return digits.length >= 9 && digits.length <= 12;
  }

  function requestLabel(draft) {
    if (draft.requestOption === 'none' || !draft.shippingRequest) return '요청사항 없어요';
    return draft.shippingRequest;
  }

  function getPostcodeConstructor() {
    return global.daum?.Postcode || global.kakao?.Postcode || null;
  }

  function loadPostcodeScript() {
    if (getPostcodeConstructor()) return Promise.resolve();
    const existing = document.querySelector('script[data-postcode-script]');
    if (existing) {
      return new Promise((resolve, reject) => {
        existing.addEventListener('load', () => resolve(), { once: true });
        existing.addEventListener('error', () => reject(new Error('postcode')), { once: true });
      });
    }
    return new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://t1.kakaocdn.net/mapjsapi/bundle/postcode/prod/postcode.v2.js';
      script.async = true;
      script.dataset.postcodeScript = '';
      script.addEventListener('load', () => resolve(), { once: true });
      script.addEventListener('error', () => reject(new Error('postcode')), { once: true });
      document.head.append(script);
    });
  }

  function getRoadAddress(data) {
    const roadAddress = data.roadAddress || data.autoRoadAddress || '';
    if (!roadAddress) return data.address || data.jibunAddress || '';
    if (data.buildingName) return `${roadAddress} (${data.buildingName})`;
    return roadAddress;
  }

  const state = {
    open: false,
    history: ['pay'],
    returnFocus: null,
    product: null,
    option: null,
    quantity: 1,
    lines: [],
    clearCartOnSuccess: false,
    submitting: false,
    postcodeListening: false,
    postcodeApplying: false,
    thanksTimer: null,
    thanksTypeTimer: null,
    farewellTimer: null,
    receivedOrder: null,
    paymentConfig: null,
  };

  function normalizeOrderLine(line) {
    if (!line?.product) return null;
    const quantity = Math.max(Number.parseInt(line.quantity, 10) || 1, 1);
    const option = line.option || null;
    let unitPrice = line.unitPrice;
    if (!Number.isFinite(unitPrice)) {
      unitPrice = option?.price ?? line.product.salePrice ?? line.product.price;
    }
    if (line.product.id === 'pollack-roe' && !Number.isFinite(unitPrice)) unitPrice = 10000;
    if (!Number.isFinite(unitPrice)) return null;
    return {
      product: line.product,
      option,
      quantity,
      unitPrice,
    };
  }

  function decodePostcodePayload(raw) {
    if (typeof raw !== 'string' || !raw.includes('action=')) return null;
    const parsed = {};
    raw.split('|').forEach((part) => {
      const index = part.indexOf('=');
      if (index < 1) return;
      const key = part.slice(0, index);
      const value = part.slice(index + 1);
      try {
        parsed[key] = decodeURIComponent(value);
      } catch {
        parsed[key] = value;
      }
    });
    return parsed.action ? parsed : null;
  }

  function onPostcodeWindowMessage(event) {
    if (!state.postcodeListening) return;
    const parsed = decodePostcodePayload(event.data);
    if (parsed?.action === 'done') applySelectedAddress(parsed);
  }

  function currentStep() {
    return state.history[state.history.length - 1] || 'pay';
  }

  function cameFromReview() {
    return state.history.includes('review') && state.history.includes('edit');
  }

  function modal() {
    return $('[data-order-step-modal]');
  }

  function setError(text) {
    const step = currentStep();
    const target = $(`[data-order-step="${step}"] [data-order-step-error]`);
    if (target) target.textContent = text || '';
  }

  function showStep(step) {
    modal()?.querySelectorAll('[data-order-step]').forEach((panel) => {
      panel.hidden = panel.dataset.orderStep !== step;
    });
    const back = $('[data-order-prev]');
    const hideBack = step === 'pay' || step === 'thanks' || step === 'received' || step === 'farewell';
    const dialog = $('.order-step-dialog', modal());
    dialog?.setAttribute('aria-labelledby', step === 'pay' ? 'order-pay-title' : 'order-step-title');
    if (dialog) dialog.scrollTop = 0;
    if (back) back.hidden = hideBack;
    const close = $('[data-order-step-close]', modal());
    if (close) close.hidden = step === 'farewell';
    setError('');
    updateAddressSearchGuide();
  }

  function fillFields() {
    const draft = readDraft();
    const nameInput = $('[data-order-name-input]');
    const phoneInput = $('[data-order-phone-input]');
    const address2Input = $('[data-order-address2-input]');
    const directInput = $('[data-order-request-direct]');
    if (nameInput) nameInput.value = draft.customerName || '';
    if (phoneInput) phoneInput.value = draft.customerPhone || '';
    if (address2Input) address2Input.value = draft.address2 || '';
    if (directInput) directInput.value = draft.requestDirect || '';
    updateAddressPreview(draft);
    updateThanksMessage(draft.customerName || '');
    updateRequestChoices(draft);
    updateReview(draft);
    updatePaySummary();
  }

  function updatePaySummary() {
    const summary = lineSummary();
    const first = state.lines[0];
    const product = first?.product || state.product;
    const thumb = $('[data-order-pay-thumb]');
    const name = $('[data-order-pay-name]');
    const note = $('[data-order-pay-note]');
    if (thumb) {
      thumb.src = product?.thumbnail || '';
      thumb.alt = product?.name || '';
      thumb.hidden = !product?.thumbnail;
    }
    if (name) {
      const baseName = [product?.name, product?.nameNote].filter(Boolean).join(' ');
      name.textContent = state.lines.length > 1
        ? `${baseName} 외 ${state.lines.length - 1}건`
        : baseName;
    }
    if (note) {
      note.textContent = state.lines.length > 1
        ? `총 ${summary.quantity}개`
        : (first?.option?.label || state.option?.label || '상품 선택 후 주문');
    }
  }

  function thanksMessageText(name) {
    return name ? `새해 복 많이 받으세요, ${name}님!` : '새해 복 많이 받으세요!';
  }

  function updateThanksMessage(name) {
    const message = $('[data-order-thanks-message]');
    if (message) message.textContent = thanksMessageText(name);
  }

  function clearThanksTimer() {
    if (state.thanksTimer) {
      window.clearTimeout(state.thanksTimer);
      state.thanksTimer = null;
    }
  }

  function clearThanksTypeTimer() {
    if (state.thanksTypeTimer) {
      window.clearTimeout(state.thanksTypeTimer);
      state.thanksTypeTimer = null;
    }
  }

  function playThanksGif() {
    const gif = $('[data-order-thanks-gif]');
    if (!gif) return;
    const base = (gif.getAttribute('src') || assetUrl('./assets/images/인사.gif')).split('?')[0];
    gif.src = `${base}?t=${Date.now()}`;
  }

  function startThanksTyping(fullText) {
    const message = $('[data-order-thanks-message]');
    if (!message) return 0;

    clearThanksTypeTimer();
    message.classList.add('is-visible');

    const reduceMotion = global.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
    const pcSite = document.body.classList.contains('pc-site');
    if (reduceMotion && !pcSite) {
      message.textContent = fullText;
      return 0;
    }

    message.textContent = '';
    let index = 0;
    const typeNext = () => {
      index += 1;
      message.textContent = fullText.slice(0, index);
      if (index < fullText.length) {
        state.thanksTypeTimer = window.setTimeout(typeNext, 68);
        return;
      }
      state.thanksTypeTimer = null;
    };
    state.thanksTypeTimer = window.setTimeout(typeNext, 160);
    return fullText.length * 68 + 160;
  }

  function resetThanksMessage() {
    const dialog = $('.order-step-dialog');
    const thanks = $('[data-order-step="thanks"]');
    const phone = $('[data-order-step="phone"]');
    const back = $('[data-order-prev]');
    const message = $('[data-order-thanks-message]');
    clearThanksTypeTimer();
    dialog?.classList.remove('is-crossfading');
    thanks?.classList.remove('is-crossfade-out');
    phone?.classList.remove('is-crossfade-in');
    back?.classList.remove('is-crossfade-in');
    message?.classList.remove('is-visible');
    if (message) message.textContent = '';
  }

  function beginPhoneCrossfade(next, dialog, thanks, phone, back, message) {
    dialog?.classList.add('is-crossfading');
    if (phone) phone.hidden = false;
    if (back) back.hidden = false;

    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        thanks?.classList.add('is-crossfade-out');
        phone?.classList.add('is-crossfade-in');
        back?.classList.add('is-crossfade-in');
      });
    });

    state.thanksTimer = window.setTimeout(() => {
      state.thanksTimer = null;
      if (thanks) thanks.hidden = true;
      dialog?.classList.remove('is-crossfading');
      thanks?.classList.remove('is-crossfade-out');
      phone?.classList.remove('is-crossfade-in');
      back?.classList.remove('is-crossfade-in');
      message?.classList.remove('is-visible');
      next();
    }, 980);
  }

  function showThanksThen(next) {
    clearThanksTimer();
    resetThanksMessage();
    const fullText = thanksMessageText(readDraft().customerName || '');
    playThanksGif();
    showStep('thanks');

    const dialog = $('.order-step-dialog');
    const thanks = $('[data-order-step="thanks"]');
    const phone = $('[data-order-step="phone"]');
    const back = $('[data-order-prev]');
    const message = $('[data-order-thanks-message]');
    const typeMs = startThanksTyping(fullText);

    state.thanksTimer = window.setTimeout(() => {
      if (cameFromReview()) {
        message?.classList.remove('is-visible');
        state.thanksTimer = window.setTimeout(() => {
          state.thanksTimer = null;
          resetThanksMessage();
          next();
        }, 450);
        return;
      }

      beginPhoneCrossfade(next, dialog, thanks, phone, back, message);
    }, typeMs + 2200);
  }

  function updateAddressPreview(draft = readDraft()) {
    const preview = $('[data-order-address-preview]');
    const more = $('[data-order-address-more]');
    const hasAddress = Boolean(draft.address1);
    if (preview) {
      preview.hidden = !hasAddress;
      const line = $('[data-order-address-text]');
      if (line) {
        line.textContent = [draft.zipcode ? `(${draft.zipcode})` : '', draft.address1]
          .filter(Boolean)
          .join(' ');
      }
    }
    if (more) more.hidden = !hasAddress;
    if (!hasAddress) setDetailAddressHighlight(false);
    const confirm = $('[data-order-address-confirm-text]');
    if (confirm) {
      confirm.textContent = [
        draft.zipcode ? `(${draft.zipcode})` : '',
        draft.address1,
        draft.address2,
      ].filter(Boolean).join(' ');
    }
  }

  function updateRequestChoices(draft = readDraft()) {
    document.querySelectorAll('[data-request-option]').forEach((button) => {
      button.classList.toggle('is-selected', button.dataset.requestOption === draft.requestOption);
    });
    const directField = $('[data-order-request-direct-field]');
    const directSubmit = $('[data-order-request-direct-submit]');
    const showDirect = draft.requestOption === 'direct';
    if (directField) directField.hidden = !showDirect;
    if (directSubmit) directSubmit.hidden = !showDirect;
  }

  function lineSummary() {
    const items = (state.lines.length ? state.lines : [{
      product: state.product,
      option: state.option,
      quantity: state.quantity,
    }].map(normalizeOrderLine).filter(Boolean)).map((line) => {
      const productName = [line.product?.name, line.product?.nameNote].filter(Boolean).join(' ');
      const optionLabel = line.option?.label || '';
      const subtotal = line.unitPrice * line.quantity;
      return {
        product: line.product,
        option: line.option,
        productName,
        optionLabel,
        quantity: line.quantity,
        unitPrice: line.unitPrice,
        subtotal,
        label: optionLabel ? `${productName} / ${optionLabel}` : productName,
      };
    });
    const productsTotal = items.reduce((sum, item) => sum + item.subtotal, 0);
    const quantity = items.reduce((sum, item) => sum + item.quantity, 0);
    const shippingFee = getShippingFee(productsTotal, items);
    const first = items[0];
    return {
      items,
      productName: first?.productName || '',
      optionLabel: first?.optionLabel || '',
      quantity,
      unitPrice: first?.unitPrice,
      productsTotal,
      shippingFee,
      paidAmount: productsTotal + shippingFee,
    };
  }

  function updateReview(draft = readDraft()) {
    const summary = lineSummary();
    const set = (selector, value) => {
      const element = $(selector);
      if (element) element.textContent = value;
    };
    set(
      '[data-review-product]',
      summary.items.map((item) => `${item.label} · ${item.quantity}개`).join('\n') || '-',
    );
    set('[data-review-quantity]', `${summary.quantity}개`);
    set('[data-review-name]', draft.customerName || '-');
    set('[data-review-phone]', draft.customerPhone || '-');
    set(
      '[data-review-address]',
      [draft.zipcode ? `(${draft.zipcode})` : '', draft.address1, draft.address2]
        .filter(Boolean)
        .join(' ') || '-',
    );
    set('[data-review-request]', requestLabel(draft));
    set('[data-review-shipping]', summary.shippingFee === 0 ? '무료배송' : formatWon(summary.shippingFee));
    set('[data-review-total]', formatWon(summary.paidAmount));
  }

  function focusStep(step) {
    const map = {
      pay: '[data-order-pay="bank"]',
      name: '[data-order-name-input]',
      phone: '[data-order-phone-input]',
      address: readDraft().address1
        ? '[data-order-address2-input]'
        : '[data-order-address-search]',
      'address-confirm': '[data-order-address-yes]',
      request: '[data-request-option]',
      review: '[data-order-submit]',
      received: '[data-order-copy-account]',
    };
    const target = $(map[step]);
    window.setTimeout(() => {
      $('.order-step-dialog')?.scrollTo?.(0, 0);
      target?.focus?.({ preventScroll: true });
    }, 0);
  }

  function setDetailAddressHighlight(on) {
    $('[data-order-address-more]')?.classList.toggle('is-detail-highlight', Boolean(on));
    updateAddressSearchGuide();
  }

  function updateAddressSearchGuide() {
    const search = $('[data-order-address-search]');
    if (!search) return;
    const needsAddress = !readDraft().address1;
    const onAddressStep = currentStep() === 'address';
    search.classList.toggle('is-input-guide', onAddressStep && needsAddress);
  }

  function goTo(step) {
    if (currentStep() !== step) state.history.push(step);
    showStep(step);
    fillFields();
    focusStep(step);
  }

  function goBack() {
    if (state.history.length < 2) return;
    state.history.pop();
    showStep(currentStep());
    fillFields();
    focusStep(currentStep());
  }

  function afterConfirm(nextStep) {
    if (cameFromReview() && nextStep !== 'address-confirm') {
      state.history = state.history.slice(0, state.history.lastIndexOf('review') + 1);
      showStep('review');
      fillFields();
      focusStep('review');
      return;
    }
    goTo(nextStep);
  }

  function closeFlow() {
    clearThanksTimer();
    clearFarewellTimer();
    resetThanksMessage();
    resetFarewellMessage();
    closePostcodeLayer();
    closeCardSoon();
    closePaymentNotice();
    const root = modal();
    if (!root) return;
    root.classList.remove('is-open');
    root.setAttribute('aria-hidden', 'true');
    document.body.classList.remove('no-scroll');
    state.open = false;
    state.returnFocus?.focus?.();
    state.returnFocus = null;
  }

  function openFlow({
    trigger,
    product = null,
    option = null,
    quantity = 1,
    lines = null,
    clearCart = false,
  } = {}) {
    clearThanksTimer();
    clearFarewellTimer();
    resetThanksMessage();
    resetFarewellMessage();
    const nextLines = Array.isArray(lines) && lines.length
      ? lines.map(normalizeOrderLine).filter(Boolean)
      : [normalizeOrderLine({ product, option, quantity })].filter(Boolean);
    if (!nextLines.length) return;
    state.lines = nextLines;
    state.product = nextLines[0].product;
    state.option = nextLines[0].option;
    state.quantity = nextLines[0].quantity;
    state.clearCartOnSuccess = Boolean(clearCart);
    state.history = ['pay'];
    state.submitting = false;
    state.receivedOrder = null;
    state.paymentConfig = null;
    state.returnFocus = trigger instanceof HTMLElement ? trigger : document.activeElement;
    const root = modal();
    if (!root) return;
    fillFields();
    showStep('pay');
    root.classList.add('is-open');
    root.setAttribute('aria-hidden', 'false');
    document.body.classList.add('no-scroll');
    state.open = true;
    focusStep('pay');
    loadPaymentConfig();
  }

  async function loadPaymentConfig() {
    if (state.paymentConfig) return state.paymentConfig;
    try {
      state.paymentConfig = await global.YEOSU_PAYMENT_SERVICE?.getConfig?.() || { mode: 'DISABLED' };
    } catch (error) {
      console.warn('결제 설정을 확인하지 못했습니다.', error);
      state.paymentConfig = { mode: 'DISABLED' };
    }
    return state.paymentConfig;
  }

  function showOrderLoading(text = '주문을 접수하고 있습니다') {
    let layer = $('[data-order-loading]');
    if (!layer) {
      layer = document.createElement('div');
      layer.className = 'order-loading';
      layer.setAttribute('data-order-loading', '');
      layer.setAttribute('role', 'status');
      layer.setAttribute('aria-live', 'polite');
      layer.innerHTML = `
        <div class="order-loading-card">
          <span class="order-loading-spinner" aria-hidden="true"></span>
          <strong data-order-loading-text></strong>
          <p>잠시만 기다려 주세요.</p>
        </div>
      `;
      document.body.appendChild(layer);
    }
    $('[data-order-loading-text]', layer).textContent = text;
    layer.hidden = false;
    const spinner = $('.order-loading-spinner', layer);
    if (spinner?.animate && !spinner.getAnimations().length) {
      spinner.animate(
        [{ transform: 'rotate(0deg)' }, { transform: 'rotate(360deg)' }],
        { duration: 800, iterations: Infinity },
      );
    }
  }

  function hideOrderLoading() {
    const layer = $('[data-order-loading]');
    if (!layer) return;
    layer.hidden = true;
    $('.order-loading-spinner', layer)?.getAnimations?.().forEach((animation) => animation.cancel());
  }

  function isTossFrame(node) {
    if (!node || node.tagName !== 'IFRAME') return false;
    const hint = `${node.src || ''} ${node.getAttribute('src') || ''} ${node.name || ''} ${node.id || ''} ${node.className || ''}`;
    return /toss/i.test(hint);
  }

  function enlargeTossWindow(frame) {
    if (!document.body.classList.contains('pc-site') || !frame || frame.dataset.tossScaled) return;
    frame.dataset.tossScaled = '1';
    frame.classList.add('toss-payment-frame');
    let node = frame.parentElement;
    while (node && node !== document.body && node !== document.documentElement) {
      node.classList.add('toss-payment-overlay');
      node = node.parentElement;
    }
  }

  function findTossFrame() {
    return [...document.querySelectorAll('iframe')].find(isTossFrame) || null;
  }

  function restoreSubmitButton(submitButton) {
    hideOrderLoading();
    state.submitting = false;
    if (!submitButton) return;
    submitButton.disabled = false;
    submitButton.textContent = '네, 주문할게요';
  }

  function paymentErrorMessage(error) {
    const message = String(error?.message || '').trim();
    if (!message || message === 'internal' || message.startsWith('FirebaseError')) {
      return '결제를 시작하지 못했습니다. 잠시 후 다시 시도해 주세요.';
    }
    return message;
  }

  function closeCardSoon() {
    const paymentModal = $('[data-payment-modal]');
    if (!paymentModal?.classList.contains('is-open')) return false;
    paymentModal.classList.remove('is-open');
    paymentModal.setAttribute('aria-hidden', 'true');
    return true;
  }

  function openCardSoon() {
    const paymentModal = $('[data-payment-modal]');
    if (!paymentModal) return;
    paymentModal.classList.add('is-open');
    paymentModal.setAttribute('aria-hidden', 'false');
  }

  function ensurePaymentNotice() {
    let notice = $('[data-payment-notice]');
    if (notice) return notice;
    notice = document.createElement('div');
    notice.className = 'payment-soon-modal';
    notice.setAttribute('aria-hidden', 'true');
    notice.setAttribute('data-payment-notice', '');
    notice.innerHTML = `
      <div class="payment-soon-dialog payment-notice-dialog" role="dialog" aria-modal="true" aria-labelledby="payment-notice-title">
        <h2 id="payment-notice-title">결제 전 꼭 확인해 주세요</h2>
        <p class="payment-notice-text">
          <span><b class="payment-notice-emphasis">신선·냉장/냉동식품 특성상</b> 출고 준비 이후</span>
          <span>단순 변심으로 <b class="payment-notice-emphasis">취소·반품·환불이 불가합니다.</b></span>
        </p>
        <p class="payment-notice-text">
          <span>(상품 불량·오배송 등 판매자 귀책 사유는</span>
          <span>100% 교환·환불 처리해 드립니다.)</span>
        </p>
        <button class="purchase-button primary order-step-next" type="button" data-payment-notice-confirm>확인</button>
        <button class="payment-soon-dismiss" type="button" data-payment-notice-close>돌아가기</button>
      </div>
    `;
    document.body.appendChild(notice);
    $('[data-payment-notice-confirm]', notice).addEventListener('click', () => {
      closePaymentNotice();
      submitOrder();
    });
    $('[data-payment-notice-close]', notice).addEventListener('click', closePaymentNotice);
    notice.addEventListener('click', (event) => {
      if (event.target === notice) closePaymentNotice();
    });
    return notice;
  }

  function openPaymentNotice() {
    if (state.submitting) return;
    const notice = ensurePaymentNotice();
    notice.classList.add('is-open');
    notice.setAttribute('aria-hidden', 'false');
    $('[data-payment-notice-confirm]', notice)?.focus();
  }

  function closePaymentNotice() {
    const notice = $('[data-payment-notice]');
    if (!notice?.classList.contains('is-open')) return false;
    notice.classList.remove('is-open');
    notice.setAttribute('aria-hidden', 'true');
    return true;
  }

  function setPostcodeBlocking(open) {
    state.postcodeListening = open;
    document.body.classList.toggle('postcode-open', open);
    const root = modal();
    if (!root) return;
    root.classList.toggle('is-postcode-open', open);
    root.toggleAttribute('inert', open);
  }

  function setPostcodeGuideStep(step) {
    const guide = $('[data-postcode-guide]');
    if (!guide) return;
    const show = step === 'search' || step === 'result';
    guide.hidden = !show;
    if (!show) return;
    guide.dataset.postcodeGuideStep = step;
    guide.querySelectorAll('.postcode-guide-card-input, .postcode-guide-card-search').forEach((card) => {
      card.hidden = step !== 'search';
    });
    const resultCard = guide.querySelector('.postcode-guide-card-result');
    if (resultCard) resultCard.hidden = step !== 'result';
  }

  function closePostcodeLayer() {
    const layer = $('[data-postcode-layer]');
    if (layer) layer.hidden = true;
    setPostcodeGuideStep('hidden');
    setPostcodeBlocking(false);
  }

  function ensurePostcodeLayer() {
    let layer = $('[data-postcode-layer]');
    if (layer) return layer;
    layer = document.createElement('div');
    layer.className = 'postcode-overlay';
    layer.hidden = true;
    layer.setAttribute('data-postcode-layer', '');
    layer.innerHTML = `
      <div class="postcode-panel" role="dialog" aria-modal="true" aria-labelledby="order-postcode-title">
        <div class="postcode-toolbar">
          <strong id="order-postcode-title">주소 검색</strong>
          <button type="button" class="postcode-close" data-postcode-close>닫기</button>
        </div>
        <div class="postcode-embed" data-postcode-embed></div>
        <div class="postcode-guide" data-postcode-guide data-postcode-guide-step="search">
          <div class="postcode-guide-card postcode-guide-card-input">
            <span class="postcode-guide-num" aria-hidden="true">1</span>
            <span class="postcode-guide-arrow" aria-hidden="true">↑</span>
            <p>주소를 입력하세요</p>
          </div>
          <div class="postcode-guide-card postcode-guide-card-search">
            <span class="postcode-guide-num" aria-hidden="true">2</span>
            <span class="postcode-guide-arrow" aria-hidden="true">↑</span>
            <p>검색을<br>누르세요</p>
          </div>
          <div class="postcode-guide-card postcode-guide-card-result" hidden>
            <span class="postcode-guide-num" aria-hidden="true">3</span>
            <span class="postcode-guide-arrow" aria-hidden="true">↑</span>
            <p>해당하는 주소를 눌러주세요</p>
          </div>
        </div>
      </div>
    `;
    document.body.append(layer);
    $('[data-postcode-close]', layer).addEventListener('click', closePostcodeLayer);
    return layer;
  }

  function applySelectedAddress(data) {
    if (state.postcodeApplying) return;
    state.postcodeApplying = true;
    try {
      writeDraft({
        zipcode: data.zonecode || '',
        address1: getRoadAddress(data),
      });
      closePostcodeLayer();
      updateAddressPreview();
      setDetailAddressHighlight(true);
      $('[data-order-address-search]')?.blur?.();
      window.setTimeout(() => $('[data-order-address2-input]')?.focus(), 0);
    } catch (error) {
      setError('주소를 반영하지 못했습니다. 다시 선택해 주세요.');
      closePostcodeLayer();
    } finally {
      window.setTimeout(() => {
        state.postcodeApplying = false;
      }, 0);
    }
  }

  function connectPostcodeFrame(embed) {
    const frame = embed.querySelector('iframe');
    if (!frame) return;
    const connect = () => {
      try {
        const wrap = frame.contentWindow;
        if (!wrap || wrap.__yeosuPostcodeBound) return;
        wrap.__yeosuPostcodeBound = true;
        wrap.addEventListener('message', onPostcodeWindowMessage);
        const inner = frame.contentDocument?.querySelector('iframe');
        if (inner) {
          inner.style.display = 'block';
          inner.style.width = '100%';
          inner.style.height = '100%';
        }
      } catch {
        /* Kakao inner frame is cross-origin; wrapper frame is same-origin. */
      }
    };
    frame.addEventListener('load', connect);
    connect();
    window.setTimeout(connect, 0);
    window.setTimeout(connect, 400);
  }

  function embedPostcode(Postcode) {
    const layer = ensurePostcodeLayer();
    const embed = $('[data-postcode-embed]', layer);
    embed.replaceChildren();
    embed.style.width = '100%';
    if (document.body.classList.contains('pc-site')) {
      embed.style.height = '';
    } else {
      embed.style.height = `${Math.max(window.innerHeight - 52, 400)}px`;
    }
    document.body.append(layer);
    layer.hidden = false;
    setPostcodeGuideStep('search');
    setPostcodeBlocking(true);
    new Postcode({
      oncomplete: applySelectedAddress,
      onclose: closePostcodeLayer,
      onsearch: () => setPostcodeGuideStep('result'),
      width: '100%',
      height: '100%',
      animation: false,
    }).embed(embed);
    connectPostcodeFrame(embed);
  }

  function launchPostcode(Postcode) {
    embedPostcode(Postcode);
  }

  function openAddressSearch() {
    const existingLayer = $('[data-postcode-layer]');
    if (existingLayer && !existingLayer.hidden) return;
    setError('');
    setDetailAddressHighlight(false);
    const Postcode = getPostcodeConstructor();
    if (Postcode) {
      launchPostcode(Postcode);
      return;
    }
    loadPostcodeScript()
      .then(() => {
        const loaded = getPostcodeConstructor();
        if (!loaded) {
          setError('주소 검색을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.');
          setPostcodeBlocking(false);
          return;
        }
        embedPostcode(loaded);
      })
      .catch(() => {
        setError('주소 검색을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.');
        setPostcodeBlocking(false);
      });
  }

  function confirmName() {
    const name = $('[data-order-name-input]')?.value.trim() || '';
    if (!name) {
      setError('성함을 알려주세요.');
      $('[data-order-name-input]')?.focus();
      return;
    }
    writeDraft({ customerName: name });
    showThanksThen(() => afterConfirm('phone'));
  }

  function confirmPhone() {
    const phone = formatPhone($('[data-order-phone-input]')?.value || '');
    if (!isValidPhone(phone)) {
      setError('연락받으실 전화번호를 확인해 주세요.');
      $('[data-order-phone-input]')?.focus();
      return;
    }
    writeDraft({ customerPhone: phone });
    afterConfirm('address');
  }

  function confirmAddress() {
    const draft = writeDraft({
      address2: $('[data-order-address2-input]')?.value.trim() || '',
    });
    if (!draft.zipcode || !draft.address1) {
      setError('주소를 검색해 주세요.');
      return;
    }
    if (!draft.address2) {
      setError('상세주소를 입력해 주세요.');
      setDetailAddressHighlight(true);
      $('[data-order-address2-input]')?.focus();
      return;
    }
    setDetailAddressHighlight(false);
    goTo('address-confirm');
  }

  function selectRequest(optionId) {
    setError('');
    const option = REQUEST_OPTIONS.find((item) => item.id === optionId);
    if (!option) return;
    if (option.id === 'direct') {
      writeDraft({ requestOption: 'direct' });
      updateRequestChoices();
      $('[data-order-request-direct]')?.focus();
      return;
    }
    writeDraft({
      requestOption: option.id,
      shippingRequest: option.value === '' ? '' : option.label,
      requestDirect: '',
    });
    afterConfirm('review');
  }

  function confirmDirectRequest() {
    const text = $('[data-order-request-direct]')?.value.trim() || '';
    if (!text) {
      setError('부탁하실 말씀을 입력해 주세요.');
      $('[data-order-request-direct]')?.focus();
      return;
    }
    writeDraft({
      requestOption: 'direct',
      shippingRequest: text.slice(0, 100),
      requestDirect: text.slice(0, 100),
    });
    afterConfirm('review');
  }

  function clearFarewellTimer() {
    if (state.farewellTimer) {
      window.clearTimeout(state.farewellTimer);
      state.farewellTimer = null;
    }
  }

  function homeAfterCompleteUrl() {
    return './index.html';
  }

  function goHomeAfterComplete() {
    clearFarewellTimer();
    global.location.replace(homeAfterCompleteUrl());
  }

  function scheduleHomeAfterComplete() {
    clearFarewellTimer();
    state.farewellTimer = global.setTimeout(goHomeAfterComplete, 6000);
  }

  function farewellThanksText(name) {
    return name ? `감사합니다, ${name} 고객님.` : '감사합니다.';
  }

  function playFarewellGif() {
    const gif = $('[data-order-farewell-gif]');
    if (!gif) return;
    const base = (gif.getAttribute('src') || assetUrl('./assets/images/인사.gif')).split('?')[0];
    gif.src = `${base}?t=${Date.now()}`;
  }

  function resetFarewellMessage() {
    $('[data-order-step="farewell"] .order-farewell')?.classList.remove('is-visible');
    $('[data-order-farewell-message]')?.classList.remove('is-visible');
  }

  function showFarewellMessage() {
    clearFarewellTimer();
    resetFarewellMessage();
    const receiptNote = $('[data-order-receipt-message]');
    if (receiptNote) receiptNote.textContent = '';
    const thanks = $('[data-order-farewell-thanks]');
    if (thanks) thanks.textContent = farewellThanksText(String(readDraft().customerName || '').trim());
    playFarewellGif();
    goTo('farewell');
    const farewell = $('[data-order-step="farewell"] .order-farewell');
    const message = $('[data-order-farewell-message]');
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        farewell?.classList.add('is-visible');
        message?.classList.add('is-visible');
      });
    });
    scheduleHomeAfterComplete();
  }

  async function copyAccountNumber() {
    if (readDraft().paymentMethod === 'TOSS') {
      showFarewellMessage();
      return;
    }
    const { accountNumber } = getBank();
    const note = $('[data-order-copy-message]');
    try {
      await navigator.clipboard.writeText(accountNumber);
      if (note) note.textContent = '계좌번호를 복사했습니다.';
      showFarewellMessage();
    } catch {
      if (note) note.textContent = `복사에 실패했습니다. ${accountNumber}`;
    }
  }

  function assetUrl(path) {
    if (typeof global.YEOSU_ASSET_URL === 'function') return global.YEOSU_ASSET_URL(path);
    const root = String(global.YEOSU_ASSET_ROOT || './').replace(/\/?$/, '/');
    return `${root}${String(path).replace(/^\.\//, '')}`;
  }

  function loadImage(src) {
    return new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('image'));
      image.src = src;
    });
  }

  function wrapCanvasText(ctx, text, maxWidth) {
    const value = String(text || '');
    if (!value) return [''];
    const lines = [];
    let current = '';
    for (const char of value) {
      const next = current + char;
      if (ctx.measureText(next).width > maxWidth && current) {
        lines.push(current);
        current = char;
      } else {
        current = next;
      }
    }
    if (current) lines.push(current);
    return lines;
  }

  function receiptRows(order) {
    const draft = readDraft();
    const summary = lineSummary();
    const bank = getBank();
    const productLabel = summary.optionLabel
      ? `${summary.productName} / ${summary.optionLabel}`
      : summary.productName;
    const address = [
      draft.zipcode ? `(${draft.zipcode})` : '',
      draft.address1,
      draft.address2,
    ].filter(Boolean).join(' ');
    const productLines = (summary.items || []).map((item) => `${item.label} · ${item.quantity}개`);
    return [
      { label: '주문번호', value: order?.orderNumber || '-', emphasize: false },
      { label: '상품', value: productLines.length ? productLines.join('\n') : (productLabel || '-'), emphasize: false },
      { label: '수량', value: `${summary.quantity}개`, emphasize: false },
      { label: '이름', value: draft.customerName || order?.customer?.name || '-', emphasize: false },
      { label: '연락처', value: draft.customerPhone || order?.customer?.phone || '-', emphasize: false },
      { label: '배송지', value: address || '-', emphasize: false },
      { label: '요청사항', value: requestLabel(draft), emphasize: false },
      { label: '배송비', value: summary.shippingFee === 0 ? '무료배송' : formatWon(summary.shippingFee), emphasize: false },
      {
        label: draft.paymentMethod === 'TOSS' ? '결제 금액' : '입금할 금액',
        value: formatWon(order?.pricing?.paidAmount ?? summary.paidAmount),
        emphasize: true,
      },
      ...(draft.paymentMethod === 'TOSS'
        ? [{ label: '결제수단', value: '토스페이먼츠', emphasize: true }]
        : [
          { label: '은행명', value: bank.bankName, emphasize: true },
          { label: '계좌번호', value: bank.accountNumber, emphasize: true },
          { label: '예금주', value: bank.accountHolder, emphasize: true },
        ]),
    ];
  }

  async function buildReceiptBlob() {
    const order = state.receivedOrder;
    const width = 1080;
    const padding = 48;
    const contentWidth = width - padding * 2;
    const rightX = width - padding;
    const valueMaxWidth = Math.floor(contentWidth * 0.62);
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('canvas');

    let logo = null;
    try {
      logo = await loadImage(assetUrl('./assets/images/logo.webp'));
    } catch {
      logo = null;
    }

    let logoDrawWidth = 0;
    let logoDrawHeight = 0;
    if (logo) {
      logoDrawWidth = Math.min(logo.width * (110 / logo.height), 320);
      logoDrawHeight = logo.height * (logoDrawWidth / logo.width);
    }

    const rows = receiptRows(order);
    const measured = rows.map((row) => {
      const valueFont = row.emphasize
        ? '800 54px Pretendard, "Noto Sans KR", sans-serif'
        : '700 32px Pretendard, "Noto Sans KR", sans-serif';
      const lineHeight = row.emphasize ? 64 : 40;
      ctx.font = valueFont;
      const valueLines = String(row.value || '')
        .split('\n')
        .flatMap((part) => wrapCanvasText(ctx, part, valueMaxWidth));
      const rowHeight = Math.max(lineHeight, valueLines.length * lineHeight) + (row.emphasize ? 36 : 22);
      return {
        ...row,
        valueFont,
        lineHeight,
        valueLines,
        rowHeight,
      };
    });

    const titleBlock = 66 + 48;
    const rowBlock = measured.reduce((sum, row) => sum + row.rowHeight, 0);
    const paymentPad = 48;
    const logoBlock = logo ? 40 + logoDrawHeight : 0;
    const height = Math.ceil(padding + titleBlock + paymentPad + rowBlock + logoBlock + padding + 32);

    canvas.width = width;
    canvas.height = height;

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);

    let y = padding;
    ctx.fillStyle = '#111111';
    ctx.textAlign = 'center';
    ctx.font = '800 50px Pretendard, "Noto Sans KR", sans-serif';
    ctx.fillText('여수명가', width / 2, y + 50);
    y += 66;
    ctx.font = '700 32px Pretendard, "Noto Sans KR", sans-serif';
    ctx.fillText('주문 확인서', width / 2, y + 32);
    y += 48;

    let paymentBandStarted = false;
    measured.forEach((row, index) => {
      if (row.emphasize && !paymentBandStarted) {
        paymentBandStarted = true;
        y += 18;
        ctx.fillStyle = '#eef8f0';
        const remaining = measured.slice(index).filter((item) => item.emphasize);
        const bandHeight = remaining.reduce((sum, item) => sum + item.rowHeight, 0) + 28;
        ctx.fillRect(padding - 16, y - 10, contentWidth + 32, bandHeight);
      }

      const labelFont = row.emphasize
        ? '800 36px Pretendard, "Noto Sans KR", sans-serif'
        : '700 28px Pretendard, "Noto Sans KR", sans-serif';
      const labelColor = row.emphasize ? '#1b6b2e' : '#666666';
      const valueColor = row.emphasize ? '#111111' : '#111111';
      const textTop = y + (row.emphasize ? 48 : 30);

      ctx.textAlign = 'left';
      ctx.fillStyle = labelColor;
      ctx.font = labelFont;
      ctx.fillText(row.label, padding, textTop);

      ctx.textAlign = 'right';
      ctx.fillStyle = valueColor;
      ctx.font = row.valueFont;
      row.valueLines.forEach((line, lineIndex) => {
        ctx.fillText(line, rightX, textTop + lineIndex * row.lineHeight);
      });

      y += row.rowHeight;
      if (!row.emphasize) {
        ctx.strokeStyle = '#ececec';
        ctx.beginPath();
        ctx.moveTo(padding, y - 10);
        ctx.lineTo(rightX, y - 10);
        ctx.stroke();
      }
    });

    if (logo) {
      y += 40;
      ctx.drawImage(
        logo,
        (width - logoDrawWidth) / 2,
        y,
        logoDrawWidth,
        logoDrawHeight,
      );
    }

    return new Promise((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (blob) resolve(blob);
        else reject(new Error('blob'));
      }, 'image/png');
    });
  }

  function isIosLike() {
    const ua = navigator.userAgent || '';
    const touchMac = navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
    return touchMac || /iPad|iPhone|iPod/i.test(ua);
  }

  function ensureReceiptSaveLayer() {
    let layer = $('[data-receipt-save-layer]');
    if (layer) return layer;
    layer = document.createElement('div');
    layer.className = 'receipt-save-overlay';
    layer.hidden = true;
    layer.setAttribute('data-receipt-save-layer', '');
    layer.innerHTML = `
      <div class="receipt-save-panel" role="dialog" aria-modal="true" aria-labelledby="receipt-save-title">
        <p id="receipt-save-title" class="receipt-save-guide">이미지를 길게 눌러<br />사진첩에 저장해 주세요</p>
        <img alt="여수명가 주문 확인서" data-receipt-save-image />
        <button type="button" class="purchase-button primary" data-receipt-save-close>닫기</button>
      </div>
    `;
    document.body.append(layer);
    const close = () => {
      const image = $('[data-receipt-save-image]', layer);
      layer.hidden = true;
      if (image?.src?.startsWith('blob:')) URL.revokeObjectURL(image.src);
      if (image) image.removeAttribute('src');
    };
    $('[data-receipt-save-close]', layer).addEventListener('click', close);
    layer.addEventListener('click', (event) => {
      if (event.target === layer) close();
    });
    return layer;
  }

  function showReceiptSavePreview(blob) {
    const layer = ensureReceiptSaveLayer();
    const image = $('[data-receipt-save-image]', layer);
    if (image?.src?.startsWith('blob:')) URL.revokeObjectURL(image.src);
    image.src = URL.createObjectURL(blob);
    layer.hidden = false;
  }

  function downloadReceiptBlob(blob, fileName) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

  async function saveOrderReceipt() {
    const button = $('[data-order-save-receipt]');
    const note = $('[data-order-receipt-message]');
    if (!state.receivedOrder) {
      if (note) note.textContent = '주문 확인서를 만들 정보가 없습니다.';
      return;
    }
    if (button) {
      button.disabled = true;
      button.textContent = '저장 준비 중';
    }
    if (note) note.textContent = '';
    try {
      const blob = await buildReceiptBlob();
      const fileName = `yeosu-order-${state.receivedOrder.orderNumber || Date.now()}.png`;
      if (isIosLike()) {
        showReceiptSavePreview(blob);
        if (note) note.textContent = '이미지를 길게 눌러 사진첩에 저장해 주세요.';
      } else {
        downloadReceiptBlob(blob, fileName);
        if (note) note.textContent = '주문 확인서 이미지를 저장했습니다.';
      }
    } catch (error) {
      if (note) note.textContent = '저장에 실패했습니다. 다시 시도해 주세요.';
    } finally {
      if (button) {
        button.disabled = false;
        button.textContent = '주문 확인서 저장하기';
      }
    }
  }

  async function submitTossOrder(draft, summary, submitButton) {
    const config = await loadPaymentConfig();
    if (config.mode !== 'TOSS' || !config.clientKey) {
      openCardSoon();
      restoreSubmitButton(submitButton);
      return;
    }

    const draftFingerprint = JSON.stringify({
      name: draft.customerName,
      phone: draft.customerPhone,
      zipcode: draft.zipcode,
      address1: draft.address1,
      address2: draft.address2,
      request: draft.shippingRequest || '',
      items: summary.items.map((item) => ({
        id: item.product?.id || '',
        option: item.option?.id || '',
        quantity: item.quantity,
      })),
    });
    try {
      if (sessionStorage.getItem('yeosuMyeongga.tossDraft.v1') !== draftFingerprint) {
        global.YEOSU_ORDER_SERVICE?.resetClientOrderKey?.();
        sessionStorage.setItem('yeosuMyeongga.tossDraft.v1', draftFingerprint);
      }
    } catch (error) {
      console.warn('결제 요청 구분을 저장하지 못했습니다.', error);
    }

    let order = null;
    try {
      if (!global.YEOSU_ORDER_SERVICE?.createOrder) {
        throw new Error('주문 저장 기능을 불러오지 못했습니다.');
      }
      order = await global.YEOSU_ORDER_SERVICE.createOrder({
        paymentMethod: 'TOSS',
        customer: {
          name: draft.customerName,
          phone: draft.customerPhone,
        },
        shippingAddress: {
          receiver: draft.customerName,
          phone: draft.customerPhone,
          zipcode: draft.zipcode,
          address1: draft.address1,
          address2: draft.address2,
          request: draft.shippingRequest || '',
        },
        items: summary.items.map((item) => ({
          productId: item.product?.id,
          quantity: item.quantity,
          optionId: item.option?.id || '',
        })),
      });
    } catch (error) {
      console.warn('카드 주문 접수에 실패했습니다.', error);
      setError(paymentErrorMessage(error));
      restoreSubmitButton(submitButton);
      return;
    }

    if (!order?.orderId || !Number.isSafeInteger(order.paidAmount)) {
      setError('결제금액을 확인하지 못했습니다. 잠시 후 다시 시도해 주세요.');
      restoreSubmitButton(submitButton);
      return;
    }

    if (order.paymentStatus === 'PAID' || order.orderStatus === 'PAID') {
      global.location.assign('./payment-success.html?paid=1');
      return;
    }

    try {
      sessionStorage.setItem(
        'yeosuMyeongga.clearCartOnPaid.v1',
        state.clearCartOnSuccess ? '1' : '0',
      );
    } catch (error) {
      console.warn('결제 후 장바구니 정리 표시를 저장하지 못했습니다.', error);
    }

    if (submitButton) submitButton.textContent = '결제창으로 이동하는 중';
    showOrderLoading('결제창으로 이동하고 있습니다');
    const tossWatcher = new MutationObserver(() => {
      const frame = findTossFrame();
      if (!frame) return;
      enlargeTossWindow(frame);
      hideOrderLoading();
      tossWatcher.disconnect();
    });
    tossWatcher.observe(document.documentElement, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['src', 'name', 'id', 'class'],
    });
    try {
      await global.YEOSU_PAYMENT_SERVICE.startTossPayment({
        orderId: order.orderId,
        amount: order.paidAmount,
        orderName: order.orderName,
        customerName: draft.customerName,
        customerPhone: draft.customerPhone,
      });
    } catch (error) {
      const code = error?.code || '';
      if (code === 'USER_CANCEL' || code === 'PAY_PROCESS_CANCELED') {
        setError('결제를 취소했습니다. 다시 결제할 수 있습니다.');
      } else {
        setError(paymentErrorMessage(error));
      }
      restoreSubmitButton(submitButton);
    } finally {
      tossWatcher.disconnect();
      hideOrderLoading();
    }
  }

  async function submitOrder() {
    if (state.submitting) return;
    const draft = readDraft();
    const summary = lineSummary();
    const submitButton = $('[data-order-submit]');
    state.submitting = true;
    if (submitButton) {
      submitButton.disabled = true;
      submitButton.textContent = '주문을 접수하는 중';
    }
    setError('');
    showOrderLoading();

    const paymentMethod = draft.paymentMethod === 'TOSS' ? 'TOSS' : 'BANK';
    if (paymentMethod === 'TOSS') {
      try {
        await submitTossOrder(draft, summary, submitButton);
      } catch (error) {
        setError(paymentErrorMessage(error));
        restoreSubmitButton(submitButton);
      }
      return;
    }
    const orderInput = {
      paymentMethod,
      customer: {
        name: draft.customerName,
        phone: draft.customerPhone,
      },
      shippingAddress: {
        receiver: draft.customerName,
        phone: draft.customerPhone,
        zipcode: draft.zipcode,
        address1: draft.address1,
        address2: draft.address2,
        request: draft.shippingRequest || '',
      },
      items: summary.items.map((item) => ({
        productId: item.product?.id,
        productName: item.productName,
        optionId: item.option?.id || '',
        optionLabel: item.optionLabel,
        quantity: item.quantity,
        price: item.unitPrice,
      })),
      pricing: {
        productsTotal: summary.productsTotal,
        shippingFee: summary.shippingFee,
        paidAmount: summary.paidAmount,
      },
    };

    let order = null;
    let saveError = null;
    for (let attempt = 0; attempt < 2 && !order?.orderNumber; attempt += 1) {
      try {
        if (!global.YEOSU_ORDER_SERVICE?.createOrder) {
          throw new Error('주문 저장 기능을 불러오지 못했습니다.');
        }
        order = await global.YEOSU_ORDER_SERVICE.createOrder(orderInput);
      } catch (error) {
        saveError = error;
        console.warn('서버 주문 접수에 실패했습니다.', error);
        if (attempt === 0) {
          await new Promise((resolve) => global.setTimeout(resolve, 700));
        }
      }
    }

    hideOrderLoading();
    if (!order?.orderNumber) {
      state.submitting = false;
      if (submitButton) {
        submitButton.disabled = false;
        submitButton.textContent = '네, 주문할게요';
      }
      const detail = saveError?.message
        ? ` ${saveError.message}`
        : (saveError?.code ? ` (${saveError.code})` : '');
      setError(`주문이 관리자에 전달되지 않았습니다. 잠시 후 다시 눌러 주세요.${detail}`);
      return;
    }

    saveLocalOrder({
      ...order,
      orderStatus: order.orderStatus || order.status || 'PENDING_PAYMENT',
      pricing: order.pricing || {
        paidAmount: summary.paidAmount,
        shippingFee: summary.shippingFee,
      },
    });

    state.receivedOrder = order;
    global.YEOSU_PURCHASE?.clear?.();
    if (state.clearCartOnSuccess) global.YEOSU_CART?.clear?.();
    showFarewellMessage();
    state.submitting = false;
    if (submitButton) {
      submitButton.disabled = false;
      submitButton.textContent = '네, 주문할게요';
    }
  }

  function bind() {
    const root = modal();
    if (!root || root.dataset.bound === 'true') return;
    root.dataset.bound = 'true';

    $('[data-order-step-close]', root)?.addEventListener('click', closeFlow);
    root.addEventListener('click', (event) => {
      if (event.target === root) closeFlow();
    });
    $('[data-order-prev]', root)?.addEventListener('click', goBack);

    $('[data-order-name-form]', root)?.addEventListener('submit', (event) => {
      event.preventDefault();
      confirmName();
    });
    $('[data-order-phone-form]', root)?.addEventListener('submit', (event) => {
      event.preventDefault();
      confirmPhone();
    });
    $('[data-order-address-form]', root)?.addEventListener('submit', (event) => {
      event.preventDefault();
      confirmAddress();
    });
    $('[data-order-request-direct-form]', root)?.addEventListener('submit', (event) => {
      event.preventDefault();
      confirmDirectRequest();
    });

    $('[data-order-phone-input]', root)?.addEventListener('input', (event) => {
      event.target.value = formatPhone(event.target.value);
    });
    $('[data-order-address-search]', root)?.addEventListener('click', openAddressSearch);
    $('[data-order-address-preview]', root)?.addEventListener('click', openAddressSearch);
    $('[data-order-address-yes]', root)?.addEventListener('click', () => afterConfirm('request'));
    $('[data-order-address-edit]', root)?.addEventListener('click', goBack);
    $('[data-order-submit]', root)?.addEventListener('click', openPaymentNotice);
    $('[data-order-copy-account]', root)?.addEventListener('click', copyAccountNumber);
    $('[data-order-farewell-confirm]', root)?.addEventListener('click', goHomeAfterComplete);

    const paymentModal = $('[data-payment-modal]');
    document.querySelectorAll('[data-payment-close]').forEach((button) => {
      button.addEventListener('click', () => {
        closeCardSoon();
      });
    });
    $('[data-payment-bank]')?.addEventListener('click', () => {
      closeCardSoon();
      goTo('name');
    });
    paymentModal?.addEventListener('click', (event) => {
      if (event.target === paymentModal) closeCardSoon();
    });

    document.querySelectorAll('[data-request-option]').forEach((button) => {
      button.addEventListener('click', () => selectRequest(button.dataset.requestOption));
    });
    document.querySelectorAll('[data-order-pay]').forEach((button) => {
      button.addEventListener('click', () => {
        if (button.dataset.orderPay === 'bank') {
          writeDraft({ paymentMethod: 'BANK' });
          goTo('name');
        }
        if (button.dataset.orderPay === 'card') {
          button.disabled = true;
          loadPaymentConfig().then((config) => {
            button.disabled = false;
            if (config.mode === 'TOSS' && config.clientKey) {
              writeDraft({ paymentMethod: 'TOSS' });
              goTo('name');
              return;
            }
            openCardSoon();
          });
        }
      });
    });

    document.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape' || !state.open) return;
      const loading = $('[data-order-loading]');
      if (loading && !loading.hidden) return;
      if (closePaymentNotice()) return;
      if (closeCardSoon()) return;
      if ($('[data-postcode-layer]') && !$('[data-postcode-layer]').hidden) {
        closePostcodeLayer();
        return;
      }
      closeFlow();
    });
    window.addEventListener('message', onPostcodeWindowMessage);
    window.addEventListener('pageshow', () => {
      const submitButton = $('[data-order-submit]');
      if (submitButton?.textContent === '결제창으로 이동하는 중') {
        restoreSubmitButton(submitButton);
      }
    });
  }

  bind();

  global.YEOSU_ORDER_FLOW = Object.freeze({
    open: openFlow,
    close: closeFlow,
  });
})(window);
