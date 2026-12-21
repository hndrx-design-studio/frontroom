window.FR = {
  modules: [],
  register: function (m) { this.modules.push(m); },
  // The active page. A stashed page sits behind marked [data-fr-stale];
  // modules must never see it or they bind to two pages at once.
  root: function () {
    return document.querySelector('.page-wrapper:not([data-fr-stale])') || document;
  }
};

/* ============================================================
   1. MODAL   (Archive, Work)
   Openers: data-modal-open="Name"
   Modals:  data-modal="Name"
   Closers: data-modal-close        closes ALL, value ignored
   Lock:    data-modal-lock="never" on the modal to skip scroll lock
   ============================================================ */
FR.register((function () {
  var onClick, onKey, observers = [];

  function modalFor(name) { return FR.root().querySelector('[data-modal="' + name + '"]'); }
  function isOpen(m) { return m.classList.contains('is-open'); }

  function shouldLock(m) {
    return (m.getAttribute('data-modal-lock') || '').toLowerCase() !== 'never';
  }

  function anyLockingOpen() {
    var list = FR.root().querySelectorAll('[data-modal].is-open');
    for (var i = 0; i < list.length; i++) if (shouldLock(list[i])) return true;
    return false;
  }

  function open(m) {
    if (!m) return;
    m.classList.add('is-open');
    if (window.lenis && shouldLock(m)) lenis.stop();
  }

  function closeAll() {
    FR.root().querySelectorAll('[data-modal].is-open').forEach(function (m) {
      m.classList.remove('is-open');
    });
    if (window.lenis && !anyLockingOpen()) lenis.start();
  }

  return {
    name: 'modal',
    init: function () {
      var modals = FR.root().querySelectorAll('[data-modal]');
      if (!modals.length) return;

      onClick = function (e) {
        if (e.target.closest('[data-modal-close]')) { closeAll(); return; }
        var opener = e.target.closest('[data-modal-open]');
        if (!opener) return;
        closeAll();
        open(modalFor(opener.getAttribute('data-modal-open')));
      };
      document.addEventListener('click', onClick);

      onKey = function (e) { if (e.key === 'Escape') closeAll(); };
      document.addEventListener('keydown', onKey);

      modals.forEach(function (m) {
        if (!m.hasAttribute('data-modal-autoclose')) return;
        m.querySelectorAll('.w-form-done').forEach(function (done) {
          var ob = new MutationObserver(function () {
            if (getComputedStyle(done).display !== 'none' && isOpen(m)) {
              setTimeout(closeAll, 2000);
            }
          });
          ob.observe(done, { attributes: true, attributeFilter: ['style'] });
          observers.push(ob);
        });
      });
    },
    destroy: function () {
      closeAll();                       // releases the Lenis scroll lock
      if (onClick) document.removeEventListener('click', onClick);
      if (onKey)   document.removeEventListener('keydown', onKey);
      observers.forEach(function (o) { o.disconnect(); });
      observers = [];
      onClick = onKey = null;
    }
  };
})());


/* ============================================================
   1b. HOVER SWAP   (About page services)
   Openers: data-hover-open="Name"
   Targets: data-hover-target="Name"

   >=768px  hover to show, leave to hide, no scroll lock
   <768px   tap to show, tap again or a closer to hide, locks scroll
   Closers: data-hover-close        closes ALL, value ignored
   Toggled class: is-open
   ============================================================ */
