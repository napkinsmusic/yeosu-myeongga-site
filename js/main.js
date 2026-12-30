function showSiteMessage(message, type = 'info') {
  let region = document.querySelector('[data-site-messages]');
  if (!region) {
    region = document.createElement('div');
    region.className = 'site-messages';
    region.dataset.siteMessages = '';
    region.setAttribute('aria-live', 'polite');
    document.body.append(region);
  }

  const toast = document.createElement('div');
  toast.className = `site-toast is-${type}`;
  toast.textContent = message;
  region.append(toast);
  window.setTimeout(() => toast.remove(), 4200);
}

function showCartAdded(trigger) {
  let modal = document.querySelector('[data-cart-added-modal]');
  if (!modal) {
    modal = document.createElement('div');
    modal.className = 'payment-soon-modal cart-added-modal';
    modal.setAttribute('aria-hidden', 'true');
    modal.setAttribute('data-cart-added-modal', '');
    modal.inert = true;
    modal.innerHTML = `
      <div class="payment-soon-dialog cart-added-dialog" role="dialog" aria-modal="true" aria-labelledby="cart-added-title">
        <h2 id="cart-added-title">장바구니에 담았습니다.</h2>
        <div class="cart-added-actions">
          <a class="purchase-button secondary order-step-next" href="./index.html#all-products" data-cart-added-products>상품 보기</a>
          <a class="purchase-button primary order-step-next" href="./cart.html" data-cart-added-cart>장바구니 보기</a>
        </div>
      </div>
    `;
    document.body.append(modal);

    const close = () => {
      if (!modal.classList.contains('is-open')) return;
      modal.classList.remove('is-open');
      modal.setAttribute('aria-hidden', 'true');
      modal.inert = true;
      modal.returnFocus?.focus?.({ preventScroll: true });
    };
    modal.querySelector('[data-cart-added-products]').addEventListener('click', (event) => {
      const products = document.getElementById('all-products');
      if (!products) return;
      event.preventDefault();
      close();
      const setWindow = document.querySelector('[data-set-window]');
      if (setWindow && !setWindow.hidden) {
        setWindow.hidden = true;
        document.body.classList.remove('no-scroll');
      }
      products.scrollIntoView({ block: 'start' });
    });
    modal.addEventListener('click', (event) => {
      if (event.target === modal) close();
    });
    window.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape' || !modal.classList.contains('is-open')) return;
      event.stopImmediatePropagation();
      close();
    }, true);
  }

  modal.returnFocus = trigger || document.activeElement;
  modal.inert = false;
  modal.classList.add('is-open');
  modal.setAttribute('aria-hidden', 'false');
  modal.querySelector('[data-cart-added-cart]').focus({ preventScroll: true });
}

window.YEOSU_UI = Object.freeze({ showMessage: showSiteMessage, showCartAdded });

function createProductCard(product) {
  const article = document.createElement('article');
  article.className = `product-card${product.isDraft ? ' is-draft' : ''}`;

  const content = document.createElement('a');
  content.href = `./product.html?id=${encodeURIComponent(product.id)}`;
  content.dataset.productId = product.id;

  const placeholder = document.createElement('div');
  placeholder.className = 'product-image-placeholder';
  placeholder.setAttribute('aria-label', `${product.name} 상품 이미지 준비 중`);
  placeholder.textContent = '상품 이미지 준비 중';

  if (product.thumbnail) {
    const image = document.createElement('img');
    image.alt = product.name;
    image.fetchPriority = 'low';
    image.decoding = 'async';
    const showPlaceholder = () => {
      if (image.isConnected) image.replaceWith(placeholder);
    };
    image.addEventListener('error', showPlaceholder);
    content.append(image);
    image.src = product.thumbnail;
    if (image.complete && image.naturalWidth === 0) showPlaceholder();
  } else {
    content.append(placeholder);
  }

  const info = document.createElement('div');
  info.className = 'product-info';

  const name = document.createElement('h3');
  const label = document.createElement('span');
  label.className = 'product-name-text';
  label.textContent = product.name;
  if (product.nameNote) {
    const note = document.createElement('span');
    note.className = 'product-name-note';
    note.textContent = product.nameNote;
    label.append(note);
  }
  name.append(label);
  if (product.isFeatured) {
    const badge = document.createElement('span');
    badge.className = 'popular-badge';
    badge.textContent = '인기';
    name.append(badge);
  }

  info.append(name);
  if (window.YEOSU_ASSET_ROOT) {
    const shipping = document.createElement('p');
    shipping.className = 'product-direct-ship';
    shipping.textContent = '여수 직배송';
    info.append(shipping);
  }

  content.append(info);
  article.append(content);

  return article;
}

