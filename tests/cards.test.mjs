import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../server.mjs';
import { cardsStore } from '../cards-store.mjs';

const users = new Map();
const accountStore = { getUser: async e => users.get(e) ?? null, upsertUser: async u => { users.set(u.email, u); }, listUsers: async () => [...users.values()], listDeposits: async () => [] };

async function boot(demo = true) {
  const app = createApp({ apiKey: '', authSecret: 'test-secret', dbPath: ':memory:', catalog: [], accountStore, adminEmail: 'admin@example.com', adminPassword: 'correct horse battery',
    cardsStore: cardsStore(':memory:', { demo }) });
  const server = app.listen(0, '127.0.0.1');
  await new Promise(r => server.once('listening', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (path, { cookie, method = 'GET', body, headers } = {}) => {
    const res = await fetch(base + path, { method, headers: { ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(cookie ? { Cookie: cookie } : {}), ...headers },
      body: body === undefined ? undefined : typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body) });
    const text = await res.text();
    let json; try { json = JSON.parse(text); } catch { /* html or empty */ }
    return { status: res.status, json, text, res };
  };
  const login = async (path, body) => (await call(path, { method: 'POST', body })).res.headers.getSetCookie().map(c => c.split(';')[0]).join('; ');
  return { call, login, close: () => { server.close(); } };
}

test('taxonomy: 22 families, 26 de-duplicated networks, controlled tiers', async () => {
  const t = await boot(false);
  try {
    assert.equal((await t.call('/api/cards/families')).json.length, 22);
    const nets = (await t.call('/api/cards/networks')).json;
    assert.equal(nets.length, 26);
    assert.equal(new Set(nets.map(n => n.name.toLowerCase())).size, nets.length, 'no duplicate network names');
    const visa = (await t.call('/api/cards/networks/visa')).json;
    assert.deepEqual(visa.tierList.map(x => x.slug), ['classic', 'gold', 'platinum', 'signature', 'infinite', 'infinite-privilege']);
    assert.equal((await t.call('/api/cards/networks/visa/tiers/world')).status, 404, 'World is not a Visa tier');
    assert.equal((await t.call('/api/cards/networks/mastercard/tiers/world-elite')).status, 200);
    const interac = (await t.call('/api/cards/networks/interac')).json;
    assert.deepEqual(interac.families.map(f => f.slug), ['debit'], 'Interac offers no credit products');
    assert.equal(interac.tierList.length, 0);
    assert.equal((await t.call('/api/cards/families/loyalty-membership')).json.payment_support, 'no');
    assert.equal((await t.call('/api/cards/products')).json.total, 0, 'no products seeded without demo flag');
  } finally { t.close(); }
});

test('search and filters combine', async () => {
  const t = await boot();
  try {
    const q = p => t.call('/api/cards/products?' + p).then(r => r.json);
    assert.equal((await q('')).total, 6);
    assert.deepEqual((await q('network=visa')).items.map(p => p.network_slug), ['visa', 'visa']);
    assert.equal((await q('network=visa&tier=platinum')).total, 1);
    assert.equal((await q('family=credit&network=visa')).total, 1);
    assert.equal((await q('q=world elite')).items[0].slug, 'demo-mastercard-world-elite');
    assert.equal((await q('q=100%25')).total, 0, 'LIKE wildcards are escaped');
    assert.equal((await q('format=virtual')).total, 1);
    assert.equal((await q('fee_max=100')).total, 0, 'unknown fees never match a fee filter');
    assert.equal((await q('limit=2&page=2')).items.length, 2);
    assert.equal((await t.call('/api/cards/products/demo-visa-platinum')).json.is_demo, 1);
  } finally { t.close(); }
});

test('collections: guest is 401, users are isolated, duplicates prevented', async () => {
  const t = await boot();
  try {
    assert.equal((await t.call('/api/cards/me/state')).status, 401);
    assert.equal((await t.call('/api/cards/me/items', { method: 'POST', body: { list: 'collection', slug: 'demo-visa-platinum', action: 'add' } })).status, 401);
    const a = await t.login('/api/auth/signin', { email: 'a@example.com', password: 'password-one' });
    const b = await t.login('/api/auth/signin', { email: 'b@example.com', password: 'password-two' });
    const add = (cookie, list, slug, action = 'add') => t.call('/api/cards/me/items', { cookie, method: 'POST', body: { list, slug, action } });
    assert.equal((await add(a, 'collection', 'demo-visa-platinum')).json.added, true);
    assert.equal((await add(a, 'collection', 'demo-visa-platinum')).json.added, false, 'duplicate ignored');
    assert.equal((await add(a, 'wishlist', 'demo-amex-gold')).json.added, true);
    assert.equal((await add(a, 'collection', 'nope')).status, 404);
    assert.equal((await add(a, 'bogus', 'demo-amex-gold')).status, 400);
    let sa = (await t.call('/api/cards/me/state', { cookie: a })).json;
    assert.deepEqual([sa.collection.length, sa.wishlist.length], [1, 1]);
    assert.deepEqual((await t.call('/api/cards/me/state', { cookie: b })).json.collection, [], 'other user sees nothing');
    await add(a, 'wishlist', 'demo-amex-gold', 'move');
    sa = (await t.call('/api/cards/me/state', { cookie: a })).json;
    assert.deepEqual([sa.collection.length, sa.wishlist.length], [2, 0]);
    await t.call('/api/cards/me/merge', { cookie: b, method: 'POST', body: { collection: ['demo-visa-classic-debit', 'demo-visa-classic-debit', 'unknown'], wishlist: ['demo-mastercard-prepaid'] } });
    const sb = (await t.call('/api/cards/me/state', { cookie: b })).json;
    assert.deepEqual([sb.collection.length, sb.wishlist.length], [1, 1], 'guest merge dedupes and skips unknown');
    await t.call('/api/cards/products/demo-unionpay-diamond', { cookie: a });
    assert.equal((await t.call('/api/cards/me/state', { cookie: a })).json.recent[0].slug, 'demo-unionpay-diamond');
    assert.equal((await t.call('/api/cards/me/clear', { cookie: a, method: 'POST', body: { list: 'collection' } })).json.cleared, 2);
  } finally { t.close(); }
});

test('saved comparisons belong to their owner', async () => {
  const t = await boot();
  try {
    const a = await t.login('/api/auth/signin', { email: 'c@example.com', password: 'password-one' });
    const b = await t.login('/api/auth/signin', { email: 'd@example.com', password: 'password-two' });
    assert.equal((await t.call('/api/cards/me/comparisons', { cookie: a, method: 'POST', body: { slugs: ['demo-visa-platinum'] } })).status, 400);
    const { id } = (await t.call('/api/cards/me/comparisons', { cookie: a, method: 'POST', body: { name: 'Mine', slugs: ['demo-visa-platinum', 'demo-amex-gold'] } })).json;
    assert.equal((await t.call('/api/cards/me/comparisons/' + id, { cookie: b, method: 'DELETE' })).json.removed, false);
    assert.equal((await t.call('/api/cards/me/state', { cookie: a })).json.comparisons.length, 1);
    assert.equal((await t.call('/api/cards/me/comparisons/' + id, { cookie: a, method: 'DELETE' })).json.removed, true);
  } finally { t.close(); }
});

test('admin: auth required, validation, tier rules, publish workflow, audit', async () => {
  const t = await boot(false);
  try {
    const user = await t.login('/api/auth/signin', { email: 'e@example.com', password: 'password-one' });
    assert.equal((await t.call('/api/admin/cards/products')).status, 401);
    assert.equal((await t.call('/api/admin/cards/products', { cookie: user })).status, 401, 'a normal user session is not admin');
    assert.equal((await t.call('/api/admin/cards/issuers', { method: 'POST', cookie: user, body: { name: 'X' } })).status, 401);
    const admin = await t.login('/api/admin/login', { email: 'admin@example.com', password: 'correct horse battery' });
    const post = (entity, body) => t.call('/api/admin/cards/' + entity, { cookie: admin, method: 'POST', body });
    const issuer = (await post('issuers', { name: 'Test Bank', country: 'us', website: 'https://example.com' })).json;
    assert.equal(issuer.country, 'US');
    assert.equal((await post('issuers', { name: 'Bad', website: 'javascript:alert(1)' })).status, 400);
    assert.equal((await post('issuers', { name: 'Bad', verification: 'Verified' })).status, 400, 'Verified needs a source');
    const lists = k => t.call('/api/admin/cards/' + k, { cookie: admin }).then(r => r.json);
    const idOf = async (k, slug) => (await lists(k)).find(r => r.slug === slug).id;
    const visa = await idOf('networks', 'visa'), world = await idOf('tiers', 'world'), plat = await idOf('tiers', 'platinum'), credit = await idOf('families', 'credit'), interac = await idOf('networks', 'interac');
    const base = { name: 'Test Platinum', issuer_id: issuer.id, network_id: visa, country: 'US', currency: 'usd', family_ids: [credit] };
    assert.equal((await post('products', { ...base, tier_id: world })).status, 400, 'Visa World is not a valid pairing');
    assert.equal((await post('products', { ...base, network_id: interac })).status, 400, 'Interac does not support credit');
    assert.equal((await post('products', { ...base, tier_id: plat, features: 'not json' })).status, 400);
    assert.equal((await post('products', { ...base, tier_id: plat, apr_min: 30, apr_max: 10 })).status, 400);
    const product = (await post('products', { ...base, tier_id: plat, annual_fee_cents: 9500, apr_min: 19.9, features: ['lounge'], rewards: { types: ['points'] } })).json;
    assert.equal(product.state, 'unpublished');
    assert.equal(product.currency, 'USD');
    assert.equal((await t.call('/api/cards/products/' + product.slug)).status, 404, 'unpublished is hidden');
    const pub = (action) => t.call(`/api/admin/cards/products/${product.id}/${action}`, { cookie: admin, method: 'POST' });
    assert.equal((await pub('publish')).json.state, 'published');
    assert.equal((await t.call('/api/cards/products?rewards=points&fee_max=100')).json.total, 1);
    assert.equal((await t.call('/api/cards/products?rewards=points&fee_max=50')).json.total, 0);
    await pub('archive');
    assert.equal((await t.call('/api/cards/products/' + product.slug)).status, 404, 'archived is hidden');
    assert.equal((await pub('publish')).status, 400, 'must restore before publishing');
    assert.equal((await pub('restore')).json.state, 'unpublished');
    // link a custom tier for one country only
    const custom = (await post('tiers', { name: 'Regional Blue' })).json;
    await t.call('/api/admin/cards/network-tiers', { cookie: admin, method: 'POST', body: { network_id: visa, tier_id: custom.id, country: 'ca' } });
    assert.equal((await post('products', { ...base, tier_id: custom.id })).status, 400, 'tier limited to CA');
    assert.equal((await post('products', { ...base, tier_id: custom.id, country: 'CA' })).status, 201);
    const audit = (await t.call('/api/admin/cards/audit', { cookie: admin })).json;
    assert.ok(audit.some(l => l.entity === 'products' && l.action === 'create') && audit.some(l => l.action === 'archive'));
  } finally { t.close(); }
});

test('admin image upload validates type, size and content', async () => {
  const t = await boot(false);
  try {
    const admin = await t.login('/api/admin/login', { email: 'admin@example.com', password: 'correct horse battery' });
    const up = (type, body, q = 'kind=network_logo') => t.call('/api/admin/cards/media/upload?' + q, { cookie: admin, method: 'POST', body, headers: { 'Content-Type': type } });
    const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(32)]);
    assert.equal((await up('image/png', Buffer.from('<svg onload=alert(1)>'))).status, 400, 'content must match declared type');
    assert.equal((await up('image/svg+xml', Buffer.from('<svg/>'))).status, 400, 'svg is not accepted');
    assert.equal((await up('image/png', png, 'kind=bogus')).status, 400);
    const ok = await up('image/png', png, 'kind=network_logo&source=test&rights=own');
    assert.equal(ok.status, 200);
    const file = await t.call(ok.json.url);
    assert.equal(file.res.headers.get('content-type'), 'image/png');
    assert.equal(file.res.headers.get('x-content-type-options'), 'nosniff');
    assert.equal((await t.call('/api/admin/cards/media/upload?kind=network_logo', { method: 'POST', body: png, headers: { 'Content-Type': 'image/png' } })).status, 401);
  } finally { t.close(); }
});

test('cards pages and assets are served', async () => {
  const t = await boot(false);
  try {
    for (const p of ['/cards', '/cards/networks/visa', '/cards/networks/visa/tiers/gold', '/cards/collection']) {
      const r = await t.call(p);
      assert.equal(r.status, 200, p);
      assert.match(r.text, /Cards Directory/);
    }
    assert.match((await t.call('/cards/cards.css')).res.headers.get('content-type'), /css/);
    assert.match((await t.call('/cards/cards.mjs')).res.headers.get('content-type'), /javascript/);
  } finally { t.close(); }
});
