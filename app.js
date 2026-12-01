(() => {

  // Google Analytics 4: paste the measurement id (G-XXXXXXX) and the site starts reporting,
  // including add_to_cart and the WhatsApp order as begin_checkout.
  const GA_ID = '';
  window.track = () => {};
  if (GA_ID) {
    const s = document.createElement('script'); s.async = true; s.src = 'https://www.googletagmanager.com/gtag/js?id=' + GA_ID;
    document.head.append(s);
    window.dataLayer = window.dataLayer || []; window.gtag = function () { dataLayer.push(arguments); };
    gtag('js', new Date()); gtag('config', GA_ID);
    window.track = (name, params) => gtag('event', name, params);
  }
  const D = window.SHAHBA;
  const $ = s => document.querySelector(s);
  const fmt = n => `${n.toLocaleString('ar-SA')} ر.س`;
  const store = {
    get: () => { try { return JSON.parse(localStorage.getItem('shahba_cart2') || '{}'); } catch { return {}; } },
    set: v => localStorage.setItem('shahba_cart2', JSON.stringify(v)),
  };
  // cart lines: { key, id, opts: [modifier ids], q }
  let state = Object.assign({ branch: 'naseem', lines: [], type: 'delivery' }, store.get());
  const save = () => store.set(state);
  const branch = () => D.branches.find(b => b.key === state.branch);
  const itemIndex = () => { const m = {}; D.menus[state.branch].forEach(c => c.items.forEach(i => m[i.id] = i)); return m; };
  const optIndex = item => { const m = {}; (item.opts || []).forEach(g => g.o.forEach(o => m[o.id] = o)); return m; };
  const unitPrice = (item, opts) => { const om = optIndex(item); return item.p + opts.reduce((s, id) => s + (om[id] ? om[id].p : 0), 0); };
  const qtyOf = id => state.lines.filter(l => l.id === id).reduce((s, l) => s + l.q, 0);
  const priceLabel = i => i.from ? `<small>من</small> ${fmt(i.from)}` : i.p ? fmt(i.p) : '<small>السعر بالفرع</small>';
  const orderable = i => i.p > 0 || i.from > 0;

  // branch switcher
  const bs = $('#bswitch');
  D.branches.forEach(b => {
    const btn = document.createElement('button');
    btn.type = 'button'; btn.dataset.key = b.key;
    btn.textContent = b.key === 'shawarma' ? 'فرع الشاورما' : `${b.area}`;
    btn.addEventListener('click', () => {
      if (state.branch === b.key) return;
      if (state.lines.length && !confirm('بتغيير الفرع رح ينمسح طلبك الحالي. متأكد؟')) return;
      state.branch = b.key; state.lines = []; save(); renderMenu(); renderCart();
    });
    bs.append(btn);
  });

  function renderMenu() {
    bs.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b.dataset.key === state.branch));
    const cats = D.menus[state.branch];
    $('#chips').innerHTML = cats.map((c, i) => `<a href="#c${c.id}" class="${i ? '' : 'on'}">${c.name}</a>`).join('');
    $('#cats').innerHTML = cats.map(c => `
      <div class="cat" id="c${c.id}">
        <h3>${c.name}</h3>
        <div class="items">${c.items.map(i => `
          <div class="item" data-id="${i.id}">
            <div class="ph${i.img ? '' : ' none'}">${i.img ? `<img src="${i.img}" width="96" height="96" alt="" loading="lazy" decoding="async" onerror="this.parentNode.classList.add('none');this.remove()">` : ''}</div>
            <div><h4>${i.n}</h4><div class="pr">${priceLabel(i)}</div>${(i.opts || []).some(g => g.min > 0) ? '<div class="sz">أحجام متعددة</div>' : ''}</div>
            <div class="qty">${qtyHtml(i)}</div>
          </div>`).join('')}
        </div>
      </div>`).join('');
    watchChips();
  }
  function qtyHtml(i) {
    if (!orderable(i)) return '';
    const q = qtyOf(i.id);
    return q ? `<button class="minus" data-dec="${i.id}" aria-label="أنقص">−</button><output>${q}</output><button class="add" data-inc="${i.id}" aria-label="زيد">+</button>`
             : `<button class="add" data-inc="${i.id}" aria-label="أضف للطلب">+</button>`;
  }
  function refreshItem(id) {
    const it = itemIndex()[id];
    document.querySelectorAll(`.item[data-id="${id}"] .qty`).forEach(el => el.innerHTML = qtyHtml(it));
  }
  function addLine(id, opts, note = '') {
    opts = [...opts].sort((a, b) => a - b);
    const key = id + ':' + opts.join(',') + ':' + note;
    const ln = state.lines.find(l => l.key === key);
    if (ln) ln.q++; else state.lines.push({ key, id, opts, note, q: 1 });
    const it = itemIndex()[id];
    track('add_to_cart', { currency: 'SAR', value: unitPrice(it, opts), items: [{ item_name: it.n }] });
    save(); refreshItem(id); renderCart();
  }
  function bumpLine(key, d) {
    const ln = state.lines.find(l => l.key === key); if (!ln) return;
    ln.q += d; if (ln.q <= 0) state.lines = state.lines.filter(l => l !== ln);
    save(); refreshItem(ln.id); renderCart();
  }
  document.addEventListener('click', e => {
    const inc = e.target.closest('[data-inc]'), dec = e.target.closest('[data-dec]');
    const linc = e.target.closest('[data-linc]'), ldec = e.target.closest('[data-ldec]');
    if (inc) { const it = itemIndex()[+inc.dataset.inc]; (it.opts || []).length ? openOptions(it) : addLine(it.id, []); }
    if (dec) { const id = +dec.dataset.dec; const last = [...state.lines].reverse().find(l => l.id === id); last && bumpLine(last.key, -1); }
    if (linc) bumpLine(linc.dataset.linc, 1);
    if (ldec) bumpLine(ldec.dataset.ldec, -1);
  });

  // item page, like the delivery apps: big photo, size, extras, quantity, a note for the kitchen
  let picking = null;
  const sizeWord = (g, item) => g.n.replace(/^احجام\s*/, 'الحجم').replace(item.n, '').trim() || 'الحجم';
  function openOptions(item) {
    picking = { item, chosen: new Set(), q: 1 };
    (item.opts || []).forEach(g => { if (g.min > 0) picking.chosen.add(g.o.reduce((a, b) => (b.p < a.p ? b : a)).id); });
    const pic = item.big || item.img;
    $('#optHero').innerHTML = pic ? `<img src="${pic}" alt="${item.n}" decoding="async" onerror="if(this.src!=='${item.img}'&&'${item.img}'){this.src='${item.img}'}else{this.parentNode.classList.add('none');this.remove()}">` : '';
    $('#optHero').classList.toggle('none', !pic);
    // the small menu photo shows at once; the full photo fades in over it when it arrives
    $('#optHero').style.backgroundImage = item.img ? `url("${item.img}")` : '';
    const big = $('#optHero img');
    if (big) { big.style.opacity = 0; big.onload = () => big.style.opacity = 1; if (big.complete && big.naturalWidth) big.style.opacity = 1; }
    $('#optTitle').textContent = item.n;
    $('#optPrice').innerHTML = priceLabel(item);
    $('#optDesc').textContent = item.d || '';
    const groups = [...(item.opts || [])].sort((a, b) => (b.min > 0) - (a.min > 0));   // sizes first
    $('#optBody').innerHTML = groups.map(g => {
      const single = g.min > 0;   // a size: exactly one
      const title = single ? 'اختار الحجم' : g.n.replace(/^إضافات\s*/, 'إضافات وتعديلات ');
      return `<fieldset class="og"><legend>${title}<em>${single ? 'مطلوب' : 'اختياري'}</em></legend>
        ${g.o.map(o => `<label class="opt"><input type="${single ? 'radio' : 'checkbox'}" name="g${g.id}" value="${o.id}" ${picking.chosen.has(o.id) ? 'checked' : ''}>
          <span>${single ? o.n.replace(/^(صحن|ساندويتش|ساندويش)\s*/, '').replace(item.n, '').trim() || o.n : o.n}</span><b>${o.p ? '+' + fmt(o.p) : ''}</b></label>`).join('')}</fieldset>`;
    }).join('') + `<label class="note"><span>ملاحظة للمطبخ</span><textarea id="optNote" rows="2" maxlength="120" placeholder="مثلاً: مقرمشة زيادة، بدون ملح…"></textarea></label>`;
    $('#optBody').querySelectorAll('input').forEach(inp => inp.addEventListener('change', () => {
      const id = +inp.value;
      if (inp.type === 'radio') item.opts.find(g => g.o.some(o => o.id === id)).o.forEach(o => picking.chosen.delete(o.id));
      inp.checked ? picking.chosen.add(id) : picking.chosen.delete(id);
      optTotal();
    }));
    $('#optQ').textContent = picking.q;
    optTotal(); openSheet('#optSheet');
  }
  function optTotal() { $('#optAdd').innerHTML = `<span>أضف للطلب</span><b>${fmt(unitPrice(picking.item, [...picking.chosen]) * picking.q)}</b>`; }
  $('#optMinus').addEventListener('click', () => { picking.q = Math.max(1, picking.q - 1); $('#optQ').textContent = picking.q; optTotal(); });
  $('#optPlus').addEventListener('click', () => { picking.q = Math.min(50, picking.q + 1); $('#optQ').textContent = picking.q; optTotal(); });
  $('#optAdd').addEventListener('click', () => {
    const note = ($('#optNote') && $('#optNote').value.trim()) || '';
    for (let k = 0; k < picking.q; k++) addLine(picking.item.id, [...picking.chosen], note);
    closeSheet();
  });
  // tapping a dish (not its + / −) opens its page
  document.addEventListener('click', e => {
    if (e.target.closest('.qty')) return;
    const card = e.target.closest('.item'); if (!card) return;
    const it = itemIndex()[+card.dataset.id]; if (it && orderable(it)) openOptions(it);
  });

  // chips follow the scroll
  let io;
  function watchChips() {
    io && io.disconnect();
    const chips = [...document.querySelectorAll('#chips a')];
    io = new IntersectionObserver(es => es.forEach(en => {
      if (!en.isIntersecting) return;
      chips.forEach(a => a.classList.toggle('on', a.getAttribute('href') === '#' + en.target.id));
      const on = chips.find(a => a.classList.contains('on'));
      on && on.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' });
    }), { rootMargin: '-140px 0px -60% 0px' });
    document.querySelectorAll('.cat').forEach(c => io.observe(c));
  }

  // cart
  function lines() {
    const idx = itemIndex();
    return state.lines.map(l => {
      const i = idx[l.id]; if (!i) return null;
      const om = optIndex(i);
      return { ...l, i, names: l.opts.map(id => om[id] && om[id].n).filter(Boolean), unit: unitPrice(i, l.opts) };
    }).filter(Boolean);
  }
  const total = ls => ls.reduce((s, l) => s + l.q * l.unit, 0);
  function renderCart() {
    const ls = lines(), n = ls.reduce((s, l) => s + l.q, 0), t = total(ls);
    $('#cartbar').classList.toggle('show', n > 0);
    $('#cbn').textContent = n; $('#cbt').textContent = fmt(t); $('#tot').textContent = fmt(t);
    const b = branch();
    $('#sheetBranch').textContent = `${b.name}، ${b.area}`;
    $('#lines').innerHTML = ls.length ? ls.map(l => `<li><div><div class="t">${l.i.n}</div>${l.names.length ? `<div class="s">${l.names.join('، ')}</div>` : ''}${l.note ? `<div class="s">ملاحظة: ${l.note}</div>` : ''}<div class="s">${fmt(l.unit)} للواحد</div></div>
      <div class="qty"><button class="minus" data-ldec="${l.key}" aria-label="أنقص">−</button><output>${l.q}</output><button class="add" data-linc="${l.key}" aria-label="زيد">+</button></div>
      <b>${fmt(l.q * l.unit)}</b></li>`).join('') : '<li class="empty">طلبك فاضي. ضيف أطباق من المنيو.</li>';
    document.querySelectorAll('.seg button').forEach(x => x.setAttribute('aria-pressed', x.dataset.type === state.type));
    $('#addrWrap').style.display = state.type === 'delivery' ? '' : 'none';
    if (!n && openId === '#sheet') closeSheet();
  }

  // sheets: close with ✕, a tap outside, Esc, the phone's back button, or by dragging the handle down
  let openId = null;
  function openSheet(id) {
    if (openId) document.querySelector(openId).classList.remove('open');
    else history.pushState({ sheet: 1 }, '');
    openId = id; const s = document.querySelector(id);
    s.classList.add('open'); s.querySelector('.panel').scrollTop = 0; document.body.style.overflow = 'hidden';
  }
  function hide() { if (!openId) return; const s = document.querySelector(openId); s.classList.remove('open'); s.querySelector('.panel').style.transform = ''; openId = null; document.body.style.overflow = ''; }
  function closeSheet() { if (!openId) return; history.state && history.state.sheet ? history.back() : hide(); }
  addEventListener('popstate', hide);
  $('#cartbar').addEventListener('click', () => openSheet('#sheet'));
  document.querySelectorAll('.sheet').forEach(s => {
    s.addEventListener('click', e => { if (e.target.closest('[data-close]')) closeSheet(); });
    const panel = s.querySelector('.panel'), grip = s.querySelector('.drag');
    let y0 = null, dy = 0;
    grip.addEventListener('pointerdown', e => { y0 = e.clientY; dy = 0; grip.setPointerCapture(e.pointerId); panel.style.transition = 'none'; });
    grip.addEventListener('pointermove', e => { if (y0 === null) return; dy = Math.max(0, e.clientY - y0); panel.style.transform = `translateY(${dy}px)`; });
    const end = () => { if (y0 === null) return; y0 = null; panel.style.transition = ''; if (dy > 90) closeSheet(); else panel.style.transform = ''; };
    grip.addEventListener('pointerup', end); grip.addEventListener('pointercancel', end);
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeSheet(); });
  document.querySelectorAll('.seg button').forEach(b => b.addEventListener('click', () => { state.type = b.dataset.type; save(); renderCart(); }));

  ['fname', 'fphone', 'faddr', 'fnote'].forEach(id => {
    const el = $('#' + id); el.value = state[id] || '';
    el.addEventListener('input', () => { state[id] = el.value; save(); });
  });

  $('#send').addEventListener('click', () => {
    const err = $('#err'), name = $('#fname').value.trim(), phone = $('#fphone').value.replace(/\s/g, ''), addr = $('#faddr').value.trim();
    if (!name) return err.textContent = 'اكتب اسمك لنعرف لمين الطلب.';
    if (!/^(\+?966|0)?5\d{8}$/.test(phone)) return err.textContent = 'رقم الجوال لازم يكون سعودي، مثل 05xxxxxxxx.';
    if (state.type === 'delivery' && !addr) return err.textContent = 'اكتب عنوان التوصيل أو ابعت رابط موقعك.';
    err.textContent = '';
    const b = branch(), ls = lines(), t = total(ls);
    const msg = [
      `طلب جديد من الموقع — ${b.name} (${b.area})`, '',
      ...ls.map(l => `• ${l.q} × ${l.i.n}${l.names.length ? ' (' + l.names.join('، ') + ')' : ''}${l.note ? ' — ' + l.note : ''} = ${l.q * l.unit} ر.س`), '',
      `المجموع: ${t} ر.س`,
      `الطريقة: ${state.type === 'delivery' ? 'توصيل' : 'استلام من الفرع'}`,
      `الاسم: ${name}`, `الجوال: ${phone}`,
      state.type === 'delivery' ? `العنوان: ${addr}` : '',
      $('#fnote').value.trim() ? `ملاحظات: ${$('#fnote').value.trim()}` : '',
    ].filter(Boolean).join('\n');
    const wa = '966' + b.tel.replace(/^0/, '');
    track('begin_checkout', { currency: 'SAR', value: t, branch: b.area, method: state.type });
    window.open(`https://wa.me/${wa}?text=${encodeURIComponent(msg)}`, '_blank', 'noopener');
  });

  // hero rating: average of the three branches weighted by review count, follows the synced numbers
  const revs = D.branches.reduce((s, b) => s + b.reviews, 0);
  const avg = D.branches.reduce((s, b) => s + b.rating * b.reviews, 0) / revs;
  if ($('#gRate')) $('#gRate').textContent = `★ ${avg.toLocaleString('ar-SA', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} على جوجل`;
  if ($('#gCount')) $('#gCount').textContent = `من ${revs.toLocaleString('ar-SA')} تقييم بالفروع التلاتة`;

  // branches
  $('#brlist').innerHTML = D.branches.map(b => {
    const wa = '966' + b.tel.replace(/^0/, '');
    const pct = Math.round(b.rating / 5 * 100);
    return `<article>
      <h3>${b.name}</h3><div class="area">${b.area}، جدة</div>
      <a class="rate" href="${b.maps}" target="_blank" rel="noopener" aria-label="تقييم ${b.rating} من 5 على خرائط جوجل، ${b.reviews} تقييم">
        <b>${b.rating.toLocaleString('ar-SA')}</b>
        <span class="stars" style="--p:${pct}%"><i></i></span>
        <span class="cnt">${b.reviews.toLocaleString('ar-SA')} تقييم على جوجل</span>
      </a>
      <dl class="facts2">
        <div><dt>العنوان</dt><dd>${b.address}</dd></div>
        <div><dt>الدوام</dt><dd>${b.hours.map(h => `${h[0]}: ${h[1]}`).join('<br>')}</dd></div>
        <div><dt>متوسط السعر</dt><dd>${b.price}</dd></div>
      </dl>
      <ul class="tags">${b.services.map(s => `<li>${s}</li>`).join('')}</ul>
      <div class="row">
        <a class="btn btn-gold" href="tel:${b.tel}">اتصال ${b.tel}</a>
        <a class="btn btn-line" href="https://wa.me/${wa}" target="_blank" rel="noopener">واتساب</a>
        <a class="btn btn-line" href="${b.maps}" target="_blank" rel="noopener">الاتجاهات</a>
      </div>
      ${b.tel2 ? `<div class="tel2">رقم تاني للفرع: <a href="tel:${b.tel2}">${b.tel2}</a></div>` : ''}
    </article>`;
  }).join('');

  // depth: the citadel drifts slower than the page, the arch and the cards lean toward the pointer
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const cit = document.querySelector('.citadel');
  if (!reduce && cit) {
    let tick = false;
    addEventListener('scroll', () => { if (tick) return; tick = true; requestAnimationFrame(() => {
      const y = Math.min(scrollY, innerHeight);
      cit.style.transform = `translateY(${y * 0.35}px) scale(${1 + y / innerHeight * 0.06})`; tick = false; }); }, { passive: true });
  }
  if (!reduce && matchMedia('(hover: hover) and (pointer: fine)').matches) {
    const lean = (el, max) => {
      el.addEventListener('pointermove', e => { const r = el.getBoundingClientRect();
        const x = (e.clientX - r.left) / r.width - .5, y = (e.clientY - r.top) / r.height - .5;
        el.style.transform = `rotateY(${x * max}deg) rotateX(${-y * max}deg)`; });
      el.addEventListener('pointerleave', () => el.style.transform = '');
    };
    const arch = document.getElementById('arch');
    if (arch) { arch.classList.remove('float'); lean(arch, 14); }
    document.querySelectorAll('.tilt').forEach(el => lean(el, 8));
  }

  // hero orbit (طواف): the dishes sit on one circle seen a little from above and glide round it.
  // Nothing fades or jumps: the far plate shrinks and rises behind, the near one grows and comes forward.
  const cards = [...document.querySelectorAll('.orbit .card')];
  if (cards.length > 1) {
    const N = cards.length, STEP = 2 * Math.PI / N, HOLD = 2600, GLIDE = 2400;
    // however many plates: the next one sits ~47% out and at ~68% size, so each stays clearly visible
    const AMP = Math.min(70, 47 / Math.sin(STEP)), K = Math.log(.43) / Math.log((1 + Math.cos(STEP)) / 2);
    const ease = x => x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
    const place = turn => cards.forEach((c, k) => {
      const a = (k - turn) * STEP, near = (1 + Math.cos(a)) / 2;      // 1 = front, 0 = far back
      const x = Math.sin(a) * AMP, y = -(1 - near) * 40, s = .44 + .56 * near ** K;
      c.style.transform = `translate(${x.toFixed(2)}%, ${y.toFixed(2)}%) scale(${s.toFixed(3)})`;
      c.style.zIndex = Math.round(near * 100);
      c.style.filter = `brightness(${(.45 + .55 * near).toFixed(2)})`;
    });
    place(0);
    window.__orbit = place;   // lets a test pin the ring at any point
    if (!reduce) {
      let t = 0, last = performance.now();
      const tick = now => {
        t += Math.min(now - last, 50); last = now;                       // a hidden tab doesn't jump ahead
        const cyc = HOLD + GLIDE, n = Math.floor(t / cyc), r = t % cyc;
        place(n + (r < HOLD ? 0 : ease((r - HOLD) / GLIDE)));
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    }
  }

  // reels: nothing downloads until a video is on screen; weak connections get the light version
  const net = navigator.connection || {};
  const light = net.saveData || /(^|-)2g|3g/.test(net.effectiveType || '') || innerWidth < 500;
  const vio = new IntersectionObserver(es => es.forEach(en => {
    const v = en.target;
    if (en.isIntersecting) {
      v.dataset.on = '1';
      if (!v.src) { v.muted = true; v.autoplay = !reduce; v.src = light ? v.dataset.sd : v.dataset.hd; v.addEventListener('canplay', () => { if (v.dataset.on === '1' && !reduce) v.play().catch(() => {}); }); }
      if (!reduce) v.play().catch(() => {});
    } else { v.dataset.on = ''; if (!v.paused) v.pause(); }
  }), { rootMargin: '200px 0px', threshold: .25 });
  document.querySelectorAll('.reel video').forEach(v => vio.observe(v));
  document.addEventListener('visibilitychange', () => { if (!document.hidden) document.querySelectorAll('.reel video').forEach(v => { if (v.dataset.on === '1' && v.src) v.play().catch(() => {}); }); });

  renderMenu(); renderCart();
})();
