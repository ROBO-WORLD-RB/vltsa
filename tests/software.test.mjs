import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { createHmac } from 'node:crypto';
import { createApp } from '../server.mjs';
import {
  addItem, cartCount, itemKey, parseCart, removeItem, setQuantity
} from '../public/software-cart.mjs';
import {
  FULFILMENT_SEQUENCE, STATUS_LABELS, advanceFulfilment, createOrder
} from '../public/software-order.mjs';

const catalog = JSON.parse(readFileSync(new URL('../data/software-catalog.json', import.meta.url), 'utf8'));
const existingCatalog = JSON.parse(readFileSync(new URL('../data/catalog.json', import.meta.url), 'utf8'));

test('software catalogue defines four categories and exactly four priced tiers', () => {
  assert.deepEqual(catalog.packages.map(pack => pack.priceCents), [30000, 50000, 75000, 100000]);
  assert.deepEqual(catalog.packages.map(pack => pack.name), ['Starter', 'Professional', 'Business Plus', 'Enterprise']);
  assert.deepEqual(catalog.categories.map(category => category.id),
    ['microsoft-365', 'screenconnect', 'productivity-software', 'enterprise-solutions']);
  const ids = new Set();
  for (const category of catalog.categories) {
    assert.ok(category.summary && category.introduction, `${category.id} needs introduction copy`);
    assert.ok(category.benefits.length >= 3, `${category.id} needs benefits`);
    assert.ok(category.useCases.length >= 3, `${category.id} needs use cases`);
    assert.ok(category.products.length >= 1, `${category.id} needs a product`);
    for (const pack of catalog.packages) {
      const licence = category.licences?.[pack.id];
      assert.ok(licence?.edition && licence.seats > 0 && licence.termMonths > 0,
        `${category.id}/${pack.id} needs a configurable licence entitlement`);
    }
    for (const product of category.products) {
      assert.ok(!ids.has(product.id), `duplicate product id ${product.id}`);
      ids.add(product.id);
      assert.ok(product.introduction && product.benefits.length >= 3, `${product.id} needs detail copy`);
      for (const pack of catalog.packages) {
        assert.ok(product.tierValue?.[pack.id], `${product.id} needs ${pack.id} value copy`);
      }
    }
  }
  assert.ok(!existingCatalog.some(product => product.category === 'software'),
    'existing username catalogue must not gain a software category');
});

test('cart merges duplicates, respects limits and preserves only identifiers', () => {
  const starter = { productId: 'p1', categoryId: 'c1', packageId: 'starter', quantity: 1 };
  let cart = addItem([], starter);
  assert.equal(cart.length, 1);
  cart = addItem(cart, { ...starter, quantity: 2 });
  assert.equal(cart[0].quantity, 3);
  assert.equal(cart[0].priceCents, undefined, 'cart never stores prices');
  cart = addItem(cart, { ...starter, quantity: 50 });
  assert.equal(cart[0].quantity, 10);

  cart = addItem(cart, { productId: 'p2', categoryId: 'c1', packageId: 'enterprise', quantity: 2 });
  assert.equal(cartCount(cart), 12);
  cart = setQuantity(cart, 'p2', 'enterprise', 1);
  assert.equal(cartCount(cart), 11);
  cart = setQuantity(cart, 'p2', 'enterprise', 0);
  assert.equal(cart.length, 1);
  cart = removeItem(cart, 'p1', 'starter');
  assert.equal(cart.length, 0);

  assert.deepEqual(parseCart([null, {}, { productId: 'x' }, starter]), [
    { productId: 'p1', categoryId: 'c1', packageId: 'starter', quantity: 1 }
  ]);
  assert.equal(itemKey('p1', 'starter'), 'p1::starter');
});

test('orders resolve prices and licence terms from the catalogue, not the client', () => {
  const order = createOrder({
    email: 'buyer@example.com',
    now: 1700000000000,
    id: 'SW-TEST-1',
    catalog,
    items: [
      { productId: 'microsoft-365-business', categoryId: 'microsoft-365', packageId: 'starter', quantity: 1, priceCents: 1 },
      { productId: 'enterprise-automation-platform', categoryId: 'enterprise-solutions', packageId: 'enterprise', quantity: 2, priceCents: 1 }
    ]
  });
  assert.equal(order.subtotalCents, 80000 + 600000);
  assert.equal(order.paymentStatus, 'confirmed');
  assert.equal(order.procurementStatus, 'awaiting_procurement');
  assert.equal(order.provisioningStatus, 'pending');
  assert.equal(order.deliveryStatus, 'pending');
  assert.equal(order.items[0].priceCents, 80000);
  assert.equal(order.items[1].priceCents, 300000);
  assert.deepEqual(order.items[1].licence, { edition: 'Enterprise Plus', seats: 30, termMonths: 12 });
  assert.equal(order.email, 'buyer@example.com');
  assert.ok(order.history.some(step => step.status === 'payment_confirmed'));

  assert.throws(() => createOrder({ items: [], catalog, email: 'buyer@example.com' }), /cart is empty/i);
  assert.throws(() => createOrder({ items: [], catalog, email: 'not-an-email' }), /valid email/i);
  assert.throws(() => createOrder({
    email: 'buyer@example.com', catalog,
    items: [{ productId: 'does-not-exist', categoryId: 'microsoft-365', packageId: 'starter', quantity: 1 }]
  }), /no longer available/i);
});