async function renderProducts() {
  const featuredContainer = document.querySelector('[data-featured-products]');
  if (!featuredContainer) return;

  const store = window.YEOSU_STORE;
  const products = store?.catalogMode === 'draft'
    ? store.products
    : window.YEOSU_PRODUCT_SERVICE
      ? await window.YEOSU_PRODUCT_SERVICE.listProducts()
      : store?.products ?? [];
  const visibleProducts = products.filter((product) => product.isVisible && !product.isDeleted && product.id !== 'seollal-hyodo-hansang');
  const featuredProducts = visibleProducts
    .filter((product) => product.isFeatured)
    .sort((a, b) => (a.featuredOrder ?? 999) - (b.featuredOrder ?? 999));
  const featuredIds = new Set(featuredProducts.map((product) => product.id));
  const catalogProducts = visibleProducts.filter((product) => !featuredIds.has(product.id));

  featuredContainer.replaceChildren();
  [...featuredProducts, ...catalogProducts].forEach((product) => {
    featuredContainer.append(createProductCard(product));
  });
}

function animateScrollLeft(element, to, duration) {
  return new Promise((resolve) => {
    const from = element.scrollLeft;
    const change = to - from;
    if (Math.abs(change) < 1) {
      resolve();
      return;
    }

    const start = performance.now();
    const ease = (time) => (time < 0.5 ? 2 * time * time : 1 - ((-2 * time + 2) ** 2) / 2);
    const step = (now) => {
      const progress = Math.min(1, (now - start) / duration);
      element.scrollLeft = from + change * ease(progress);
      if (progress < 1) window.requestAnimationFrame(step);
      else resolve();
    };
    window.requestAnimationFrame(step);
  });
}

function initCarouselPeekHints() {
  const tracks = [...document.querySelectorAll('[data-peek-hint]')];
  if (!tracks.length) return;

  const triggerPeek = (row) => {
    const track = row.querySelector('[data-peek-hint]');
    if (!track || track.dataset.peekPlayed === 'true') return;
    playCarouselPeek(track);
  };

  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        triggerPeek(entry.target);
      });
    },
    { threshold: 0, rootMargin: '-46% 0px -46% 0px' },
  );

  tracks.forEach((track) => {
    const row = track.closest('.category-product-row') ?? track;
    observer.observe(row);
    row.addEventListener(
      'pointerenter',
      () => {
        triggerPeek(row);
      },
      { passive: true },
    );
  });
}

async function playCarouselPeek(track) {
  if (!track || track.dataset.peekPlayed === 'true' || track.scrollLeft > 8) return;
  if (track.clientWidth < 10) {
    window.setTimeout(() => playCarouselPeek(track), 200);
    return;
  }

  track.dataset.peekPlayed = 'true';

  const card = track.querySelector('.product-card');
  const peek = card
    ? card.getBoundingClientRect().width * 0.72
    : Math.max(track.clientWidth * 0.18, 120);

  track.style.scrollSnapType = 'none';
  await animateScrollLeft(track, peek, 700);
  await new Promise((resolve) => window.setTimeout(resolve, 480));
  await animateScrollLeft(track, 0, 700);
  track.style.scrollSnapType = '';
}

renderProducts();

function initHeroLogoFade() {
  const logo = document.querySelector('.centered-header .brand-logo');
  const hero = document.querySelector('.hero');
  const img = logo?.querySelector('img');
  if (!logo || !hero || !img) return;

  let running = false;

  const targetOpacity = () => {
    const rect = hero.getBoundingClientRect();
    if (rect.height <= 0) return 1;
    const traveled = Math.max(0, -rect.top);
    return Math.max(0, Math.min(1, 1 - traveled / rect.height));
  };

  const apply = (opacity) => {
    img.style.opacity = opacity.toFixed(4);
    logo.style.pointerEvents = opacity < 0.08 ? 'none' : '';
    logo.toggleAttribute('aria-hidden', opacity < 0.08);
  };

  const tick = () => {
    running = false;
    apply(targetOpacity());
  };

  const start = () => {
    if (running) return;
    running = true;
    requestAnimationFrame(tick);
  };

  apply(targetOpacity());
  window.addEventListener('scroll', start, { passive: true });
  window.addEventListener('resize', start);
}

initHeroLogoFade();

