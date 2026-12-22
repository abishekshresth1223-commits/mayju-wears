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

## Putting it online for free (Render + Supabase, no card)

1. **Supabase** (stores products, orders and photos): sign up at supabase.com, click **New project**, pick region **Singapore** (or Mumbai), and wait until it's ready. Open **Project Settings → API** and copy the **Project URL**. Then open **API Keys** and copy the **secret key** (`sb_secret_…`, click Reveal). Older projects show a **service_role** key instead, which works too. Never share this key: it controls your storage. You don't need to create any tables or buckets. The shop sets itself up on the first start.
2. **Render** (runs the shop): sign up at render.com with GitHub, click **New → Blueprint**, pick this repository, fill in the four values it asks for (`SUPABASE_URL`, `SUPABASE_SERVICE_KEY`, `ADMIN_PASSWORD`, `PUBLIC_URL` = `https://mayju-wears.onrender.com`) and click **Apply**.
3. **Keep it awake (optional, recommended):** the free Render plan sleeps after 15 minutes without visitors, so the next visitor waits about a minute. A free monitor at uptimerobot.com checking `https://YOUR-SITE.onrender.com/api/health` every 5 minutes stops that.

Storage is picked automatically: with `SUPABASE_URL` and `SUPABASE_SERVICE_KEY` set it uses Supabase; without them it saves to the `data/` folder (good for your own computer or a VPS, see `deploy/oracle-setup.sh`).

Customers' bank-transfer screenshots are kept private. Only someone logged in to /admin can open them.

## Files

```
server.js            API, admin auth, orders, stock, payment callbacks
lib/payments.js      eSewa ePay v2 + Khalti ePayment integration
lib/db.js            storage: Supabase (cloud) or local files in data/
lib/seed.js          starter products and settings created on first run
public/              storefront (index.html, assets/store.js, assets/store.css)
public/admin/        admin panel
```

The 6 starter products are examples. Edit or delete them and add the real collection with your own photos.
