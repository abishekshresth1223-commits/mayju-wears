// Tiny JSON-file database. Node runs one request at a time on the main thread,
// so read-modify-write of stock here is safe without locks.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const seed = require('./seed');

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const cache = {};
const file = (name) => path.join(DATA_DIR, name + '.json');

function read(name) {
  if (cache[name]) return cache[name];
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
  const tmp = file(name) + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(value, null, 2));
  fs.renameSync(tmp, file(name));
}

const id = (len = 10) =>
  crypto.randomBytes(len).toString('base64url').replace(/[-_]/g, '').slice(0, len).toLowerCase() ||
  id(len);

module.exports = { read, write, id, DATA_DIR, UPLOAD_DIR };
