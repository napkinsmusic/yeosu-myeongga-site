(function initializeCertificateSlider() {
  const gallery = document.querySelector('[data-certificate-gallery]');
  if (!gallery) return;
  const scroller = gallery.querySelector('[data-certificate-scroller]');
  const track = gallery.querySelector('[data-certificate-track]');
  const original = gallery.querySelector('[data-certificate-set]');
  if (!scroller || !track || !original) return;

  const speed = document.body.classList.contains('pc-site') ? 36 : 26;
  const resumeDelay = 1500;

  function cloneSet() {
    const copy = original.cloneNode(true);
    copy.removeAttribute('data-certificate-set');
    copy.setAttribute('aria-hidden', 'true');
    copy.querySelectorAll('img').forEach((img) => img.setAttribute('alt', ''));
    return copy;
  }

  track.prepend(cloneSet(), cloneSet());
  track.append(cloneSet(), cloneSet());

  let setWidth = 0;
  let position = 0;
  let written = 0;
  let hovering = false;
  let touching = false;
  let dragging = false;
  let focused = false;
  let visible = false;
  let resumeAt = 0;
  let lastTime = 0;
  let frame = 0;
  let dragStartX = 0;
  let dragStartPos = 0;

  function write(value) {
    position = value;
    const whole = Math.round(value);
    scroller.scrollLeft = whole;
    written = scroller.scrollLeft;
    const offset = written - value;
    track.style.transform = offset ? `translate3d(${offset}px, 0, 0)` : '';
  }

  function wrap(value) {
    if (!setWidth) return value;
    const min = setWidth * 1.5;
    const max = setWidth * 2.5;
    if (value < min) return value + setWidth * Math.ceil((min - value) / setWidth);
    if (value >= max) return value - setWidth * (Math.floor((value - max) / setWidth) + 1);
    return value;
  }

  function syncFromScroll() {
    if (Math.abs(scroller.scrollLeft - written) > 0.5) {
      position = scroller.scrollLeft;
      written = position;
      track.style.transform = '';
      return true;
    }
    return false;
  }

  function layout() {
    const next = original.getBoundingClientRect().width;
    if (!next) return;
    if (setWidth) {
      const phase = ((position % setWidth) + setWidth) % setWidth / setWidth;
      setWidth = next;
      write(wrap(setWidth * (2 + phase)));
      return;
    }
    setWidth = next;
    const first = original.querySelector('img')?.getBoundingClientRect();
    const center = first ? first.left - original.getBoundingClientRect().left + first.width / 2 : 0;
    write(wrap(setWidth * 2 + center - scroller.clientWidth / 2));
  }

  function hold() {
    resumeAt = performance.now() + resumeDelay;
  }

  function canRun(now) {
    return !hovering && !touching && !dragging && !focused && now >= resumeAt;
  }

  function tick(now) {
    frame = 0;
    if (!visible) return;
    const dt = lastTime ? Math.min(now - lastTime, 50) : 0;
    lastTime = now;
    if (syncFromScroll()) hold();
    if (setWidth && canRun(now)) {
      write(wrap(position + (speed * dt) / 1000));
    } else if (setWidth && !touching && !dragging && now >= resumeAt) {
      const wrapped = wrap(position);
      if (wrapped !== position) write(wrapped);
    }
    frame = requestAnimationFrame(tick);
  }

  function start() {
    if (frame || !visible) return;
    lastTime = 0;
    frame = requestAnimationFrame(tick);
  }

  scroller.addEventListener('scroll', () => {
    if (syncFromScroll()) {
      hold();
      const limit = scroller.scrollWidth - scroller.clientWidth;
      if (!dragging && setWidth && (position < setWidth * 0.5 || position > limit - setWidth * 0.5)) {
        write(wrap(position));
      }
    }
  }, { passive: true });

  scroller.addEventListener('pointerenter', (event) => {
    if (event.pointerType === 'mouse') hovering = true;
  });
  scroller.addEventListener('pointerleave', (event) => {
    if (event.pointerType === 'mouse') {
      hovering = false;
      hold();
    }
  });

  scroller.addEventListener('pointerdown', (event) => {
    if (event.pointerType !== 'mouse' || event.button !== 0) return;
    syncFromScroll();
    dragging = true;
    dragStartX = event.clientX;
    dragStartPos = position;
    try { scroller.setPointerCapture(event.pointerId); } catch (error) { /* ignore */ }
    scroller.classList.add('is-dragging');
    event.preventDefault();
  });
  const moveDrag = (event) => {
    if (!dragging) return;
    const target = dragStartPos - (event.clientX - dragStartX);
    const wrapped = wrap(target);
    dragStartPos += wrapped - target;
    write(wrapped);
  };
  scroller.addEventListener('pointermove', (event) => {
    if (dragging && event.buttons === 0) {
      endDrag();
      return;
    }
    moveDrag(event);
  });
  scroller.addEventListener('dragstart', (event) => event.preventDefault());
  const endDrag = () => {
    if (!dragging) return;
    dragging = false;
    scroller.classList.remove('is-dragging');
    hold();
  };
  scroller.addEventListener('pointerup', (event) => {
    moveDrag(event);
    endDrag();
  });
  scroller.addEventListener('pointercancel', endDrag);
  scroller.addEventListener('lostpointercapture', endDrag);

  scroller.addEventListener('touchstart', () => {
    touching = true;
  }, { passive: true });
  const endTouch = (event) => {
    if (event.touches.length) return;
    touching = false;
    hold();
  };
  scroller.addEventListener('touchend', endTouch, { passive: true });
  scroller.addEventListener('touchcancel', endTouch, { passive: true });

  scroller.addEventListener('wheel', (event) => {
    if (Math.abs(event.deltaX) > Math.abs(event.deltaY) || event.shiftKey) hold();
  }, { passive: true });

  scroller.addEventListener('focus', () => {
    focused = scroller.matches(':focus-visible');
  });
  scroller.addEventListener('blur', () => {
    focused = false;
    hold();
  });

  layout();
  if ('ResizeObserver' in window) {
    new ResizeObserver(() => {
      const next = original.getBoundingClientRect().width;
      if (Math.abs(next - setWidth) > 0.5) layout();
    }).observe(original);
  } else {
    window.addEventListener('resize', layout);
  }

  if ('IntersectionObserver' in window) {
    const loader = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      track.querySelectorAll('img').forEach((img) => { img.loading = 'eager'; });
      loader.disconnect();
    }, { rootMargin: '800px 0px' });
    loader.observe(gallery);

    new IntersectionObserver((entries) => {
      visible = entries[entries.length - 1].isIntersecting;
      if (visible) start();
    }).observe(gallery);
  } else {
    visible = true;
    start();
  }
})();
