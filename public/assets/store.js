(() => {
  // ------------------------------------------------------------ state + helpers
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const app = $('#app');
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const money = (n) => 'Rs. ' + Number(n || 0).toLocaleString('en-IN');
  const api = async (url, opts) => {
    const r = await fetch(url, opts);
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || 'Something went wrong');
    return j;
  };

  let S = {}; // settings
  let P = []; // products
  let cart = JSON.parse(localStorage.getItem('mw_cart') || '[]');
  const saveCart = () => { localStorage.setItem('mw_cart', JSON.stringify(cart)); updateBagCount(); };

  const stockOf = (p, color, size) => Number(p.stock?.[`${color}|${size}`]) || 0;
  const colorStock = (p, color) => p.sizes.reduce((a, s) => a + stockOf(p, color, s), 0);
  const productById = (id) => P.find((p) => p.id === id);
  const lowAt = () => Number(S.lowStockThreshold ?? 3);

  function visual(p, colorName, { imgIndex = 0, cls = '' } = {}) {
    const c = p.colors.find((x) => x.name === colorName) || p.colors[0] || { hex: '#cccccc' };
    const src = imgIndex === 0 ? c.image || p.images[0] : p.images[imgIndex];
    if (src) return `<img class="${cls}" src="${esc(src)}" alt="${esc(p.name)} in ${esc(c.name || '')}" loading="lazy">`;
    return garmentSVG(p.style, c.hex);
  }

  function toast(msg) {
    const t = $('#toast');
    t.textContent = msg;
    t.classList.add('on');
    clearTimeout(t._t);
    t._t = setTimeout(() => t.classList.remove('on'), 2600);
  }

  // ------------------------------------------------------------ chrome (header / footer)
  function renderChrome() {
    document.title = `${S.storeName} — ${S.tagline || 'Clothing made in Nepal'}`;
    $$('.logo').forEach((l) => (l.textContent = S.storeName));
    const an = $('#announce');
    an.hidden = !S.announcement;
    an.textContent = S.announcement || '';
    const ig = $('#igLink');
    ig.hidden = !S.instagram;
    ig.href = S.instagram || '#';
    $('#navCats').innerHTML = (S.categories || []).map((c) => `<a href="#/shop?cat=${encodeURIComponent(c)}">${esc(c)}</a>`).join('');
    $('#footCats').innerHTML = (S.categories || []).map((c) => `<a href="#/shop?cat=${encodeURIComponent(c)}">${esc(c)}</a>`).join('');
    $('#footTag').textContent = S.tagline || '';
    const contact = [];
    if (S.phone) contact.push(`<a href="tel:${esc(S.phone)}">${esc(S.phone)}</a>`);
    if (S.whatsapp) contact.push(`<a target="_blank" rel="noopener" href="https://wa.me/${esc(S.whatsapp.replace(/\D/g, ''))}">WhatsApp</a>`);
    if (S.email) contact.push(`<a href="mailto:${esc(S.email)}">${esc(S.email)}</a>`);
    if (S.instagram) contact.push(`<a target="_blank" rel="noopener" href="${esc(S.instagram)}">Instagram</a>`);
    if (S.tiktok) contact.push(`<a target="_blank" rel="noopener" href="${esc(S.tiktok)}">TikTok</a>`);
    if (S.facebook) contact.push(`<a target="_blank" rel="noopener" href="${esc(S.facebook)}">Facebook</a>`);
    if (S.address) contact.push(`<span class="muted">${esc(S.address)}</span>`);
    $('#footContact').innerHTML = contact.join('');
    $('#footBottom').innerHTML = `<span>© ${new Date().getFullYear()} ${esc(S.storeName)}. All rights reserved.</span><span>Made with love in Nepal 🇳🇵</span>`;
  }

  function updateBagCount(bump) {
    const n = cart.reduce((a, b) => a + b.qty, 0);
    const el = $('#bagCount');
    el.textContent = n;
    el.hidden = n === 0;
    if (bump) { el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump'); }
  }

  // ------------------------------------------------------------ product card
  function card(p) {
    const first = p.colors.find((c) => colorStock(p, c.name) > 0) || p.colors[0];
    const total = p.totalStock;
    let tag = '';
    if (total === 0) tag = '<span class="tag out">Sold out</span>';
    else if (p.comparePrice > p.price) tag = `<span class="tag sale">-${Math.round((1 - p.price / p.comparePrice) * 100)}%</span>`;
    else if (p.featured) tag = '<span class="tag">New</span>';
    const stockTxt =
      total === 0 ? '<div class="stock-line out">Sold out</div>'
      : total <= lowAt() * 2 ? `<div class="stock-line low">Only ${total} left</div>`
      : `<div class="stock-line">${total} in stock</div>`;
    return `<a class="card" href="#/product/${p.id}">
      <div class="card-img">${tag}${visual(p, first?.name)}</div>
      <div class="card-body">
        <div class="card-name">${esc(p.name)}</div>
        <div class="card-meta">
          <span class="price">${money(p.price)}${p.comparePrice > p.price ? `<s>${money(p.comparePrice)}</s>` : ''}</span>
          <span class="dots">${p.colors.slice(0, 5).map((c) => `<i style="background:${esc(c.hex)}" title="${esc(c.name)}"></i>`).join('')}</span>
        </div>
        ${stockTxt}
      </div>
    </a>`;
  }

  // ------------------------------------------------------------ pages
  function home() {
    const featured = P.filter((p) => p.featured);
    const heroProducts = (featured.length ? featured : P).slice(0, 2);
    const art = S.heroImage
      ? `<div class="stack"><img src="${esc(S.heroImage)}" alt=""></div>`
      : `<div class="stack">${heroProducts.map((p, i) => `<div class="g${i + 1}">${garmentSVG(p.style, p.colors[0]?.hex)}</div>`).join('')}</div>`;
    const words = ['Made in Nepal', 'Heavyweight cotton', 'eSewa · Khalti · Bank', 'Delivery all over Nepal', 'New drops monthly'];
    app.innerHTML = `
      <section class="hero">
        <div class="wrap hero-grid">
          <div>
            ${S.heroKicker ? `<span class="kicker">${esc(S.heroKicker)}</span>` : ''}
            <h1>${esc(S.heroTitle)}</h1>
            <p>${esc(S.heroSubtitle)}</p>
            <div class="hero-cta">
              <a class="btn" href="#/shop">Shop the collection →</a>
              ${S.instagram ? `<a class="btn ghost" target="_blank" rel="noopener" href="${esc(S.instagram)}">Follow on Instagram</a>` : ''}
            </div>
          </div>
          <div class="hero-art">
            <div class="hero-badge">Made<br>in<br>Nepal</div>
            ${art}
          </div>
        </div>
      </section>
      <div class="marquee"><div>${[...words, ...words].map((w) => `<span>${esc(w)}</span>`).join('')}</div></div>
      ${featured.length ? `
      <section class="section wrap">
        <div class="section-head"><h2>Featured</h2><a class="btn ghost" href="#/shop">View all</a></div>
        <div class="grid">${featured.slice(0, 4).map(card).join('')}</div>
      </section>` : ''}
      <section class="section wrap" style="padding-top:${featured.length ? 0 : 64}px">
        <div class="section-head"><h2>All products</h2></div>
        <div class="grid">${P.map(card).join('') || '<p class="muted">New products coming soon.</p>'}</div>
      </section>
      <section class="section wrap" style="padding-top:0">
        <div class="values">
          <div class="value"><svg viewBox="0 0 24 24"><path d="M3 7l9-4 9 4-9 4-9-4z"/><path d="M3 7v10l9 4 9-4V7"/><path d="M12 11v10"/></svg><b>Delivery all over Nepal</b><span class="muted">Inside the Valley in 1–2 days, outside in 3–5 days.</span></div>
          <div class="value"><svg viewBox="0 0 24 24"><rect x="2" y="5" width="20" height="14" rx="3"/><path d="M2 10h20"/></svg><b>Pay your way</b><span class="muted">eSewa, Khalti or direct bank transfer — whatever is easiest.</span></div>
          <div class="value"><svg viewBox="0 0 24 24"><path d="M12 21s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 11c0 5.6-7 10-7 10z"/></svg><b>Made in Nepal</b><span class="muted">Designed and produced locally, in small batches.</span></div>
        </div>
      </section>
      ${S.instagram ? `
      <section class="section wrap" style="padding-top:0">
        <div class="ig-cta">
          <h2>See it worn</h2>
          <p class="muted" style="color:#b8b1a5">New drops, restocks and styling — first on Instagram.</p>
          <a class="btn" target="_blank" rel="noopener" href="${esc(S.instagram)}">@${esc(S.instagram.replace(/\/$/, '').split('/').pop())}</a>
        </div>
      </section>` : ''}`;
  }

  function shop(params) {
    const cat = params.get('cat') || '';
    const sort = params.get('sort') || '';
    let list = P.filter((p) => !cat || p.category === cat);
    if (sort === 'low') list = list.slice().sort((a, b) => a.price - b.price);
    if (sort === 'high') list = list.slice().sort((a, b) => b.price - a.price);
    if (sort === 'stock') list = list.filter((p) => p.totalStock > 0);
    const cats = (S.categories || []).filter((c) => P.some((p) => p.category === c));
    const link = (c, s) => `#/shop?${new URLSearchParams({ ...(c ? { cat: c } : {}), ...(s ? { sort: s } : {}) })}`;
    app.innerHTML = `
      <section class="section wrap">
        <div class="section-head">
          <h1 class="page-title">${esc(cat || 'Shop all')}</h1>
          <select class="chip" onchange="location.hash=this.value" aria-label="Sort">
            <option value="${link(cat, '')}">Sort: Featured</option>
            <option value="${link(cat, 'low')}" ${sort === 'low' ? 'selected' : ''}>Price: low to high</option>
            <option value="${link(cat, 'high')}" ${sort === 'high' ? 'selected' : ''}>Price: high to low</option>
            <option value="${link(cat, 'stock')}" ${sort === 'stock' ? 'selected' : ''}>In stock only</option>
          </select>
        </div>
        <div class="filters" style="margin-bottom:26px">
          <a class="chip ${!cat ? 'on' : ''}" style="display:inline-grid;place-items:center" href="${link('', sort)}">All</a>
          ${cats.map((c) => `<a class="chip ${c === cat ? 'on' : ''}" style="display:inline-grid;place-items:center" href="${link(c, sort)}">${esc(c)}</a>`).join('')}
        </div>
        <div class="grid">${list.map(card).join('') || '<p class="muted">Nothing here yet.</p>'}</div>
      </section>`;
  }

  function productPage(id) {
    const p = productById(id);
    if (!p) { app.innerHTML = `<div class="wrap empty"><h2>Product not found</h2><a class="btn" href="#/shop">Back to shop</a></div>`; return; }
    const st = {
      color: (p.colors.find((c) => colorStock(p, c.name) > 0) || p.colors[0])?.name,
      size: null,
      qty: 1,
      img: 0,
    };
    let shownVisual = '';
    const pick = () => {
      // prefer the first in-stock size for the current colour
      if (!st.size || !p.sizes.includes(st.size)) st.size = p.sizes.find((s) => stockOf(p, st.color, s) > 0) || p.sizes[0];
    };
    pick();

    const draw = () => {
      const left = stockOf(p, st.color, st.size);
      st.qty = Math.max(1, Math.min(st.qty, left || 1));
      const pill =
        left === 0 ? `<span class="stock-pill out">Sold out in ${esc(st.color)} / ${esc(st.size)}</span>`
        : left <= lowAt() ? `<span class="stock-pill low">Hurry — only ${left} left in stock</span>`
        : `<span class="stock-pill">In stock · ${left} available</span>`;
      const thumbs = p.images.length > 1
        ? `<div class="thumbs">${p.images.map((src, i) => `<button class="${st.img === i ? 'on' : ''}" data-img="${i}"><img src="${esc(src)}" alt=""></button>`).join('')}</div>` : '';
      const pay = S.payments || {};
      app.innerHTML = `
        <div class="wrap">
          <div class="crumbs"><a href="#/">Home</a> / <a href="#/shop?cat=${encodeURIComponent(p.category)}">${esc(p.category || 'Shop')}</a> / ${esc(p.name)}</div>
          <div class="pdp">
            <div>
              <div class="gallery-main ${shownVisual !== st.color + st.img ? 'anim' : ''}">${visual(p, st.color, { imgIndex: st.img })}</div>
              ${thumbs}
            </div>
            <div class="pdp-info">
              <span class="kicker">${esc(p.category)}</span>
              <h1>${esc(p.name)}</h1>
              <div class="pdp-price">${money(p.price)}${p.comparePrice > p.price ? `<s>${money(p.comparePrice)}</s><span class="save">Save ${money(p.comparePrice - p.price)}</span>` : ''}</div>

              <div class="opt">
                <div class="opt-label"><span>Colour: <b>${esc(st.color)}</b></span></div>
                <div class="swatches">${p.colors.map((c) => `<button class="swatch ${c.name === st.color ? 'on' : ''} ${colorStock(p, c.name) === 0 ? 'soldout' : ''}" style="background:${esc(c.hex)}" data-color="${esc(c.name)}" title="${esc(c.name)}${colorStock(p, c.name) === 0 ? ' — sold out' : ''}" aria-label="${esc(c.name)}"></button>`).join('')}</div>
              </div>

              <div class="opt">
                <div class="opt-label"><span>Size: <b>${esc(st.size)}</b></span><a href="#" data-size-guide>Size guide</a></div>
                <div class="sizes">${p.sizes.map((s) => `<button class="size ${s === st.size ? 'on' : ''} ${stockOf(p, st.color, s) === 0 ? 'soldout' : ''}" data-size="${esc(s)}" title="${stockOf(p, st.color, s)} in stock">${esc(s)}</button>`).join('')}</div>
              </div>

              ${pill}

              <div class="buy-row">
                <div class="qty"><button data-q="-1" aria-label="Less">−</button><span>${st.qty}</span><button data-q="1" aria-label="More">+</button></div>
                <button class="btn" id="addBtn" ${left === 0 ? 'disabled' : ''}>${left === 0 ? 'Sold out' : 'Add to bag — ' + money(p.price * st.qty)}</button>
              </div>
              <div class="pay-logos">
                ${pay.esewa?.enabled ? '<span class="pay-logo esewa">eSewa</span>' : ''}
                ${pay.khalti?.enabled ? '<span class="pay-logo khalti">Khalti</span>' : ''}
                ${pay.bank?.enabled ? '<span class="pay-logo bank">Bank transfer</span>' : ''}
              </div>

              <div class="details">
                ${p.description ? `<details open><summary>Details</summary><p>${esc(p.description)}</p></details>` : ''}
                <details><summary>Size &amp; fit</summary><p>Available sizes: ${p.sizes.map(esc).join(', ')}.\n${esc(S.sizeNote || '')}</p></details>
                <details><summary>Delivery</summary><p>Inside Kathmandu Valley: ${money(S.shippingInside)}${S.freeShippingOver ? ` (free over ${money(S.freeShippingOver)})` : ''}\nOutside the Valley: ${money(S.shippingOutside)}</p></details>
              </div>
            </div>
          </div>
        </div>`;

      shownVisual = st.color + st.img;
      $$('[data-color]').forEach((b) => (b.onclick = () => {
        st.color = b.dataset.color; st.img = 0;
        if (stockOf(p, st.color, st.size) === 0) st.size = null;
        pick(); draw();
      }));
      $$('[data-size]').forEach((b) => (b.onclick = () => { st.size = b.dataset.size; draw(); }));
      $$('[data-img]').forEach((b) => (b.onclick = () => { st.img = +b.dataset.img; draw(); }));
      $$('[data-q]').forEach((b) => (b.onclick = () => {
        const max = stockOf(p, st.color, st.size);
        const inBag = cart.filter((x) => x.productId === p.id && x.color === st.color && x.size === st.size).reduce((a, b) => a + b.qty, 0);
        const next = st.qty + +b.dataset.q;
        if (next > max - inBag && +b.dataset.q > 0) return toast(`Only ${max} in stock${inBag ? ` (${inBag} already in your bag)` : ''}`);
        st.qty = Math.max(1, next);
        draw();
      }));
      $('#addBtn').onclick = () => addToBag(p, st.color, st.size, st.qty);
    };
    draw();
  }

  function addToBag(p, color, size, qty) {
    const max = stockOf(p, color, size);
    const line = cart.find((x) => x.productId === p.id && x.color === color && x.size === size);
    const have = line ? line.qty : 0;
    if (have + qty > max) return toast(max - have > 0 ? `You can add ${max - have} more — that's all we have` : `You already have all ${max} in your bag`);
    if (line) line.qty += qty;
    else cart.push({ productId: p.id, color, size, qty });
    saveCart();
    updateBagCount(true);
    openBag();
  }

  // ------------------------------------------------------------ bag drawer
  function cartLines() {
    return cart
      .map((it) => {
        const p = productById(it.productId);
        if (!p) return null;
        const max = stockOf(p, it.color, it.size);
        return { ...it, p, max, price: p.price, line: p.price * it.qty };
      })
      .filter(Boolean);
  }
  function totals(zone = 'inside') {
    const lines = cartLines();
    const subtotal = lines.reduce((a, b) => a + b.line, 0);
    let shipping = zone === 'outside' ? Number(S.shippingOutside) : Number(S.shippingInside);
    if (zone === 'inside' && S.freeShippingOver && subtotal >= S.freeShippingOver) shipping = 0;
    return { lines, subtotal, shipping, total: subtotal + shipping };
  }

  function lineHTML(l, i, editable) {
    const over = l.qty > l.max;
    return `<div class="line-item">
      <div class="line-thumb">${visual(l.p, l.color)}${editable ? '' : `<span class="badge">${l.qty}</span>`}</div>
      <div>
        <div class="name">${esc(l.p.name)}</div>
        <div class="var">${esc(l.color)} / ${esc(l.size)}</div>
        ${editable ? `<div class="qty sm" style="display:inline-flex"><button data-dq="${i}|-1">−</button><span>${l.qty}</span><button data-dq="${i}|1">+</button></div>` : ''}
        ${over ? `<div class="warn-note">${l.max === 0 ? 'Sold out — please remove' : `Only ${l.max} left`}</div>` : ''}
      </div>
      <div class="right"><b>${money(l.line)}</b>${editable ? `<button class="link-btn" data-rm="${i}">Remove</button>` : ''}</div>
    </div>`;
  }

  function renderBag() {
    const { lines, subtotal } = totals();
    if (!lines.length) {
      $('#drawerBody').innerHTML = `<div class="empty"><svg viewBox="0 0 24 24"><path d="M5 8h14l-1 12H6L5 8z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/></svg><p>Your bag is empty.</p><a class="btn" href="#/shop" data-close-link>Start shopping</a></div>`;
      $('#drawerFoot').innerHTML = '';
      return;
    }
    $('#drawerBody').innerHTML = lines.map((l, i) => lineHTML(l, i, true)).join('');
    const free = S.freeShippingOver ? Math.max(0, S.freeShippingOver - subtotal) : 0;
    $('#drawerFoot').innerHTML = `
      ${S.freeShippingOver ? `<p class="muted" style="font-size:13px;margin:0 0 10px">${free > 0 ? `Add ${money(free)} more for free delivery inside the Valley` : '🎉 You get free delivery inside the Valley'}</p>` : ''}
      <div class="sum-row"><span>Subtotal</span><b>${money(subtotal)}</b></div>
      <p class="muted" style="font-size:13px;margin:4px 0 14px">Delivery is worked out at checkout.</p>
      <a class="btn block" href="#/checkout" id="toCheckout">Checkout</a>`;
    const bad = lines.some((l) => l.qty > l.max);
    if (bad) { $('#toCheckout').setAttribute('aria-disabled', 'true'); $('#toCheckout').style.opacity = .4; $('#toCheckout').style.pointerEvents = 'none'; }
  }
  function bindLineButtons(root, after) {
    root.onclick = (e) => {
      const dq = e.target.closest('[data-dq]');
      const rm = e.target.closest('[data-rm]');
      if (dq) {
        const [i, d] = dq.dataset.dq.split('|').map(Number);
        const l = cart[i];
        const p = productById(l.productId);
        const max = stockOf(p, l.color, l.size);
        if (d > 0 && l.qty + 1 > max) return toast(`Only ${max} in stock`);
        l.qty += d;
        if (l.qty < 1) cart.splice(i, 1);
        saveCart(); after();
      }
      if (rm) { cart.splice(+rm.dataset.rm, 1); saveCart(); after(); }
      if (e.target.closest('[data-close-link]')) closeAll();
    };
  }
  function openBag() { renderBag(); $('#drawer').classList.add('on'); $('#scrim').classList.add('on'); }
  function closeAll() {
    $('#drawer').classList.remove('on'); $('#scrim').classList.remove('on'); $('#nav').classList.remove('on');
    $('#sizeModal').hidden = true;
  }

  function sizeGuide() {
    const rows = S.sizeChart || [];
    $('#sizeBody').innerHTML = `
      <table class="chart"><thead><tr><th>Size</th><th>Chest</th><th>Length</th><th>Shoulder</th></tr></thead>
      <tbody>${rows.map((r) => `<tr><td>${esc(r.size)}</td><td>${esc(r.chest)}</td><td>${esc(r.length)}</td><td>${esc(r.shoulder)}</td></tr>`).join('')}</tbody></table>
      <p class="muted" style="font-size:14px;margin:16px 0 0">${esc(S.sizeNote || '')}</p>`;
    $('#sizeModal').hidden = false;
  }

  // ------------------------------------------------------------ checkout
  function checkout(params) {
    const saved = JSON.parse(localStorage.getItem('mw_customer') || '{}');
    const pay = S.payments || {};
    const methods = [
      pay.esewa?.enabled && { id: 'esewa', name: 'eSewa', desc: 'Pay instantly with your eSewa wallet', mark: '<span class="pay-mark esewa">eSewa</span>' },
      pay.khalti?.enabled && { id: 'khalti', name: 'Khalti', desc: 'Pay with Khalti wallet, mobile banking or cards', mark: '<span class="pay-mark khalti">Khalti</span>' },
      pay.bank?.enabled && { id: 'bank', name: 'Bank transfer / QR', desc: 'Transfer to our account and upload the screenshot', mark: '<span class="pay-mark bank"><svg viewBox="0 0 24 24"><path d="M3 10l9-6 9 6M5 10v8M19 10v8M9 10v8M15 10v8M3 20h18"/></svg></span>' },
    ].filter(Boolean);
    const st = { zone: saved.zone || 'inside', method: methods[0]?.id, proof: null };

    if (!cartLines().length) {
      app.innerHTML = `<div class="wrap empty" style="padding:100px 0"><h2>Your bag is empty</h2><a class="btn" href="#/shop">Go shopping</a></div>`;
      return;
    }
    const err = params.get('error');
    const f = (name, label, attrs = '', cls = '') =>
      `<div class="field ${cls}"><label for="f_${name}">${label}</label><input id="f_${name}" name="${name}" value="${esc(saved[name] || '')}" ${attrs}></div>`;

    app.innerHTML = `
      <div class="wrap">
        <div class="crumbs"><a href="#/">Home</a> / Checkout</div>
        <h1 class="page-title">Checkout</h1>
        <form class="checkout" id="coForm" novalidate>
          <div>
            ${err ? `<div class="alert">${esc(err)}</div>` : ''}
            <div class="alert" id="formErr" hidden></div>
            <div class="panel">
              <h3><span class="n">1</span>Contact</h3>
              <div class="fields">
                ${f('name', 'Full name *', 'required autocomplete="name"', 'full')}
                ${f('phone', 'Mobile number *', 'required inputmode="tel" autocomplete="tel" placeholder="98XXXXXXXX"')}
                ${f('email', 'Email (optional)', 'type="email" autocomplete="email"')}
              </div>
            </div>
            <div class="panel">
              <h3><span class="n">2</span>Delivery</h3>
              <div class="radio-cards" style="margin-bottom:16px">
                <label class="radio-card"><input type="radio" name="zone" value="inside" ${st.zone === 'inside' ? 'checked' : ''}><span class="rc-main"><b>Inside Kathmandu Valley</b><small>Kathmandu, Lalitpur, Bhaktapur · 1–2 days</small></span><b id="zIn"></b></label>
                <label class="radio-card"><input type="radio" name="zone" value="outside" ${st.zone === 'outside' ? 'checked' : ''}><span class="rc-main"><b>Outside the Valley</b><small>Anywhere in Nepal · 3–5 days</small></span><b>${money(S.shippingOutside)}</b></label>
              </div>
              <div class="fields">
                ${f('city', 'City / District *', 'required autocomplete="address-level2"')}
                ${f('address', 'Area, street, house *', 'required autocomplete="street-address"')}
                ${f('landmark', 'Nearby landmark', 'placeholder="Helps our rider find you"', 'full')}
                <div class="field full"><label for="f_note">Order note</label><textarea id="f_note" name="note" placeholder="Anything we should know?"></textarea></div>
              </div>
            </div>
            <div class="panel">
              <h3><span class="n">3</span>Payment</h3>
              ${methods.length ? `<div class="radio-cards">${methods.map((m) => `
                <label class="radio-card"><input type="radio" name="method" value="${m.id}" ${m.id === st.method ? 'checked' : ''}>${m.mark}<span class="rc-main"><b>${m.name}</b><small>${m.desc}</small></span></label>`).join('')}</div>`
                : '<p class="muted">Online payment is being set up. Please contact us on Instagram to order.</p>'}
              <div id="bankBox"></div>
            </div>
          </div>
          <aside class="summary">
            <div class="panel">
              <h3>Order summary</h3>
              <div id="sumLines"></div>
              <div id="sumTotals" style="margin-top:14px"></div>
              <button class="btn block" id="placeBtn" style="margin-top:18px" ${methods.length ? '' : 'disabled'}>Place order</button>
              <div class="secure"><svg viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>Payments are verified directly with eSewa / Khalti</div>
            </div>
          </aside>
        </form>
      </div>`;

    const form = $('#coForm');
    const drawSummary = () => {
      const t = totals(st.zone);
      $('#sumLines').innerHTML = t.lines.map((l, i) => lineHTML(l, i, false)).join('');
      $('#zIn').textContent = S.freeShippingOver && t.subtotal >= S.freeShippingOver ? 'Free' : money(S.shippingInside);
      $('#sumTotals').innerHTML = `
        <div class="sum-row"><span>Subtotal</span><span>${money(t.subtotal)}</span></div>
        <div class="sum-row"><span>Delivery</span><span>${t.shipping ? money(t.shipping) : 'Free'}</span></div>
        <div class="sum-row total"><span>Total</span><span>${money(t.total)}</span></div>`;
      $('#placeBtn').innerHTML = st.method === 'esewa' ? `Pay ${money(t.total)} with eSewa` : st.method === 'khalti' ? `Pay ${money(t.total)} with Khalti` : `Place order — ${money(t.total)}`;
      return t;
    };
    const drawBank = () => {
      const b = pay.bank;
      if (st.method !== 'bank') { $('#bankBox').innerHTML = ''; return; }
      const t = totals(st.zone);
      $('#bankBox').innerHTML = `<div class="bank-box">
        <div class="bank-grid">
          <dl>
            <dt>Amount</dt><dd>${money(t.total)}</dd>
            <dt>Bank</dt><dd>${esc(b.bankName)}</dd>
            <dt>Account name</dt><dd>${esc(b.accountName)}</dd>
            <dt>Account no.</dt><dd>${esc(b.accountNumber)} <button type="button" class="link-btn copy" data-copy="${esc(b.accountNumber)}">Copy</button></dd>
            ${b.branch ? `<dt>Branch</dt><dd>${esc(b.branch)}</dd>` : ''}
          </dl>
          ${b.qrImage ? `<img class="qr" src="${esc(b.qrImage)}" alt="Payment QR code">` : ''}
        </div>
        ${b.note ? `<p class="muted" style="font-size:13px;margin:14px 0 0">${esc(b.note)}</p>` : ''}
        <label class="upload" id="upl">
          <input type="file" accept="image/*" id="proof" hidden>
          ${st.proof ? `<img src="${URL.createObjectURL(st.proof)}" alt=""><span><b>Screenshot added</b><br><small class="muted">${esc(st.proof.name)} · tap to change</small></span>`
            : `<svg viewBox="0 0 24 24"><path d="M12 16V4M7 9l5-5 5 5"/><path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3"/></svg><span><b>Upload payment screenshot *</b><br><small class="muted">JPG or PNG, up to 8 MB</small></span>`}
        </label>
        <div class="field" style="margin-top:12px"><label for="f_ref">Transaction ID / remarks (optional)</label><input id="f_ref" name="bankReference"></div>
      </div>`;
      $('#proof').onchange = (e) => { st.proof = e.target.files[0] || null; drawBank(); };
      $$('[data-copy]').forEach((b) => (b.onclick = () => { navigator.clipboard?.writeText(b.dataset.copy); toast('Account number copied'); }));
    };
    form.addEventListener('change', (e) => {
      if (e.target.name === 'zone') { st.zone = e.target.value; drawSummary(); drawBank(); }
      if (e.target.name === 'method') { st.method = e.target.value; drawSummary(); drawBank(); }
    });
    drawSummary();
    drawBank();

    form.onsubmit = async (e) => {
      e.preventDefault();
      const fd = new FormData(form);
      const customer = Object.fromEntries(['name', 'phone', 'email', 'city', 'address', 'landmark', 'note'].map((k) => [k, (fd.get(k) || '').toString().trim()]));
      const errBox = $('#formErr');
      const fail = (m) => { errBox.textContent = m; errBox.hidden = false; errBox.scrollIntoView({ behavior: 'smooth', block: 'center' }); };
      if (!customer.name || !customer.city || !customer.address) return fail('Please fill in your name and full delivery address.');
      if (!/^(\+?977)?9\d{9}$/.test(customer.phone.replace(/[\s-]/g, ''))) return fail('Please enter a valid 10-digit mobile number starting with 9.');
      if (st.method === 'bank' && !st.proof) return fail('Please upload a screenshot of your bank transfer.');
      const t = totals(st.zone);
      if (t.lines.some((l) => l.qty > l.max)) return fail('Some items in your bag are no longer available in that quantity. Please update your bag.');
      errBox.hidden = true;
      localStorage.setItem('mw_customer', JSON.stringify({ ...customer, note: '', zone: st.zone }));

      const body = new FormData();
      body.append('order', JSON.stringify({
        customer: { ...customer, phone: customer.phone.replace(/[\s-]/g, '') },
        zone: st.zone,
        paymentMethod: st.method,
        bankReference: fd.get('bankReference') || '',
        items: cart,
      }));
      if (st.proof) body.append('paymentProof', st.proof);

      const btn = $('#placeBtn');
      btn.disabled = true;
      btn.innerHTML = `<span class="spinner"></span> ${st.method === 'bank' ? 'Placing order…' : 'Connecting to ' + (st.method === 'esewa' ? 'eSewa' : 'Khalti') + '…'}`;
      try {
        const r = await api('/api/orders', { method: 'POST', body });
        const n = r.next;
        if (n.type === 'form') {
          const f2 = document.createElement('form');
          f2.method = 'POST';
          f2.action = n.action;
          for (const [k, v] of Object.entries(n.fields)) {
            const i = document.createElement('input');
            i.type = 'hidden'; i.name = k; i.value = v; f2.appendChild(i);
          }
          document.body.appendChild(f2);
          f2.submit();
        } else {
          location.href = n.url;
        }
      } catch (ex) {
        btn.disabled = false;
        drawSummary();
        fail(ex.message);
        // refresh stock so the bag shows what's left
        P = await api('/api/products').catch(() => P);
        drawSummary();
      }
    };
  }

  // ------------------------------------------------------------ thank you
  async function thankYou(id, token) {
    app.innerHTML = `<div class="ty"><div class="skeleton" style="width:120px;height:120px;border-radius:50%"></div></div>`;
    let o;
    try { o = await api(`/api/orders/${id}/${token}`); }
    catch { app.innerHTML = `<div class="wrap empty" style="padding:100px 0"><h2>Order not found</h2><a class="btn" href="#/">Back home</a></div>`; return; }

    if (!['paid', 'pending_verification', 'processing', 'shipped', 'delivered'].includes(o.status)) {
      app.innerHTML = `<div class="wrap empty" style="padding:100px 0"><h2>Payment not completed</h2><p>Order #${o.number} is ${esc(o.status.replace(/_/g, ' '))}. Your bag is still saved.</p><a class="btn" href="#/checkout">Try again</a></div>`;
      return;
    }
    cart = [];
    saveCart();

    const pending = o.status === 'pending_verification';
    const title = ['Thank', 'you', 'for', 'buyinggg!'];
    let d = 0.2;
    const h1 = title.map((w, wi) => `<span class="w">${[...w].map((ch) => {
      d += 0.05;
      return `<span class="ch ${wi === 3 ? 'accent' : ''}" style="animation-delay:${(d + 0.9).toFixed(2)}s,${(d + 1.6).toFixed(2)}s">${esc(ch)}</span>`;
    }).join('')}</span>`).join(' ');
    const method = { esewa: 'eSewa', khalti: 'Khalti', bank: 'Bank transfer' }[o.payment.method];
    const bagSVG = '<svg viewBox="0 0 24 24"><path d="M5 8h14l-1 12H6L5 8z"/><path d="M9 8V6a3 3 0 0 1 6 0v2" fill="none"/></svg>';

    app.innerHTML = `
      <section class="ty">
        <canvas id="confetti"></canvas>
        <div class="bag-fly" style="left:8%;top:18%">${bagSVG}</div>
        <div class="bag-fly" style="right:10%;top:30%;animation-delay:-2s;width:40px">${bagSVG}</div>
        <div class="bag-fly" style="left:14%;bottom:14%;animation-delay:-4s;width:34px">${bagSVG}</div>
        <div class="ty-inner">
          <div class="ty-check"><svg viewBox="0 0 120 120"><circle class="bg" cx="60" cy="60" r="54"/><circle cx="60" cy="60" r="54"/><path d="M38 62 l15 15 l30 -32"/></svg></div>
          <h1>${h1}</h1>
          <p class="sub">${pending
            ? `Your order is in, ${esc(o.customer.name.split(' ')[0])}! We'll check your bank transfer and confirm shortly.`
            : `Your payment went through, ${esc(o.customer.name.split(' ')[0])}. We're packing your order with love.`}</p>
          <div class="panel ty-card">
            <div class="ty-meta">
              <div><small>Order</small><b>#${o.number}</b></div>
              <div><small>Total</small><b>${money(o.total)}</b></div>
              <div><small>Payment</small><b>${method}</b><br><span class="status-chip ${pending ? 'pending' : ''}">${pending ? 'Verifying' : 'Paid'}</span></div>
            </div>
            ${o.items.map((it) => `<div class="line-item" style="grid-template-columns:56px 1fr auto">
              <div class="line-thumb" style="width:56px;height:66px">${it.image ? `<img src="${esc(it.image)}" alt="">` : garmentSVG(it.style, it.hex)}</div>
              <div><div class="name">${esc(it.name)}</div><div class="var">${esc(it.color)} / ${esc(it.size)} × ${it.qty}</div></div>
              <div class="right"><b>${money(it.price * it.qty)}</b></div></div>`).join('')}
            <p class="muted" style="font-size:14px;margin:14px 0 0">Delivering to ${esc(o.customer.address)}, ${esc(o.customer.city)}. We'll call you on ${esc(o.customer.phone)} before delivery.</p>
          </div>
          <div class="ty-actions">
            <a class="btn" href="#/shop">Continue shopping</a>
            ${S.instagram ? `<a class="btn ghost" target="_blank" rel="noopener" href="${esc(S.instagram)}">Tag us on Instagram</a>` : ''}
          </div>
        </div>
      </section>`;
    confetti($('#confetti'));
  }

  function confetti(canvas) {
    const ctx = canvas.getContext('2d');
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const resize = () => { canvas.width = innerWidth * dpr; canvas.height = innerHeight * dpr; };
    resize();
    addEventListener('resize', resize);
    const colors = ['#8e1b24', '#151412', '#60bb46', '#5c2d91', '#e2b04a', '#f3efe7', '#b8323d'];
    const parts = [];
    const burst = (x, y, n, spread) => {
      for (let i = 0; i < n; i++) {
        const a = -Math.PI / 2 + (Math.random() - 0.5) * spread;
        const v = (8 + Math.random() * 12) * dpr;
        parts.push({
          x: x * dpr, y: y * dpr, vx: Math.cos(a) * v, vy: Math.sin(a) * v,
          w: (6 + Math.random() * 7) * dpr, h: (8 + Math.random() * 10) * dpr,
          r: Math.random() * 6, vr: (Math.random() - 0.5) * 0.4, c: colors[(Math.random() * colors.length) | 0],
          shape: Math.random() < 0.25 ? 'circle' : 'rect', life: 0,
        });
      }
    };
    setTimeout(() => { burst(innerWidth * 0.5, innerHeight * 0.45, 160, Math.PI * 1.2); }, 900);
    setTimeout(() => { burst(0, innerHeight * 0.8, 90, Math.PI * 0.6); burst(innerWidth, innerHeight * 0.8, 90, Math.PI * 0.6); }, 1500);
    setTimeout(() => { burst(innerWidth * 0.5, innerHeight, 120, Math.PI * 0.8); }, 2600);
    const fall = setInterval(() => {
      for (let i = 0; i < 4; i++) parts.push({ x: Math.random() * canvas.width, y: -20, vx: (Math.random() - 0.5) * 2, vy: 2 * dpr, w: 8 * dpr, h: 11 * dpr, r: 0, vr: 0.1, c: colors[(Math.random() * colors.length) | 0], shape: 'rect', life: 0 });
    }, 60);
    setTimeout(() => clearInterval(fall), 5500);
    const start = performance.now();
    (function tick(t) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      for (const p of parts) {
        p.life++;
        p.vx *= 0.985; p.vy = p.vy * 0.985 + 0.32 * dpr; p.x += p.vx + Math.sin((p.life + p.r * 10) / 12) * dpr * 0.8; p.y += p.vy; p.r += p.vr;
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r); ctx.fillStyle = p.c;
        if (p.shape === 'circle') { ctx.beginPath(); ctx.arc(0, 0, p.w / 2, 0, 7); ctx.fill(); }
        else { ctx.scale(1, Math.cos(p.life / 6)); ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h); }
        ctx.restore();
      }
      for (let i = parts.length - 1; i >= 0; i--) if (parts[i].y > canvas.height + 40) parts.splice(i, 1);
      if (t - start < 12000 && (parts.length || t - start < 6000) && document.body.contains(canvas)) requestAnimationFrame(tick);
      else ctx.clearRect(0, 0, canvas.width, canvas.height);
    })(start);
  }

  // ------------------------------------------------------------ router
  function route() {
    closeAll();
    const raw = location.hash.replace(/^#\/?/, '');
    const [path, query] = raw.split('?');
    const parts = path.split('/').filter(Boolean);
    const params = new URLSearchParams(query || '');
    $$('.nav a').forEach((a) => a.classList.toggle('on', a.getAttribute('href') === location.hash));
    if (parts[0] === 'shop') shop(params);
    else if (parts[0] === 'product') productPage(parts[1]);
    else if (parts[0] === 'checkout') checkout(params);
    else if (parts[0] === 'thank-you') thankYou(parts[1], parts[2]);
    else home();
    scrollTo({ top: 0, behavior: 'instant' });
  }

  // ------------------------------------------------------------ boot
  document.addEventListener('click', (e) => {
    if (e.target.closest('[data-size-guide]')) { e.preventDefault(); sizeGuide(); }
    if (e.target.closest('[data-close]') || e.target === $('#sizeModal')) closeAll();
  });
  document.addEventListener('keydown', (e) => e.key === 'Escape' && closeAll());
  $('#scrim').onclick = closeAll;
  $('#bagBtn').onclick = openBag;
  $('#menuBtn').onclick = () => { $('#nav').classList.add('on'); $('#scrim').classList.add('on'); };
  bindLineButtons($('#drawerBody'), renderBag);
  addEventListener('hashchange', route);

  (async () => {
    app.innerHTML = `<div class="wrap section"><div class="grid">${'<div class="skeleton" style="aspect-ratio:4/5"></div>'.repeat(4)}</div></div>`;
    try {
      [S, P] = await Promise.all([api('/api/settings'), api('/api/products')]);
    } catch {
      app.innerHTML = '<div class="wrap empty">Could not load the store. Please refresh.</div>';
      return;
    }
    // drop bag lines for products that were removed
    cart = cart.filter((it) => P.some((p) => p.id === it.productId));
    saveCart();
    renderChrome();
    route();
  })();
})();
