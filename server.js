require('./lib/env');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const express = require('express');
const multer = require('multer');
const db = require('./lib/db');
const pay = require('./lib/payments');

const app = express();
app.set('trust proxy', true);
app.use(express.json({ limit: '1mb' }));

const PORT = process.env.PORT || 3000;

// ---------------------------------------------------------------- helpers
const settings = () => db.read('settings');
const products = () => db.read('products');
const orders = () => db.read('orders');
const baseUrl = (req) => (process.env.PUBLIC_URL || `${req.protocol}://${req.get('host')}`).replace(/\/$/, '');
const num = (v, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);
const str = (v, max = 500) => String(v ?? '').trim().slice(0, max);
const totalStock = (p) => Object.values(p.stock || {}).reduce((a, b) => a + (Number(b) || 0), 0);

function publicSettings() {
  const s = structuredClone(settings());
  const p = s.payments;
  s.payments = {
    esewa: { enabled: !!p.esewa.enabled && !!p.esewa.secretKey },
    khalti: { enabled: !!p.khalti.enabled && !!p.khalti.secretKey },
    bank: { ...p.bank },
  };
  return s;
}

function publicProduct(p) {
  return { ...p, totalStock: totalStock(p) };
}

// ---------------------------------------------------------------- uploads
const upload = multer({
  storage: multer.memoryStorage(), // saved to Supabase or the local disk by lib/db.js
  limits: { fileSize: 8 * 1024 * 1024 },
  fileFilter: (req, f, cb) =>
    /^image\/(jpeg|png|webp|gif|avif)$/.test(f.mimetype) ? cb(null, true) : cb(new Error('Only image files are allowed')),
});

// ---------------------------------------------------------------- admin auth
const authFile = 'auth';
function auth() {
  let a = db.read(authFile);
  if (!a) {
    const secret = crypto.randomBytes(32).toString('hex');
    a = { secret, ...hashPassword(process.env.ADMIN_PASSWORD || 'mayju@admin') };
    db.write(authFile, a);
  }
  return a;
}
function hashPassword(pw) {
  const salt = crypto.randomBytes(16).toString('hex');
  return { salt, hash: crypto.scryptSync(pw, salt, 64).toString('hex') };
}
function checkPassword(pw) {
  const a = auth();
  const h = crypto.scryptSync(String(pw), a.salt, 64);
  return crypto.timingSafeEqual(h, Buffer.from(a.hash, 'hex'));
}
function makeToken() {
  const exp = Date.now() + 1000 * 60 * 60 * 24 * 7;
  const sig = crypto.createHmac('sha256', auth().secret).update(String(exp)).digest('hex');
  return `${exp}.${sig}`;
}
function validToken(t) {
  const [exp, sig] = String(t || '').split('.');
  if (!exp || !sig || Number(exp) < Date.now()) return false;
  const good = crypto.createHmac('sha256', auth().secret).update(exp).digest('hex');
  return sig.length === good.length && crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(good));
}
function cookie(req, name) {
  const m = (req.headers.cookie || '').match(new RegExp('(?:^|; )' + name + '=([^;]*)'));
  return m ? decodeURIComponent(m[1]) : null;
}
function requireAdmin(req, res, next) {
  if (validToken(cookie(req, 'mw_admin'))) return next();
  res.status(401).json({ error: 'Please log in' });
}