test('fulfilment walks the documented status workflow and emits one delivery event', () => {
  const expected = ['Payment Pending', 'Payment Confirmed', 'Awaiting Procurement', 'Procurement Processing',
    'Licence Provisioning', 'Ready for Delivery', 'Delivered', 'Failed'];
  assert.deepEqual(Object.values(STATUS_LABELS), expected);

  let order = createOrder({
    email: 'buyer@example.com', catalog, id: 'SW-TEST-2', now: 1000,
    items: [{ productId: 'screenconnect-remote-support', categoryId: 'screenconnect', packageId: 'professional', quantity: 1 }]
  });
  const seen = [order.procurementStatus];
  let emailEvent = null;
  for (let index = 0; index < FULFILMENT_SEQUENCE.length - 1; index += 1) {
    const result = advanceFulfilment(order, 2000 + index);
    order = result.order;
    if (result.emailEvent) emailEvent = result.emailEvent;
    seen.push(order.procurementStatus);
  }
  assert.deepEqual(seen, FULFILMENT_SEQUENCE);
  assert.equal(order.provisioningStatus, 'provisioned');
  assert.equal(order.deliveryStatus, 'delivered');
  assert.match(order.licenceReference, /^VLT-/);
  assert.equal(emailEvent.orderId, 'SW-TEST-2');
  assert.equal(emailEvent.to, 'buyer@example.com');

  const after = advanceFulfilment(order, 5000);
  assert.equal(after.order, order, 'delivered orders no longer change');
  assert.equal(after.emailEvent, null);
});

test('required confirmation copy and navigation are present', () => {
  const client = readFileSync(new URL('../public/software.mjs', import.meta.url), 'utf8');
  assert.match(client, /Payment Successful!/);
  assert.match(client, /Your order has been received successfully\. We are processing your software purchase\. Please keep an eye on your email for updates and delivery information\./);
  assert.match(client, /Your Software Is Ready!/);
  assert.match(client, /Your purchase has been successfully completed\. Please check your email for your software licence details and activation instructions\./);
  const pages = ['index.html', ...['discord', 'minecraft', 'hytale', 'twitter', 'instagram', 'tiktok'].map(id => `pages/${id}.html`)];
  for (const page of pages) {
    const html = readFileSync(new URL(`../public/${page}`, import.meta.url), 'utf8');
    assert.match(html, /href="\/software"/, `${page} is missing the Software Catalog navigation entry`);
    assert.match(html, /href="\/cart"/, `${page} is missing the Cart navigation entry`);
  }
});

