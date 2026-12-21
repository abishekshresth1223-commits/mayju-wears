// eSewa ePay v2 and Khalti ePayment (KPG-2) integrations.
const crypto = require('crypto');

const ESEWA = {
  test: {
    form: 'https://rc-epay.esewa.com.np/api/epay/main/v2/form',
    status: 'https://rc.esewa.com.np/api/epay/transaction/status/',
  },
  live: {
    form: 'https://epay.esewa.com.np/api/epay/main/v2/form',
    status: 'https://epay.esewa.com.np/api/epay/transaction/status/',
  },
};
const KHALTI = {
  test: 'https://dev.khalti.com/api/v2/epayment/',
  live: 'https://khalti.com/api/v2/epayment/',
};

const hmac = (secret, msg) => crypto.createHmac('sha256', secret).update(msg).digest('base64');

// ---------- eSewa ----------
function esewaForm(cfg, order, baseUrl) {
  const total = String(order.total);
  const fields = {
    amount: total,
    tax_amount: '0',
    total_amount: total,
    transaction_uuid: order.id,
    product_code: cfg.productCode,
    product_service_charge: '0',
    product_delivery_charge: '0',
    success_url: `${baseUrl}/payment/esewa/success`,
    failure_url: `${baseUrl}/payment/esewa/failure/${order.id}`,
    signed_field_names: 'total_amount,transaction_uuid,product_code',
  };
  fields.signature = hmac(
    cfg.secretKey,
    `total_amount=${fields.total_amount},transaction_uuid=${fields.transaction_uuid},product_code=${fields.product_code}`
  );
  return { action: ESEWA[cfg.mode === 'live' ? 'live' : 'test'].form, fields };
}

// Decode and verify the `data` param eSewa sends back to success_url.
function esewaDecode(cfg, dataParam) {
  const data = JSON.parse(Buffer.from(String(dataParam), 'base64').toString('utf8'));
  const msg = String(data.signed_field_names || '')
    .split(',')
    .map((k) => `${k}=${data[k]}`)
    .join(',');
  const expected = hmac(cfg.secretKey, msg);
  const a = Buffer.from(expected);
  const b = Buffer.from(String(data.signature || ''));
  data.signatureValid = a.length === b.length && crypto.timingSafeEqual(a, b);
  return data;
}

// Double-check with eSewa's status API. Returns 'COMPLETE', another status, or null if unreachable.
async function esewaStatus(cfg, order) {
  try {
    const url = new URL(ESEWA[cfg.mode === 'live' ? 'live' : 'test'].status);
    url.searchParams.set('product_code', cfg.productCode);
    url.searchParams.set('total_amount', String(order.total));
    url.searchParams.set('transaction_uuid', order.id);
    const r = await fetch(url, { signal: AbortSignal.timeout(10000) });
    const j = await r.json();
    return j.status || null;
  } catch {
    return null;
  }
}

// ---------- Khalti ----------
async function khaltiInitiate(cfg, order, baseUrl, storeName) {
  const r = await fetch(KHALTI[cfg.mode === 'live' ? 'live' : 'test'] + 'initiate/', {
    method: 'POST',
    headers: { Authorization: `Key ${cfg.secretKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      return_url: `${baseUrl}/payment/khalti/return`,
      website_url: baseUrl,
      amount: Math.round(order.total * 100), // paisa
      purchase_order_id: order.id,
      purchase_order_name: `${storeName} order #${order.number}`,
      customer_info: {
        name: order.customer.name,
        phone: order.customer.phone,
        ...(order.customer.email ? { email: order.customer.email } : {}),
      },
    }),
    signal: AbortSignal.timeout(15000),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.payment_url) {
    const detail = j.detail || j.error_key || JSON.stringify(j);
    throw new Error('Khalti: ' + detail);
  }
  return j; // { pidx, payment_url, expires_at, ... }
}

async function khaltiLookup(cfg, pidx) {
  const r = await fetch(KHALTI[cfg.mode === 'live' ? 'live' : 'test'] + 'lookup/', {
    method: 'POST',
    headers: { Authorization: `Key ${cfg.secretKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ pidx }),
    signal: AbortSignal.timeout(15000),
  });
  return r.json(); // { status: 'Completed' | 'Pending' | 'User canceled' | 'Expired' ..., total_amount, transaction_id }
}

module.exports = { esewaForm, esewaDecode, esewaStatus, khaltiInitiate, khaltiLookup };