FR.register((function () {
  var DESKTOP = '(min-width: 768px)';
  var CLOSE_DELAY = 400;   // after leaving the list entirely
  var SWAP_DELAY  = 200;   // moving between items: new image comes up first,
                           // old one holds this long, then fades out
  var FADE_MS = 400;       // inline opacity transition
  var mq, onMQ, onClick, onKey, bound = [], closeTimer = null, swapTimer = null;
  var targets = [], layered = false;

  function cancelClose() { if (closeTimer) { clearTimeout(closeTimer); closeTimer = null; } }
  function cancelSwap()  { if (swapTimer)  { clearTimeout(swapTimer);  swapTimer  = null; } }
  function scheduleClose() { cancelClose(); closeTimer = setTimeout(hideAll, CLOSE_DELAY); }

  function targetFor(name) { return FR.root().querySelector('[data-hover-target="' + name + '"]'); }
  function isDesktop() { return mq ? mq.matches : window.matchMedia(DESKTOP).matches; }

  // Desktop: stack the targets on top of each other and drive opacity inline.
  // Webflow sizes each one at 100vh in normal flow, so without this they sit
  // a viewport apart and only the first is ever on screen.
  function layer() {
    if (layered) return;
    targets.forEach(function (el) {
      el.style.position = 'absolute';
      el.style.inset = '0';
      el.style.display = 'flex';
      el.style.opacity = '0';
      el.style.transition = 'opacity ' + FADE_MS + 'ms ease-out';
      el.classList.remove('is-open');
    });
    layered = true;
  }

  // Mobile: hand control back to the stylesheet + is-open.
  function unlayer() {
    if (!layered) return;
    targets.forEach(function (el) {
      el.style.position = '';
      el.style.inset = '';
      el.style.display = '';
      el.style.opacity = '';
      el.style.transition = '';
    });
    layered = false;
  }

  function showDesktop(el) {
    if (el) el.style.opacity = '1';       // new one up immediately
    cancelSwap();
    swapTimer = setTimeout(function () {   // old ones linger, then fade
      targets.forEach(function (t) { if (t !== el) t.style.opacity = '0'; });
      swapTimer = null;
    }, SWAP_DELAY);
  }

  function hideAll() {
    cancelSwap();
    if (isDesktop()) {
      targets.forEach(function (t) { t.style.opacity = '0'; });
      return;
    }
    targets.forEach(function (t) { t.classList.remove('is-open'); });
    if (window.lenis) lenis.start();
  }

  function bindHover() {
    if (bound.length) return;
    FR.root().querySelectorAll('[data-hover-open]').forEach(function (opener) {
      var enter = function () {
        if (!isDesktop()) return;
        cancelClose();
        showDesktop(targetFor(opener.getAttribute('data-hover-open')));
      };
      var leave = function () { if (isDesktop()) scheduleClose(); };
      opener.addEventListener('mouseenter', enter);
      opener.addEventListener('mouseleave', leave);
      bound.push({ el: opener, enter: enter, leave: leave });
    });
  }

  function unbindHover() {
    bound.forEach(function (b) {
      b.el.removeEventListener('mouseenter', b.enter);
      b.el.removeEventListener('mouseleave', b.leave);
    });
    bound = [];
  }

  return {
    name: 'hoverSwap',
    init: function () {
      if (!FR.root().querySelector('[data-hover-open]')) return;
      mq = window.matchMedia(DESKTOP);
      targets = Array.prototype.slice.call(FR.root().querySelectorAll('[data-hover-target]'));

      function apply() {
        if (isDesktop()) { layer(); bindHover(); }
        else { unbindHover(); unlayer(); }
      }
      apply();
      onMQ = function () { hideAll(); apply(); };
      mq.addEventListener('change', onMQ);

      // mobile: tap to toggle, uses is-open + your display CSS
      onClick = function (e) {
        if (e.target.closest('[data-hover-close]')) { hideAll(); return; }
        if (isDesktop()) return;
        var opener = e.target.closest('[data-hover-open]');
        if (!opener) return;
        var el = targetFor(opener.getAttribute('data-hover-open'));
        if (el && el.classList.contains('is-open')) { hideAll(); return; }
        hideAll();
        if (el) { el.classList.add('is-open'); if (window.lenis) lenis.stop(); }
      };
      document.addEventListener('click', onClick);

      onKey = function (e) { if (e.key === 'Escape') hideAll(); };
      document.addEventListener('keydown', onKey);
    },
    destroy: function () {
      cancelClose();
      cancelSwap();
      hideAll();
      unbindHover();
      unlayer();
      if (mq && onMQ) mq.removeEventListener('change', onMQ);
      if (onClick) document.removeEventListener('click', onClick);
      if (onKey)   document.removeEventListener('keydown', onKey);
      mq = null; onMQ = onClick = onKey = null;
      targets = [];
    }
  };
})());

/* ============================================================
   1d. TEAM SNIPPET   (About page)
   Moves .team_snippet into .team_list, before the 3rd .team_item.
   Runs on every navigation, not just a cold load.
   ============================================================ */
FR.register((function () {
  var BEFORE_INDEX = 2;          // zero-based, so before the 3rd item

  return {
    name: 'teamSnippet',
    init: function () {
      var root = FR.root();
      var list = root.querySelector('.team_list');
      var snippet = root.querySelector('.team_snippet');
      if (!list || !snippet) return;

      var items = list.querySelectorAll(':scope > .team_item');
      var anchor = items[BEFORE_INDEX];
      if (anchor) list.insertBefore(snippet, anchor);
      else list.appendChild(snippet);
    },
    // DOM-only: the moved node is discarded with the old wrapper
    destroy: function () {}
  };
})());

/* ============================================================
   2. ARCHIVE FILTER  (was duplicated twice ? now single)
   ============================================================ */
FR.register((function () {
  var onClick;

  function norm(v) { return (v || '').trim().toLowerCase(); }

  return {
    name: 'archiveFilter',
    init: function () {
      if (!FR.root().querySelector('[data-modal-open]')) return;

      onClick = function (e) {
        var card = e.target.closest && e.target.closest('[data-modal-open]');
        if (!card || card.closest('[data-modal]')) return;

        var modal = FR.root().querySelector('[data-modal="' + card.getAttribute('data-modal-open') + '"]');
        if (!modal) return;

        var work = norm(card.getAttribute('data-work'));
        if (!work) return;

        modal.querySelectorAll('[data-work-text]').forEach(function (el) {
          el.style.display = norm(el.getAttribute('data-work')) === work ? '' : 'none';
        });

        document.dispatchEvent(new CustomEvent('archivefiltered', {
          detail: { key: work, keyAttr: 'data-work', modal: modal }
        }));
      };
      document.addEventListener('click', onClick, true);
    },
    destroy: function () {
      if (onClick) document.removeEventListener('click', onClick, true);
      onClick = null;
    }
  };
})());


/* ============================================================
   3. ARCHIVE LAYOUT  (row chunking)
   ============================================================ */
