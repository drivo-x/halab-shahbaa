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
    get: () => { try { return JSON.parse(localStorage.getItem('shahba_cart') || '{}'); } catch { return {}; } },
    set: v => localStorage.setItem('shahba_cart', JSON.stringify(v)),
  };
  let state = Object.assign({ branch: 'naseem', items: {}, type: 'delivery' }, store.get());
  const save = () => store.set(state);
  const branch = () => D.branches.find(b => b.key === state.branch);
  const itemIndex = () => {
    const m = {};
    D.menus[state.branch].forEach(c => c.items.forEach(i => m[i.id] = i));
    return m;
  };

  // branch switcher
  const bs = $('#bswitch');
  D.branches.forEach(b => {
    const btn = document.createElement('button');
    btn.type = 'button'; btn.dataset.key = b.key;
    btn.textContent = b.key === 'shawarma' ? 'فرع الشاورما' : `${b.area}`;
    btn.addEventListener('click', () => {
      if (state.branch === b.key) return;
      if (Object.keys(state.items).length && !confirm('بتغيير الفرع رح ينمسح طلبك الحالي. متأكد؟')) return;
      state.branch = b.key; state.items = {}; save(); renderMenu(); renderCart();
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
            <div><h4>${i.n}</h4><div class="pr">${i.p ? fmt(i.p) : '<small>حسب الطلب</small>'}</div></div>
            <div class="qty">${qtyHtml(i.id)}</div>
          </div>`).join('')}
        </div>
      </div>`).join('');
    watchChips();
  }
  const qtyHtml = id => {
    const q = state.items[id] || 0;
    return q ? `<button class="minus" data-dec="${id}" aria-label="أنقص">−</button><output>${q}</output><button class="add" data-inc="${id}" aria-label="زيد">+</button>`
             : `<button class="add" data-inc="${id}" aria-label="أضف للطلب">+</button>`;
  };
  function bump(id, d) {
    const q = (state.items[id] || 0) + d;
    if (q <= 0) delete state.items[id]; else state.items[id] = q;
    if (d > 0) { const it = itemIndex()[id]; it && track('add_to_cart', { currency: 'SAR', value: it.p, items: [{ item_name: it.n, price: it.p }] }); }
    save();
    document.querySelectorAll(`.item[data-id="${id}"] .qty`).forEach(el => el.innerHTML = qtyHtml(id));
    renderCart();
  }
  document.addEventListener('click', e => {
    const inc = e.target.closest('[data-inc]'), dec = e.target.closest('[data-dec]');
    if (inc) bump(+inc.dataset.inc, 1);
    if (dec) bump(+dec.dataset.dec, -1);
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
    return Object.entries(state.items).map(([id, q]) => ({ i: idx[id], q })).filter(l => l.i);
  }
  function renderCart() {
    const ls = lines(), n = ls.reduce((s, l) => s + l.q, 0), t = ls.reduce((s, l) => s + l.q * l.i.p, 0);
    $('#cartbar').classList.toggle('show', n > 0);
    $('#cbn').textContent = n; $('#cbt').textContent = fmt(t); $('#tot').textContent = fmt(t);
    const b = branch();
    $('#sheetBranch').textContent = `${b.name}، ${b.area}`;
    $('#lines').innerHTML = ls.length ? ls.map(l => `<li><div><div class="t">${l.i.n}</div><div class="s">${fmt(l.i.p)} للواحد</div></div>
      <div class="qty"><button class="minus" data-dec="${l.i.id}" aria-label="أنقص">−</button><output>${l.q}</output><button class="add" data-inc="${l.i.id}" aria-label="زيد">+</button></div>
      <b>${fmt(l.q * l.i.p)}</b></li>`).join('') : '<li class="empty">طلبك فاضي. ضيف أطباق من المنيو.</li>';
    document.querySelectorAll('.seg button').forEach(x => x.setAttribute('aria-pressed', x.dataset.type === state.type));
    $('#addrWrap').style.display = state.type === 'delivery' ? '' : 'none';
    if (!n) close();
  }
  const open = () => { $('#sheet').classList.add('open'); document.body.style.overflow = 'hidden'; $('#sheet .panel').focus?.(); };
  const close = () => { $('#sheet').classList.remove('open'); document.body.style.overflow = ''; };
  $('#cartbar').addEventListener('click', open);
  $('#sheet').addEventListener('click', e => { if (e.target.dataset.close !== undefined) close(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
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
    const b = branch(), ls = lines(), t = ls.reduce((s, l) => s + l.q * l.i.p, 0);
    const msg = [
      `طلب جديد من الموقع — ${b.name} (${b.area})`, '',
      ...ls.map(l => `• ${l.q} × ${l.i.n} = ${l.q * l.i.p} ر.س`), '',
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

  // reels: nothing downloads until a video is on screen; weak connections get the light version
  const net = navigator.connection || {};
  const light = net.saveData || /(^|-)2g|3g/.test(net.effectiveType || '') || innerWidth < 500;
  const vio = new IntersectionObserver(es => es.forEach(en => {
    const v = en.target;
    if (en.isIntersecting) {
      v.dataset.on = '1';
      if (!v.src) { v.muted = true; v.autoplay = !matchMedia('(prefers-reduced-motion: reduce)').matches; v.src = light ? v.dataset.sd : v.dataset.hd; v.addEventListener('canplay', () => { if (v.dataset.on === '1' && !matchMedia('(prefers-reduced-motion: reduce)').matches) v.play().catch(() => {}); }); }
      if (!matchMedia('(prefers-reduced-motion: reduce)').matches) v.play().catch(() => {});
    } else { v.dataset.on = ''; if (!v.paused) v.pause(); }
  }), { rootMargin: '200px 0px', threshold: .25 });
  document.querySelectorAll('.reel video').forEach(v => vio.observe(v));
  document.addEventListener('visibilitychange', () => { if (!document.hidden) document.querySelectorAll('.reel video').forEach(v => { if (v.dataset.on === '1' && v.src) v.play().catch(() => {}); }); });

  renderMenu(); renderCart();
})();