function initHeroVideoLoad() {
  const video = document.querySelector('.hero-video');
  const bar = document.querySelector('[data-hero-load]');
  if (!video || !bar) return;

  const hero = video.closest('.hero');
  const fill = bar.querySelector('.hero-load-fill');
  const fillMs = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 400 : 1600;
  const startedAt = performance.now();
  let done = false;
  let raf = 0;

  video.muted = true;
  video.defaultMuted = true;
  video.playsInline = true;
  video.setAttribute('playsinline', '');
  video.setAttribute('webkit-playsinline', '');
  video.loop = true;
  video.preload = 'auto';

  const playVideo = () => {
    video.muted = true;
    const play = video.play();
    if (play && typeof play.catch === 'function') play.catch(() => {});
  };

  playVideo();

  const setFill = (ratio) => {
    const value = Math.max(0, Math.min(1, ratio));
    if (fill) fill.style.transform = `scaleX(${value})`;
    bar.setAttribute('aria-valuenow', String(Math.round(value * 100)));
  };

  const finish = () => {
    if (done) return;
    done = true;
    cancelAnimationFrame(raf);
    setFill(1);
    bar.classList.add('is-done');
    hero?.classList.add('is-playing');
    playVideo();
    const remove = () => {
      if (bar.isConnected) bar.remove();
    };
    bar.addEventListener('transitionend', remove, { once: true });
    window.setTimeout(remove, 450);
  };

  const tick = (now) => {
    if (done) return;
    const timeRatio = Math.min(1, (now - startedAt) / fillMs);
    setFill(timeRatio);
    if (timeRatio >= 1) {
      finish();
      return;
    }
    raf = requestAnimationFrame(tick);
  };

  video.addEventListener('error', finish, { once: true });
  window.addEventListener('pointerdown', playVideo, { once: true, passive: true });
  raf = requestAnimationFrame(tick);
}

initHeroVideoLoad();

function initHeroCopyTyping() {
  const root = document.documentElement;
  const heading = document.querySelector('.hero-copy h1');
  if (!heading) {
    root.classList.remove('hero-typing-pending');
    return;
  }

  const originalHtml = heading.innerHTML;
  const lines = originalHtml
    .split(/<br\s*\/?>/i)
    .map((line) => {
      const holder = document.createElement('span');
      holder.innerHTML = line;
      return holder.textContent.replace(/\s+/g, ' ').trim();
    })
    .filter(Boolean);

  heading.textContent = '';
  const parts = lines.map((line, index) => {
    if (index) heading.append(document.createElement('br'));
    const shown = document.createElement('span');
    const rest = document.createElement('span');
    rest.className = 'hero-copy-rest';
    rest.textContent = line;
    heading.append(shown, rest);
    return { chars: Array.from(line), shown, rest };
  });
  root.classList.remove('hero-typing-pending');

  const hero = heading.closest('.hero');
  let lineIndex = 0;
  let charIndex = 0;

  const step = () => {
    const part = parts[lineIndex];
    if (!part) return;
    charIndex += 1;
    part.shown.textContent = part.chars.slice(0, charIndex).join('');
    part.rest.textContent = part.chars.slice(charIndex).join('');
    if (charIndex >= part.chars.length) {
      part.rest.remove();
      lineIndex += 1;
      charIndex = 0;
      if (lineIndex < parts.length) window.setTimeout(step, 320);
      else heading.innerHTML = originalHtml;
      return;
    }
    window.setTimeout(step, part.chars[charIndex - 1] === ',' ? 220 : 70);
  };

  const begin = () => window.setTimeout(step, 400);
  if (!hero || hero.classList.contains('is-playing') || !hero.querySelector('[data-hero-load]')) {
    begin();
    return;
  }
  const observer = new MutationObserver(() => {
    if (!hero.classList.contains('is-playing')) return;
    observer.disconnect();
    begin();
  });
  observer.observe(hero, { attributes: true, attributeFilter: ['class'] });
}

initHeroCopyTyping();

const thanksImage = document.querySelector('.thanks-banner img');
if (thanksImage) {
  const hideMissingThanksImage = () => {
    if (thanksImage.naturalWidth === 0) thanksImage.remove();
  };
  if (thanksImage.complete) hideMissingThanksImage();
  else thanksImage.addEventListener('error', hideMissingThanksImage, { once: true });
}

const thanksBanner = document.querySelector('.thanks-banner');
if (thanksBanner) {
  thanksBanner.classList.add('is-motion-ready');

  const threshold = Math.min(
    0.82,
    (window.innerHeight / thanksBanner.offsetHeight) * 0.82,
  );
  const resetThreshold = Math.max(0, threshold - 0.14);

  const observer = new IntersectionObserver(
    ([entry]) => {
      if (entry.intersectionRatio >= threshold) {
        thanksBanner.classList.add('is-copy-visible');
      } else if (entry.intersectionRatio <= resetThreshold) {
        thanksBanner.classList.remove('is-copy-visible');
      }
    },
    { threshold: [resetThreshold, threshold] },
  );

  observer.observe(thanksBanner);
}