FR.register((function () {
  var ITEM = '.archive_item', COLS = 5, MIN = 768, UP = 1.2;
  var track = null, cells = [], current = null, onResize, onFiltered, t;

  function active() { return window.innerWidth >= MIN; }

  function cellFor(el) {
    var c = el.closest('.w-dyn-item');
    return (c && c !== el && c.contains(el)) ? c : el;
  }

  function collect() {
    var found = FR.root().querySelectorAll(ITEM);
    if (!found.length) return false;
    cells = [];
    Array.prototype.forEach.call(found, function (el) {
      var cell = cellFor(el);
      if (cells.indexOf(cell) === -1) cells.push(cell);
    });
    track = cells[0].parentElement;
    return true;
  }

  function flatten() {
    if (!track) return;
    Array.prototype.forEach.call(track.querySelectorAll('.archive-row'), function (row) {
      while (row.firstChild) {
        if (row.firstChild.classList && row.firstChild.classList.contains('archive-spacer')) {
          row.removeChild(row.firstChild);
        } else {
          track.insertBefore(row.firstChild, row);
        }
      }
      track.removeChild(row);
    });
  }

  function build() {
    if (!track && !collect()) return;
    flatten();

    if (!active()) {
      track.style.display = '';
      track.style.flexDirection = '';
      track.style.flexWrap = '';
      current = false;
      return;
    }

    track.style.display = 'flex';
    track.style.flexDirection = 'column';
    track.style.flexWrap = 'nowrap';
    current = true;

    var visible = cells.filter(function (c) { return c.offsetParent !== null; });
    var down = (COLS - UP) / (COLS - 1);

    for (var i = 0; i < visible.length; i += COLS) {
      var chunk = visible.slice(i, i + COLS);
      var row = document.createElement('div');
      row.className = 'archive-row';
      row.style.setProperty('--up', String(UP));
      row.style.setProperty('--down', String(down));
      track.insertBefore(row, chunk[0]);
      chunk.forEach(function (cell) { row.appendChild(cell); });
      for (var k = chunk.length; k < COLS; k++) {
        var pad = document.createElement('div');
        pad.className = 'archive-spacer';
        row.appendChild(pad);
      }
    }
  }

  return {
    name: 'archiveLayout',
    init: function () {
      track = null; cells = []; current = null;
      if (!FR.root().querySelector(ITEM)) return;
      build();

      onResize = function () {
        clearTimeout(t);
        t = setTimeout(function () { if (active() !== current) build(); }, 150);
      };
      onFiltered = function () { requestAnimationFrame(build); };
      window.addEventListener('resize', onResize);
      document.addEventListener('archivefiltered', onFiltered);
    },
    destroy: function () {
      clearTimeout(t);
      if (onResize)   window.removeEventListener('resize', onResize);
      if (onFiltered) document.removeEventListener('archivefiltered', onFiltered);
      onResize = onFiltered = null;
      track = null; cells = []; current = null;
    }
  };
})());


/* ============================================================
   4. ARCHIVE SLIDER  (Swiper, filter-aware)
   ============================================================ */
