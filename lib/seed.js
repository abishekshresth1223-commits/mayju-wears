// Starter content written on first run. Everything here can be changed in the admin panel.
const crypto = require('crypto');

const now = () => new Date().toISOString();
const matrix = (colors, sizes, n) => {
  const s = {};
  colors.forEach((c, ci) => sizes.forEach((z, zi) => (s[`${c.name}|${z}`] = Math.max(0, n - ci * 2 - (zi % 3)))));
  return s;
};
const TOPS = ['S', 'M', 'L', 'XL', 'XXL'];

function product(p) {
  return {
    id: crypto.randomBytes(5).toString('hex'),
    description: '',
    comparePrice: null,
    images: [],
    featured: false,
    active: true,
    createdAt: now(),
    ...p,
    stock: matrix(p.colors, p.sizes, p.baseStock || 8),
  };
}

module.exports = {
  products: () =>
    [
      product({
        name: 'Himal Oversized Tee',
        category: 'T-Shirts',
        style: 'tee',
        price: 1800,
        comparePrice: 2200,
        featured: true,
        description:
          '240 GSM heavyweight cotton, dropped shoulders and a boxy oversized fit. Pre-shrunk, so it keeps its shape wash after wash.',
        colors: [
          { name: 'Off White', hex: '#efeae0' },
          { name: 'Jet Black', hex: '#1c1c1c' },
          { name: 'Olive', hex: '#5d6149' },
        ],
        sizes: TOPS,
        baseStock: 9,
      }),
      product({
        name: 'Kathmandu Essential Hoodie',
        category: 'Hoodies',
        style: 'hoodie',
        price: 3500,
        featured: true,
        description:
          'Brushed fleece inside, 380 GSM, double-layer hood and a roomy kangaroo pocket. Built for Kathmandu winters.',
        colors: [
          { name: 'Charcoal', hex: '#3a3a3c' },
          { name: 'Maroon', hex: '#6b1f2a' },
          { name: 'Sand', hex: '#cdb99a' },
        ],
        sizes: TOPS,
        baseStock: 6,
      }),
      product({
        name: 'Basic Crewneck Sweatshirt',
        category: 'Sweatshirts',
        style: 'crew',
        price: 2800,
        description: 'Clean crewneck with ribbed cuffs and hem. Soft loopback cotton, relaxed fit.',
        colors: [
          { name: 'Heather Grey', hex: '#a7a7a3' },
          { name: 'Navy', hex: '#24304a' },
        ],
        sizes: TOPS,
        baseStock: 5,
      }),
      product({
        name: 'Relaxed Cargo Pants',
        category: 'Bottoms',
        style: 'pants',
        price: 3200,
        comparePrice: 3800,
        featured: true,
        description: 'Utility cargo pants with six pockets, adjustable ankle toggles and a relaxed straight leg.',
        colors: [
          { name: 'Khaki', hex: '#a99a73' },
          { name: 'Black', hex: '#202020' },
        ],
        sizes: ['28', '30', '32', '34', '36'],
        baseStock: 4,
      }),
      product({
        name: 'Mandala Graphic Tee',
        category: 'T-Shirts',
        style: 'tee',
        price: 1650,
        description: 'Regular fit tee with a hand-drawn mandala print on the back. 200 GSM combed cotton.',
        colors: [
          { name: 'White', hex: '#f6f5f1' },
          { name: 'Rust', hex: '#9c4a2b' },
        ],
        sizes: TOPS,
        baseStock: 7,
      }),
      product({
        name: 'Everyday Shorts',
        category: 'Bottoms',
        style: 'shorts',
        price: 1500,
        description: 'Lightweight cotton-twill shorts with an elastic waist and drawcord. Summer staple.',
        colors: [
          { name: 'Stone', hex: '#bfb5a0' },
          { name: 'Black', hex: '#1f1f1f' },
        ],
        sizes: ['S', 'M', 'L', 'XL'],
        baseStock: 3,
      }),
    ],

  orders: () => [],

  settings: () => ({
    storeName: 'Mayju Wears',
    tagline: 'Made in Nepal. Made to be worn.',
    announcement: 'Free delivery inside Kathmandu Valley on orders over Rs. 5,000',
    heroKicker: 'New Drop — Winter 26',
    heroTitle: 'Everyday wear,\nmade in Nepal.',
    heroSubtitle: 'Heavyweight cotton, honest prices and fits that work. Delivered all over Nepal.',
    heroImage: '',
    instagram: 'https://www.instagram.com/mayjuwears.official',
    tiktok: '',
    facebook: '',
    phone: '',
    whatsapp: '',
    email: '',
    address: 'Kathmandu, Nepal',
    shippingInside: 100,
    shippingOutside: 180,
    freeShippingOver: 5000,
    lowStockThreshold: 3,
    categories: ['T-Shirts', 'Hoodies', 'Sweatshirts', 'Bottoms'],
    sizeChart: [
      { size: 'S', chest: '40', length: '27', shoulder: '20' },
      { size: 'M', chest: '42', length: '28', shoulder: '21' },
      { size: 'L', chest: '44', length: '29', shoulder: '22' },
      { size: 'XL', chest: '46', length: '30', shoulder: '23' },
      { size: 'XXL', chest: '48', length: '31', shoulder: '24' },
    ],
    sizeNote: 'Measurements are of the garment laid flat, in inches. Between sizes? Size up for an oversized look.',
    payments: {
      esewa: {
        enabled: true,
        mode: 'test', // 'test' or 'live'
        productCode: 'EPAYTEST',
        secretKey: '8gBm/:&EnhH.1/q', // eSewa's public sandbox key — replace with your live key
      },
      khalti: {
        enabled: true,
        mode: 'test',
        secretKey: '', // from https://test-admin.khalti.com (sandbox) or https://admin.khalti.com (live)
      },
      bank: {
        enabled: true,
        bankName: 'Your Bank Name',
        accountName: 'Mayju Wears',
        accountNumber: '0000000000000',
        branch: 'Kathmandu',
        qrImage: '',
        note: 'Put your order number in the transfer remarks, then upload a screenshot of the payment.',
      },
    },
  }),
};
