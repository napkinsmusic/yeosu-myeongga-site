(function initializePaymentPublicConfig(global) {
  global.YEOSU_PAYMENT_PUBLIC = Object.freeze({
    // Worker를 배포한 뒤 https://yeosu-toss-confirm.<계정>.workers.dev 주소를 넣습니다.
    // 비어 있으면 카드 결제는 열리지 않고 계좌이체만 사용할 수 있습니다.
    workerUrl: 'https://yeosu-toss-confirm.napkinsmusic0324.workers.dev',
  });
})(window);
