# Mayju Wears — online store

A complete clothing store for Nepal: storefront, cart, checkout with **eSewa**, **Khalti** and **bank transfer / QR**, live stock per colour and size, and an admin panel for the owner.

- Store: `http://localhost:3000`
- Admin panel: `http://localhost:3000/admin` (first-run password: whatever you set as `ADMIN_PASSWORD`, otherwise `mayju@admin` — **change it in Settings straight away**)

## Run it on your computer

Needs Node.js 18 or newer.

```bash
npm install
cp .env.example .env      # then edit .env
npm start
```

## What the owner can do in /admin

| Area | What you can change |
|---|---|
| **Products** | Add, edit, delete and hide products. Name, category, description, price, sale price, photos, colours (with a colour picker and a photo for each colour), sizes, and stock for every colour × size. |
| **Stock** | Stock goes down when someone orders and comes back automatically when an order is cancelled, fails or is never paid (after 30 minutes). Low-stock items appear on the dashboard. |
| **Orders** | See every order with customer details, payment screenshot (bank transfers) or transaction ID (eSewa/Khalti). Move orders through: Verify payment → Paid → Processing → Shipped → Delivered, or cancel and restock. Export to CSV. |
| **Settings** | Store name, announcement bar, homepage headline and image, contact and social links, delivery charges (inside / outside Valley, free-delivery threshold), categories, size chart, payment methods and keys, bank details and QR code, admin password. |

## Payments

### eSewa
Works out of the box in **test mode** with eSewa's public sandbox (merchant code `EPAYTEST`). Test login on the eSewa page: eSewa ID `9806800001` (or …002 to …005), password `Nepal@123`, token `123456`.

To take real money: register as an eSewa merchant, then in **Admin → Settings → Payments** enter your live **merchant code** and **secret key** and switch to **Live**.

### Khalti
Hidden at checkout until you add a key. Create a merchant account at `test-admin.khalti.com` (testing) or `admin.khalti.com` (live), copy the **live secret key** into **Admin → Settings → Payments → Khalti**, and pick Test or Live to match.

### Bank transfer / QR
Fill in your bank details and upload your Fonepay / bank QR in Settings. Customers must upload a screenshot of the transfer; the order shows as **Verify bank payment** until you confirm it.

> Payment results are always checked on the server (eSewa signature + status API, Khalti lookup API), so a customer can't fake a successful payment from their browser.

## Putting it online

This is a Node.js app that saves its data to disk, so it needs a host with a **persistent disk**:

- **VPS** (e.g. a Nepali host, DigitalOcean, Hetzner): `npm install`, `npm start` behind Nginx with HTTPS, kept running with `pm2`. Data lives in `./data` — back it up.
- **Render**: New → Web Service → start command `npm start`, add a **Disk** mounted at `/var/data` and set `DATA_DIR=/var/data`.
- **Railway**: deploy the repo, add a **Volume** mounted at `/data`, set `DATA_DIR=/data`.

Always set `PUBLIC_URL` to your real https address — eSewa and Khalti redirect customers back to it.

## Files

```
server.js            API, admin auth, orders, stock, payment callbacks
lib/payments.js      eSewa ePay v2 + Khalti ePayment integration
lib/db.js            JSON file storage (data/*.json + data/uploads/)
lib/seed.js          starter products and settings created on first run
public/              storefront (index.html, assets/store.js, assets/store.css)
public/admin/        admin panel
```

The 6 starter products are examples. Edit or delete them and add the real collection with your own photos.