FR.register((function () {
  var SPEED = 600, DELAY = 3000;
  var MQ = window.matchMedia('(max-width: 767px)');
  var entries = [], onMQ, onFiltered;

  function vertical() { return !MQ.matches; }
  function norm(v) { return (v || '').trim().toLowerCase(); }

  function scopeFor(el) {
    return el.closest('[data-slider-wrap]') || el.closest('[data-modal]') || el.parentElement || document;
  }

  function navFor(scope) {
    var prev = null, next = null;
    scope.querySelectorAll('[data-slide],[data-slider]').forEach(function (n) {
      var v = norm(n.getAttribute('data-slide') || n.getAttribute('data-slider'));
      if (!prev && v.indexOf('prev') === 0) prev = n;
      if (!next && v.indexOf('next') === 0) next = n;
    });
    return { prev: prev, next: next, wrap: scope.querySelector('.slider-nav') };
  }

  function snapshot(wrapper) {
    var master = [];
    Array.prototype.forEach.call(wrapper.children, function (child) {
      if (child.classList.contains('w-dyn-empty')) return;
      if (child.classList.contains('swiper-slide-duplicate')) return;
      if (!child.classList.contains('swiper-slide')) {
        var inner = child.querySelector('.swiper-slide');
        if (inner) inner.classList.remove('swiper-slide');
        child.classList.add('swiper-slide');
      }
      master.push(child);
    });
    return master;
  }

  function showNav(nav, on) {
    var v = on ? '' : 'none';
    if (nav.wrap) nav.wrap.style.display = v;
    if (nav.prev) nav.prev.style.display = v;
    if (nav.next) nav.next.style.display = v;
  }

  function build(entry) {
    var el = entry.el;
    var unique = entry.key
      ? entry.master.filter(function (s) { return norm(s.getAttribute(entry.keyAttr)) === entry.key; })
      : entry.master.slice();

    entry.scope.classList.toggle('is-single', unique.length === 1);
    if (!el.clientWidth || !el.clientHeight) return;

    if (entry.swiper && !entry.swiper.destroyed) entry.swiper.destroy(true, true);
    entry.swiper = null;

    var slides = unique.slice();
    if (slides.length > 1) {
      var need = Math.max(4, unique.length * 3);
      while (slides.length < need) {
        slides = slides.concat(unique.map(function (s) { return s.cloneNode(true); }));
      }
    }

    entry.wrapper.innerHTML = '';
    slides.forEach(function (s) {
      s.style.display = '';
      s.classList.remove('swiper-slide-active', 'swiper-slide-next', 'swiper-slide-prev');
      entry.wrapper.appendChild(s);
    });

    var vert = vertical();
    var total = unique.reduce(function (sum, s) {
      return sum + (vert ? s.offsetHeight : s.offsetWidth);
    }, 0);
    var limit = vert ? el.clientHeight : el.clientWidth;
    var enough = unique.length > 1 && total > limit + 1;

    showNav(entry.nav, enough);
    if (!enough) return;

    entry.swiper = new Swiper(el, {
      direction: vert ? 'vertical' : 'horizontal',
      slidesPerView: 'auto',
      spaceBetween: 0,
      speed: SPEED,
      loop: true,
      freeMode: true,
      grabCursor: true,
      autoplay: { delay: DELAY, disableOnInteraction: false, pauseOnMouseEnter: true },
      navigation: { prevEl: entry.nav.prev, nextEl: entry.nav.next },
      // wheel / trackpad scrolls the slider itself when it is vertical.
      // forceToAxis ignores sideways trackpad drift; releaseOnEdges is off
      // because the slider loops, so it never reaches an edge to release at.
      mousewheel: vert ? {
        enabled: true,
        forceToAxis: true,
        releaseOnEdges: false,
        sensitivity: 1
      } : false
    });
  }

  function queue(entry) {
    clearTimeout(entry.t);
    entry.t = setTimeout(function () { build(entry); }, 60);
  }

  return {
    name: 'archiveSlider',
    init: function () {
      entries = [];
      // only claim sliders that live inside a modal / slider wrap (Archive's)
      FR.root().querySelectorAll('.swiper').forEach(function (el) {
        var scope = scopeFor(el);
        if (!el.closest('[data-modal]') && !el.closest('[data-slider-wrap]')) return;
        var wrapper = el.querySelector('.swiper-wrapper');
        if (!wrapper) return;

        var entry = {
          el: el, wrapper: wrapper, scope: scope,
          master: snapshot(wrapper), nav: navFor(scope),
          swiper: null, key: null, keyAttr: 'data-work', t: null, w: 0, h: 0, ro: null
        };
        entries.push(entry);

        if (window.ResizeObserver) {
          entry.ro = new ResizeObserver(function () {
            var w = el.clientWidth, h = el.clientHeight;
            if (w === entry.w && h === entry.h) return;
            entry.w = w; entry.h = h;
            if (w > 0 && h > 0) queue(entry);
            else if (entry.swiper && entry.swiper.autoplay) entry.swiper.autoplay.stop();
          });
          entry.ro.observe(el);
        }
        queue(entry);
      });
      if (!entries.length) return;

      onMQ = function () { entries.forEach(queue); };
      MQ.addEventListener('change', onMQ);

      onFiltered = function (e) {
        var d = e.detail || {};
        var scope = d.modal || document;
        entries.forEach(function (entry) {
          if (!scope.contains(entry.el)) return;
          entry.key = norm(d.key);
          entry.keyAttr = d.keyAttr || 'data-work';
          queue(entry);
        });
      };
      document.addEventListener('archivefiltered', onFiltered);
    },
    destroy: function () {
      entries.forEach(function (entry) {
        clearTimeout(entry.t);
        if (entry.ro) entry.ro.disconnect();
        if (entry.swiper && !entry.swiper.destroyed) entry.swiper.destroy(true, true);
      });
      entries = [];
      if (onMQ) MQ.removeEventListener('change', onMQ);
      if (onFiltered) document.removeEventListener('archivefiltered', onFiltered);
      onMQ = onFiltered = null;
    }
  };
})());


/* ============================================================
   6. WORK SLIDER  (mobile only)
   ============================================================ */
FR.register((function () {
  var mq = window.matchMedia('(max-width: 767px)');
  var swiper = null, container = null, onMQ;

  function handle(e) {
    if (e.matches && !swiper && container) {
      swiper = new Swiper(container, {
        freeMode: true,
        slidesPerView: 'auto',
        grabCursor: true,
        touchStartPreventDefault: false
      });
    } else if (!e.matches && swiper) {
      swiper.destroy(true, true);
      swiper = null;
    }
  }

  return {
    name: 'workSlider',
    init: function () {
      container = null;
      FR.root().querySelectorAll('.swiper').forEach(function (el) {
        if (container) return;
        if (el.closest('[data-modal]') || el.closest('[data-slider-wrap]')) return;
        container = el;
      });
      if (!container) return;
      onMQ = function (e) { handle(e); };
      handle(mq);
      mq.addEventListener('change', onMQ);
    },
    destroy: function () {
      if (swiper && !swiper.destroyed) swiper.destroy(true, true);
      swiper = null;
      if (onMQ) mq.removeEventListener('change', onMQ);
      onMQ = null;
      container = null;
    }
  };
})());


/* ============================================================
   6b. CAROUSEL SLIDER  (Template Carousel, any .swiper-auto)
   Equal-height slides, each as wide as its image or video.
   Loop, autoplay every 8000ms, speed 800, drag with momentum.
   Arrows: [data-slider="previous"] / [data-slider="next"] inside
   the container (or data-slide, or the first two .swiper-button).
   Slides with no image and no Video ID are removed.
   Gap between slides: the gap-x variable (Swiper spaceBetween).
   Sizing CSS lives in the Code Embed inside the component.
   ============================================================ */
