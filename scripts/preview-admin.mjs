// Local admin + user preview. Boots createApp with an in-memory account store,
// a stub OxaPay fetcher, and a hardcoded payment-methods list so /account and
// /admin work end to end without any live services.
import { createApp } from '../server.mjs';
import { randomUUID } from 'node:crypto';

const users = new Map();
const deposits = new Map();
const now = Date.now();

const memory = {
  kind: 'memory-accounts',
  async getUser(email) { return users.get(email.toLowerCase().trim()); },
  async upsertUser(user) { users.set(user.email, { ...user }); return user; },
  async listUsers() { return [...users.values()]; },
  async createDeposit(record) { deposits.set(record.id, { ...record }); return record; },
  async getDeposit(id) { return deposits.get(id); },
  async setDeposit(id, next) { deposits.set(id, { ...next }); return next; },
  async listDeposits() { return [...deposits.values()]; }
};

// Seed data.
memory.upsertUser({ email: 'alice@example.com', passwordHash: '', balanceCents: 15000, joinedAt: now - 6 * 86400000, ip: '83.12.45.9', country: 'DE', lastSeenAt: now - 3600000 });
memory.upsertUser({ email: 'bob@example.com', passwordHash: '', balanceCents: 200, joinedAt: now - 2 * 3600000, ip: '41.223.7.18', country: 'GH', lastSeenAt: now - 60000 });
memory.upsertUser({ email: 'carol@example.com', passwordHash: '', balanceCents: 0, joinedAt: now - 20 * 60000, ip: '162.158.1.1', country: 'US', lastSeenAt: now - 300000 });
memory.createDeposit({ id: 'd-1', email: 'alice@example.com', amountCents: 5000, note: 'USDT TRC20 txid 0xabcd…', method: 'USDT', networkName: 'Tron (TRC20)', status: 'pending', ip: '83.12.45.9', country: 'DE', createdAt: now - 1800000, resolvedAt: null, resolvedBy: null });
memory.createDeposit({ id: 'd-2', email: 'bob@example.com', amountCents: 2000, note: 'Bob did not finish paying', method: 'BTC', networkName: 'Bitcoin', status: 'expired', ip: '41.223.7.18', country: 'GH', createdAt: now - 900000, resolvedAt: null, resolvedBy: null });
memory.createDeposit({ id: 'd-3', email: 'alice@example.com', amountCents: 10000, note: 'auto-credited via OxaPay', method: 'ETH', networkName: 'Ethereum', status: 'credited', ip: '83.12.45.9', country: 'DE', createdAt: now - 3 * 86400000, resolvedAt: now - 3 * 86400000 + 3600000, resolvedBy: 'oxapay' });
memory.createDeposit({ id: 'd-4', email: 'carol@example.com', amountCents: 500, note: 'wrong reference', method: 'SOL', networkName: 'Solana', status: 'rejected', ip: '162.158.1.1', country: 'US', createdAt: now - 86400000, resolvedAt: now - 70000000, resolvedBy: 'admin@test.local' });

// Stub payment-methods list. Format matches normalizeMethods().
const paymentMethods = [
  { symbol: 'BTC', name: 'Bitcoin', networks: [{ id: 'BTC', name: 'Bitcoin', aliases: ['BTC','Bitcoin'] }] },
  { symbol: 'ETH', name: 'Ethereum', networks: [{ id: 'ETH', name: 'Ethereum', aliases: ['ETH','Ethereum'] }] },
  { symbol: 'USDT', name: 'Tether', networks: [
    { id: 'TRC20', name: 'Tron (TRC20)', aliases: ['TRC20','Tron','TRX'] },
    { id: 'ERC20', name: 'Ethereum (ERC20)', aliases: ['ERC20','ETH','Ethereum'] }
  ]},
  { symbol: 'SOL', name: 'Solana', networks: [{ id: 'SOL', name: 'Solana', aliases: ['SOL','Solana'] }] },
  { symbol: 'TRX', name: 'Tron', networks: [{ id: 'TRX', name: 'Tron', aliases: ['TRX','Tron'] }] },
  { symbol: 'LTC', name: 'Litecoin', networks: [{ id: 'LTC', name: 'Litecoin', aliases: ['LTC','Litecoin'] }] }
];

// Fake OxaPay provider: answers white-label invoice creation and track-id lookups.
const pendingInvoices = new Map();
async function fakeFetcher(url, options = {}) {
  const u = new URL(url);
  const makeJson = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

  if (u.pathname === '/v1/payment/white-label' && options.method === 'POST') {
    const body = JSON.parse(options.body || '{}');
    const trackId = 'trk_' + randomUUID().slice(0, 12);
    const rand = () => randomUUID().replace(/-/g,'');
    const addresses = {
      BTC:  'bc1q' + rand().slice(0, 38),
      ETH:  '0x'   + rand().slice(0, 40),
      USDT: 'T'    + rand().slice(0, 33).toUpperCase(),
      SOL:        rand().slice(0, 44),
      TRX:  'T'    + rand().slice(0, 33).toUpperCase(),
      LTC:  'ltc1' + rand().slice(0, 38)
    };
    const payAmount = (body.amount / 100).toFixed(8);
    const invoice = { track_id: trackId, order_id: body.order_id, currency: 'USD', amount: body.amount,
      pay_currency: body.pay_currency, network: body.network, pay_amount: payAmount,
      address: addresses[body.pay_currency] || 'preview' + trackId.slice(-8),
      memo: null, expired_at: Math.floor((Date.now() + 3600000) / 1000), type: 'white-label' };
    pendingInvoices.set(trackId, invoice);
    return makeJson({ status: 200, data: invoice });
  }
  if (u.pathname.startsWith('/v1/payment/') && options.method !== 'POST' && u.pathname !== '/v1/payment/accepted-currencies') {
    const trackId = decodeURIComponent(u.pathname.split('/').pop());
    const inv = pendingInvoices.get(trackId);
    if (!inv) return makeJson({ status: 404, error: { message: 'not found' } });
    return makeJson({ status: 200, data: { ...inv, status: 'new' } });
  }
  return makeJson({ status: 400, error: { message: 'unsupported in preview' } }, 400);
}

const app = createApp({
  apiKey: 'preview-key',
  baseUrl: 'http://localhost:3000',
  sandbox: true,
  dbPath: ':memory:',
  softwareDbPath: ':memory:',
  accountStore: memory,
  authSecret: 'preview-secret',
  adminEmail: process.env.PREVIEW_ADMIN_EMAIL ?? 'admin@test.local',
  adminPassword: process.env.PREVIEW_ADMIN_PASSWORD ?? 'admin',
  paymentMethods,
  fetcher: fakeFetcher
});

const port = Number(process.env.PORT ?? 3000);
app.listen(port, '127.0.0.1', () => {
  console.log(`Admin preview:   http://localhost:${port}/admin  (admin@test.local / admin)`);
  console.log(`Account preview: http://localhost:${port}/account/signin`);
});
