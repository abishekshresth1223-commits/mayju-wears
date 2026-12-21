(() => {
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const main = $('#main');
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const money = (n) => 'Rs. ' + Number(n || 0).toLocaleString('en-IN');
  const when = (d) => new Date(d).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

  async function api(url, opts = {}) {
    const o = { ...opts, headers: { ...(opts.body && !(opts.body instanceof FormData) ? { 'Content-Type': 'application/json' } : {}) } };
    if (o.body && !(o.body instanceof FormData) && typeof o.body !== 'string') o.body = JSON.stringify(o.body);
    const r = await fetch(url, o);
    const j = await r.json().catch(() => ({}));
    if (r.status === 401 && !url.endsWith('/login')) { showLogin(); throw new Error('Please log in'); }
    if (!r.ok) throw new Error(j.error || 'Request failed');
    return j;
  }
  function toast(msg, bad) {
    const t = $('#toast');
    t.textContent = msg;
    t.className = 'toast on' + (bad ? ' bad' : '');
    clearTimeout(t._t);
    t._t = setTimeout(() => (t.className = 'toast'), 2800);
  }
  async function uploadImage(file) {
    const fd = new FormData();
    fd.append('image', file);
    return (await api('/api/admin/upload', { method: 'POST', body: fd })).url;
  }
  function pickImage(multiple = false) {
    return new Promise((res) => {
      const i = document.createElement('input');
      i.type = 'file'; i.accept = 'image/*'; i.multiple = multiple;
      i.onchange = () => res([...i.files]);
      i.click();
    });
  }
  const STATUS = {
    awaiting_payment: ['Awaiting payment', 'b-mute'],
    pending_verification: ['Verify bank payment', 'b-warn'],
    paid: ['Paid — to pack', 'b-info'],
    processing: ['Processing', 'b-info'],
    shipped: ['Shipped', 'b-info'],
    delivered: ['Delivered', 'b-ok'],
    cancelled: ['Cancelled', 'b-bad'],
    failed: ['Payment failed', 'b-bad'],
    expired: ['Expired', 'b-mute'],
  };
  const badge = (s) => `<span class="badge ${STATUS[s]?.[1] || 'b-mute'}">${STATUS[s]?.[0] || esc(s)}</span>`;
  const METHOD = { esewa: 'eSewa', khalti: 'Khalti', bank: 'Bank transfer' };

  let SETTINGS = null;
  let PRODUCTS = [];

  // -------------------------------------------------------------- auth
  function showLogin() { $('#shell').hidden = true; $('#login').hidden = false; }
  $('#loginForm').onsubmit = async (e) => {
    e.preventDefault();
    try {
      await api('/api/admin/login', { method: 'POST', body: { password: e.target.password.value } });
      e.target.reset();
      start();
    } catch (ex) { $('#loginErr').textContent = ex.message; }
  };
  $('#logout').onclick = async () => { await api('/api/admin/logout', { method: 'POST' }); showLogin(); };

  // -------------------------------------------------------------- router
  function route() {
    const tab = location.hash.slice(1) || 'dashboard';
    $$('.side nav a').forEach((a) => a.classList.toggle('on', a.dataset.tab === tab));
    ({ dashboard, products: productsTab, orders: ordersTab, settings: settingsTab }[tab] || dashboard)();
  }
  addEventListener('hashchange', route);

  async function start() {
    $('#login').hidden = true;
    $('#shell').hidden = false;
    SETTINGS = await api('/api/admin/settings');
    route();
    refreshBadge();
  }
  async function refreshBadge() {
    try {
      const s = await api('/api/admin/stats');
      const b = $('#ordersBadge');
      b.hidden = !s.needsAction;
      b.textContent = s.needsAction;
    } catch {}
  }

  // -------------------------------------------------------------- dashboard
  async function dashboard() {
    main.innerHTML = '<div class="head"><h1>Dashboard</h1></div><p class="muted">Loading…</p>';
    const s = await api('/api/admin/stats');
    main.innerHTML = `
      <div class="head"><h1>Dashboard</h1><a class="btn" href="#products" id="dashAdd">+ Add product</a></div>
      ${!SETTINGS.payments.khalti.secretKey && SETTINGS.payments.khalti.enabled ? '<div class="note">Khalti is switched on but has no secret key yet, so it is hidden at checkout. Add the key in <a href="#settings"><u>Settings → Payments</u></a>.</div>' : ''}
      ${SETTINGS.payments.esewa.mode === 'test' && SETTINGS.payments.esewa.enabled ? '<div class="note info">eSewa is in <b>test mode</b> — real money is not collected. Switch to live in Settings → Payments once eSewa gives you your merchant code and secret key.</div>' : ''}
      <div class="cards">
        <div class="stat"><small>Revenue (paid orders)</small><b>${money(s.revenue)}</b></div>
        <div class="stat"><small>Paid orders</small><b>${s.ordersTotal}</b></div>
        <div class="stat"><small>Need your action</small><b style="color:${s.needsAction ? 'var(--accent)' : 'inherit'}">${s.needsAction}</b></div>
        <div class="stat"><small>Units in stock</small><b>${s.unitsInStock}</b></div>
      </div>
      <div class="two">
        <div class="box">
          <h2>Recent orders</h2>
          ${s.recent.length ? `<table><tbody>${s.recent.map((o) => `
            <tr class="click" data-order="${o.id}"><td><b>#${o.number}</b><br><small class="muted">${when(o.createdAt)}</small></td>
            <td>${esc(o.customer.name)}</td><td>${money(o.total)}</td><td>${badge(o.status)}</td></tr>`).join('')}</tbody></table>`
            : '<p class="empty">No orders yet.</p>'}
        </div>
        <div class="box">
          <h2>Low stock (≤ ${SETTINGS.lowStockThreshold})</h2>
          ${s.lowStock.length ? `<table><tbody>${s.lowStock.map((l) => `
            <tr class="click" data-product="${l.id}"><td>${esc(l.name)}</td><td class="muted">${esc(l.color)} / ${esc(l.size)}</td>
            <td><span class="badge ${l.qty === 0 ? 'b-bad' : 'b-warn'}">${l.qty === 0 ? 'Sold out' : l.qty + ' left'}</span></td></tr>`).join('')}</tbody></table>`
            : '<p class="empty">Everything is well stocked.</p>'}
        </div>
      </div>`;
    $('#dashAdd').onclick = (e) => { e.preventDefault(); location.hash = 'products'; setTimeout(() => editProduct(null), 50); };
    $$('[data-order]').forEach((r) => (r.onclick = async () => openOrder((await api('/api/admin/orders')).find((o) => o.id === r.dataset.order))));
    $$('[data-product]').forEach((r) => (r.onclick = async () => {
      PRODUCTS = await api('/api/admin/products');
      editProduct(PRODUCTS.find((p) => p.id === r.dataset.product));
    }));
  }

  // -------------------------------------------------------------- products
  async function productsTab() {
    main.innerHTML = '<div class="head"><h1>Products</h1></div><p class="muted">Loading…</p>';
    PRODUCTS = await api('/api/admin/products');
    const draw = (q = '', cat = '') => {
      const list = PRODUCTS.filter((p) => (!q || p.name.toLowerCase().includes(q.toLowerCase())) && (!cat || p.category === cat));
      $('#plist').innerHTML = list.length ? `<table>
        <thead><tr><th></th><th>Product</th><th class="hide-sm">Colours</th><th>Price</th><th>Stock</th><th>Visible</th><th></th></tr></thead>
        <tbody>${list.map((p) => {
          const c = p.colors[0] || { hex: '#ccc' };
          const img = c.image || p.images[0];
          const low = p.totalStock <= SETTINGS.lowStockThreshold;
          return `<tr class="click" data-id="${p.id}">
            <td><div class="thumb">${img ? `<img src="${esc(img)}" alt="">` : garmentSVG(p.style, c.hex)}</div></td>
            <td><b>${esc(p.name)}</b>${p.featured ? ' <span class="badge b-info">Featured</span>' : ''}<br><small class="muted">${esc(p.category)} · ${p.sizes.map(esc).join(', ')}</small></td>
            <td class="hide-sm dots">${p.colors.map((c) => `<i style="background:${esc(c.hex)}" title="${esc(c.name)}"></i>`).join('')}</td>
            <td>${money(p.price)}${p.comparePrice ? `<br><small class="muted"><s>${money(p.comparePrice)}</s></small>` : ''}</td>
            <td><span class="badge ${p.totalStock === 0 ? 'b-bad' : low ? 'b-warn' : 'b-ok'}">${p.totalStock === 0 ? 'Sold out' : p.totalStock + ' units'}</span></td>
            <td><label class="switch" data-stop><input type="checkbox" data-active="${p.id}" ${p.active ? 'checked' : ''}><span></span></label></td>
            <td><button class="btn ghost sm">Edit</button></td>
          </tr>`;
        }).join('')}</tbody></table>` : '<p class="empty">No products found.</p>';
      $$('#plist tr[data-id]').forEach((r) => (r.onclick = (e) => { if (!e.target.closest('[data-stop]')) editProduct(PRODUCTS.find((p) => p.id === r.dataset.id)); }));
      $$('[data-active]').forEach((i) => (i.onchange = async () => {
        const p = PRODUCTS.find((x) => x.id === i.dataset.active);
        p.active = i.checked;
        await api('/api/admin/products/' + p.id, { method: 'PUT', body: p });
        toast(p.active ? 'Product is visible in the store' : 'Product hidden from the store');
      }));
    };
    main.innerHTML = `
      <div class="head"><h1>Products</h1><button class="btn" id="addP">+ Add product</button></div>
      <div class="box">
        <div class="toolbar">
          <input id="pq" placeholder="Search products…">
          <select id="pcat"><option value="">All categories</option>${SETTINGS.categories.map((c) => `<option>${esc(c)}</option>`).join('')}</select>
        </div>
        <div id="plist"></div>
      </div>`;
    draw();
    $('#pq').oninput = () => draw($('#pq').value, $('#pcat').value);
    $('#pcat').onchange = () => draw($('#pq').value, $('#pcat').value);
    $('#addP').onclick = () => editProduct(null);
  }

  function openModal(html) {
    $('#modalCard').innerHTML = html;
    $('#modal').hidden = false;
    $('#modalCard').scrollTop = 0;
  }
  function closeModal() { $('#modal').hidden = true; }
  $('#modal').onclick = (e) => { if (e.target.id === 'modal' || e.target.closest('[data-close]')) closeModal(); };
  document.addEventListener('keydown', (e) => e.key === 'Escape' && closeModal());

  const SIZE_PRESETS = {
    'XS–XXL': ['XS', 'S', 'M', 'L', 'XL', 'XXL'],
    'S–XL': ['S', 'M', 'L', 'XL'],
    'Waist 28–36': ['28', '30', '32', '34', '36'],
    'Free size': ['Free Size'],
  };

  function editProduct(p) {
    const isNew = !p;
    const d = p ? structuredClone(p) : {
      name: '', category: SETTINGS.categories[0] || '', style: 'tee', description: '', price: '', comparePrice: '',
      colors: [{ name: 'Black', hex: '#1c1c1c', image: '' }], sizes: ['S', 'M', 'L', 'XL'], stock: {}, images: [], featured: false, active: true,
    };
    const low = SETTINGS.lowStockThreshold;

    openModal(`
      <div class="modal-head">
        <h2>${isNew ? 'Add product' : 'Edit product'}</h2>
        <div style="display:flex;gap:8px">
          ${isNew ? '' : '<button class="btn danger sm" id="delP">Delete</button>'}
          <button class="btn ghost sm" data-close>Cancel</button>
          <button class="btn sm" id="saveP">Save</button>
        </div>
      </div>
      <div class="modal-body">
        <div class="form">
          <div class="f full" style="display:flex;gap:18px;align-items:start">
            <div class="preview" id="prev"></div>
            <div style="flex:1;display:grid;gap:14px">
              <div class="f"><label>Product name *</label><input data-k="name" value="${esc(d.name)}" placeholder="e.g. Himal Oversized Tee"></div>
              <div class="form" style="gap:14px">
                <div class="f"><label>Category</label><select data-k="category">${[...new Set([...SETTINGS.categories, d.category].filter(Boolean))].map((c) => `<option ${c === d.category ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></div>
                <div class="f"><label>Placeholder shape</label><select data-k="style">${[['tee', 'T-shirt'], ['hoodie', 'Hoodie'], ['crew', 'Sweatshirt'], ['jacket', 'Jacket'], ['pants', 'Pants'], ['shorts', 'Shorts']].map(([v, l]) => `<option value="${v}" ${v === d.style ? 'selected' : ''}>${l}</option>`).join('')}</select><div class="hint">Shown when there is no photo.</div></div>
              </div>
            </div>
          </div>

          <div class="f"><label>Price (Rs.) *</label><input type="number" min="0" data-k="price" value="${esc(d.price)}"></div>
          <div class="f"><label>Compare-at price (Rs.)</label><input type="number" min="0" data-k="comparePrice" value="${esc(d.comparePrice ?? '')}"><div class="hint">Optional. Shows a sale badge and the old price crossed out.</div></div>
          <div class="f full"><label>Description</label><textarea data-k="description" placeholder="Fabric, fit, care…">${esc(d.description)}</textarea></div>
          <div class="f full">
            <label class="check"><input type="checkbox" data-k="active" ${d.active ? 'checked' : ''}> Visible in store</label>
            <label class="check"><input type="checkbox" data-k="featured" ${d.featured ? 'checked' : ''}> Featured on homepage</label>
          </div>

          <div class="section-title">Photos</div>
          <div class="f full"><div class="images" id="imgs"></div><div class="hint">First photo is the main one. Colour-specific photos can be added next to each colour below.</div></div>

          <div class="section-title">Colours <button class="btn ghost sm" id="addColor">+ Add colour</button></div>
          <div class="f full" id="colors"></div>

          <div class="section-title">Sizes</div>
          <div class="f full">
            <div class="chips" id="sizes"></div>
            <div style="display:flex;gap:8px;margin-top:10px"><input id="newSize" placeholder="Add a size, e.g. XL" style="max-width:220px"><button class="btn ghost sm" id="addSize" style="height:42px">Add</button></div>
            <div class="presets">${Object.keys(SIZE_PRESETS).map((k) => `<button class="btn ghost sm" data-preset="${k}">${k}</button>`).join('')}</div>
          </div>

          <div class="section-title">Stock <span style="display:flex;gap:8px;align-items:center;text-transform:none;letter-spacing:0;font-weight:500">Set all to <input id="setAll" type="number" min="0" style="width:70px;height:32px;border:1px solid var(--line);border-radius:8px;text-align:center"><button class="btn ghost sm" id="setAllBtn">Apply</button></span></div>
          <div class="f full"><div class="matrix" id="matrix"></div><div class="hint">How many pieces you have of each colour and size. Stock goes down automatically when someone buys, and comes back if an order is cancelled.</div></div>
        </div>
      </div>`);

    const body = $('#modalCard');
    const drawPreview = () => {
      const c = d.colors[0] || { hex: '#ccc' };
      const img = c.image || d.images[0];
      $('#prev').innerHTML = img ? `<img src="${esc(img)}" alt="">` : garmentSVG(d.style, c.hex);
    };
    const drawImages = () => {
      $('#imgs').innerHTML = d.images.map((src, i) => `<div class="img-tile"><img src="${esc(src)}" alt="">${i === 0 ? '<span class="first">Main</span>' : `<span class="first" style="cursor:pointer" data-main="${i}">Make main</span>`}<button data-rmimg="${i}" title="Remove">×</button></div>`).join('') +
        '<div class="img-add" id="imgAdd">+<br>Upload<br>photos</div>';
      $('#imgAdd').onclick = async () => {
        const files = await pickImage(true);
        for (const f of files) {
          try { d.images.push(await uploadImage(f)); } catch (e) { toast(e.message, true); }
        }
        drawImages(); drawPreview();
      };
      $$('[data-rmimg]', body).forEach((b) => (b.onclick = () => { d.images.splice(+b.dataset.rmimg, 1); drawImages(); drawPreview(); }));
      $$('[data-main]', body).forEach((b) => (b.onclick = () => { const [x] = d.images.splice(+b.dataset.main, 1); d.images.unshift(x); drawImages(); drawPreview(); }));
    };
    const drawColors = () => {
      $('#colors').innerHTML = d.colors.map((c, i) => `
        <div class="color-row">
          <input type="color" value="${esc(c.hex)}" data-ci="${i}" data-f="hex">
          <input value="${esc(c.name)}" placeholder="Colour name" data-ci="${i}" data-f="name">
          <input value="${esc(c.hex)}" data-ci="${i}" data-f="hextext" placeholder="#000000">
          <div class="cimg" data-cimg="${i}" title="Photo for this colour">${c.image ? `<img src="${esc(c.image)}" alt="">` : '📷'}</div>
          <button class="btn danger sm" data-rmc="${i}" ${d.colors.length < 2 ? 'disabled' : ''}>Remove</button>
        </div>`).join('');
      $$('[data-ci]', body).forEach((inp) => (inp.oninput = () => {
        const c = d.colors[+inp.dataset.ci];
        if (inp.dataset.f === 'name') {
          const old = c.name; c.name = inp.value;
          for (const s of d.sizes) if (d.stock[`${old}|${s}`] !== undefined) { d.stock[`${c.name}|${s}`] = d.stock[`${old}|${s}`]; delete d.stock[`${old}|${s}`]; }
          drawMatrix();
        } else {
          const v = inp.value;
          if (/^#[0-9a-f]{6}$/i.test(v)) {
            c.hex = v;
            inp.parentElement.querySelector(inp.dataset.f === 'hex' ? '[data-f=hextext]' : '[data-f=hex]').value = v;
            drawPreview();
          }
        }
      }));
      $$('[data-cimg]', body).forEach((el) => (el.onclick = async () => {
        const c = d.colors[+el.dataset.cimg];
        if (c.image && confirm('Remove the photo for this colour?')) { c.image = ''; drawColors(); drawPreview(); return; }
        const [f] = await pickImage();
        if (!f) return;
        try { c.image = await uploadImage(f); } catch (e) { toast(e.message, true); }
        drawColors(); drawPreview();
      }));
      $$('[data-rmc]', body).forEach((b) => (b.onclick = () => { d.colors.splice(+b.dataset.rmc, 1); drawColors(); drawMatrix(); drawPreview(); }));
    };
    const drawSizes = () => {
      $('#sizes').innerHTML = d.sizes.map((s, i) => `<span class="chip">${esc(s)}<button data-rms="${i}" title="Remove">×</button></span>`).join('') || '<span class="muted">No sizes yet</span>';
      $$('[data-rms]', body).forEach((b) => (b.onclick = () => { d.sizes.splice(+b.dataset.rms, 1); drawSizes(); drawMatrix(); }));
    };
    const drawMatrix = () => {
      if (!d.colors.length || !d.sizes.length) { $('#matrix').innerHTML = '<p class="empty">Add at least one colour and one size.</p>'; return; }
      const cls = (v) => (v === 0 ? 'zero' : v <= low ? 'low' : '');
      const colTotal = (s) => d.colors.reduce((a, c) => a + (Number(d.stock[`${c.name}|${s}`]) || 0), 0);
      const rowTotal = (c) => d.sizes.reduce((a, s) => a + (Number(d.stock[`${c.name}|${s}`]) || 0), 0);
      $('#matrix').innerHTML = `<table>
        <thead><tr><th>Colour \\ Size</th>${d.sizes.map((s) => `<th>${esc(s)}</th>`).join('')}<th>Total</th></tr></thead>
        <tbody>${d.colors.map((c) => `<tr><td><span class="dots"><i style="background:${esc(c.hex)}"></i></span>${esc(c.name || '—')}</td>
          ${d.sizes.map((s) => { const v = Number(d.stock[`${c.name}|${s}`]) || 0; return `<td><input type="number" min="0" class="${cls(v)}" value="${v}" data-stock="${esc(c.name)}|${esc(s)}"></td>`; }).join('')}
          <td><b>${rowTotal(c)}</b></td></tr>`).join('')}</tbody>
        <tfoot><tr><td>Total</td>${d.sizes.map((s) => `<td>${colTotal(s)}</td>`).join('')}<td>${d.colors.reduce((a, c) => a + rowTotal(c), 0)}</td></tr></tfoot>
      </table>`;
      $$('[data-stock]', body).forEach((inp) => {
        inp.oninput = () => { const v = Math.max(0, parseInt(inp.value) || 0); d.stock[inp.dataset.stock] = v; inp.className = cls(v); };
        inp.onchange = drawMatrix;
      });
    };

    // simple fields
    $$('[data-k]', body).forEach((el) => (el.oninput = el.onchange = () => {
      d[el.dataset.k] = el.type === 'checkbox' ? el.checked : el.value;
      if (el.dataset.k === 'style') drawPreview();
    }));
    $('#addColor').onclick = () => { d.colors.push({ name: 'New colour ' + (d.colors.length + 1), hex: '#888888', image: '' }); drawColors(); drawMatrix(); };
    const addSize = (s) => { s = s.trim(); if (s && !d.sizes.includes(s)) d.sizes.push(s); drawSizes(); drawMatrix(); };
    $('#addSize').onclick = () => { addSize($('#newSize').value); $('#newSize').value = ''; };
    $('#newSize').onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); $('#addSize').click(); } };
    $$('[data-preset]', body).forEach((b) => (b.onclick = () => { d.sizes = [...SIZE_PRESETS[b.dataset.preset]]; drawSizes(); drawMatrix(); }));
    $('#setAllBtn').onclick = () => {
      const v = Math.max(0, parseInt($('#setAll').value) || 0);
      for (const c of d.colors) for (const s of d.sizes) d.stock[`${c.name}|${s}`] = v;
      drawMatrix();
    };

    $('#saveP').onclick = async () => {
      if (!d.name.trim()) return toast('Please give the product a name', true);
      if (!(Number(d.price) > 0)) return toast('Please set a price', true);
      if (d.colors.some((c) => !c.name.trim())) return toast('Every colour needs a name', true);
      if (new Set(d.colors.map((c) => c.name.trim())).size !== d.colors.length) return toast('Two colours have the same name', true);
      if (!d.sizes.length) return toast('Add at least one size', true);
      const btn = $('#saveP');
      btn.disabled = true;
      try {
        await api('/api/admin/products' + (isNew ? '' : '/' + p.id), { method: isNew ? 'POST' : 'PUT', body: { ...d, price: Number(d.price), comparePrice: d.comparePrice ? Number(d.comparePrice) : null } });
        toast(isNew ? 'Product added' : 'Product saved');
        closeModal();
        route();
      } catch (e) { toast(e.message, true); btn.disabled = false; }
    };
    if (!isNew) $('#delP').onclick = async () => {
      if (!confirm(`Delete "${p.name}"? This cannot be undone.\n\nTip: switch off "Visible in store" instead if you only want to hide it.`)) return;
      await api('/api/admin/products/' + p.id, { method: 'DELETE' });
      toast('Product deleted');
      closeModal();
      route();
    };

    drawPreview(); drawImages(); drawColors(); drawSizes(); drawMatrix();
  }

  // -------------------------------------------------------------- orders
  let ORDERS = [];
  async function ordersTab() {
    main.innerHTML = '<div class="head"><h1>Orders</h1></div><p class="muted">Loading…</p>';
    ORDERS = await api('/api/admin/orders');
    const filters = [
      ['action', 'Needs action', (o) => ['pending_verification', 'paid'].includes(o.status)],
      ['active', 'In progress', (o) => ['processing', 'shipped'].includes(o.status)],
      ['done', 'Delivered', (o) => o.status === 'delivered'],
      ['closed', 'Cancelled / failed', (o) => ['cancelled', 'failed', 'expired'].includes(o.status)],
      ['all', 'All', () => true],
    ];
    let f = 'action';
    const draw = () => {
      const q = ($('#oq')?.value || '').toLowerCase();
      const fn = filters.find((x) => x[0] === f)[2];
      const list = ORDERS.filter(fn).filter((o) => !q || `${o.number} ${o.customer.name} ${o.customer.phone}`.toLowerCase().includes(q));
      $('#olist').innerHTML = list.length ? `<table>
        <thead><tr><th>Order</th><th>Customer</th><th class="hide-sm">Items</th><th>Total</th><th class="hide-sm">Payment</th><th>Status</th></tr></thead>
        <tbody>${list.map((o) => `<tr class="click" data-id="${o.id}">
          <td><b>#${o.number}</b><br><small class="muted">${when(o.createdAt)}</small></td>
          <td>${esc(o.customer.name)}<br><small class="muted">${esc(o.customer.phone)} · ${esc(o.customer.city)}</small></td>
          <td class="hide-sm">${o.items.reduce((a, b) => a + b.qty, 0)} pcs</td>
          <td><b>${money(o.total)}</b></td>
          <td class="hide-sm">${METHOD[o.payment.method]}</td>
          <td>${badge(o.status)}</td></tr>`).join('')}</tbody></table>` : '<p class="empty">No orders here.</p>';
      $$('#olist tr[data-id]').forEach((r) => (r.onclick = () => openOrder(ORDERS.find((o) => o.id === r.dataset.id))));
      $$('[data-f]').forEach((b) => b.classList.toggle('ghost', b.dataset.f !== f));
    };
    main.innerHTML = `
      <div class="head"><h1>Orders</h1><button class="btn ghost" id="exportCsv">Export CSV</button></div>
      <div class="box">
        <div class="toolbar">${filters.map(([k, l, fn]) => `<button class="btn sm ghost" data-f="${k}">${l} (${ORDERS.filter(fn).length})</button>`).join('')}</div>
        <div class="toolbar"><input id="oq" placeholder="Search by order number, name or phone…"></div>
        <div id="olist"></div>
      </div>`;
    $$('[data-f]').forEach((b) => (b.onclick = () => { f = b.dataset.f; draw(); }));
    $('#oq').oninput = draw;
    $('#exportCsv').onclick = () => exportCsv(ORDERS);
    draw();
  }

  function exportCsv(list) {
    const rows = [['Order', 'Date', 'Status', 'Name', 'Phone', 'Email', 'City', 'Address', 'Landmark', 'Items', 'Subtotal', 'Delivery', 'Total', 'Payment', 'Transaction']];
    for (const o of list) rows.push([o.number, o.createdAt, o.status, o.customer.name, o.customer.phone, o.customer.email, o.customer.city, o.customer.address, o.customer.landmark,
      o.items.map((i) => `${i.name} (${i.color}/${i.size}) x${i.qty}`).join('; '), o.subtotal, o.shipping, o.total, METHOD[o.payment.method], o.payment.transactionId || o.payment.reference || '']);
    const csv = rows.map((r) => r.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    a.download = `orders-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
  }

  function openOrder(o) {
    if (!o) return;
    const c = o.customer;
    const pm = o.payment;
    const next = {
      pending_verification: ['paid', 'Confirm payment received'],
      paid: ['processing', 'Start packing'],
      processing: ['shipped', 'Mark as shipped'],
      shipped: ['delivered', 'Mark as delivered'],
    }[o.status];
    openModal(`
      <div class="modal-head">
        <h2>Order #${o.number} ${badge(o.status)}</h2>
        <button class="btn ghost sm" data-close>Close</button>
      </div>
      <div class="modal-body">
        ${o.status === 'pending_verification' ? '<div class="note">Check the screenshot below against your bank statement, then press <b>Confirm payment received</b>. If the money did not arrive, cancel the order — its stock goes back automatically.</div>' : ''}
        ${o.status === 'awaiting_payment' ? '<div class="note info">The customer was sent to eSewa/Khalti but has not finished paying. If they don\'t pay within 30 minutes the order expires and stock is returned.</div>' : ''}
        <div class="two">
          <div class="box">
            <h2>Customer</h2>
            <dl class="kv">
              <dt>Name</dt><dd>${esc(c.name)}</dd>
              <dt>Phone</dt><dd><a href="tel:${esc(c.phone)}"><u>${esc(c.phone)}</u></a></dd>
              ${c.email ? `<dt>Email</dt><dd>${esc(c.email)}</dd>` : ''}
              <dt>Address</dt><dd>${esc(c.address)}, ${esc(c.city)}</dd>
              ${c.landmark ? `<dt>Landmark</dt><dd>${esc(c.landmark)}</dd>` : ''}
              <dt>Delivery</dt><dd>${o.zone === 'outside' ? 'Outside Valley' : 'Inside Valley'}</dd>
              ${c.note ? `<dt>Note</dt><dd>${esc(c.note)}</dd>` : ''}
            </dl>
          </div>
          <div class="box">
            <h2>Payment</h2>
            <dl class="kv">
              <dt>Method</dt><dd>${METHOD[pm.method]}</dd>
              ${pm.transactionId ? `<dt>Transaction ID</dt><dd>${esc(pm.transactionId)}</dd>` : ''}
              ${pm.reference ? `<dt>Customer ref.</dt><dd>${esc(pm.reference)}</dd>` : ''}
              ${pm.pidx ? `<dt>Khalti pidx</dt><dd>${esc(pm.pidx)}</dd>` : ''}
              ${pm.paidAt ? `<dt>Paid at</dt><dd>${when(pm.paidAt)}</dd>` : ''}
              ${pm.error ? `<dt>Error</dt><dd>${esc(pm.error)}</dd>` : ''}
              <dt>Placed</dt><dd>${when(o.createdAt)}</dd>
            </dl>
            ${pm.proof ? `<div class="proof" style="margin-top:14px"><a href="${esc(pm.proof)}" target="_blank"><img src="${esc(pm.proof)}" alt="Payment screenshot"></a></div>` : ''}
          </div>
        </div>
        <div class="box">
          <h2>Items</h2>
          <table><tbody>${o.items.map((it) => `<tr>
            <td style="width:60px"><div class="thumb">${it.image ? `<img src="${esc(it.image)}" alt="">` : garmentSVG(it.style, it.hex)}</div></td>
            <td><b>${esc(it.name)}</b><br><small class="muted">${esc(it.color)} / ${esc(it.size)}</small></td>
            <td>${it.qty} × ${money(it.price)}</td><td style="text-align:right"><b>${money(it.qty * it.price)}</b></td></tr>`).join('')}
            <tr><td></td><td></td><td class="muted">Subtotal</td><td style="text-align:right">${money(o.subtotal)}</td></tr>
            <tr><td></td><td></td><td class="muted">Delivery</td><td style="text-align:right">${o.shipping ? money(o.shipping) : 'Free'}</td></tr>
            <tr><td></td><td></td><td><b>Total</b></td><td style="text-align:right"><b>${money(o.total)}</b></td></tr>
          </tbody></table>
        </div>
        <div class="box">
          <h2>Update order</h2>
          <div class="form">
            <div class="f"><label>Status</label><select id="oStatus">${['pending_verification', 'awaiting_payment', 'paid', 'processing', 'shipped', 'delivered', 'cancelled'].map((s) => `<option value="${s}" ${s === o.status ? 'selected' : ''}>${STATUS[s][0]}</option>`).join('')}${['failed', 'expired'].includes(o.status) ? `<option selected disabled>${STATUS[o.status][0]}</option>` : ''}</select></div>
            <div class="f full"><label>Private note (only you see this)</label><textarea id="oNote" placeholder="Courier tracking number, customer calls…">${esc(o.adminNote || '')}</textarea></div>
          </div>
          <div style="display:flex;gap:10px;margin-top:14px;flex-wrap:wrap">
            ${next ? `<button class="btn" id="oNext">${next[1]}</button>` : ''}
            <button class="btn ghost" id="oSave">Save changes</button>
            ${!['cancelled', 'failed', 'expired', 'delivered'].includes(o.status) ? '<button class="btn danger" id="oCancel">Cancel order &amp; restock</button>' : ''}
          </div>
        </div>
      </div>`);
    const save = async (status) => {
      try {
        const u = await api('/api/admin/orders/' + o.id, { method: 'PATCH', body: { status, adminNote: $('#oNote').value } });
        toast('Order #' + o.number + ' updated');
        const i = ORDERS.findIndex((x) => x.id === o.id);
        if (i >= 0) ORDERS[i] = u;
        closeModal();
        refreshBadge();
        route();
      } catch (e) { toast(e.message, true); }
    };
    $('#oSave').onclick = () => {
      const s = $('#oStatus').value;
      if (s === 'cancelled' && o.status !== 'cancelled' && !confirm('Cancel this order? Its items go back into stock.')) return;
      save(STATUS[s] && !['failed', 'expired'].includes(s) ? s : undefined);
    };
    if (next) $('#oNext').onclick = () => save(next[0]);
    if ($('#oCancel')) $('#oCancel').onclick = () => confirm('Cancel this order? Its items go back into stock.') && save('cancelled');
  }

  // -------------------------------------------------------------- settings
  async function settingsTab() {
    const s = (SETTINGS = await api('/api/admin/settings'));
    const p = s.payments;
    const inp = (k, label, hint = '', attrs = '', cls = '') =>
      `<div class="f ${cls}"><label>${label}</label><input data-s="${k}" value="${esc(k.split('.').reduce((o, x) => o?.[x], s) ?? '')}" ${attrs}>${hint ? `<div class="hint">${hint}</div>` : ''}</div>`;
    const tog = (k, label) => `<label class="check"><input type="checkbox" data-s="${k}" ${k.split('.').reduce((o, x) => o?.[x], s) ? 'checked' : ''}> ${label}</label>`;

    main.innerHTML = `
      <div class="head"><h1>Settings</h1><button class="btn" id="saveS">Save settings</button></div>

      <div class="box"><h2>Store</h2><div class="form">
        ${inp('storeName', 'Store name')}
        ${inp('tagline', 'Tagline')}
        ${inp('announcement', 'Announcement bar', 'The thin strip at the very top. Leave empty to hide it.', '', 'full')}
      </div></div>

      <div class="box"><h2>Homepage</h2><div class="form">
        ${inp('heroKicker', 'Small heading', 'e.g. "New Drop — Winter 26"')}
        <div class="f"><label>Hero image</label><div style="display:flex;gap:8px;align-items:center"><input data-s="heroImage" value="${esc(s.heroImage)}" placeholder="Leave empty to show product illustrations"><button class="btn ghost sm" id="heroUp" style="height:42px">Upload</button></div></div>
        <div class="f full"><label>Big headline</label><textarea data-s="heroTitle" style="height:70px">${esc(s.heroTitle)}</textarea><div class="hint">Press Enter for a new line.</div></div>
        <div class="f full"><label>Sub-headline</label><textarea data-s="heroSubtitle" style="height:70px">${esc(s.heroSubtitle)}</textarea></div>
      </div></div>

      <div class="box"><h2>Contact &amp; social</h2><div class="form">
        ${inp('instagram', 'Instagram link')}
        ${inp('tiktok', 'TikTok link')}
        ${inp('facebook', 'Facebook link')}
        ${inp('phone', 'Phone')}
        ${inp('whatsapp', 'WhatsApp number', 'With country code, e.g. 9779800000000')}
        ${inp('email', 'Email')}
        ${inp('address', 'Address', '', '', 'full')}
      </div></div>

      <div class="box"><h2>Delivery &amp; stock</h2><div class="form">
        ${inp('shippingInside', 'Delivery inside Kathmandu Valley (Rs.)', '', 'type="number" min="0"')}
        ${inp('shippingOutside', 'Delivery outside the Valley (Rs.)', '', 'type="number" min="0"')}
        ${inp('freeShippingOver', 'Free delivery inside Valley over (Rs.)', '0 turns free delivery off', 'type="number" min="0"')}
        ${inp('lowStockThreshold', 'Low-stock warning at', 'Shows "Only X left" in the store at or below this number', 'type="number" min="0"')}
      </div></div>

      <div class="box"><h2>Categories</h2>
        <div class="chips" id="cats"></div>
        <div style="display:flex;gap:8px;margin-top:10px"><input id="newCat" placeholder="New category" style="height:40px;border:1px solid var(--line);border-radius:10px;padding:0 12px"><button class="btn ghost sm" id="addCat" style="height:40px">Add</button></div>
      </div>

      <div class="box"><h2>Size chart</h2>
        <div class="matrix"><table><thead><tr><th>Size</th><th>Chest</th><th>Length</th><th>Shoulder</th><th></th></tr></thead><tbody id="chart"></tbody></table></div>
        <button class="btn ghost sm" id="addRow" style="margin-top:10px">+ Add row</button>
        <div class="f" style="margin-top:14px"><label>Size note</label><input data-s="sizeNote" value="${esc(s.sizeNote)}"></div>
      </div>

      <div class="box"><h2>Payments</h2>
        <div class="section-title" style="margin-top:0">eSewa</div>
        <div class="form">
          <div class="f full">${tog('payments.esewa.enabled', 'Accept eSewa')}
            <label class="check"><input type="radio" name="emode" value="test" ${p.esewa.mode !== 'live' ? 'checked' : ''}> Test mode</label>
            <label class="check"><input type="radio" name="emode" value="live" ${p.esewa.mode === 'live' ? 'checked' : ''}> Live</label></div>
          ${inp('payments.esewa.productCode', 'Merchant / product code', 'Test: EPAYTEST. eSewa gives you the live code when you sign up as a merchant.')}
          <div class="f"><label>Secret key</label><input data-s="payments.esewa.secretKey" type="password" value="${esc(p.esewa.secretKey)}" autocomplete="off"><div class="hint">Test key: 8gBm/:&amp;EnhH.1/q</div></div>
        </div>

        <div class="section-title">Khalti</div>
        <div class="form">
          <div class="f full">${tog('payments.khalti.enabled', 'Accept Khalti')}
            <label class="check"><input type="radio" name="kmode" value="test" ${p.khalti.mode !== 'live' ? 'checked' : ''}> Test mode</label>
            <label class="check"><input type="radio" name="kmode" value="live" ${p.khalti.mode === 'live' ? 'checked' : ''}> Live</label></div>
          <div class="f full"><label>Live secret key</label><input data-s="payments.khalti.secretKey" type="password" value="${esc(p.khalti.secretKey)}" autocomplete="off"><div class="hint">From test-admin.khalti.com (test) or admin.khalti.com (live) → Keys. Khalti stays hidden at checkout until this is filled in.</div></div>
        </div>

        <div class="section-title">Bank transfer / QR</div>
        <div class="form">
          <div class="f full">${tog('payments.bank.enabled', 'Accept bank transfer')}</div>
          ${inp('payments.bank.bankName', 'Bank name')}
          ${inp('payments.bank.accountName', 'Account name')}
          ${inp('payments.bank.accountNumber', 'Account number')}
          ${inp('payments.bank.branch', 'Branch')}
          <div class="f full"><label>Payment QR code (Fonepay / bank QR)</label>
            <div style="display:flex;gap:12px;align-items:center"><div class="preview" id="qrPrev" style="width:90px;height:90px">${p.bank.qrImage ? `<img src="${esc(p.bank.qrImage)}" alt="">` : '<span class="muted" style="font-size:12px">No QR</span>'}</div>
            <button class="btn ghost sm" id="qrUp">Upload QR</button>${p.bank.qrImage ? '<button class="btn danger sm" id="qrRm">Remove</button>' : ''}</div></div>
          <div class="f full"><label>Instructions for customers</label><textarea data-s="payments.bank.note">${esc(p.bank.note)}</textarea></div>
        </div>
      </div>

      <div class="box"><h2>Admin password</h2><div class="form">
        <div class="f"><label>Current password</label><input type="password" id="pwCur" autocomplete="current-password"></div>
        <div class="f"><label>New password (8+ characters)</label><input type="password" id="pwNew" autocomplete="new-password"></div>
      </div><button class="btn ghost" id="pwBtn" style="margin-top:14px">Change password</button></div>

      <div style="text-align:right"><button class="btn" id="saveS2">Save settings</button></div>`;

    const set = (k, v) => { const ks = k.split('.'); let o = s; while (ks.length > 1) o = o[ks.shift()]; o[ks[0]] = v; };
    $$('[data-s]').forEach((el) => (el.oninput = el.onchange = () => set(el.dataset.s, el.type === 'checkbox' ? el.checked : el.value)));
    $$('[name=emode]').forEach((r) => (r.onchange = () => (p.esewa.mode = r.value)));
    $$('[name=kmode]').forEach((r) => (r.onchange = () => (p.khalti.mode = r.value)));

    const drawCats = () => {
      $('#cats').innerHTML = s.categories.map((c, i) => `<span class="chip">${esc(c)}<button data-rmcat="${i}">×</button></span>`).join('');
      $$('[data-rmcat]').forEach((b) => (b.onclick = () => { s.categories.splice(+b.dataset.rmcat, 1); drawCats(); }));
    };
    $('#addCat').onclick = () => { const v = $('#newCat').value.trim(); if (v && !s.categories.includes(v)) s.categories.push(v); $('#newCat').value = ''; drawCats(); };
    drawCats();

    const drawChart = () => {
      $('#chart').innerHTML = s.sizeChart.map((r, i) => `<tr>${['size', 'chest', 'length', 'shoulder'].map((k) => `<td><input data-row="${i}" data-col="${k}" value="${esc(r[k])}" style="width:80px"></td>`).join('')}<td><button class="btn danger sm" data-rmrow="${i}">×</button></td></tr>`).join('');
      $$('[data-row]').forEach((el) => (el.oninput = () => (s.sizeChart[+el.dataset.row][el.dataset.col] = el.value)));
      $$('[data-rmrow]').forEach((b) => (b.onclick = () => { s.sizeChart.splice(+b.dataset.rmrow, 1); drawChart(); }));
    };
    $('#addRow').onclick = () => { s.sizeChart.push({ size: '', chest: '', length: '', shoulder: '' }); drawChart(); };
    drawChart();

    $('#heroUp').onclick = async () => {
      const [f] = await pickImage(); if (!f) return;
      s.heroImage = await uploadImage(f); $('[data-s=heroImage]').value = s.heroImage; toast('Image uploaded — remember to save');
    };
    $('#qrUp').onclick = async () => {
      const [f] = await pickImage(); if (!f) return;
      p.bank.qrImage = await uploadImage(f); $('#qrPrev').innerHTML = `<img src="${esc(p.bank.qrImage)}" alt="">`; toast('QR uploaded — remember to save');
    };
    if ($('#qrRm')) $('#qrRm').onclick = () => { p.bank.qrImage = ''; $('#qrPrev').innerHTML = '<span class="muted" style="font-size:12px">No QR</span>'; };

    const saveAll = async () => {
      try {
        s.categories = s.categories.filter(Boolean);
        SETTINGS = await api('/api/admin/settings', { method: 'PUT', body: s });
        toast('Settings saved');
      } catch (e) { toast(e.message, true); }
    };
    $('#saveS').onclick = saveAll;
    $('#saveS2').onclick = saveAll;
    $('#pwBtn').onclick = async () => {
      try {
        await api('/api/admin/password', { method: 'POST', body: { current: $('#pwCur').value, next: $('#pwNew').value } });
        $('#pwCur').value = $('#pwNew').value = '';
        toast('Password changed');
      } catch (e) { toast(e.message, true); }
    };
  }

  // -------------------------------------------------------------- boot
  fetch('/api/admin/me').then((r) => (r.ok ? start() : showLogin()));
})();