FR.register((function () {
  var items = [];

  // Videos: the playback ID comes from the embed's video-id attribute (component prop)
  function setupVideos(el) {
    el.querySelectorAll('.swiper-video').forEach(function (box) {
      var holder = box.querySelector('[video-id]');
      var id = holder ? (holder.getAttribute('video-id') || '').trim() : '';
      var player = box.querySelector('mux-player');
      if (!id || !player) { box.style.display = 'none'; return; }
      if (player.getAttribute('playback-id') !== id) player.setAttribute('playback-id', id);
      var wrap = box.querySelector('.video-wrapper') || box;
      if (!wrap.querySelector('.swiper-video-sizer')) {
        var sizer = document.createElement('img');
        sizer.className = 'swiper-video-sizer';
        sizer.src = 'https://image.mux.com/' + id + '/thumbnail.webp?width=64';
        sizer.alt = '';
        sizer.setAttribute('aria-hidden', 'true');
        wrap.prepend(sizer);
      }
    });
  }

  // The gap between slides: Webflow's gap-x variable, measured in px
  // (Swiper's spaceBetween needs a number, so the variable is read from the page)
  function gapPx(el) {
    var probe = document.createElement('div');
    probe.style.cssText = 'position:absolute;visibility:hidden;height:0;width:var(--_grid---flex-gap--gap-x, 0px)';
    el.appendChild(probe);
    var w = probe.getBoundingClientRect().width;
    probe.remove();
    return Math.round(w * 100) / 100;
  }

  // A slide counts if it has a visible image or a Video ID
  function hasContent(slide) {
    var vid = slide.querySelector('[video-id]');
    if (vid && (vid.getAttribute('video-id') || '').trim()) return true;
    var imgs = slide.querySelectorAll('img:not(.swiper-video-sizer)');
    for (var i = 0; i < imgs.length; i++) {
      var img = imgs[i];
      if (img.closest('.w-condition-invisible')) continue;
      var src = img.getAttribute('src') || '';
      if (src && src.indexOf('placeholder') === -1) return true;
    }
    return false;
  }

  function removeEmpty(wrapper) {
    Array.prototype.slice.call(wrapper.children).forEach(function (s) {
      if (s.classList.contains('swiper-slide') && !hasContent(s)) s.remove();
    });
  }

  // Loop needs plenty of slides: repeat the set until there are enough
  function fillForLoop(wrapper) {
    var originals = Array.prototype.filter.call(wrapper.children, function (s) {
      return s.classList.contains('swiper-slide') && !s.hasAttribute('data-swiper-clone');
    });
    if (originals.length < 2) return originals.length;
    var count = originals.length, need = Math.max(8, originals.length * 3);
    while (count < need) {
      originals.forEach(function (s) {
        var c = s.cloneNode(true);
        c.setAttribute('data-swiper-clone', '');
        c.setAttribute('aria-hidden', 'true');
        wrapper.appendChild(c);
        count++;
      });
    }
    return originals.length;
  }

  function navFor(el) {
    var prev = el.querySelector('[data-slider^="prev"], [data-slide^="prev"]');
    var next = el.querySelector('[data-slider^="next"], [data-slide^="next"]');
    var btns = el.querySelectorAll('.swiper-button');
    return { prev: prev || btns[0] || null, next: next || btns[1] || null };
  }

  return {
    name: 'carouselSlider',
    init: function () {
      items = [];
      if (!window.Swiper) return;
      FR.root().querySelectorAll('.swiper-auto').forEach(function (el) {
        if (el.swiper && !el.swiper.destroyed) return;
        var wrapper = el.querySelector('.swiper-wrapper');
        if (!wrapper) return;

        removeEmpty(wrapper);
        setupVideos(el);
        // Off-screen slides need their images now, or their width is 0
        el.querySelectorAll('img[loading="lazy"]').forEach(function (img) { img.loading = 'eager'; });

        var unique = fillForLoop(wrapper);
        var nav = navFor(el);
        var many = unique > 1;
        [nav.prev, nav.next].forEach(function (b) { if (b) b.style.display = many ? '' : 'none'; });

        var swiper = new Swiper(el, {
          slidesPerView: 'auto',
          spaceBetween: gapPx(el),
          loop: many,
          speed: 800,
          grabCursor: true,
          touchStartPreventDefault: false,
          autoplay: many ? { delay: 8000, disableOnInteraction: false } : false,
          freeMode: {
            enabled: true,
            momentum: true,
            momentumRatio: 0.5,          // how far a flick carries
            momentumVelocityRatio: 0.6,  // how fast it carries
            sticky: true                 // settle on a slide edge afterwards
          },
          navigation: { prevEl: nav.prev, nextEl: nav.next }
        });

        // Slides change width as images and thumbnails load,
        // and gap-x can change at a breakpoint
        var t, ro = null;
        if (window.ResizeObserver) {
          ro = new ResizeObserver(function () {
            clearTimeout(t);
            t = setTimeout(function () {
              if (swiper.destroyed) return;
              swiper.params.spaceBetween = gapPx(el);
              swiper.update();
            }, 50);
          });
          ro.observe(el);
          el.querySelectorAll('.swiper-slide').forEach(function (s) { ro.observe(s); });
        }
        items.push({ swiper: swiper, ro: ro, wrapper: wrapper });
      });
    },
    destroy: function () {
      items.forEach(function (i) {
        if (i.ro) i.ro.disconnect();
        if (!i.swiper.destroyed) i.swiper.destroy(true, true);
        i.wrapper.querySelectorAll('[data-swiper-clone]').forEach(function (c) { c.remove(); });
      });
      items = [];
    }
  };
})());


