(async function initializePaymentResult() {
  const mode = document.body.dataset.paymentResult;
  const pending = document.querySelector('[data-payment-pending]');
  const successSection = document.querySelector('[data-payment-success]');
  const errorSection = document.querySelector('[data-payment-error]');
  const message = document.querySelector('[data-payment-message]');
  const params = new URLSearchParams(window.location.search);
  const thanksName = document.querySelector('[data-payment-thanks-name]');
  const confirmButton = document.querySelector('[data-payment-confirm]');

  function isMobileBrowser() {
    const ua = navigator.userAgent || '';
    const touchMac = navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
    let mobile = touchMac || /Android|iPhone|iPad|iPod|Mobile|IEMobile/i.test(ua);
    if (navigator.userAgentData && navigator.userAgentData.mobile) mobile = true;
    return mobile;
  }

  function homeUrl() {
    if (/\/m\//.test(window.location.pathname)) return './index.html';
    if (isMobileBrowser()) return './m/index.html';
    return './index.html';
  }

  function applyHomeLinks() {
    const href = homeUrl();
    document.querySelectorAll('[data-home-link]').forEach((link) => {
      link.setAttribute('href', href);
    });
  }

  function showError(text) {
    if (pending) pending.hidden = true;
    if (successSection) successSection.hidden = true;
    if (errorSection) errorSection.hidden = false;
    if (message) message.textContent = text;
  }

  function readCustomerName() {
    try {
      const draft = JSON.parse(sessionStorage.getItem('yeosuMyeongga.orderSteps.v1') || 'null');
      const draftName = String(draft?.customerName || '').trim();
      if (draftName) return draftName;
    } catch (error) {
      console.warn('주문자 이름을 읽지 못했습니다.', error);
    }
    try {
      const tossDraft = JSON.parse(sessionStorage.getItem('yeosuMyeongga.tossDraft.v1') || 'null');
      return String(tossDraft?.name || '').trim();
    } catch (error) {
      console.warn('결제 요청 이름을 읽지 못했습니다.', error);
      return '';
    }
  }

  function thanksMessage(name) {
    return name ? `감사합니다, ${name} 고객님.` : '감사합니다.';
  }

  function lineTextWidth(span) {
    const range = document.createRange();
    range.selectNodeContents(span);
    return range.getBoundingClientRect().width;
  }

  function fitThanksHeading() {
    const heading = successSection?.querySelector('h1');
    if (!heading || successSection.hidden) return;
    heading.style.removeProperty('font-size');
    const available = heading.clientWidth;
    if (available <= 0) {
      window.requestAnimationFrame(fitThanksHeading);
      return;
    }
    const maxSize = parseFloat(window.getComputedStyle(heading).fontSize);
    if (!Number.isFinite(maxSize) || maxSize <= 0) return;
    const widest = Math.max(
      0,
      ...[...heading.querySelectorAll('span')].map((span) => lineTextWidth(span))
    );
    if (widest <= available + 0.5) return;
    const minSize = 12;
    const fitted = Math.max(minSize, Math.floor((maxSize * available) / widest * 10) / 10);
    heading.style.fontSize = `${fitted}px`;
  }

  function goHome() {
    window.location.replace(homeUrl());
  }

  function showSuccess() {
    if (pending) pending.hidden = true;
    if (errorSection) errorSection.hidden = true;
    if (thanksName) thanksName.textContent = thanksMessage(readCustomerName());
    if (successSection) successSection.hidden = false;
    fitThanksHeading();
    window.requestAnimationFrame(fitThanksHeading);
    window.setTimeout(goHome, 6000);
  }

  function readableError(error) {
    const text = String(error?.message || '').trim();
    if (!text || text === 'internal' || text.startsWith('FirebaseError')) {
      return '결제 확인에 실패했습니다. 이 화면을 새로고침하면 다시 확인합니다.';
    }
    return text;
  }

  function finishLocalCheckout() {
    try {
      if (sessionStorage.getItem('yeosuMyeongga.clearCartOnPaid.v1') === '1') {
        localStorage.setItem('yeosuMyeongga.cart.v1', '[]');
      }
      sessionStorage.removeItem('yeosuMyeongga.directPurchase.v1');
      sessionStorage.removeItem('yeosuMyeongga.clearCartOnPaid.v1');
      sessionStorage.removeItem('yeosuMyeongga.tossDraft.v1');
      sessionStorage.removeItem('yeosuMyeongga.clientOrderKey.v1');
    } catch (error) {
      console.warn('결제 후 장바구니를 비우지 못했습니다.', error);
    }
  }

  applyHomeLinks();
  confirmButton?.addEventListener('click', goHome);
  window.addEventListener('resize', fitThanksHeading);

  if (mode === 'fail') {
    showError(params.get('message') || '결제가 취소되었거나 완료되지 않았습니다.');
    return;
  }

  if (params.get('paid') === '1') {
    showSuccess();
    finishLocalCheckout();
    return;
  }

  try {
    const paymentKey = params.get('paymentKey');
    const orderId = params.get('orderId');
    const amount = Number(params.get('amount'));
    if (!paymentKey || !orderId || !Number.isSafeInteger(amount)) {
      throw new Error('결제 응답이 올바르지 않습니다.');
    }
    if (!window.YEOSU_PAYMENT_SERVICE?.confirmTossPayment) {
      throw new Error('결제 확인 기능을 불러오지 못했습니다.');
    }
    await window.YEOSU_PAYMENT_SERVICE.confirmTossPayment({ paymentKey, orderId, amount });
    showSuccess();
    finishLocalCheckout();
  } catch (error) {
    console.warn('토스페이먼츠 승인 확인에 실패했습니다.', error);
    showError(readableError(error));
  }
})();