const loginAttempts = new Map();
app.post('/api/admin/login', (req, res) => {
  const ip = req.ip;
  const a = loginAttempts.get(ip) || { n: 0, t: Date.now() };
  if (Date.now() - a.t > 15 * 60 * 1000) Object.assign(a, { n: 0, t: Date.now() });
  if (a.n >= 10) return res.status(429).json({ error: 'Too many attempts. Try again in 15 minutes.' });
  if (!checkPassword(req.body?.password || '')) {
    a.n++;
    loginAttempts.set(ip, a);
    return res.status(401).json({ error: 'Wrong password' });
  }
  loginAttempts.delete(ip);
  const secure = req.secure ? '; Secure' : '';
  res.setHeader('Set-Cookie', `mw_admin=${makeToken()}; HttpOnly; Path=/; SameSite=Lax; Max-Age=604800${secure}`);
  res.json({ ok: true });
});
app.post('/api/admin/logout', (req, res) => {
  res.setHeader('Set-Cookie', 'mw_admin=; HttpOnly; Path=/; Max-Age=0');
  res.json({ ok: true });
});
app.get('/api/admin/me', requireAdmin, (req, res) => res.json({ ok: true }));
app.post('/api/admin/password', requireAdmin, (req, res) => {
  const { current, next } = req.body || {};
  if (!checkPassword(current || '')) return res.status(400).json({ error: 'Current password is wrong' });
  if (String(next || '').length < 8) return res.status(400).json({ error: 'New password must be at least 8 characters' });
  db.write(authFile, { ...auth(), ...hashPassword(next) });
  res.json({ ok: true });
});

// ---------------------------------------------------------------- stock + order lifecycle
function adjustStock(items, sign) {
  const list = products();
  for (const it of items) {
    const p = list.find((x) => x.id === it.productId);
    if (!p) continue;
    const key = `${it.color}|${it.size}`;
    p.stock[key] = Math.max(0, (Number(p.stock[key]) || 0) + sign * it.qty);
  }
  db.write('products', list);
}
function releaseOrder(order, status) {
  if (order.stockReserved) {
    adjustStock(order.items, +1);
    order.stockReserved = false;
  }
  order.status = status;
  order.updatedAt = new Date().toISOString();
}
// Online payments that were started but never finished give their stock back after 30 minutes.
function expireStale() {
  const list = orders();
  const cutoff = Date.now() - 30 * 60 * 1000;
  let changed = false;
  for (const o of list) {
    if (o.status === 'awaiting_payment' && new Date(o.createdAt).getTime() < cutoff) {
      releaseOrder(o, 'expired');
      changed = true;
    }
  }
  if (changed) db.write('orders', list);
}
setInterval(expireStale, 5 * 60 * 1000).unref();

function markPaid(order, info) {
  order.status = 'paid';
  order.payment = { ...order.payment, ...info, paidAt: new Date().toISOString() };
  order.updatedAt = new Date().toISOString();
}

// ---------------------------------------------------------------- public store API
app.get('/api/settings', (req, res) => res.json(publicSettings()));

// For uptime monitors (keeps a free Render service awake).
app.get('/api/health', (req, res) => {
  db.keepAlive();
  res.json({ ok: true, storage: db.cloud ? 'supabase' : 'local' });
});

app.get('/api/products', (req, res) => {
  res.json(products().filter((p) => p.active).map(publicProduct));
});
app.get('/api/products/:id', (req, res) => {
  const p = products().find((x) => x.id === req.params.id && x.active);
  if (!p) return res.status(404).json({ error: 'Product not found' });
  res.json(publicProduct(p));
});

