(function initializePageBack() {
  const button = document.querySelector('[data-page-back]');
  if (!button) return;

  function homeUrl() {
    const ua = navigator.userAgent || '';
    const touchMac = navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
    const mobile = /\/m\//.test(location.pathname)
      || touchMac
      || /Android|iPhone|iPad|iPod|Mobile|IEMobile/i.test(ua)
      || Boolean(navigator.userAgentData && navigator.userAgentData.mobile);
    return mobile ? '/m/index.html' : '/index.html';
  }

  button.addEventListener('click', () => {
    try {
      if (document.referrer && window.history.length > 1
        && new URL(document.referrer).origin === window.location.origin) {
        window.history.back();
        return;
      }
    } catch (error) {
      // Fall back to the home page.
    }
    window.location.href = homeUrl();
  });
})();