/* ============================================================
   7. CMS NEXT  (project prev/next)
   ============================================================ */
FR.register({
  name: 'cmsNext',
  init: function () {
    if (typeof window.$ !== 'function') return;
    if (!$("[tr-cmsnext-element='component']").length) return;

    $("[tr-cmsnext-element='component']").each(function () {
      var componentEl = $(this),
          cmsListEl = componentEl.find('.w-dyn-items').first(),
          cmsItemEl = cmsListEl.children(),
          currentItemEl,
          noResultEl = componentEl.find("[tr-cmsnext-element='no-result']");

      cmsItemEl.each(function () {
        if ($(this).find('.w--current').length) currentItemEl = $(this);
      });
      if (!currentItemEl) return;

      var nextItemEl = currentItemEl.next(),
          prevItemEl = currentItemEl.prev();

      if (componentEl.attr('tr-cmsnext-loop') === 'true') {
        if (!nextItemEl.length) nextItemEl = cmsItemEl.first();
        if (!prevItemEl.length) prevItemEl = cmsItemEl.last();
      }

      var displayEl = nextItemEl;
      if (componentEl.attr('tr-cmsnext-showprev') === 'true') displayEl = prevItemEl;

      if (componentEl.attr('tr-cmsnext-showall') === 'true') {
        prevItemEl.addClass('is-prev');
        currentItemEl.addClass('is-current');
        nextItemEl.addClass('is-next');
      } else {
        cmsItemEl.not(displayEl).remove();
        if (!displayEl.length) noResultEl.show();
        if (!displayEl.length && componentEl.attr('tr-cmsnext-hideempty') === 'true') componentEl.hide();
      }
    });
  },
  destroy: function () { /* DOM-only, removed with the old wrapper */ }
});


/* ============================================================
   8. FINSWEET  (restart on each navigation)
   ============================================================ */
FR.register({
  name: 'finsweet',
  init: function () {
    if (!FR.root().querySelector('[fs-list-element], [fs-list-field], [fs-list-instance]')) return;
    window.FinsweetAttributes = window.FinsweetAttributes || [];
    window.FinsweetAttributes.push(['list', function () {
      window.FinsweetAttributes.modules.list.restart();
    }]);
  },
  destroy: function () {}
});


/* ============================================================
   9. THE ROUTER

   Standard link      -> old page is discarded
   data-page-modal    -> old page is STASHED (detached, not queryable)
                         so returning to it is instant, no refetch,
                         scroll position preserved
   data-page-back     -> explicit "close" control on the stashed-over page
   Browser back also restores the stash when the URL matches.
   ============================================================ */