app.post('/api/orders', upload.single('paymentProof'), async (req, res) => {
  try {
    expireStale();
    const body = typeof req.body.order === 'string' ? JSON.parse(req.body.order) : req.body;
    const s = settings();
    const method = body.paymentMethod;
    const pm = s.payments[method];
    if (!pm || !pm.enabled || (method !== 'bank' && !pm.secretKey))
      return res.status(400).json({ error: 'That payment method is not available right now' });

    const c = body.customer || {};
    const customer = {
      name: str(c.name, 80),
      phone: str(c.phone, 20).replace(/[^\d+]/g, ''),
      email: str(c.email, 120),
      city: str(c.city, 80),
      address: str(c.address, 200),
      landmark: str(c.landmark, 120),
      note: str(c.note, 500),
    };
    if (!customer.name || !customer.address || !customer.city) return res.status(400).json({ error: 'Please fill in your name and full address' });
    if (!/^(\+?977)?9\d{9}$/.test(customer.phone)) return res.status(400).json({ error: 'Please enter a valid Nepali mobile number (98XXXXXXXX)' });
    if (method === 'bank' && !req.file) return res.status(400).json({ error: 'Please upload a screenshot of your bank transfer' });
    // Save the screenshot first: everything after this point runs without pausing, so two
    // customers can never buy the same last piece.
    const proof = req.file ? await db.saveProof(req.file.buffer, req.file.mimetype) : '';

    // Validate cart against live prices and stock.
    const list = products();
    const items = [];
    for (const it of Array.isArray(body.items) ? body.items.slice(0, 50) : []) {
      const p = list.find((x) => x.id === it.productId && x.active);
      const qty = Math.floor(num(it.qty));
      if (!p || qty < 1) return res.status(400).json({ error: 'An item in your bag is no longer available' });
      if (!p.colors.some((x) => x.name === it.color) || !p.sizes.includes(it.size))
        return res.status(400).json({ error: `Please re-select colour and size for ${p.name}` });
      const have = Number(p.stock[`${it.color}|${it.size}`]) || 0;
      const already = items.filter((x) => x.productId === p.id && x.color === it.color && x.size === it.size).reduce((a, b) => a + b.qty, 0);
      if (have < qty + already)
        return res.status(409).json({ error: `Only ${have} left of ${p.name} (${it.color}, ${it.size}). Please update your bag.` });
      const colorObj = p.colors.find((x) => x.name === it.color);
      items.push({
        productId: p.id,
        name: p.name,
        style: p.style,
        color: it.color,
        hex: colorObj.hex,
        image: colorObj.image || p.images[0] || '',
        size: it.size,
        qty,
        price: p.price,
      });
    }
    if (!items.length) return res.status(400).json({ error: 'Your bag is empty' });

    const subtotal = items.reduce((a, b) => a + b.price * b.qty, 0);
    const zone = body.zone === 'outside' ? 'outside' : 'inside';
    let shipping = zone === 'outside' ? num(s.shippingOutside) : num(s.shippingInside);
    if (zone === 'inside' && s.freeShippingOver && subtotal >= num(s.freeShippingOver)) shipping = 0;

    const all = orders();
    const order = {
      id: 'MW' + db.id(12),
      number: 1001 + all.length,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      customer,
      zone,
      items,
      subtotal,
      shipping,
      total: subtotal + shipping,
      status: method === 'bank' ? 'pending_verification' : 'awaiting_payment',
      payment: {
        method,
        reference: str(body.bankReference, 80),
        proof,
      },
      stockReserved: true,
      viewToken: db.id(16),
      adminNote: '',
    };
    adjustStock(items, -1);
    all.push(order);
    db.write('orders', all);

    const done = { type: 'done', url: `/#/thank-you/${order.id}/${order.viewToken}` };
    if (method === 'bank') return res.json({ orderId: order.id, next: done });

    if (method === 'esewa') {
      return res.json({ orderId: order.id, next: { type: 'form', ...pay.esewaForm(pm, order, baseUrl(req)) } });
    }
    if (method === 'khalti') {
      try {
        const k = await pay.khaltiInitiate(pm, order, baseUrl(req), s.storeName);
        order.payment.pidx = k.pidx;
        db.write('orders', all);
        return res.json({ orderId: order.id, next: { type: 'redirect', url: k.payment_url } });
      } catch (e) {
        releaseOrder(order, 'failed');
        order.payment.error = e.message;
        db.write('orders', all);
        console.error(e.message);
        return res.status(502).json({ error: 'Could not start Khalti payment. Please try again or choose another method.' });
      }
    }
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Something went wrong placing your order. Please try again.' });
  }
});

app.get('/api/orders/:id/:token', (req, res) => {
  const o = orders().find((x) => x.id === req.params.id && x.viewToken === req.params.token);
  if (!o) return res.status(404).json({ error: 'Order not found' });
  const { adminNote, stockReserved, viewToken, ...pub } = o;
  res.json(pub);
});

