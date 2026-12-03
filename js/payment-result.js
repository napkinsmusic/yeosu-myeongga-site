(async function initializePaymentResult() {
  const mode = document.body.dataset.paymentResult;
  const pending = document.querySelector('[data-payment-pending]');
  const errorSection = document.querySelector('[data-payment-error]');
  const message = document.querySelector('[data-payment-message]');
  const params = new URLSearchParams(window.location.search);

  function showError(text) {
    if (pending) pending.hidden = true;
    if (errorSection) errorSection.hidden = false;
    if (message) message.textContent = text;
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

  if (mode === 'fail') {
    showError(params.get('message') || '결제가 취소되었거나 완료되지 않았습니다.');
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
    finishLocalCheckout();
    window.location.replace(`./order-complete.html?orderId=${encodeURIComponent(orderId)}`);
  } catch (error) {
    console.warn('토스페이먼츠 승인 확인에 실패했습니다.', error);
    showError(readableError(error));
  }
})();
