// Storage for products, orders, settings and photos.
//
// Two modes, picked automatically:
//  * Supabase (free cloud storage) when SUPABASE_URL and SUPABASE_SERVICE_KEY are set.
//    Use this on free hosts like Render, whose own disk is wiped on every restart.
//  * Local files in DATA_DIR otherwise (your own computer or a VPS).
//
// Everything is kept in memory and written through, so reads are instant and
// stock changes stay safe (Node handles one request at a time).
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const seed = require('./seed');

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');
const PROOF_DIR = path.join(DATA_DIR, 'proofs');

const SUPA = (process.env.SUPABASE_URL || '').replace(/\/$/, '');
const KEY = process.env.SUPABASE_SERVICE_KEY || '';
const cloud = !!(SUPA && KEY);
const B_DATA = 'mayju-data'; // private: json documents
const B_IMG = 'mayju-images'; // public: product photos, QR, hero image
const B_PROOF = 'mayju-proofs'; // private: customers' bank-transfer screenshots
const NAMES = ['settings', 'products', 'orders', 'auth'];

const cache = {};
const file = (name) => path.join(DATA_DIR, name + '.json');

// ---------------------------------------------------------------- Supabase Storage (REST)
async function supa(method, p, body, headers = {}) {
  return fetch(`${SUPA}/storage/v1${p}`, {
    method,
    // Older service_role keys are JWTs ("eyJ…") and also go in Authorization;
    // newer secret keys ("sb_secret_…") only go in the apikey header.
    headers: { apikey: KEY, ...(KEY.startsWith('eyJ') ? { Authorization: `Bearer ${KEY}` } : {}), ...headers },
    body,
    signal: AbortSignal.timeout(20000),
  });
}
async function ensureBucket(id, isPublic) {
  const r = await supa('GET', `/bucket/${id}`);
  if (r.ok) return;
  const c = await supa('POST', '/bucket', JSON.stringify({ id, name: id, public: isPublic }), { 'Content-Type': 'application/json' });
  if (!c.ok) {
    const t = await c.text();
    if (!/exist|duplicate/i.test(t)) throw new Error(`Supabase: could not create bucket ${id}: ${c.status} ${t}`);
  }
}
async function putObject(bucket, name, buf, type) {
  const r = await supa('POST', `/object/${bucket}/${name}`, buf, { 'Content-Type': type, 'x-upsert': 'true', 'Cache-Control': 'max-age=0' });
  if (!r.ok) throw new Error(`Supabase upload failed: ${r.status} ${await r.text()}`);
}
async function getObject(bucket, name) {
  const r = await supa('GET', `/object/${bucket}/${name}`);
  if (r.ok) return Buffer.from(await r.arrayBuffer());
  if (r.status === 400 || r.status === 404) return null; // not found
  throw new Error(`Supabase read failed: ${r.status} ${await r.text()}`);
}

// Saves to the cloud one at a time per document; if several writes pile up only the newest is sent.
const pending = {};
const running = {};
function saveRemote(name) {
  pending[name] = true;
  if (running[name]) return running[name];
  running[name] = (async () => {
    while (pending[name]) {
      pending[name] = false;
      const body = JSON.stringify(cache[name]);
      for (let attempt = 1; ; attempt++) {
        try {
          await putObject(B_DATA, `${name}.json`, body, 'application/json');
          break;
        } catch (e) {
          console.error(`Saving ${name} failed (try ${attempt}):`, e.message);
          if (attempt >= 5) break;
          await new Promise((r) => setTimeout(r, attempt * 1000));
        }
      }
    }
    running[name] = null;
  })();
  return running[name];
}

// ---------------------------------------------------------------- public API
async function init() {
  if (!cloud) {
    fs.mkdirSync(UPLOAD_DIR, { recursive: true });
    fs.mkdirSync(PROOF_DIR, { recursive: true });
    console.log(`  Storage: local files in ${DATA_DIR}`);
    return;
  }
  await ensureBucket(B_DATA, false);
  await ensureBucket(B_IMG, true);
  await ensureBucket(B_PROOF, false);
  for (const name of NAMES) {
    const buf = await getObject(B_DATA, `${name}.json`);
    if (buf) cache[name] = JSON.parse(buf.toString('utf8'));
    else if (seed[name]) write(name, seed[name]());
    else cache[name] = null;
  }
  console.log('  Storage: Supabase (' + new URL(SUPA).hostname + ')');
}

function read(name) {
  if (name in cache) return cache[name];
  if (cloud) return null;
  try {
    cache[name] = JSON.parse(fs.readFileSync(file(name), 'utf8'));
  } catch {
    cache[name] = seed[name] ? seed[name]() : null;
    write(name, cache[name]);
  }
  return cache[name];
}

function write(name, value) {
  cache[name] = value;
  if (cloud) return saveRemote(name);
  const tmp = file(name) + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(value, null, 2));
  fs.renameSync(tmp, file(name));
}

// Wait for every cloud save to finish (used before the server shuts down).
async function flush() {
  await Promise.all(Object.values(running).filter(Boolean));
}

const EXT = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'image/gif': '.gif', 'image/avif': '.avif' };
const newName = (mime) => `${Date.now()}-${id(8)}${EXT[mime] || '.jpg'}`;

// Product photo / QR / hero image -> public URL
async function saveImage(buf, mime) {
  const name = newName(mime);
  if (cloud) {
    await putObject(B_IMG, name, buf, mime);
    return `${SUPA}/storage/v1/object/public/${B_IMG}/${name}`;
  }
  fs.writeFileSync(path.join(UPLOAD_DIR, name), buf);
  return '/uploads/' + name;
}

// Customer's payment screenshot -> private, only the admin can open it
async function saveProof(buf, mime) {
  const name = newName(mime);
  if (cloud) await putObject(B_PROOF, name, buf, mime);
  else fs.writeFileSync(path.join(PROOF_DIR, name), buf);
  return '/api/admin/proof/' + name;
}
async function readProof(name) {
  if (!/^[\w.-]+$/.test(name)) return null;
  if (cloud) return getObject(B_PROOF, name);
  try {
    return fs.readFileSync(path.join(PROOF_DIR, name));
  } catch {
    return null;
  }
}

// A tiny read so Supabase sees activity (free projects pause after a week of none).
let lastPing = 0;
async function keepAlive() {
  if (!cloud || Date.now() - lastPing < 6 * 3600 * 1000) return;
  lastPing = Date.now();
  await getObject(B_DATA, 'settings.json').catch(() => {});
}

function id(len = 10) {
  let s = '';
  while (s.length < len) s += crypto.randomBytes(len).toString('base64url').replace(/[-_]/g, '').toLowerCase();
  return s.slice(0, len);
}

module.exports = { init, read, write, flush, id, saveImage, saveProof, readProof, keepAlive, cloud, DATA_DIR, UPLOAD_DIR };