// ---------------------------------------------------------------- payment callbacks
const thankYou = (o) => `/#/thank-you/${o.id}/${o.viewToken}`;
const failed = (msg) => `/#/checkout?error=${encodeURIComponent(msg)}`;

app.get('/payment/esewa/success', async (req, res) => {
  const cfg = settings().payments.esewa;
  let data;
  try {
    data = pay.esewaDecode(cfg, req.query.data);
  } catch {
    return res.redirect(failed('We could not read the eSewa response.'));
  }
  const list = orders();
  const o = list.find((x) => x.id === data.transaction_uuid);
  if (!o) return res.redirect(failed('Order not found.'));
  if (o.status === 'paid') return res.redirect(thankYou(o));

  const amountOk = Number(String(data.total_amount).replace(/,/g, '')) === Number(o.total);
  const status = await pay.esewaStatus(cfg, o);
  const ok = data.signatureValid && amountOk && data.status === 'COMPLETE' && (status === null || status === 'COMPLETE');
  if (!ok) {
    releaseOrder(o, 'failed');
    db.write('orders', list);
    return res.redirect(failed('We could not verify this eSewa payment. If money was deducted, please contact us with order #' + o.number + '.'));
  }
  if (!o.stockReserved) {
    // Paid after it had expired: take the stock again.
    adjustStock(o.items, -1);
    o.stockReserved = true;
  }
  markPaid(o, { transactionId: data.transaction_code, verifiedBy: status ? 'status-api' : 'signature' });
  db.write('orders', list);
  res.redirect(thankYou(o));
});

app.get('/payment/esewa/failure/:id', (req, res) => {
  const list = orders();
  const o = list.find((x) => x.id === req.params.id);
  if (o && o.status === 'awaiting_payment') {
    releaseOrder(o, 'failed');
    db.write('orders', list);
  }
  res.redirect(failed('eSewa payment was cancelled or failed.'));
});

app.get('/payment/khalti/return', async (req, res) => {
  const cfg = settings().payments.khalti;
  const list = orders();
  const o = list.find((x) => x.id === req.query.purchase_order_id && x.payment.pidx === req.query.pidx);
  if (!o) return res.redirect(failed('Order not found.'));
  if (o.status === 'paid') return res.redirect(thankYou(o));
  let look = {};
  try {
    look = await pay.khaltiLookup(cfg, o.payment.pidx);
  } catch {
    return res.redirect(failed('Could not reach Khalti to confirm your payment. If money was deducted, please contact us with your order number #' + o.number));
  }
  if (look.status === 'Completed' && Number(look.total_amount) === Math.round(o.total * 100)) {
    if (!o.stockReserved) {
      adjustStock(o.items, -1);
      o.stockReserved = true;
    }
    markPaid(o, { transactionId: look.transaction_id });
    db.write('orders', list);
    return res.redirect(thankYou(o));
  }
  if (look.status === 'Pending' || look.status === 'Initiated') {
    return res.redirect(failed('Your Khalti payment is still pending. Contact us with order #' + o.number + ' if money was deducted.'));
  }
  releaseOrder(o, 'failed');
  db.write('orders', list);
  res.redirect(failed('Khalti payment was cancelled or failed.'));
});

// ---------------------------------------------------------------- admin API
const admin = express.Router();
admin.use(requireAdmin);

admin.get('/stats', (req, res) => {
  expireStale();
  const o = orders();
  const s = settings();
  const counted = o.filter((x) => ['paid', 'processing', 'shipped', 'delivered'].includes(x.status));
  const today = new Date().toISOString().slice(0, 10);
  const low = [];
  for (const p of products()) {
    for (const [k, v] of Object.entries(p.stock)) {
      const [color, size] = k.split('|');
      if (!p.colors.some((c) => c.name === color) || !p.sizes.includes(size)) continue;
      if (Number(v) <= num(s.lowStockThreshold, 3)) low.push({ id: p.id, name: p.name, color, size, qty: Number(v) });
    }
  }
  res.json({
    revenue: counted.reduce((a, b) => a + b.total, 0),
    ordersTotal: counted.length,
    ordersToday: o.filter((x) => x.createdAt.startsWith(today) && !['failed', 'expired'].includes(x.status)).length,
    needsAction: o.filter((x) => ['pending_verification', 'paid'].includes(x.status)).length,
    products: products().length,
    unitsInStock: products().reduce((a, p) => a + totalStock(p), 0),
    lowStock: low.sort((a, b) => a.qty - b.qty).slice(0, 30),
    recent: o.slice(-8).reverse(),
  });
});

