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
