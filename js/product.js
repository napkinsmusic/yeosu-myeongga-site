(async function initializeProductPage() {
  const store = window.YEOSU_STORE ?? { products: [], categories: [] };
  const productId = new URLSearchParams(window.location.search).get('id');
  const product = store.catalogMode === 'draft'
    ? store.products.find(
        (item) => item.id === productId && item.isVisible && !item.isDeleted,
      )
    : window.YEOSU_PRODUCT_SERVICE
      ? await window.YEOSU_PRODUCT_SERVICE.getProduct(productId)
      : store.products.find(
          (item) => item.id === productId && item.isVisible && !item.isDeleted,
        );

  const errorSection = document.querySelector('[data-product-error]');
  const content = document.querySelector('[data-product-content]');

  if (!product) {
    errorSection.hidden = false;
    return;
  }

  const formatWon = (value) => `${new Intl.NumberFormat('ko-KR').format(value)}원`;
  const isPollackRoe = product.id === 'pollack-roe';
  const temporaryPrice = isPollackRoe ? 10000 : null;
  const productOptions = Array.isArray(product.options) ? product.options : [];
  const hasOptions = productOptions.length > 0;
  const defaultOption = productOptions
    .filter((option) => Number.isFinite(option.price))
    .reduce((lowest, option) => (
      !lowest || option.price < lowest.price ? option : lowest
    ), null);
  const shopConfig = window.SHOP_CONFIG ?? {};
  const hasManagedStock = Number.isInteger(product.stock);
  const isSoldOut = product.isSoldOut || (hasManagedStock && product.stock <= 0);
  const isDraft = product.isDraft === true || product.price === null;
  let selectedOption = null;
  let quantity = 1;

  function getUnitPrice() {
    if (selectedOption) return Number.isFinite(selectedOption.price) ? selectedOption.price : null;
    if (temporaryPrice !== null) return temporaryPrice;
    return product.salePrice ?? product.price;
  }

  function isSetProduct() {
    return String(product.id).startsWith('seollal-');
  }

  function productAssetPath(fileName) {
    const root = window.YEOSU_ASSET_ROOT || './';
    return `${root}assets/images/products/${fileName}`;
  }

  function optionText(option) {
    return Number.isFinite(option?.price) ? `${option.label} — ${formatWon(option.price)}` : option?.label || '';
  }

  const setItems = Array.isArray(product.setItems) ? product.setItems : [];
  const setComposition = document.querySelector('[data-set-composition]');
  const setLead = document.querySelector('[data-set-lead]');
  const setItemBody = document.querySelector('[data-set-items]');

  function renderSetComposition(extraItems = []) {
    if (!setComposition || !setItemBody || !setItems.length) {
      if (setComposition) setComposition.hidden = true;
      return;
    }
    setComposition.hidden = false;
    if (setLead) setLead.textContent = product.setLead || product.shortDescription || '';
    setItemBody.replaceChildren(
      ...[...setItems, ...extraItems].map((item) => {
        const row = document.createElement('tr');
        const name = document.createElement('td');
        const spec = document.createElement('td');
        if (item.image) {
          const image = document.createElement('img');
          image.src = productAssetPath(item.image);
          image.alt = '';
          name.append(image);
        }
        name.append(item.name);
        spec.textContent = item.spec;
        row.append(name, spec);
        return row;
      }),
    );
  }

  function getShippingFee(productAmount) {
    const freeFrom = Number(shopConfig.shippingFreeFrom) || 70000;
    const configuredFee = Number(shopConfig.shippingFee);
    const shippingFee = Number.isFinite(configuredFee) ? configuredFee : 4000;
    return product.id === 'payment-test-700' || productAmount >= freeFrom ? 0 : shippingFee;
  }

  document.body.classList.toggle('has-draft-product', isDraft);
  const siteUrl = 'https://yeosu-shop.com';
  const productLabel = product.nameNote ? `${product.name} ${product.nameNote}` : product.name;
  const productUrl = `${siteUrl}/product.html?id=${encodeURIComponent(product.id)}`;
  const pricedOptions = productOptions.filter((option) => Number.isFinite(option.price));
  const optionSummary = pricedOptions.map((option) => `${option.label} ${formatWon(option.price)}`).join(', ');
  const pageTitle = `${productLabel} | (주)여수명가 공식 홈페이지`;
  const pageDescription = product.shortDescription
    || `(주)여수명가 공식 홈페이지의 ${productLabel}. ${optionSummary || formatWon(product.salePrice ?? product.price ?? 0)}`;
  const imageUrl = product.thumbnail
    ? new URL(String(product.thumbnail).replace(/^(\.\.?\/)+/, ''), `${siteUrl}/`).href
    : `${siteUrl}/assets/images/seo/og-image.jpg`;
  const setMeta = (selector, value) => {
    const meta = document.querySelector(selector);
    if (meta) meta.setAttribute('content', value);
  };
  document.title = pageTitle;
  setMeta('meta[name="description"]', pageDescription);
  setMeta('meta[property="og:title"]', pageTitle);
  setMeta('meta[property="og:description"]', pageDescription);
  setMeta('meta[property="og:image"]', imageUrl);

  if (product.id !== 'payment-test-700') {
    const seller = { '@type': 'Organization', '@id': `${siteUrl}/#operator`, name: '(주)전남산업콘텐츠연구원' };
    const availability = isSoldOut ? 'https://schema.org/OutOfStock' : 'https://schema.org/InStock';
    const offerList = pricedOptions.length
      ? pricedOptions.map((option) => ({ name: option.label, price: option.price }))
      : [{ name: productLabel, price: product.salePrice ?? product.price }].filter((offer) => Number.isFinite(offer.price));
    const makerRow = (product.productInfoSheet?.rows || []).find((row) => /제조/.test(row[0]));
    const schema = {
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'Product',
          '@id': `${productUrl}#product`,
          name: productLabel,
          description: pageDescription,
          image: imageUrl,
          url: productUrl,
          sku: product.productCode || product.id,
          brand: { '@type': 'Brand', '@id': `${siteUrl}/#brand`, name: '여수명가', alternateName: '(주)여수명가' },
          ...(makerRow && String(makerRow[1]).includes('여수명가')
            ? { manufacturer: { '@type': 'Organization', '@id': `${siteUrl}/#organization`, name: '(주)여수명가' } }
            : {}),
          offers: offerList.map((offer) => ({
            '@type': 'Offer',
            name: offer.name,
            price: offer.price,
            priceCurrency: 'KRW',
            availability,
            url: productUrl,
            seller,
          })),
        },
        {
          '@type': 'BreadcrumbList',
          itemListElement: [
            { '@type': 'ListItem', position: 1, name: '(주)여수명가 공식 홈페이지', item: `${siteUrl}/` },
            { '@type': 'ListItem', position: 2, name: productLabel, item: productUrl },
          ],
        },
      ],
    };
    const schemaScript = document.createElement('script');
    schemaScript.type = 'application/ld+json';
    schemaScript.textContent = JSON.stringify(schema);
    document.head.append(schemaScript);
  }
  content.hidden = false;

  const productInfoToggle = document.querySelector('[data-product-info-toggle]');
  const productInfoPanel = document.querySelector('[data-product-info-panel]');
  const productInfoLabel = document.querySelector('[data-product-info-label]');
  productInfoToggle.addEventListener('click', () => {
    const open = productInfoToggle.getAttribute('aria-expanded') !== 'true';
    productInfoToggle.setAttribute('aria-expanded', String(open));
    productInfoPanel.hidden = !open;
    productInfoLabel.textContent = open ? '상품정보 접기' : '상품정보 더보기';
  });

  const setText = (selector, value, fallback = '정보 등록 예정') => {
    const element = document.querySelector(selector);
    if (element) element.textContent = value || fallback;
  };

  const categoryElement = document.querySelector('[data-product-category]');
  if (categoryElement) categoryElement.hidden = true;
  const productName = document.querySelector('[data-product-name]');
  if (productName) {
    const label = document.createElement('span');
    label.className = 'product-name-text';
    label.textContent = product.name;
    if (product.nameNote) {
      const note = document.createElement('span');
      note.className = 'product-name-note';
      note.textContent = product.nameNote;
      label.append(note);
    }
    productName.replaceChildren(label);
    if (product.isFeatured) {
      const badge = document.createElement('span');
      badge.className = 'popular-badge';
      badge.textContent = '인기';
      productName.append(badge);
    }
  }
  const shortDescription = document.querySelector('[data-product-short-description]');
  if (shortDescription) {
    if (setItems.length) {
      shortDescription.hidden = true;
    } else if (product.shortDescription) {
      shortDescription.textContent = product.shortDescription;
    } else {
      shortDescription.hidden = true;
    }
  }
  const shippingNotice = product.id === 'payment-test-700'
    ? '무료배송'
    : (shopConfig.shippingNotice || '4,000원 (7만원 이상 무료 · 제주 +2,000원)');
  setText(
    '[data-product-shipping]',
    shippingNotice,
    shippingNotice,
  );
  setText('[data-product-manufacturer]', product.manufacturer);

  const priceContainer = document.querySelector('[data-product-price]');
  const optionField = document.querySelector('[data-product-options]');
  const optionSelect = document.querySelector('[data-product-option]');

  function appendOptionPrice(option) {
    const salePrice = document.createElement('strong');
    salePrice.textContent = formatWon(option.price);
    const optionLabel = document.createElement('span');
    optionLabel.className = 'product-price-option';
    optionLabel.textContent = option.label;
    priceContainer.append(salePrice, optionLabel);
  }

  function renderPrice() {
    priceContainer.replaceChildren();
    if (selectedOption) {
      if (Number.isFinite(selectedOption.price)) appendOptionPrice(selectedOption);
      else {
        const pendingPrice = document.createElement('strong');
        pendingPrice.textContent = '가격 준비 중';
        priceContainer.append(pendingPrice);
      }
      return;
    }
    if (defaultOption) {
      appendOptionPrice(defaultOption);
      return;
    }
    if (temporaryPrice !== null) {
      const salePrice = document.createElement('strong');
      salePrice.textContent = formatWon(temporaryPrice);
      priceContainer.append(salePrice);
      return;
    }
    if (isDraft) {
      const draftPrice = document.createElement('strong');
      draftPrice.textContent = '가격 준비 중';
      priceContainer.append(draftPrice);
      return;
    }
    if (product.salePrice !== null && product.originalPrice > product.salePrice) {
      const originalPrice = document.createElement('del');
      originalPrice.textContent = formatWon(product.originalPrice);
      priceContainer.append(originalPrice);
    }
    const salePrice = document.createElement('strong');
    salePrice.textContent = formatWon(getUnitPrice());
    priceContainer.append(salePrice);
  }

  function readSelectedOption() {
    if (!hasOptions) return null;
    selectedOption = productOptions.find((option) => option.id === optionSelect.value) ?? null;
    return selectedOption;
  }

  let optionToggle = null;

  if (hasOptions) {
    optionField.hidden = false;
    const picker = document.createElement('div');
    picker.className = 'option-picker';
    optionToggle = document.createElement('button');
    optionToggle.type = 'button';
    optionToggle.id = 'product-option-toggle';
    optionToggle.className = 'option-toggle';
    optionToggle.textContent = '선택해 주세요';
    optionToggle.setAttribute('aria-haspopup', 'listbox');
    optionToggle.setAttribute('aria-expanded', 'false');
    document.querySelector('.option-field label')?.setAttribute('for', optionToggle.id);

    const menu = document.createElement('div');
    menu.className = 'option-menu';
    menu.hidden = true;
    menu.setAttribute('role', 'listbox');
    menu.setAttribute('aria-label', '필수 선택');

    const closeOptionMenu = () => {
      menu.hidden = true;
      optionToggle.setAttribute('aria-expanded', 'false');
    };

    const applyOptionChange = () => {
      readSelectedOption();
      optionToggle.textContent = selectedOption ? optionText(selectedOption) : '선택해 주세요';
      renderSetComposition(selectedOption?.item ? [selectedOption.item] : []);
      renderSetProductInfo(selectedOption?.item ? [selectedOption.item] : []);
      menu.querySelectorAll('[data-option-id]').forEach((choice) => {
        const selected = choice.dataset.optionId === selectedOption?.id;
        choice.classList.toggle('is-selected', selected);
        choice.setAttribute('aria-selected', selected ? 'true' : 'false');
      });
      if (selectedOption) {
        optionSelect.classList.remove('is-invalid');
        optionToggle.classList.remove('is-invalid');
      }
      renderPrice();
      updateQuantity(quantity);
    };

    productOptions.forEach((option) => {
      const item = document.createElement('option');
      item.value = option.id;
      item.textContent = optionText(option);
      optionSelect.append(item);

      const choice = document.createElement('button');
      choice.type = 'button';
      choice.className = 'option-choice';
      choice.dataset.optionId = option.id;
      choice.setAttribute('role', 'option');
      choice.setAttribute('aria-selected', 'false');
      choice.textContent = optionText(option);
      choice.addEventListener('click', () => {
        optionSelect.value = option.id;
        applyOptionChange();
        closeOptionMenu();
      });
      menu.append(choice);
    });

    optionToggle.addEventListener('click', () => {
      const willOpen = menu.hidden;
      menu.hidden = !willOpen;
      optionToggle.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
    });
    document.addEventListener('click', (event) => {
      if (!picker.contains(event.target)) closeOptionMenu();
    });
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') closeOptionMenu();
    });
    optionSelect.addEventListener('change', applyOptionChange);
    optionSelect.addEventListener('input', applyOptionChange);
    picker.append(optionToggle, menu);
    optionField.append(picker);
  }

  renderPrice();
  renderSetComposition();

  const detailImages = document.querySelector('[data-product-detail-images]');
  const detailImagesSection = detailImages?.closest('.detail-images');
  if (detailImagesSection) detailImagesSection.hidden = true;

  const post = document.querySelector('[data-product-post]');
  const track = document.querySelector('[data-product-post-track]');
  const dots = document.querySelector('[data-product-post-dots]');
  const prevButton = document.querySelector('[data-post-prev]');
  const nextButton = document.querySelector('[data-post-next]');
  const hintButton = document.querySelector('[data-post-hint]');
  let activeIndex = 0;

  const uniquePaths = (paths) => paths.filter((path, index, allPaths) => path && allPaths.indexOf(path) === index);

  const assetUrl = window.YEOSU_ASSET_URL || ((path) => path);

  async function findExistingVideo() {
    const candidates = uniquePaths([
      product.video,
      assetUrl(`./assets/video/products/${product.name}.mp4`),
      assetUrl(`./assets/video/products/${product.id}.mp4`),
    ]);

    for (const url of candidates) {
      try {
        const response = await fetch(encodeURI(url), { method: 'HEAD' });
        if (response.ok) return url;
      } catch {
        // 다음 후보 경로를 확인합니다.
      }
    }

    return '';
  }

  function isVideoPath(src) {
    return /\.(mp4|webm|ogg|mov)(\?.*)?$/i.test(String(src).split('#')[0]);
  }

  function mediaPath(item) {
    if (!item) return '';
    if (typeof item === 'string') return item;
    return item.src || item.image || item.video || '';
  }

  function imagePaths() {
    const listed = Array.isArray(product.media) && product.media.length
      ? product.media
      : isSetProduct()
        ? [
            ...(Array.isArray(product.images) ? product.images : []),
            ...(Array.isArray(product.cardNews) ? product.cardNews : []),
          ]
        : [
            product.thumbnail,
            ...(Array.isArray(product.images) ? product.images : []),
            ...(Array.isArray(product.cardNews) ? product.cardNews : []),
          ];
    return uniquePaths(listed.map(mediaPath));
  }

  function createSlide(item, index, total) {
    let slide;
    if (item.type === 'video') {
      slide = document.createElement('div');
      slide.className = 'product-post-slide is-video';
      const video = document.createElement('video');
      video.muted = true;
      video.defaultMuted = true;
      video.loop = true;
      video.autoplay = true;
      video.playsInline = true;
      video.preload = 'auto';
      video.setAttribute('aria-label', `${product.name} 영상`);
      video.src = encodeURI(item.src);
      slide.append(video);
    } else if (item.type === 'image') {
      slide = document.createElement('div');
      slide.className = 'product-post-slide is-image';
      const image = document.createElement('img');
      image.src = encodeURI(item.src);
      image.alt = product.name;
      slide.append(image);
    }

    slide.setAttribute('role', 'group');
    slide.setAttribute('aria-label', `${index + 1} / ${total}`);
    return slide;
  }

  function syncVideo() {
    track.querySelectorAll('video').forEach((video) => {
      const slide = video.closest('.product-post-slide');
      const index = [...track.children].indexOf(slide);
      if (index === activeIndex) video.play().catch(() => {});
      else video.pause();
    });
  }

  function updatePostControls() {
    const count = track.children.length;
    const multiple = count > 1;
    prevButton.hidden = !multiple;
    nextButton.hidden = !multiple;
    dots.hidden = !multiple;
    if (hintButton) hintButton.hidden = multiple && activeIndex >= count - 1;
    prevButton.disabled = activeIndex <= 0;
    nextButton.disabled = activeIndex >= count - 1;
    [...track.children].forEach((slide, index) => {
      slide.toggleAttribute('inert', index !== activeIndex);
    });
    [...dots.children].forEach((dot, index) => {
      const selected = index === activeIndex;
      dot.classList.toggle('is-active', selected);
      if (selected) dot.setAttribute('aria-current', 'true');
      else dot.removeAttribute('aria-current');
    });
    post.setAttribute('aria-label', `${product.name} 포스팅, ${activeIndex + 1} / ${count}`);
  }

  function goToSlide(index) {
    const count = track.children.length;
    const nextIndex = Math.min(Math.max(index, 0), count - 1);
    track.scrollTo({ left: nextIndex * track.clientWidth, behavior: 'smooth' });
  }

  async function renderProductPost() {
    const photoSlides = [];
    const videoSlides = [];
    const addSlide = (src) => {
      if (!src) return;
      const bucket = isVideoPath(src) ? videoSlides : photoSlides;
      if (photoSlides.some((slide) => slide.src === src) || videoSlides.some((slide) => slide.src === src)) return;
      bucket.push({ type: isVideoPath(src) ? 'video' : 'image', src });
    };

    imagePaths().forEach(addSlide);
    if (!isSetProduct()) addSlide(await findExistingVideo());

    const slides = [...photoSlides, ...videoSlides];

    track.replaceChildren();
    dots.replaceChildren();
    if (slides.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'product-post-slide product-post-empty';
      empty.textContent = isSetProduct() ? '이미지 없음' : '미디어 준비중';
      track.append(empty);
      updatePostControls();
      return;
    }

    slides.forEach((item, index) => {
      track.append(createSlide(item, index, slides.length));
      const dot = document.createElement('button');
      dot.type = 'button';
      dot.setAttribute('aria-label', `${index + 1}번째 장`);
      dot.addEventListener('click', () => goToSlide(index));
      dots.append(dot);
    });

    activeIndex = 0;
    updatePostControls();
    syncVideo();
  }

  track.addEventListener('scroll', () => {
    const width = track.clientWidth || 1;
    const index = Math.round(track.scrollLeft / width);
    if (index === activeIndex) return;
    activeIndex = index;
    updatePostControls();
    syncVideo();
  }, { passive: true });

  prevButton.addEventListener('click', () => goToSlide(activeIndex - 1));
  nextButton.addEventListener('click', () => goToSlide(activeIndex + 1));
  hintButton?.addEventListener('click', () => {
    if (track.children.length > 1) {
      goToSlide(activeIndex + 1);
      return;
    }
    const purchase = document.querySelector('.product-purchase');
    if (!purchase) return;
    const header = document.querySelector('.site-header');
    const offset = (header?.getBoundingClientRect().height || 0) + 8;
    const top = purchase.getBoundingClientRect().top + window.scrollY - offset;
    window.scrollTo({ top: Math.max(top, 0), behavior: 'smooth' });
  });
  post.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      goToSlide(activeIndex + 1);
    }
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      goToSlide(activeIndex - 1);
    }
  });
  window.addEventListener('resize', () => {
    track.scrollTo({ left: activeIndex * track.clientWidth, behavior: 'auto' });
  });

  renderProductPost();

  const quantityInput = document.querySelector('[data-quantity]');
  const totalElement = document.querySelector('[data-product-total]');
  const shippingStatus = document.querySelector('[data-product-shipping-status]');
  const shippingFeeElement = document.querySelector('[data-product-shipping-fee]');
  const minusButton = document.querySelector('[data-quantity-minus]');
  const plusButton = document.querySelector('[data-quantity-plus]');

  if (hasManagedStock && product.stock > 0) {
    quantityInput.max = String(product.stock);
  }

  function updateQuantity(nextQuantity) {
    const maximum = hasManagedStock && product.stock > 0 ? product.stock : Infinity;
    quantity = Math.min(Math.max(Number.parseInt(nextQuantity, 10) || 1, 1), maximum);
    quantityInput.value = String(quantity);
    const unitPrice = getUnitPrice();
    const pricePending = (hasOptions && !selectedOption) || !Number.isFinite(unitPrice);
    if (pricePending) {
      shippingStatus.hidden = true;
      totalElement.textContent = hasOptions && !selectedOption ? '선택해 주세요' : '가격 준비 중';
    } else {
      const productAmount = unitPrice * quantity;
      const shippingFee = getShippingFee(productAmount);
      shippingStatus.hidden = false;
      shippingFeeElement.textContent = shippingFee === 0 ? '무료배송' : formatWon(shippingFee);
      shippingFeeElement.classList.toggle('is-free', shippingFee === 0);
      totalElement.textContent = formatWon(productAmount + shippingFee);
    }
    minusButton.disabled = quantity <= 1 || isSoldOut;
    plusButton.disabled = quantity >= maximum || isSoldOut;
  }

  minusButton.addEventListener('click', () => updateQuantity(quantity - 1));
  plusButton.addEventListener('click', () => updateQuantity(quantity + 1));
  quantityInput.addEventListener('change', () => updateQuantity(quantityInput.value));
  updateQuantity(1);

  const purchaseButtons = [
    document.querySelector('[data-buy-now]'),
    document.querySelector('[data-mobile-buy]'),
    document.querySelector('[data-add-cart]'),
    document.querySelector('[data-mobile-cart]'),
  ].filter(Boolean);
  const actionMessage = document.querySelector('[data-action-message]');
  const stockMessage = document.querySelector('[data-stock-message]');
  const mobilePurchaseBar = document.querySelector('[data-mobile-purchase]');
  const kakaoFab = document.querySelector('.kakao-fab');
  const detailsSection = document.querySelector('.product-details');

  mobilePurchaseBar.hidden = false;
  mobilePurchaseBar.setAttribute('aria-hidden', 'true');
  if (kakaoFab) kakaoFab.setAttribute('aria-hidden', 'true');

  const setPurchaseBarVisible = (visible) => {
    mobilePurchaseBar.classList.toggle('is-visible', visible);
    mobilePurchaseBar.setAttribute('aria-hidden', visible ? 'false' : 'true');
    if (kakaoFab) kakaoFab.setAttribute('aria-hidden', visible ? 'false' : 'true');
  };

  if (detailsSection && 'IntersectionObserver' in window) {
    const updatePurchaseBar = ([entry]) => {
      const reachedDetails =
        entry.isIntersecting || entry.boundingClientRect.top < 0;
      setPurchaseBarVisible(reachedDetails);
    };
    const observer = new IntersectionObserver(updatePurchaseBar, { threshold: 0 });
    observer.observe(detailsSection);
  } else {
    setPurchaseBarVisible(true);
  }

  if (isSoldOut) {
    stockMessage.hidden = false;
    stockMessage.textContent = '현재 품절된 상품입니다.';
    purchaseButtons.forEach((button) => {
      if (button.tagName === 'A') {
        button.removeAttribute('href');
        button.setAttribute('aria-disabled', 'true');
        button.classList.add('is-disabled');
      } else {
        button.disabled = true;
      }
      button.textContent = '품절';
    });
    quantityInput.disabled = true;
  } else {
    const requireOption = () => {
      if (hasOptions) readSelectedOption();
      if (hasOptions && !selectedOption) {
        optionSelect.classList.add('is-invalid');
        optionToggle?.classList.add('is-invalid');
        (optionToggle || optionSelect).focus();
        const message = '옵션을 선택해 주세요.';
        actionMessage.textContent = message;
        window.YEOSU_UI?.showMessage(message, 'info');
        return false;
      }
      return true;
    };

    const currentItem = () => ({
      productId: product.id,
      optionId: selectedOption?.id || null,
      quantity,
    });

    const buyNow = (event) => {
      if (!requireOption()) return;
      if (!Number.isFinite(getUnitPrice())) {
        const message = '가격 준비 중인 상품입니다.';
        actionMessage.textContent = message;
        window.YEOSU_UI?.showMessage(message, 'info');
        return;
      }
      window.YEOSU_PURCHASE.setItem(currentItem());
      window.YEOSU_ORDER_FLOW.open({
        trigger: event.currentTarget,
        product,
        option: selectedOption,
        quantity,
      });
    };

    const addToCart = (event) => {
      if (!requireOption()) return;
      if (!Number.isFinite(getUnitPrice())) {
        const message = '가격 준비 중인 상품입니다.';
        actionMessage.textContent = message;
        window.YEOSU_UI?.showMessage(message, 'info');
        return;
      }
      window.YEOSU_CART.add(currentItem());
      actionMessage.textContent = '';
      window.YEOSU_UI?.showCartAdded(event?.currentTarget);
    };

    document.querySelector('[data-buy-now]')?.addEventListener('click', buyNow);
    document.querySelector('[data-mobile-buy]')?.addEventListener('click', buyNow);
    document.querySelector('[data-add-cart]')?.addEventListener('click', addToCart);
    document.querySelector('[data-mobile-cart]')?.addEventListener('click', addToCart);

    const paymentModal = document.querySelector('[data-payment-modal]');
    const closePaymentModal = () => {
      paymentModal.classList.remove('is-open');
      paymentModal.setAttribute('aria-hidden', 'true');
      if (!document.querySelector('[data-order-step-modal]')?.classList.contains('is-open')) {
        document.body.classList.remove('no-scroll');
      }
    };
    document.querySelectorAll('[data-payment-close]').forEach((button) => {
      button.addEventListener('click', closePaymentModal);
    });
    paymentModal.addEventListener('click', (event) => {
      if (event.target === paymentModal) closePaymentModal();
    });
    document.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape') return;
      if (document.querySelector('[data-order-step-modal]')?.classList.contains('is-open')) return;
      if (paymentModal.classList.contains('is-open')) closePaymentModal();
    });
  }

  const openKakaoInquiry = () => {
    const channelUrl = shopConfig.kakaoChannelUrl;
    if (!channelUrl) {
      const message = '카카오톡 채널 URL을 연결한 뒤 이용할 수 있습니다.';
      actionMessage.textContent = message;
      window.YEOSU_UI?.showMessage(message, 'info');
      return;
    }
    window.open(channelUrl, '_blank', 'noopener,noreferrer');
  };
  [
    document.querySelector('[data-kakao-inquiry]'),
    document.querySelector('[data-mobile-kakao]'),
  ].filter(Boolean).forEach((button) => {
    button.addEventListener('click', openKakaoInquiry);
  });

  const productInfoRows = [
    ['productNamePriceContent', '제품명·가격·내용량', '구매 전 제공'],
    ['foodType', '식품의 유형', '구매 전 제공'],
    ['ingredientsOrigin', '원재료명·원산지', '구매 전 제공'],
    ['manufacturerInfo', '제조사 정보', '구매 전 제공'],
    ['expiration', '소비기한', '구매 전 제공. 개별 제품의 실제 날짜 표기 방식은 확인 필요'],
    ['packagingMaterial', '포장재질', '해당 제품에 적용되는 식품 표시사항인지 확인'],
    ['nutrition', '영양정보', '영양표시 대상 식품에 해당할 때'],
    ['geneticModification', '유전자변형식품 여부', 'GMO 표시 대상에 해당할 때'],
    ['importDeclaration', '수입신고 여부', '수입식품에 해당할 때'],
    ['consumerSafetyNotice', '소비자 안전 주의사항', '해당 제품에 적용되는 주의사항'],
  ];
  const productInfoSection = document.querySelector('[data-standard-product-info]');
  const catalogProducts = store.products ?? [];

  const appendInfoRow = (container, label, value) => {
    const row = document.createElement('div');
    const term = document.createElement('dt');
    const description = document.createElement('dd');
    term.textContent = label;
    description.textContent = value;
    row.append(term, description);
    container.append(row);
  };

  const appendNutrition = (afterElement, nutrition) => {
    if (!nutrition || !afterElement) return;
    const section = document.createElement('section');
    section.className = 'nutrition-facts';
    const heading = document.createElement('h3');
    heading.textContent = nutrition.title;
    const table = document.createElement('table');
    const caption = document.createElement('caption');
    caption.className = 'visually-hidden';
    caption.textContent = nutrition.title;
    const head = document.createElement('thead');
    const headRow = document.createElement('tr');
    for (let column = 0; column < 2; column += 1) {
      nutrition.columns.forEach((name) => {
        const cell = document.createElement('th');
        cell.scope = 'col';
        cell.textContent = name;
        headRow.append(cell);
      });
    }
    head.append(headRow);
    const body = document.createElement('tbody');
    for (let index = 0; index < nutrition.items.length; index += 2) {
      const row = document.createElement('tr');
      nutrition.items.slice(index, index + 2).forEach(([name, amount]) => {
        const nameCell = document.createElement('th');
        nameCell.scope = 'row';
        nameCell.textContent = name;
        const amountCell = document.createElement('td');
        amountCell.textContent = amount;
        row.append(nameCell, amountCell);
      });
      body.append(row);
    }
    table.append(caption, head, body);
    section.append(heading, table);
    afterElement.insertAdjacentElement('afterend', section);
  };

  const fillProductInfo = (container, sourceProduct) => {
    if (sourceProduct.productInfoSheet?.rows) {
      sourceProduct.productInfoSheet.rows.forEach(([label, value]) => appendInfoRow(container, label, value));
    } else {
      productInfoRows.forEach(([key, label, fallback]) => {
        appendInfoRow(container, label, sourceProduct.productInfo?.[key] || fallback);
      });
    }
    appendNutrition(container, sourceProduct.productInfoSheet?.nutrition);
  };

  const findSetComponentProduct = (item) => {
    if (item?.productId) {
      return catalogProducts.find((entry) => entry.id === item.productId) ?? null;
    }
    return catalogProducts.find((entry) => entry.name === item?.name) ?? null;
  };

  function renderSetProductInfo(extraItems = []) {
    if (!productInfoSection || !setItems.length) return;
    productInfoSection.replaceChildren();
    [...setItems, ...extraItems].forEach((item) => {
      const sourceProduct = findSetComponentProduct(item);
      if (!sourceProduct?.productInfoSheet && !sourceProduct?.productInfo) return;
      const block = document.createElement('section');
      block.className = 'set-product-info';
      const heading = document.createElement('h2');
      heading.textContent = item.spec ? `${item.name} ${item.spec}` : item.name;
      const list = document.createElement('dl');
      list.className = 'product-notice';
      block.append(heading, list);
      productInfoSection.append(block);
      fillProductInfo(list, sourceProduct);
    });
  }

  if (setItems.length) {
    renderSetProductInfo();
  } else {
    const productInfoContainer = document.querySelector('[data-product-info]');
    fillProductInfo(productInfoContainer, product);
  }

  function initProductBackButton() {
    const button = document.querySelector('[data-product-back]');
    if (!button) return;
    button.addEventListener('click', () => {
      const referrer = document.referrer;
      if (referrer) {
        try {
          if (new URL(referrer).origin === window.location.origin) {
            window.history.back();
            return;
          }
        } catch {
          // 이전 주소를 확인할 수 없으면 모바일 첫 화면으로 보냅니다.
        }
      }
      window.location.href = './index.html';
    });
  }

  function initPhotoLogoFade() {
    if (!document.body.classList.contains('has-photo-logo')) return;
    const logo = document.querySelector('.site-header .brand-logo');
    const photo = document.querySelector('[data-product-post]');
    if (!logo || !photo) return;

    let ticking = false;
    const update = () => {
      ticking = false;
      const rect = photo.getBoundingClientRect();
      const fadeDistance = Math.max(90, Math.min(180, rect.height * 0.3));
      const opacity = Math.max(0, Math.min(1, rect.bottom / fadeDistance));
      logo.style.opacity = String(opacity);
      logo.style.visibility = opacity < 0.02 ? 'hidden' : 'visible';
      logo.style.pointerEvents = opacity < 0.08 ? 'none' : '';
    };

    const requestUpdate = () => {
      if (ticking) return;
      ticking = true;
      window.requestAnimationFrame(update);
    };

    update();
    window.addEventListener('scroll', requestUpdate, { passive: true });
    window.addEventListener('resize', requestUpdate);
  }

  initProductBackButton();
  initPhotoLogoFade();
})();