function cleanProduct(b, existing = {}) {
  const colors = (Array.isArray(b.colors) ? b.colors : [])
    .map((c) => ({ name: str(c.name, 40), hex: /^#[0-9a-f]{6}$/i.test(c.hex) ? c.hex : '#cccccc', image: str(c.image, 300) }))
    .filter((c) => c.name);
  const sizes = [...new Set((Array.isArray(b.sizes) ? b.sizes : []).map((x) => str(x, 20)).filter(Boolean))];
  const stock = {};
  for (const c of colors) for (const z of sizes) stock[`${c.name}|${z}`] = Math.max(0, Math.floor(num(b.stock?.[`${c.name}|${z}`])));
  return {
    ...existing,
    name: str(b.name, 120) || 'Untitled product',
    category: str(b.category, 60),
    style: ['tee', 'hoodie', 'crew', 'pants', 'shorts', 'jacket'].includes(b.style) ? b.style : 'tee',
    description: str(b.description, 3000),
    price: Math.max(0, num(b.price)),
    comparePrice: b.comparePrice ? Math.max(0, num(b.comparePrice)) : null,
    colors,
    sizes,
    stock,
    images: (Array.isArray(b.images) ? b.images : []).map((x) => str(x, 300)).filter(Boolean).slice(0, 12),
    featured: !!b.featured,
    active: b.active !== false,
    updatedAt: new Date().toISOString(),
  };
}

admin.get('/products', (req, res) => res.json(products().map(publicProduct)));
admin.post('/products', (req, res) => {
  const list = products();
  const p = cleanProduct(req.body, { id: crypto.randomBytes(5).toString('hex'), createdAt: new Date().toISOString() });
  list.unshift(p);
  db.write('products', list);
  res.json(publicProduct(p));
});
admin.put('/products/:id', (req, res) => {
  const list = products();
  const i = list.findIndex((x) => x.id === req.params.id);
  if (i < 0) return res.status(404).json({ error: 'Not found' });
  list[i] = cleanProduct(req.body, list[i]);
  db.write('products', list);
  res.json(publicProduct(list[i]));
});
admin.delete('/products/:id', (req, res) => {
  db.write('products', products().filter((x) => x.id !== req.params.id));
  res.json({ ok: true });
});

admin.post('/upload', upload.single('image'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'No image' });
  try {
    res.json({ url: await db.saveImage(req.file.buffer, req.file.mimetype) });
  } catch (e) {
    console.error(e.message);
    res.status(502).json({ error: 'Could not save the image. Please try again.' });
  }
});

admin.get('/proof/:name', async (req, res) => {
  const buf = await db.readProof(req.params.name).catch(() => null);
  if (!buf) return res.status(404).send('Not found');
  const ext = req.params.name.split('.').pop();
  res.type({ jpg: 'jpeg', png: 'png', webp: 'webp', gif: 'gif', avif: 'avif' }[ext] ? 'image/' + ({ jpg: 'jpeg' }[ext] || ext) : 'application/octet-stream');
  res.set('Cache-Control', 'private, max-age=86400');
  res.send(buf);
});

admin.get('/orders', (req, res) => {
  expireStale();
  res.json(orders().slice().reverse());
});
const ADMIN_STATUSES = ['pending_verification', 'awaiting_payment', 'paid', 'processing', 'shipped', 'delivered', 'cancelled'];
admin.patch('/orders/:id', (req, res) => {
  const list = orders();
  const o = list.find((x) => x.id === req.params.id);
  if (!o) return res.status(404).json({ error: 'Not found' });
  const { status, adminNote } = req.body || {};
  if (adminNote !== undefined) o.adminNote = str(adminNote, 2000);
  if (status && status !== o.status) {
    if (!ADMIN_STATUSES.includes(status)) return res.status(400).json({ error: 'Bad status' });
    if (status === 'cancelled') releaseOrder(o, 'cancelled');
    else {
      if (!o.stockReserved) {
        adjustStock(o.items, -1); // re-opening a cancelled order takes the stock again
        o.stockReserved = true;
      }
      o.status = status;
    }
  }
  o.updatedAt = new Date().toISOString();
  db.write('orders', list);
  res.json(o);
});

admin.get('/settings', (req, res) => res.json(settings()));
admin.put('/settings', (req, res) => {
  const cur = settings();
  const b = req.body || {};
  const next = { ...cur };
  for (const k of ['storeName', 'tagline', 'announcement', 'heroKicker', 'heroTitle', 'heroSubtitle', 'heroImage', 'instagram', 'tiktok', 'facebook', 'phone', 'whatsapp', 'email', 'address', 'sizeNote'])
    if (b[k] !== undefined) next[k] = str(b[k], 600);
  for (const k of ['shippingInside', 'shippingOutside', 'freeShippingOver', 'lowStockThreshold']) if (b[k] !== undefined) next[k] = Math.max(0, num(b[k]));
  if (Array.isArray(b.categories)) next.categories = [...new Set(b.categories.map((x) => str(x, 60)).filter(Boolean))];
  if (Array.isArray(b.sizeChart))
    next.sizeChart = b.sizeChart.map((r) => ({ size: str(r.size, 20), chest: str(r.chest, 20), length: str(r.length, 20), shoulder: str(r.shoulder, 20) })).filter((r) => r.size);
  if (b.payments) {
    const p = b.payments;
    next.payments = {
      esewa: { ...cur.payments.esewa, ...pick(p.esewa, ['enabled', 'mode', 'productCode', 'secretKey']) },
      khalti: { ...cur.payments.khalti, ...pick(p.khalti, ['enabled', 'mode', 'secretKey']) },
      bank: { ...cur.payments.bank, ...pick(p.bank, ['enabled', 'bankName', 'accountName', 'accountNumber', 'branch', 'qrImage', 'note']) },
    };
  }
  db.write('settings', next);
  res.json(next);
});
function pick(o, keys) {
  const r = {};
  for (const k of keys) if (o && o[k] !== undefined) r[k] = typeof o[k] === 'string' ? str(o[k], 300) : !!o[k];
  if (r.mode !== undefined) r.mode = o.mode === 'live' ? 'live' : 'test';
  return r;
}

app.use('/api/admin', admin);

// ---------------------------------------------------------------- static
app.use('/uploads', express.static(db.UPLOAD_DIR, { maxAge: '30d' }));
app.use(express.static(path.join(__dirname, 'public'), { extensions: ['html'] }));

app.use((err, req, res, next) => {
  console.error(err.message);
  res.status(400).json({ error: err.message || 'Bad request' });
});

(async () => {
  try {
    await db.init();
  } catch (e) {
    console.error('\n  Could not open storage:', e.message);
    console.error('  Check SUPABASE_URL and SUPABASE_SERVICE_KEY.\n');
    process.exit(1);
  }
  auth(); // make sure the admin password exists
  const server = app.listen(PORT, () => {
    console.log(`\n  Mayju Wears is running:  http://localhost:${PORT}`);
    console.log(`  Admin panel:             http://localhost:${PORT}/admin\n`);
  });
  // Free hosts stop the app when it is idle: finish saving before exiting.
  for (const sig of ['SIGTERM', 'SIGINT']) {
    process.on(sig, async () => {
      server.close();
      await db.flush();
      process.exit(0);
    });
  }
})();
