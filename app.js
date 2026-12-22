(() => {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];

  const loadJSON = (k, fallback) => {
    try { return JSON.parse(localStorage.getItem(k) || 'null') ?? fallback; } catch { return fallback; }
  };
  const saveJSON = (k, v) => {
    try { localStorage.setItem(k, JSON.stringify(v)); } catch {}
  };

  // --- Tiny damped spring (sleeps at rest -> 0 idle CPU) ---
  const createSpring = (target, apply, stiffness = 0.16, damping = 0.74) => {
    let val = target, vel = 0, raf = 0;
    const step = () => {
      const force = (target - val) * stiffness;
      vel = (vel + force) * damping;
      val += vel;
      apply(val);
      if (Math.abs(target - val) > 0.001 || Math.abs(vel) > 0.001) {
        raf = requestAnimationFrame(step);
      } else {
        val = target; vel = 0; raf = 0;
        apply(val);
      }
    };
    return (next) => {
      target = next;
      if (reduced) { val = next; apply(val); return; }
      if (!raf) raf = requestAnimationFrame(step);
    };
  };

  // --- 1. Scroll progress bar & hero parallax ---
  const bar = document.createElement('div');
  bar.className = 'scroll-bar';
  document.body.appendChild(bar);

  const heroImg = $('header img');
  const seal = $('.seal');
  let scrollQueued = false;

  const updateScroll = () => {
    scrollQueued = false;
    const max = document.documentElement.scrollHeight - window.innerHeight;
    const p = max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0;
    bar.style.transform = `scaleX(${p})`;

    if (!reduced && heroImg && window.scrollY < window.innerHeight * 1.1) {
      const y = window.scrollY;
      heroImg.style.transform = `translate3d(0, ${y * 0.12}px, 0) scale(${1 + y * 0.00015})`;
      if (seal) seal.style.transform = `translate3d(0, ${y * -0.07}px, 0) rotate(${Math.min(4, y * 0.008)}deg)`;
    }
  };
  window.addEventListener('scroll', () => {
    if (!scrollQueued) { scrollQueued = true; requestAnimationFrame(updateScroll); }
  }, { passive: true });
  updateScroll();

  // --- 2. Safe one-shot card reveal (observe sections so horizontal cards never stick invisible) ---
  const cards = $$('article');
  if (!reduced && 'IntersectionObserver' in window) {
    document.body.classList.add('reveal-ready');
    const secIO = new IntersectionObserver((entries, io) => {
      entries.forEach((e) => {
        if (!e.isIntersecting) return;
        $$('article', e.target).forEach((c, i) => {
          c.style.setProperty('--d', `${(i % 3) * 40}ms`);
          c.classList.add('is-in');
        });
        io.unobserve(e.target);
      });
    }, { rootMargin: '0px 0px 80px 0px', threshold: 0.01 });

    $$('main > section').forEach((s) => secIO.observe(s));
  } else {
    cards.forEach((c) => c.classList.add('is-in'));
  }

  // --- 3. Active section nav & smooth day jumping ---
  const navLinks = $$('nav a[href^="#"]');
  const sections = navLinks.map((a) => document.getElementById(a.getAttribute('href').slice(1))).filter(Boolean);

  const nav = $('nav');
  if ('IntersectionObserver' in window) {
    const navIO = new IntersectionObserver((entries) => {
      const vis = entries.find((e) => e.isIntersecting);
      if (!vis) return;
      navLinks.forEach((a) => {
        const active = a.getAttribute('href') === `#${vis.target.id}`;
        a.classList.toggle('active', active);
        if (active && nav) {
          const left = a.offsetLeft - (nav.clientWidth - a.offsetWidth) / 2;
          nav.scrollTo({ left, behavior: reduced ? 'auto' : 'smooth' });
        }
      });
    }, { rootMargin: '-25% 0px -60% 0px' });
    sections.forEach((s) => navIO.observe(s));
  }

  const jumpLinks = $$('.jump a');
  const jumpToDay = (id) => {
    const target = document.getElementById(id);
    if (!target) return;
    target.classList.remove('is-hidden', 'dim');
    target.classList.add('is-in');
    const sec = target.closest('section');
    if (sec) {
      sec.classList.remove('is-hidden');
      $$('article', sec).forEach((c) => c.classList.add('is-in'));
    }
    jumpLinks.forEach((l) => l.classList.toggle('active', l.getAttribute('href') === `#${id}`));
    target.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start', inline: 'center' });
    history.replaceState(null, '', `#${id}`);
    target.classList.remove('pulse');
    void target.offsetWidth;
    target.classList.add('pulse');
  };

  jumpLinks.forEach((a) => {
    a.addEventListener('click', (e) => {
      e.preventDefault();
      jumpToDay(a.getAttribute('href').slice(1));
    });
  });

  // --- 4. Springy press feedback ---
  const bindSpringPress = (el) => {
    const spring = createSpring(1, (v) => { el.style.transform = v === 1 ? '' : `scale(${v})`; }, 0.28, 0.62);
    el.addEventListener('pointerdown', () => spring(0.93), { passive: true });
    ['pointerup', 'pointerleave', 'pointercancel'].forEach((ev) =>
      el.addEventListener(ev, () => spring(1), { passive: true })
    );
  };
  $$('.jump a, .luggage-key span, nav a, .pill-btn, .conv-swap, .conv-chips button, .curr-fab, .curr-close').forEach(bindSpringPress);

  // --- 5. Dual Clock (Tokyo JST / Frankfurt CET) ---
  const clkTyo = $('#clk-tyo');
  const clkFra = $('#clk-fra');
  const fmtTyo = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Tokyo', hour: '2-digit', minute: '2-digit', hour12: false });
  const fmtFra = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Berlin', hour: '2-digit', minute: '2-digit', hour12: false });
  const updateClocks = () => {
    const now = new Date();
    if (clkTyo) clkTyo.textContent = fmtTyo.format(now);
    if (clkFra) clkFra.textContent = fmtFra.format(now);
  };
  updateClocks();
  setInterval(updateClocks, 15000);

  // --- 6. "Today" button & countdown (Japan date) ---
  const todayBtn = $('#today-btn');
  const getJapanDateStr = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tokyo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  const TRIP_START = new Date('2026-12-25T00:00:00Z');
  const TRIP_END = new Date('2027-01-16T00:00:00Z');
  const updateTodayBtn = () => {
    if (!todayBtn) return;
    const todayUtc = new Date(`${getJapanDateStr()}T00:00:00Z`);
    const diffDays = Math.round((todayUtc - TRIP_START) / 86400000);
    if (todayUtc < TRIP_START) {
      const left = Math.abs(diffDays);
      todayBtn.textContent = `${left} day${left === 1 ? '' : 's'} left`;
      todayBtn.onclick = () => jumpToDay('d1');
    } else if (todayUtc <= TRIP_END) {
      const dayNum = diffDays + 1;
      todayBtn.textContent = `Today: Day ${dayNum}`;
      todayBtn.classList.add('is-live');
      const jLink = $(`.jump a[href="#d${dayNum}"]`);
      if (jLink) jLink.classList.add('today');
      todayBtn.onclick = () => jumpToDay(`d${dayNum}`);
    } else {
      todayBtn.textContent = 'Trip done';
      todayBtn.onclick = () => jumpToDay('d1');
    }
  };
  updateTodayBtn();

  // --- 7. EUR <-> JPY Currency Converter (inline + full-screen modal, synced) ---
  const RATE_KEY = 'jp26_eur_jpy_rate';
  let currentRate = parseFloat(localStorage.getItem(RATE_KEY) || '163');
  if (!Number.isFinite(currentRate) || currentRate <= 0) currentRate = 163;

  const converters = [
    { eur: $('#conv-eur'), jpy: $('#conv-jpy'), rate: $('#conv-rate'), swap: $('#conv-swap'), chips: $$('[data-jpy]') },
    { eur: $('#modal-eur'), jpy: $('#modal-jpy'), rate: $('#modal-rate'), swap: $('#modal-swap'), chips: $$('[data-modal-jpy]') }
  ].filter((c) => c.eur && c.jpy && c.rate);

  const syncAll = (source, mode) => {
    const eurVal = mode === 'eur'
      ? parseFloat(source.eur.value)
      : parseFloat(source.jpy.value) / currentRate;
    const hasVal = Number.isFinite(eurVal);
    const jpyStr = hasVal ? String(Math.round(eurVal * currentRate)) : '';
    const eurStr = hasVal ? eurVal.toFixed(2) : '';

    converters.forEach((c) => {
      c.rate.value = currentRate;
      if (c === source) {
        if (mode === 'eur') c.jpy.value = jpyStr;
        else c.eur.value = eurStr;
      } else {
        c.eur.value = eurStr;
        c.jpy.value = jpyStr;
      }
    });
  };

  let lastEdited = { conv: converters[0], mode: 'eur' };
  converters.forEach((c) => {
    c.rate.value = currentRate;
    c.eur.addEventListener('input', () => { lastEdited = { conv: c, mode: 'eur' }; syncAll(c, 'eur'); });
    c.jpy.addEventListener('input', () => { lastEdited = { conv: c, mode: 'jpy' }; syncAll(c, 'jpy'); });
    c.rate.addEventListener('input', () => {
      const r = parseFloat(c.rate.value);
      if (!Number.isFinite(r) || r <= 0) return;
      currentRate = r;
      try { localStorage.setItem(RATE_KEY, String(r)); } catch {}
      converters.forEach((other) => { if (other !== c) other.rate.value = r; });
      syncAll(lastEdited.conv, lastEdited.mode);
    });
    if (c.swap) {
      c.swap.addEventListener('click', () => {
        const tmp = c.eur.value;
        c.eur.value = c.jpy.value;
        c.jpy.value = tmp;
        lastEdited = { conv: c, mode: 'eur' };
        syncAll(c, 'eur');
      });
    }
    c.chips.forEach((btn) => {
      btn.addEventListener('click', () => {
        c.jpy.value = btn.dataset.jpy || btn.dataset.modalJpy;
        lastEdited = { conv: c, mode: 'jpy' };
        syncAll(c, 'jpy');
      });
    });
  });
  if (converters[0]) syncAll(converters[0], 'eur');

  // Floating sticky button -> full-screen converter modal
  const currFab = $('#curr-fab');
  const currOverlay = $('#curr-overlay');
  const currClose = $('#curr-close');
  const modalJpy = $('#modal-jpy');

  const openConverter = () => {
    if (!currOverlay) return;
    currOverlay.hidden = false;
    requestAnimationFrame(() => currOverlay.classList.add('open'));
    document.body.classList.add('modal-open');
    currFab?.setAttribute('aria-expanded', 'true');
    if (modalJpy) setTimeout(() => modalJpy.focus({ preventScroll: true }), 80);
  };
  const closeConverter = () => {
    if (!currOverlay) return;
    currOverlay.classList.remove('open');
    document.body.classList.remove('modal-open');
    currFab?.setAttribute('aria-expanded', 'false');
    const finish = () => { if (!currOverlay.classList.contains('open')) currOverlay.hidden = true; };
    if (reduced) finish();
    else setTimeout(finish, 200);
  };

  currFab?.addEventListener('click', openConverter);
  currClose?.addEventListener('click', closeConverter);
  currOverlay?.addEventListener('click', (e) => { if (e.target === currOverlay) closeConverter(); });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && currOverlay?.classList.contains('open')) closeConverter();
  });

  // --- 8. Group bag + progress badge cleanly in .top-meta ---
  const ensureTopMeta = (card) => {
    const top = $('.top', card);
    if (!top) return null;
    let meta = $('.top-meta', top);
    if (!meta) {
      meta = document.createElement('div');
      meta.className = 'top-meta';
      const bag = $('.bag', top);
      if (bag) meta.appendChild(bag);
      top.appendChild(meta);
    }
    return meta;
  };

  // --- 9. Checklists & Per-day progress badges ---
  const DONE_KEY = 'jp26_done_v1';
  let done = loadJSON(DONE_KEY, {});
  const updateCardProgress = (card) => {
    const items = $$('ul li[data-check]', card);
    if (!items.length) return;
    const checked = items.filter((li) => li.classList.contains('done')).length;
    const meta = ensureTopMeta(card);
    if (!meta) return;
    let badge = $('.prog', meta);
    if (!badge) {
      badge = document.createElement('span');
      badge.className = 'prog';
      meta.appendChild(badge);
    }
    badge.textContent = `${checked}/${items.length}`;
    badge.classList.toggle('all-done', checked === items.length);
  };

  cards.forEach((card) => {
    $$('ul li:not(.sub)', card).forEach((li, idx) => {
      const key = `${card.id}_${idx}`;
      li.dataset.check = key;
      if (done[key]) li.classList.add('done');
      li.addEventListener('click', (e) => {
        if (e.target.closest('a, button')) return;
        const isDone = li.classList.toggle('done');
        if (isDone) done[key] = 1; else delete done[key];
        saveJSON(DONE_KEY, done);
        updateCardProgress(card);
      });
    });
    updateCardProgress(card);
  });

  $$('ul.check-list').forEach((ul, listIdx) => {
    $$('li', ul).forEach((li, idx) => {
      const key = `list_${listIdx}_${idx}`;
      li.dataset.check = key;
      if (done[key]) li.classList.add('done');
      li.addEventListener('click', (e) => {
        if (e.target.closest('a, button')) return;
        const isDone = li.classList.toggle('done');
        if (isDone) done[key] = 1; else delete done[key];
        saveJSON(DONE_KEY, done);
      });
    });
  });

  const resetBtn = $('#reset-checks');
  if (resetBtn) {
    resetBtn.addEventListener('click', () => {
      if (!confirm('Clear all checked itinerary and list items?')) return;
      done = {};
      saveJSON(DONE_KEY, done);
      $$('li[data-check]').forEach((li) => li.classList.remove('done'));
      cards.forEach(updateCardProgress);
    });
  }

  // --- 10. Private scratchpad notes per day ---
  const NOTES_KEY = 'jp26_notes_v1';
  const notesData = loadJSON(NOTES_KEY, {});
  cards.forEach((card) => {
    const details = document.createElement('details');
    details.className = 'day-notes';
    const summary = document.createElement('summary');
    summary.textContent = 'Notes';
    const ta = document.createElement('textarea');
    ta.placeholder = 'Seat numbers, locker #, booking codes…';
    ta.value = notesData[card.id] || '';
    if (ta.value.trim()) summary.classList.add('has-note');

    let timer = 0;
    ta.addEventListener('input', () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (ta.value.trim()) { notesData[card.id] = ta.value; summary.classList.add('has-note'); }
        else { delete notesData[card.id]; summary.classList.remove('has-note'); }
        saveJSON(NOTES_KEY, notesData);
      }, 250);
    });

    details.append(summary, ta);
    const hotelLink = $('.hotel', card);
    if (hotelLink) card.insertBefore(details, hotelLink);
    else card.appendChild(details);
  });

  // --- 11. One-tap Copy buttons on Hotels ---
  const copyText = async (text, btn) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const tmp = document.createElement('textarea');
      tmp.value = text;
      document.body.appendChild(tmp);
      tmp.select();
      document.execCommand('copy');
      tmp.remove();
    }
    const orig = btn.textContent;
    btn.textContent = 'Copied!';
    btn.classList.add('copied');
    setTimeout(() => { btn.textContent = orig; btn.classList.remove('copied'); }, 1200);
  };

  $$('article .hotel').forEach((hotelLink) => {
    const row = document.createElement('div');
    row.className = 'hotel-row';
    hotelLink.parentNode.insertBefore(row, hotelLink);
    row.appendChild(hotelLink);

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'copy-btn';
    btn.textContent = 'Copy';
    const cleanName = hotelLink.textContent.replace(/^🏨\s*Stay:\s*/i, '').trim();
    btn.setAttribute('aria-label', `Copy ${cleanName}`);
    btn.addEventListener('click', () => copyText(cleanName, btn));
    row.appendChild(btn);
  });

  // --- 12. Filters: Luggage, Alerts & Instant Search ---
  const pills = $$('.luggage-key span');
  const searchIn = $('#search-input');
  const searchClear = $('#search-clear');
  const statusEl = $('#filter-status');
  const citySections = $$('main > section');
  let activeFilter = null;

  const isAlertLi = (li) => li.classList.contains('note') || /[📒📕]/.test(li.textContent);

  const applyFilters = () => {
    const q = (searchIn?.value || '').trim().toLowerCase();
    if (searchClear) searchClear.hidden = !q;

    let visibleCount = 0;
    cards.forEach((card) => {
      const bag = $('.bag', card)?.textContent.trim();
      let bagOk = true;
      if (activeFilter === 'suitcase') bagOk = bag === '🧳';
      if (activeFilter === 'backpack') bagOk = bag === '🎒';

      let alertOk = true;
      $$('li', card).forEach((li) => li.classList.remove('alert-hit'));
      if (activeFilter === 'alerts') {
        const alertItems = $$('li', card).filter(isAlertLi);
        alertOk = alertItems.length > 0;
        alertItems.forEach((li) => li.classList.add('alert-hit'));
      }

      const textOk = !q || card.textContent.toLowerCase().includes(q);
      const show = textOk && alertOk && bagOk;
      card.classList.toggle('is-hidden', !show);
      if (show) {
        card.classList.add('is-in');
        visibleCount++;
      }
    });

    citySections.forEach((sec) => {
      const hasVisible = $$('article', sec).some((c) => !c.classList.contains('is-hidden'));
      sec.classList.toggle('is-hidden', !hasVisible);
    });

    if (statusEl) {
      if (q || activeFilter) {
        statusEl.hidden = false;
        statusEl.textContent = `Showing ${visibleCount} of ${cards.length} days`;
      } else {
        statusEl.hidden = true;
      }
    }
  };

  pills.forEach((pill) => {
    const f = pill.dataset.filter;
    pill.setAttribute('role', 'button');
    pill.setAttribute('tabindex', '0');
    const toggle = () => {
      activeFilter = activeFilter === f ? null : f;
      pills.forEach((p) => p.classList.toggle('active', p.dataset.filter === activeFilter));
      applyFilters();
    };
    pill.addEventListener('click', toggle);
    pill.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); }
    });
  });

  if (searchIn) {
    searchIn.addEventListener('input', applyFilters);
    if (searchClear) {
      searchClear.addEventListener('click', () => {
        searchIn.value = '';
        applyFilters();
        searchIn.focus();
      });
    }
  }

  // --- 13. Ultra-light winter snow canvas (pauses when tab hidden) ---
  if (!reduced) {
    const canvas = document.createElement('canvas');
    canvas.className = 'snow';
    canvas.setAttribute('aria-hidden', 'true');
    document.body.prepend(canvas);

    const ctx = canvas.getContext('2d', { alpha: true });
    const count = window.innerWidth < 700 ? 18 : 32;
    let w = 0, h = 0, raf = 0;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      w = window.innerWidth;
      h = window.innerHeight;
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize, { passive: true });

    const flakes = Array.from({ length: count }, () => ({
      x: Math.random() * w,
      y: Math.random() * h,
      r: 1.2 + Math.random() * 2.2,
      vy: 0.25 + Math.random() * 0.5,
      vx: (Math.random() - 0.5) * 0.25,
      a: 0.2 + Math.random() * 0.3
    }));

    const tick = () => {
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = '#fff';
      for (const f of flakes) {
        f.y += f.vy;
        f.x += f.vx + Math.sin(f.y * 0.01) * 0.14;
        if (f.y > h + 6) { f.y = -6; f.x = Math.random() * w; }
        if (f.x > w + 6) f.x = -6;
        if (f.x < -6) f.x = w + 6;
        ctx.globalAlpha = f.a;
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      raf = requestAnimationFrame(tick);
    };

    document.addEventListener('visibilitychange', () => {
      if (document.hidden) { cancelAnimationFrame(raf); raf = 0; }
      else if (!raf) { raf = requestAnimationFrame(tick); }
    });
    raf = requestAnimationFrame(tick);
  }

  // --- 14. Register Offline Service Worker ---
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('./sw.js').then(() => {
      const el = $('#offline-status');
      if (el) { el.hidden = false; el.textContent = 'Offline ready ✓'; }
    }).catch(() => {});
  }
})();