function initPcCartFabClearOfHero() {
  if (!document.body.classList.contains('pc-site')) return;
  const hero = document.querySelector('.hero');
  const fab = document.querySelector('.cart-fab');
  if (!hero || !fab) return;

  let running = false;

  const sync = () => {
    running = false;
    const heroRect = hero.getBoundingClientRect();
    const fabRect = fab.getBoundingClientRect();
    const clear = heroRect.bottom <= fabRect.top + 0.5;
    fab.classList.toggle('is-clear-of-hero', clear);
    fab.toggleAttribute('aria-hidden', !clear);
    if (clear) fab.removeAttribute('tabindex');
    else fab.setAttribute('tabindex', '-1');
  };

  const start = () => {
    if (running) return;
    running = true;
    requestAnimationFrame(sync);
  };

  sync();
  window.addEventListener('scroll', start, { passive: true });
  window.addEventListener('resize', start);
}

initPcCartFabClearOfHero();

function initSetTiles() {
  document.querySelectorAll('.set-tile img').forEach((image) => {
    const tile = image.closest('.set-tile');
    const markEmpty = () => tile?.classList.add('is-empty');
    image.addEventListener('error', markEmpty);
    if (image.complete && image.naturalWidth === 0) markEmpty();
  });
}

initSetTiles();

function initSetWindow() {
  const openButtons = document.querySelectorAll('[data-set-open]');
  if (!openButtons.length) return;

  const closeSoon = () => {
    const modal = document.querySelector('[data-set-soon-modal]');
    if (!modal?.classList.contains('is-open')) return;
    modal.classList.remove('is-open');
    modal.setAttribute('aria-hidden', 'true');
    modal.inert = true;
    modal.returnFocus?.focus?.({ preventScroll: true });
  };

  const openSoon = (trigger) => {
    let modal = document.querySelector('[data-set-soon-modal]');
    if (!modal) {
      modal = document.createElement('div');
      modal.className = 'payment-soon-modal';
      modal.setAttribute('data-set-soon-modal', '');
      modal.setAttribute('aria-hidden', 'true');
      modal.inert = true;
      modal.innerHTML = `
        <div class="payment-soon-dialog" role="dialog" aria-modal="true" aria-labelledby="set-soon-title">
          <button class="sms-modal-close" type="button" aria-label="닫기" data-set-soon-close>×</button>
          <h2 id="set-soon-title">상품 정보를 준비 중입니다.</h2>
          <button class="payment-soon-dismiss" type="button" data-set-soon-close>닫기</button>
        </div>
      `;
      document.body.append(modal);
      modal.querySelectorAll('[data-set-soon-close]').forEach((button) => {
        button.addEventListener('click', closeSoon);
      });
      modal.addEventListener('click', (event) => {
        if (event.target === modal) closeSoon();
      });
      window.addEventListener('keydown', (event) => {
        if (event.key !== 'Escape' || !modal.classList.contains('is-open')) return;
        event.stopImmediatePropagation();
        closeSoon();
      }, true);
    }

    modal.returnFocus = trigger || document.activeElement;
    modal.inert = false;
    modal.classList.add('is-open');
    modal.setAttribute('aria-hidden', 'false');
    modal.querySelector('[data-set-soon-close]')?.focus({ preventScroll: true });
  };

  openButtons.forEach((button) => {
    button.addEventListener('click', (event) => openSoon(event.currentTarget));
  });
}

initSetWindow();

if (window.location.hash === '#all-products') {
  const products = document.getElementById('all-products');
  if (products) {
    let moved = false;
    const stop = () => { moved = true; };
    ['wheel', 'touchstart', 'keydown'].forEach((type) => window.addEventListener(type, stop, { once: true, passive: true }));
    const align = () => {
      if (!moved) products.scrollIntoView({ block: 'start', behavior: 'instant' });
    };
    window.requestAnimationFrame(align);
    window.addEventListener('load', align, { once: true });
  }
}

window.addEventListener('offline', () => {
  showSiteMessage('네트워크 연결이 끊어졌습니다. 연결 상태를 확인해 주세요.', 'error');
});

window.addEventListener('online', () => {
  showSiteMessage('네트워크 연결이 복구되었습니다.', 'success');
});
