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

  track.prepend(cloneSet());
  track.append(cloneSet());

  let setWidth = 0;
  let offset = 0;
  let velocity = 0;
  let hovering = false;
  let focused = false;
  let visible = false;
  let resumeAt = 0;
  let lastTime = 0;
  let frame = 0;
  let pointer = null;

  function render() {
    if (!setWidth) return;
    const half = setWidth / 2;
    offset = ((((offset + half) % setWidth) + setWidth) % setWidth) - half;
    track.style.transform = `translate3d(${-(setWidth + offset)}px, 0, 0)`;
  }

  function moveBy(delta) {
    offset += delta;
    render();
  }

  function layout() {
    const next = original.getBoundingClientRect().width;
    if (!next) return;
    const needed = Math.ceil(scroller.clientWidth / next) + 2;
    while (track.children.length < needed) track.append(cloneSet());
    if (setWidth) {
      offset = (offset / setWidth) * next;
      setWidth = next;
    } else {
      setWidth = next;
      const first = original.querySelector('img')?.getBoundingClientRect();
      const center = first ? first.left - original.getBoundingClientRect().left + first.width / 2 : 0;
      offset = center - scroller.clientWidth / 2;
    }
    render();
  }

  function hold() {
    resumeAt = performance.now() + resumeDelay;
  }

  function tick(now) {
    frame = 0;
    if (!visible) return;
    const dt = lastTime ? Math.min(now - lastTime, 50) : 0;
    lastTime = now;
    if (setWidth && dt) {
      if (velocity && !pointer) {
        moveBy(velocity * dt);
        velocity *= Math.exp(-dt / 325);
        if (Math.abs(velocity) < 0.01) velocity = 0;
        hold();
      } else if (!pointer && !hovering && !focused && now >= resumeAt) {
        moveBy((speed * dt) / 1000);
      }
    }
    frame = requestAnimationFrame(tick);
  }

  function start() {
    if (frame || !visible) return;
    lastTime = 0;
    frame = requestAnimationFrame(tick);
  }

  scroller.addEventListener('pointerenter', (event) => {
    if (event.pointerType === 'mouse') hovering = true;
  });
  scroller.addEventListener('pointerleave', (event) => {
    if (event.pointerType === 'mouse') {
      hovering = false;
      hold();
    }
  });

  function capture(id) {
    try { scroller.setPointerCapture(id); } catch (error) { /* ignore */ }
  }

  scroller.addEventListener('pointerdown', (event) => {
    if (pointer || (event.pointerType === 'mouse' && event.button !== 0)) return;
    const mouse = event.pointerType === 'mouse';
    velocity = 0;
    pointer = {
      id: event.pointerId,
      mouse,
      active: mouse,
      startX: event.clientX,
      startY: event.clientY,
      lastX: event.clientX,
      lastT: event.timeStamp,
      v: 0,
    };
    hold();
    if (mouse) {
      capture(event.pointerId);
      scroller.classList.add('is-dragging');
      event.preventDefault();
    }
  });

  function dragTo(event) {
    const dx = event.clientX - pointer.lastX;
    const dt = Math.max(event.timeStamp - pointer.lastT, 1);
    if (dx) {
      moveBy(-dx);
      pointer.v = pointer.v * 0.3 + (-dx / dt) * 0.7;
      pointer.lastX = event.clientX;
      pointer.lastT = event.timeStamp;
    }
  }

  scroller.addEventListener('pointermove', (event) => {
    if (!pointer || event.pointerId !== pointer.id) return;
    if (pointer.mouse && event.buttons === 0) {
      release(event, false);
      return;
    }
    if (!pointer.active) {
      const ax = Math.abs(event.clientX - pointer.startX);
      const ay = Math.abs(event.clientY - pointer.startY);
      if (ax < 4 && ay < 4) return;
      if (ay > ax) {
        pointer = null;
        hold();
        return;
      }
      pointer.active = true;
      capture(event.pointerId);
    }
    dragTo(event);
  });

  function release(event, fling) {
    if (!pointer || event.pointerId !== pointer.id) return;
    if (pointer.active && fling) {
      if (pointer.mouse) {
        dragTo(event);
      } else if (event.timeStamp - pointer.lastT < 80) {
        velocity = Math.max(-6, Math.min(6, pointer.v));
      }
    }
    pointer = null;
    scroller.classList.remove('is-dragging');
    hold();
  }

  window.addEventListener('pointerup', (event) => release(event, true));
  window.addEventListener('pointercancel', (event) => release(event, false));
  scroller.addEventListener('lostpointercapture', (event) => {
    if (event.target === scroller) release(event, false);
  });
  scroller.addEventListener('dragstart', (event) => event.preventDefault());

  scroller.addEventListener('wheel', (event) => {
    const horizontal = Math.abs(event.deltaX) > Math.abs(event.deltaY);
    if (!horizontal && !event.shiftKey) return;
    event.preventDefault();
    const unit = event.deltaMode === 1 ? 16 : 1;
    velocity = 0;
    moveBy((horizontal ? event.deltaX : event.deltaY) * unit);
    hold();
  }, { passive: false });

  scroller.addEventListener('keydown', (event) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    velocity = 0;
    moveBy(event.key === 'ArrowRight' ? 120 : -120);
    hold();
  });

  scroller.addEventListener('focus', () => {
    focused = scroller.matches(':focus-visible');
  });
  scroller.addEventListener('blur', () => {
    focused = false;
    hold();
  });

  layout();
  if ('ResizeObserver' in window) {
    const observer = new ResizeObserver(() => layout());
    observer.observe(original);
    observer.observe(scroller);
  } else {
    window.addEventListener('resize', layout);
  }

  original.querySelectorAll('img').forEach((img) => {
    if (img.decode) img.decode().catch(() => {});
  });

  if ('IntersectionObserver' in window) {
    new IntersectionObserver((entries) => {
      visible = entries[entries.length - 1].isIntersecting;
      if (visible) start();
    }).observe(gallery);
  } else {
    visible = true;
    start();
  }
})();