test('software routes serve generated pages and keep existing API routes intact', async t => {
  const app = createApp({ apiKey: '', authSecret: 'test-secret', dbPath: ':memory:', catalog: existingCatalog });
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    app.locals.db.close();
  });

  const api = await fetch(`${base}/api/software-catalog`);
  assert.equal(api.status, 200);
  const payload = await api.json();
  assert.equal(payload.categories.length, 4);
  assert.equal(payload.packages.length, 4);

  const landing = await fetch(`${base}/software`);
  assert.equal(landing.status, 200);
  const landingHtml = await landing.text();
  assert.match(landingHtml, /Software Catalog/);
  assert.match(landingHtml, /Microsoft 365/);
  assert.match(landingHtml, /ScreenConnect/);
  assert.match(landingHtml, /Productivity Software/);
  assert.match(landingHtml, /Enterprise Solutions/);

  for (const category of catalog.categories) {
    const response = await fetch(`${base}/software/${category.id}`);
    assert.equal(response.status, 200, category.id);
    assert.match(await response.text(), new RegExp(category.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
    for (const product of category.products) {
      const detail = await fetch(`${base}/software/${category.id}/${product.id}`);
      assert.equal(detail.status, 200, product.id);
      const html = await detail.text();
      assert.match(html, new RegExp(product.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
      assert.match(html, /Add .* to cart/);
      const expectedPrices = catalog.packages.map(pack => category.packagePrices?.[pack.id] ?? pack.priceCents)
        .map(price => `$${(price / 100).toLocaleString('en-US')}`);
      for (const price of expectedPrices) assert.ok(html.includes(price), `${product.id} missing ${price}`);
    }
  }

  assert.equal((await fetch(`${base}/cart`)).status, 200);
  assert.equal((await fetch(`${base}/software/order`)).status, 200);
  assert.ok(existsSync(new URL('../public/software/microsoft-365/index.html', import.meta.url)),
    'static hosts need a category directory index');
  assert.ok(existsSync(new URL('../public/software/microsoft-365/microsoft-365-business/index.html', import.meta.url)),
    'static hosts need a product directory index');
  assert.ok(existsSync(new URL('../public/software/order/index.html', import.meta.url)),
    'static hosts need an order directory index');
  assert.equal((await fetch(`${base}/software/not-a-category`)).status, 404);
  assert.equal((await fetch(`${base}/software/microsoft-365/not-a-product`)).status, 404);
  assert.equal((await fetch(`${base}/api/catalog`)).status, 200);

  const existing = await fetch(`${base}/`);
  assert.equal(existing.status, 200);
  const existingHtml = await existing.text();
  assert.match(existingHtml, /href="\/software"/);
  assert.match(existingHtml, /href="\/cart"/);
});

test('software checkout creates a sandbox OxaPay invoice priced by the server and confirms payment', async t => {
  let invoice, paid = false;
  const fetcher = async (url, options = {}) => {
    if (url === 'https://api.oxapay.com/v1/payment/invoice') {
      invoice = JSON.parse(options.body);
      return { ok: true, status: 200, json: async () => ({ status: 200, data: {
        track_id: 'sw-track-1', payment_url: 'https://pay.oxapay.com/sw-checkout-1',
        expired_at: Math.floor(Date.now() / 1000) + 3600
      } }) };
    }
    if (url === 'https://api.oxapay.com/v1/payment/sw-track-1') {
      return { ok: true, status: 200, json: async () => ({ status: 200, data: {
        track_id: 'sw-track-1', order_id: invoice.order_id, currency: 'USD',
        amount: invoice.amount, type: 'invoice', status: paid ? 'paid' : 'waiting'
      } }) };
    }
    throw new Error(`Unexpected provider request ${url}`);
  };
  const app = createApp({ apiKey: 'software-test-key', authSecret: 'test-secret', baseUrl: 'http://localhost:3000', sandbox: true, dbPath: ':memory:', fetcher });
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    app.locals.store.db.close();
  });

  const response = await fetch(`${base}/api/software/checkout`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'buyer@example.com', items: [
      { productId: 'microsoft-365-business', categoryId: 'microsoft-365', packageId: 'business-plus', quantity: 2, priceCents: 1 }
    ] })
  });
  assert.equal(response.status, 201);
  const created = await response.json();
  assert.equal(created.amountCents, 360000, 'client prices are ignored');
  assert.match(created.token, /^[a-f0-9]{64}$/);
  assert.equal(created.paymentUrl, 'https://pay.oxapay.com/sw-checkout-1');
  assert.equal(created.status, 'payment_pending');
  assert.equal(invoice.amount, 3600);
  assert.equal(invoice.currency, 'USD');
  assert.equal(invoice.sandbox, true);
  assert.equal(invoice.order_id, created.id);
  assert.equal(invoice.callback_url, undefined, 'localhost callbacks are omitted');

  const pending = await fetch(`${base}/api/software/orders/${created.token}`);
  assert.equal(pending.status, 200);
  assert.equal((await pending.json()).status, 'payment_pending');

  const invalid = await fetch(`${base}/api/software/checkout`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'buyer@example.com', items: [
      { productId: 'does-not-exist', categoryId: 'microsoft-365', packageId: 'starter', quantity: 1 }
    ] })
  });
  assert.equal(invalid.status, 409);

  paid = true;
  const webhookBody = JSON.stringify({ order_id: created.id, track_id: 'sw-track-1', type: 'invoice', status: 'paid' });
  const signature = createHmac('sha512', 'software-test-key').update(webhookBody).digest('hex');
  const webhook = await fetch(`${base}/api/webhooks/oxapay`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', hmac: signature }, body: webhookBody
  });
  assert.equal(webhook.status, 200);

  const confirmed = await fetch(`${base}/api/software/orders/${created.token}`);
  const confirmedBody = await confirmed.json();
  assert.equal(confirmedBody.status, 'payment_confirmed');
  assert.equal(confirmedBody.paymentUrl, null);
  assert.ok(confirmedBody.paidAt);

  const replay = await fetch(`${base}/api/webhooks/oxapay`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', hmac: signature }, body: webhookBody
  });
  assert.equal(replay.status, 200);
});