(function () {
  var SLIDE_MS = 900, NAV_DELAY = 450, NAV_MS = 450, OVERLAY_MS = 400;
  var BACK_NAV_MS = 0.01;   // nav on the way back: instant, never seen moving
  var BACK_NAV_DELAY = 400; // held until the page has already dropped away
  var SMOOTH_NAV_MS = 0.01; // nav exit when a footer link triggered the return
  var EASE = 'cubic-bezier(.85,0,.15,1)';   // snappy: slow in, fast through, firm stop

  var SEL = {
    wrapper: '.page-wrapper',
    main:    '.main-wrapper',
    overlay: '.overlay',
    navDesk: '.navbar_component',
    navMob:  '.mobile_rm-wrap'
  };

  var animating = false;
  var stash = null;   // { wrapper, url, scrollY, wfPage, title }

  function initAll()    { FR.modules.forEach(function (m) { try { m.init(); }    catch (e) { console.warn('[FR] init ' + m.name, e); } }); }
  function destroyAll() { FR.modules.forEach(function (m) { try { m.destroy(); } catch (e) { console.warn('[FR] destroy ' + m.name, e); } }); }

  function isInternal(a) {
    if (!a || !a.href) return false;
    if (a.target === '_blank' || a.hasAttribute('download')) return false;
    var href = a.getAttribute('href');
    if (!href || href.indexOf('#') === 0 || /^(mailto:|tel:)/i.test(href)) return false;
    var u;
    try { u = new URL(a.href, location.href); } catch (e) { return false; }
    if (u.origin !== location.origin) return false;
    if (u.pathname === location.pathname && u.hash) return false;
    return true;
  }

  // NB: document.querySelector('.page-wrapper') returns the FIRST wrapper in
  // the DOM, which is the stashed one. Always resolve the active page instead.
  function activeWrapper() {
    return document.querySelector('.page-wrapper:not([data-fr-stale])');
  }

  function closeOpen() {
    document.querySelectorAll('[data-modal].is-open, [data-hover-target].is-open')
      .forEach(function (el) { el.classList.remove('is-open'); });
    if (window.lenis) lenis.start();
  }

  function scrollTop() {
    if (window.lenis) { lenis.start(); lenis.scrollTo(0, { immediate: true }); }
    else window.scrollTo(0, 0);
  }

  function swapHead(doc) {
    var t = doc.querySelector('title');
    if (t) document.title = t.textContent;
    ['description', 'og:title', 'og:description', 'og:image', 'og:url'].forEach(function (n) {
      var sel = n.indexOf('og:') === 0 ? 'meta[property="' + n + '"]' : 'meta[name="' + n + '"]';
      var inc = doc.querySelector(sel), cur = document.querySelector(sel);
      if (inc && cur) cur.setAttribute('content', inc.getAttribute('content'));
    });
    var c1 = doc.querySelector('link[rel="canonical"]'), c2 = document.querySelector('link[rel="canonical"]');
    if (c1 && c2) c2.setAttribute('href', c1.getAttribute('href'));
  }

  // IX2 needs data-wf-page to match the page it is binding, otherwise it
  // initialises against the previous page's interaction data.
  function reinitWebflow(wfPage) {
    try {
      if (wfPage) document.documentElement.setAttribute('data-wf-page', wfPage);
      if (!window.Webflow) return;
      window.Webflow.destroy();
      window.Webflow.ready();
      var ix2 = window.Webflow.require && window.Webflow.require('ix2');
      if (ix2 && ix2.init) ix2.init();
      document.dispatchEvent(new Event('readystatechange'));

      document.querySelectorAll('.w--current').forEach(function (el) { el.classList.remove('w--current'); });
      document.querySelectorAll('a[href]').forEach(function (a) {
        try {
          if (new URL(a.href, location.href).pathname === location.pathname) a.classList.add('w--current');
        } catch (e) {}
      });
    } catch (e) { console.warn('[FR] webflow reinit', e); }
  }

  function dropStash() {
    if (stash && stash.wrapper && stash.wrapper.parentNode) {
      stash.wrapper.parentNode.removeChild(stash.wrapper);
    }
    stash = null;
  }

  // ---------- forward navigation ----------
  function go(url, holdNav, push, asPage) {
    if (animating) return;
    animating = true;

    var fromUrl = location.href;
    var fromScroll = window.scrollY || document.documentElement.scrollTop || 0;
    var fromWfPage = document.documentElement.getAttribute('data-wf-page');
    var fromTitle = document.title;

    closeOpen();

    var overlay = document.querySelector(SEL.overlay);
    var oldWrapper = activeWrapper();
    if (oldWrapper) oldWrapper.style.zIndex = '40';

    fetch(url)
      .then(function (r) { return r.text(); })
      .then(function (html) {
        var doc = new DOMParser().parseFromString(html, 'text/html');
        var incoming = doc.querySelector(SEL.wrapper);
        if (!incoming) { location.href = url; return; }

        incoming.querySelectorAll(SEL.overlay).forEach(function (o) { o.remove(); });
        incoming.querySelectorAll('script').forEach(function (s) { s.remove(); });

        incoming.style.position = 'fixed';
        incoming.style.inset = '0';
        incoming.style.zIndex = '60';
        incoming.style.width = '100%';
        document.body.appendChild(incoming);

        var main = incoming.querySelector(SEL.main);
        var navs = [incoming.querySelector(SEL.navDesk),
                    incoming.querySelector(SEL.navMob)].filter(Boolean);

        var anims = [];

        function settle() {
          destroyAll();
          anims.forEach(function (a) { try { a.cancel(); } catch (e) {} });
          main.style.transform = '';
          navs.forEach(function (n) { n.style.transform = ''; });

          incoming.style.position = incoming.style.inset =
            incoming.style.zIndex = incoming.style.width = '';

          if (oldWrapper && oldWrapper.parentNode) {
            oldWrapper.style.zIndex = '';
            if (asPage) {
              // stays in the DOM as the visible background, but marked stale
              // and inert so modules and the keyboard both ignore it
              oldWrapper.setAttribute('data-fr-stale', '');
              oldWrapper.setAttribute('aria-hidden', 'true');
              oldWrapper.inert = true;
              oldWrapper.style.position = 'fixed';
              oldWrapper.style.top = (-fromScroll) + 'px';
              oldWrapper.style.left = '0';
              oldWrapper.style.width = '100%';
              oldWrapper.style.zIndex = '0';
              stash = { wrapper: oldWrapper, url: fromUrl, scrollY: fromScroll,
                        wfPage: fromWfPage, title: fromTitle };
              // the active page must out-stack the fixed stale one, or it
              // gets covered by it and the page becomes unscrollable
              incoming.style.position = 'relative';
              incoming.style.zIndex = '1';
            } else {
              dropStash();
              oldWrapper.remove();
            }
          }

          if (push) history.pushState({ url: url, stashed: !!asPage }, '', url);
          swapHead(doc);
          reinitWebflow(doc.documentElement && doc.documentElement.getAttribute('data-wf-page'));
          scrollTop();
          initAll();
          animating = false;
        }

        main.style.transform = 'translateY(100vh)';
        if (!holdNav) navs.forEach(function (n) { n.style.transform = 'translateY(-100%)'; });

        anims.push(main.animate(
          [{ transform: 'translateY(100vh)' }, { transform: 'translateY(0)' }],
          { duration: SLIDE_MS, easing: EASE, fill: 'forwards' }
        ));
        if (!holdNav) {
          navs.forEach(function (n) {
            anims.push(n.animate(
              [{ transform: 'translateY(-100%)' }, { transform: 'translateY(0)' }],
              { duration: NAV_MS, delay: NAV_DELAY, easing: EASE, fill: 'forwards' }
            ));
          });
        }
        if (overlay) {
          overlay.style.visibility = 'visible';
          overlay.style.pointerEvents = 'none';
          anims.push(overlay.animate(
            [{ opacity: 0, offset: 0, easing: EASE },
             { opacity: 1, offset: OVERLAY_MS / SLIDE_MS, easing: EASE },
             { opacity: 0, offset: 1 }],
            { duration: SLIDE_MS, fill: 'forwards' }
          ));
        }

        Promise.all(anims.map(function (a) { return a.finished; })).then(settle).catch(settle);
      })
      .catch(function () { location.href = url; });
  }

  // ---------- return to the stashed page ----------
  // smoothNav: true when a link click triggered this, so the nav glides out
  // instead of blinking away as it does for back / data-page-back.
  function restore(push, smoothNav) {
    if (animating || !stash) return;
    animating = true;

    var saved = stash;
    stash = null;

    closeOpen();

    var overlay = document.querySelector(SEL.overlay);
    var current = activeWrapper();
    if (!current) { animating = false; location.href = saved.url; return; }

    // the stashed page is already in the DOM behind us
    current.style.position = 'fixed';
    current.style.inset = '0';
    current.style.zIndex = '60';
    current.style.width = '100%';

    var main = current.querySelector(SEL.main);
    var navs = [current.querySelector(SEL.navDesk),
                current.querySelector(SEL.navMob)].filter(Boolean);
    var anims = [];

    function done() {
      destroyAll();
      anims.forEach(function (a) { try { a.cancel(); } catch (e) {} });
      current.remove();

      // Un-fixing the stashed page drops it back into normal flow at
      // scrollTop 0. Lenis applies scrollTo on the next frame, so the browser
      // paints one frame at the top first: that is the jump. Restore the
      // scroll natively in the SAME synchronous block, before any paint, and
      // only then hand control back to Lenis.
      if (window.lenis) lenis.stop();

      saved.wrapper.removeAttribute('data-fr-stale');
      saved.wrapper.removeAttribute('aria-hidden');
      saved.wrapper.inert = false;
      saved.wrapper.style.position = '';
      saved.wrapper.style.top = '';
      saved.wrapper.style.left = '';
      saved.wrapper.style.width = '';
      saved.wrapper.style.zIndex = '';

      window.scrollTo(0, saved.scrollY);   // synchronous, no intermediate paint

      document.title = saved.title;
      if (push) history.pushState({ url: saved.url }, '', saved.url);
      reinitWebflow(saved.wfPage);

      if (window.lenis) {
        if (lenis.resize) lenis.resize();                       // height changed
        lenis.scrollTo(saved.scrollY, { immediate: true, force: true });
        lenis.start();
      }

      initAll();
      animating = false;
    }

    if (main) {
      anims.push(main.animate(
        [{ transform: 'translateY(0)' }, { transform: 'translateY(100vh)' }],
        { duration: SLIDE_MS, easing: EASE, fill: 'forwards' }
      ));
    }
    // nav clears almost instantly so it never lingers over the page below
    navs.forEach(function (n) {
      anims.push(n.animate(
        [{ transform: 'translateY(0)' }, { transform: 'translateY(-100%)' }],
        smoothNav
          ? { duration: SMOOTH_NAV_MS, easing: EASE, fill: 'forwards' }
          : { duration: BACK_NAV_MS, delay: BACK_NAV_DELAY, easing: 'linear', fill: 'forwards' }
      ));
    });
    if (overlay) {
      overlay.style.visibility = 'visible';
      overlay.style.pointerEvents = 'none';
      anims.push(overlay.animate(
        [{ opacity: 0, offset: 0, easing: EASE },
         { opacity: 1, offset: 0.5, easing: EASE },
         { opacity: 0, offset: 1 }],
        { duration: SLIDE_MS, fill: 'forwards' }
      ));
    }

    if (!anims.length) { done(); return; }
    Promise.all(anims.map(function (a) { return a.finished; })).then(done).catch(done);
  }

  // ---------- clicks ----------
  document.addEventListener('click', function (e) {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;

    // explicit close control on a stashed-over page
    var back = e.target.closest('[data-page-back]');
    if (back && stash) { e.preventDefault(); restore(true); return; }

    var a = e.target.closest('a');
    if (!isInternal(a)) return;
    e.preventDefault();

    // returning to the stashed page by clicking a link to it
    if (stash) {
      try {
        if (new URL(a.href, location.href).href === stash.url) { restore(true, true); return; }
      } catch (err) {}
    }

    // The incoming nav animates ONLY for links tagged data-vt="move"
    // (the footer links). Every other link leaves the nav alone.
    var vt = (a.getAttribute('data-vt') || '').toLowerCase();
    var hold = vt !== 'move';
    var asPage = a.hasAttribute('data-page-modal') || !!a.closest('[data-page-modal]');
    go(a.href, hold, true, asPage);
  });

  // ---------- back / forward ----------
  window.addEventListener('popstate', function () {
    if (stash && location.href === stash.url) { restore(false); return; }
    // hold the nav. Back/forward should behave like an ordinary link, not a
    // footer link, so the navbar must not roll down from the top.
    go(location.href, true, false, false);
  });

  // first load
  initAll();
})();
