import 'dotenv/config';
import express from 'express';
import { rateLimit } from 'express-rate-limit';
import { createHmac, timingSafeEqual, randomBytes, randomUUID, scryptSync } from 'node:crypto';
import { readFileSync, existsSync, copyFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import QRCode from 'qrcode';
import { createPaymentMethods } from './payment-methods.mjs';
import { sqliteStore, appwriteStore, appwriteSoftwareStore, appwriteAccountStore } from './order-store.mjs';
import { sqliteSoftwareStore, SOFTWARE_PAYMENT_STATUS } from './software-orders-server.mjs';
import { cardsStore } from './cards-store.mjs';
import { cardsBackupEnabled, downloadCardsSnapshot, uploadCardsSnapshot } from './cards-backup.mjs';
import { mountCards } from './cards-router.mjs';
import bundledCatalog from './data/catalog.json' with {type:'json'};
import bundledSoftwareCatalog from './data/software-catalog.json' with {type:'json'};

const root = import.meta.url ? path.dirname(fileURLToPath(import.meta.url)) : process.cwd();
export function createApp(options = {}) {
  const apiKey = (options.apiKey ?? process.env.OXAPAY_MERCHANT_API_KEY ?? '').trim();
  const baseUrl = (options.baseUrl ?? process.env.PUBLIC_BASE_URL ?? 'http://localhost:3000').replace(/\/$/, '');
  const publicUrl = new URL(baseUrl);
  if (!['http:','https:'].includes(publicUrl.protocol) || publicUrl.username || publicUrl.password ||
      publicUrl.pathname !== '/' || publicUrl.search || publicUrl.hash)
    throw new Error('PUBLIC_BASE_URL must be an HTTP(S) origin without a path or credentials');
  const sandbox = options.sandbox ?? process.env.OXAPAY_SANDBOX === 'true';
  const fetcher = options.fetcher ?? fetch;
  const cardsOnionHost = (options.cardsOnionHost ?? process.env.CARDS_ONION_HOST ?? '').trim();
  const isCardsOnionEnabled = cardsOnionHost && /^[a-z0-9]{56}\.onion(:[0-9]+)?$/i.test(cardsOnionHost);
  const getPaymentMethods=createPaymentMethods({apiKey,fetcher,methods:options.paymentMethods});
  const dbPath = options.dbPath ?? process.env.DATABASE_PATH ?? path.join(root, 'data', 'orders.sqlite');
  const store=options.store??(options.dbPath!==undefined||process.env.ORDER_STORE==='sqlite'?sqliteStore(dbPath):appwriteStore());
  if(process.env.NETLIFY&&store.kind!=='appwrite')throw Error('Netlify requires Appwrite order storage');
  // Software payments keep their own table: rows are multi-item carts, not single listings.
  let softwareStore;
  const softwareOrders=()=>softwareStore??=(options.softwareStore ?? ((process.env.NETLIFY || process.env.VERCEL)
    ? appwriteSoftwareStore()
    : sqliteSoftwareStore(options.softwareDbPath ?? process.env.SOFTWARE_DATABASE_PATH ??
      (options.dbPath!==undefined ? ':memory:' : path.join(root,'data','software-orders.sqlite')))));
  // Cards Directory catalogue. Serverless hosts have no persistent disk, so a cold start
  // needs data from somewhere before it can serve a single request. Earlier this fetched
  // the latest snapshot from Appwrite and blocked every request behind that network call —
  // correct in principle (never silently serve empty data over a real outage) but it made
  // the whole catalogue's uptime depend on one network round trip succeeding within a
  // timeout, for every single cold start. A slow region or a brief Appwrite hiccup meant a
  // real, visible outage.
  //
  // Instead: a baseline snapshot (data/cards-bundled.sqlite) ships inside the deployment
  // itself, so it's a local file read — no network, can't time out, can't 503. Every cold
  // start copies it into place synchronously before the first request is ever handled.
  // Restoring the *latest* Appwrite snapshot (which may include admin edits made after the
  // last deploy) then happens in the background and swaps in once it succeeds; if it fails,
  // the bundled baseline just keeps serving. The catalogue is only ever as stale as "since
  // the last deploy", never empty or down.
  const serverless = !!(process.env.NETLIFY || process.env.VERCEL);
  const cardsBackup = options.cardsBackupEnabled ?? cardsBackupEnabled();
  const BUNDLED_CARDS_PATH = path.join(root,'data','cards-bundled.sqlite');
  const cardsDbPath = options.dbPath!==undefined ? ':memory:'
    : serverless ? path.join(os.tmpdir(),'cards.sqlite')
    : (process.env.CARDS_DATABASE_PATH ?? path.join(root,'data','cards.sqlite'));
  if (serverless && options.dbPath===undefined && existsSync(BUNDLED_CARDS_PATH)) {
    try { copyFileSync(BUNDLED_CARDS_PATH, cardsDbPath); }
    catch(e){ console.error('[cards-backup] bundled baseline copy failed',e.message); }
  }
  let cardsDb;
  const openCardsStore = p => cardsStore(p, {demo:options.cardsDemo ?? process.env.CARDS_DEMO_SEED==='true'});
  // Reads are always safe to serve from whatever's currently open (bundled baseline, or the
  // restored snapshot once swapped in) — that's the whole point of this design: a cold start
  // is never blocked on network. Writes are different: a write made against the bundled
  // baseline before the background restore resolves would upload a stale-derived snapshot
  // that could silently clobber a newer remote one (if another instance wrote something after
  // the last deploy but before this cold start), and uploadCardsSnapshot's pruning would
  // eventually lose that data for good. So writes wait for restoreSettled below, and refuse
  // outright if the restore genuinely failed — read-path uptime doesn't need that guarantee,
  // but write correctness does.
  let restoreState = (serverless && cardsBackup) ? 'pending' : 'baseline-is-authoritative';
  let restoreSettled = Promise.resolve();
  // Serializes uploads AND the restore swap on the same queue, so a write's checkpoint+upload
  // can never run concurrently with the swap replacing the active file.
  let backupChain = Promise.resolve();
  // withBackup closes over the exact path this specific store instance was opened at, so a
  // sync triggered by an old (pre-swap) store instance never targets the new instance's file
  // (and vice versa) — no shared mutable path the two could disagree about.
  function withBackup(store, dbPath){
    if(!(serverless && cardsBackup)) return store;
    const sync=()=>{
      backupChain = backupChain.then(async()=>{
        try { store.db.exec('PRAGMA wal_checkpoint(TRUNCATE);'); } // flush WAL so the snapshot includes the write that just happened
        catch(e){ console.error('[cards-backup] checkpoint failed',e.message); }
        await uploadCardsSnapshot(dbPath);
      }).catch(e=>console.error('[cards-backup] upload failed',e.message));
      return backupChain;
    };
    for(const m of ['adminSave','adminState','linkTier','addMedia']){
      const orig=store[m];
      store[m]=async(...args)=>{
        await restoreSettled;
        // A write that started before the swap and was waiting on restoreSettled must not
        // then run against this (now-stale) instance's handle/file — cardsDb may already
        // point at the post-swap store by the time the await above resolves. Redirect to
        // whichever store is actually current.
        if (cardsDb !== store) return cardsDb[m](...args);
        if (restoreState === 'failed') {
          const err = new Error('Cards catalogue sync pending — please retry shortly.');
          err.status = 503;
          throw err;
        }
        const r=orig(...args);await sync();return r;
      };
    }
    return store;
  }
  const cards=()=>cardsDb??=options.cardsStore ?? withBackup(openCardsStore(cardsDbPath), cardsDbPath);
  // Best-effort background upgrade: never blocks a read, never fails one either.
  if (serverless && cardsBackup && options.dbPath===undefined) {
    const candidatePath = path.join(os.tmpdir(),'cards-candidate.sqlite');
    restoreSettled = downloadCardsSnapshot(candidatePath).then(restored => {
      if (!restored) { restoreState = 'baseline-is-authoritative'; return; } // confirmed: no remote snapshot exists yet
      // Queue the swap behind any write already in flight, so it never races a checkpoint/upload.
      // The new store opens at a distinct path (never overwrites the file the old store still
      // has open — copyFileSync truncates in place, which would corrupt a live handle on it),
      // and the old handle is simply never force-closed: dropping the reference is enough,
      // and the process is short-lived anyway, so the leaked handle is a non-issue in practice.
      backupChain = backupChain.then(() => {
        copyFileSync(candidatePath, candidatePath + '.active');
        cardsDb = withBackup(openCardsStore(candidatePath + '.active'), candidatePath + '.active');
        restoreState = 'restored';
      });
      return backupChain;
    }).catch(e => { restoreState = 'failed'; console.error('[cards-backup] background restore failed, serving bundled baseline, writes blocked until next retry:',e.message); });
  }
  function catalog() {
    const entries = options.catalog ?? (process.env.LAMBDA_TASK_ROOT ? bundledCatalog : JSON.parse(readFileSync(path.join(root, 'data', 'catalog.json'), 'utf8')));
    if (!Array.isArray(entries)) throw new Error('Catalog must be an array');
    return entries;
  }
  function softwareCatalog() {
    const data = process.env.LAMBDA_TASK_ROOT ? bundledSoftwareCatalog : JSON.parse(readFileSync(path.join(root, 'data', 'software-catalog.json'), 'utf8'));
    if (!data || !Array.isArray(data.categories) || !Array.isArray(data.packages) || data.categories.length !== 4 || data.packages.length !== 4)
      throw new Error('Software catalogue is invalid');
    return data;
  }
  const orderById=id=>store.get(id);
  function publicOrder(order) {
    return { id: order.id, token: order.token, productId: order.product_id, name: order.name,
      amountCents: order.amount_cents, currency: 'USD', status: order.status,
      paymentUrl: ['pending','paying'].includes(order.status) ? order.payment_url : null,
      expiresAt: order.expires_at, paidAt: order.paid_at ?? null, fulfillment: order.status === 'paid' ? 'awaiting_delivery' : null,
      payment:order.payment_details&&['pending','paying'].includes(order.status)?JSON.parse(order.payment_details):null };
  }
  async function provider(endpoint, body) {
    const response = await fetcher(`https://api.oxapay.com/v1/payment/${endpoint}`, {
      method: body ? 'POST' : 'GET', headers: { merchant_api_key: apiKey, 'Content-Type': 'application/json' },
      ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(15000)
    });
    const result = await response.json();
    const providerError = result?.error && typeof result.error === 'object'
      ? Object.keys(result.error).length > 0
      : Boolean(result?.error);
    if (!response.ok || providerError || result.status !== 200) {
      const error = new Error('Payment provider rejected request');
      error.definitive = response.status >= 400 && response.status < 500;
      error.httpStatus = response.status;
      error.providerStatus = result?.status ?? null;
      error.providerMessage = typeof result?.message === 'string' ? result.message.slice(0,200) : null;
      console.error('[oxapay]', endpoint, 'http=', response.status, 'providerStatus=', result?.status, 'msg=', error.providerMessage);
      throw error;
    }
    return result.data;
  }
  function publicSoftwareOrder(order) {
    const status = SOFTWARE_PAYMENT_STATUS[order.status] ?? 'payment_pending';
    return { id: order.id, amountCents: order.amount_cents, currency: 'USD', status,
      providerStatus: order.status, expiresAt: order.expires_at ?? null, paidAt: order.paid_at ?? null,
      paymentUrl: status === 'payment_pending' ? order.payment_url : null };
  }
  async function reconcileSoftware(order, trackId = order.track_id) {
    const info = await provider(encodeURIComponent(trackId));
    if (String(info.track_id) !== String(trackId) || info.order_id !== order.id ||
        String(info.currency).toUpperCase() !== 'USD' ||
        !Number.isFinite(Number(info.amount)) || Math.abs(Number(info.amount) * 100 - order.amount_cents) > 0.001 ||
        (info.type && info.type.replaceAll('-','_') !== 'invoice')) throw new Error('Payment facts do not match order');
    const status = String(info.status).toLowerCase();
    const next = ({ paid:'paid', manual_accept:'paid', paying:'paying', underpaid:'underpaid',
      refunding:'refunding', refunded:'refunded', expired:'expired', failed:'failed', new:'pending', waiting:'pending' })[status];
    if (!next) throw new Error('Unrecognized payment state');
    const latest = softwareOrders().get(order.id);
    if (!latest) throw new Error('Order not found');
    // Never downgrade a confirmed payment; a verified refund may still be recorded.
    if (latest.status === 'refunded' || latest.status === 'paid' && !['refunding','refunded'].includes(next)) return latest;
    return softwareOrders().setStatus(order.id, next);
  }
  async function reconcile(order, trackId = order.track_id) {
    const info = await provider(encodeURIComponent(trackId));
    if (String(info.track_id) !== String(trackId) || info.order_id !== order.id ||
        String(info.currency).toUpperCase() !== 'USD' ||
        !Number.isFinite(Number(info.amount)) || Math.abs(Number(info.amount) * 100 - order.amount_cents) > 0.001 ||
        (info.type && info.type.replaceAll('-','_') !== order.payment_type)) throw new Error('Payment facts do not match order');
    const status = String(info.status).toLowerCase();
    // Only provider-confirmed terminal states release stock. Local time alone cannot prove an invoice was unpaid.
    const next = ({ paid:'paid',manual_accept:'paid',paying:'paying',underpaid:'underpaid',
      refunding:'refunding',refunded:'refunded',expired:'expired',failed:'failed',new:'pending',waiting:'pending' })[status];
    if(!next)throw new Error('Unrecognized payment state');
    return store.mutate(order.id,latest=>{
    // Ignore stale updates, while allowing a verified refund after payment.
    if(latest.status==='refunded'||latest.status==='refunding'&&next!=='refunded'||
      latest.status==='paid'&&!['refunding','refunded'].includes(next))return latest;
    if(latest.track_id&&latest.track_id!==String(trackId))throw Error('Conflicting invoice identity');
    return {...latest,status:next,track_id:latest.track_id??String(trackId),paid_at:next==='paid'?(latest.paid_at??Date.now()):latest.paid_at};
    });
  }
  const accountSecret = (options.authSecret ?? process.env.AUTH_SECRET ?? '').trim();
  const adminEmail = (options.adminEmail ?? process.env.ADMIN_EMAIL ?? '').trim().toLowerCase();
  const adminPassword = (options.adminPassword ?? process.env.ADMIN_PASSWORD ?? '').trim();
  let accountsStore;
  const accounts = () => accountsStore ??= (options.accountStore ?? appwriteAccountStore());
  // No fallback to apiKey (a payment-provider credential, not a signing secret — reusing
  // it means leaking OXAPAY_MERCHANT_API_KEY also forges sessions) or a hardcoded default
  // (forges sessions outright wherever AUTH_SECRET is simply left unset). Every deployment
  // that signs sessions — admin login included — must set a real one.
  if (!accountSecret) throw new Error('AUTH_SECRET is required (set it in the environment, or pass options.authSecret for tests).');
  const sessionSecret = accountSecret;
  // Password hashing: scrypt with a per-user salt. Legacy HMAC hashes are still
  // accepted so pre-existing accounts keep working and get rehashed on next
  // successful sign-in.
  const SCRYPT_COST = { N: 1 << 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
  function scryptHash(password, salt) {
    return scryptSync(String(password), Buffer.from(salt, 'hex'), 64, SCRYPT_COST).toString('hex');
  }
  function newPasswordHash(password) {
    const salt = randomBytes(16).toString('hex');
    return 'scrypt$' + salt + '$' + scryptHash(password, salt);
  }
  function legacyHmacHash(email, password) {
    return createHmac('sha256', sessionSecret).update(email.toLowerCase().trim() + ':' + password).digest('hex');
  }
  function verifyPassword(user, password) {
    const stored = String(user.passwordHash || '');
    if (stored.startsWith('scrypt$')) {
      const [, salt, digest] = stored.split('$');
      if (!salt || !digest) return { ok: false, needsRehash: false };
      const candidate = Buffer.from(scryptHash(password, salt), 'hex');
      const expected = Buffer.from(digest, 'hex');
      if (candidate.length !== expected.length) return { ok: false, needsRehash: false };
      return { ok: timingSafeEqual(candidate, expected), needsRehash: false };
    }
    // Legacy HMAC hash — accept the match and signal a rehash upgrade.
    const candidate = Buffer.from(legacyHmacHash(user.email, password), 'hex');
    const expected = Buffer.from(stored, 'hex');
    if (candidate.length !== expected.length || candidate.length === 0) return { ok: false, needsRehash: false };
    return { ok: timingSafeEqual(candidate, expected), needsRehash: true };
  }
  function signSession(payload) {
    const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
    const sig = createHmac('sha256', sessionSecret).update(body).digest('hex');
    return body + '.' + sig;
  }
  function verifySession(cookie) {
    if (!cookie || typeof cookie !== 'string') return null;
    const [body, sig] = cookie.split('.');
    if (!body || !sig || !/^[a-f0-9]{64}$/.test(sig)) return null;
    const expected = createHmac('sha256', sessionSecret).update(body).digest('hex');
    try { if (!timingSafeEqual(Buffer.from(sig, 'hex'), Buffer.from(expected, 'hex'))) return null; } catch { return null; }
    try {
      const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
      if (!payload || typeof payload.sub !== 'string' || typeof payload.ts !== 'number') return null;
      if (Date.now() - payload.ts > 30 * 24 * 3600 * 1000) return null;
      return payload;
    } catch { return null; }
  }
  function parseCookies(req) {
    const header = req.headers.cookie || '';
    const out = {};
    for (const part of header.split(';')) {
      const idx = part.indexOf('=');
      if (idx === -1) continue;
      const name = part.slice(0, idx).trim();
      try { out[name] = decodeURIComponent(part.slice(idx + 1).trim()); } catch { /* ignore malformed cookie */ }
    }
    return out;
  }
  function setSessionCookie(res, name, value, maxAgeSec) {
    res.append('Set-Cookie', `${name}=${encodeURIComponent(value)}; Max-Age=${maxAgeSec}; HttpOnly; SameSite=Lax; Path=/; Secure`);
  }
  function clearSessionCookie(res, name) {
    res.append('Set-Cookie', `${name}=; Max-Age=0; HttpOnly; SameSite=Lax; Path=/; Secure`);
  }
  function visitorIp(req) {
    const fwd = req.headers['x-forwarded-for'];
    const raw = typeof fwd === 'string' ? fwd.split(',')[0] : Array.isArray(fwd) ? fwd[0] : req.ip || req.socket?.remoteAddress || '';
    return (raw || '').trim() || null;
  }
  function visitorCountry(req) {
    const value = req.headers['x-vercel-ip-country'] || req.headers['cf-ipcountry'] || '';
    return String(value).trim().toUpperCase() || null;
  }
  function adminSessionOk(req) {
    const session = verifySession(parseCookies(req).vlt_admin);
    return !!session && session.sub === adminEmail && adminEmail.length > 0;
  }
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use((req,res,next) => {
    res.set({ 'X-Content-Type-Options':'nosniff', 'Referrer-Policy':'no-referrer',
      'X-Frame-Options':'DENY', 'Cache-Control':req.path.startsWith('/api/') ? 'no-store' : 'no-cache' });
    next();
  });
  // The onion hostname must only ever expose the Cards Directory — not the rest of the
  // storefront (homepage, Discord/Minecraft pages, software catalog, account, admin).
  // isFromOnion is a hoisted function declaration (defined further below), so it's safe
  // to call here even though this middleware is registered first.
  app.use((req, res, next) => {
    if (!isFromOnion(req)) return next();
    // The Cards page pulls shared stylesheets/scripts that live outside /cards/ (store.css,
    // payments.css, software.css, bundler-hashed /assets/*.css) — harmless to serve (static,
    // no page content or data), so any static asset passes regardless of path; only actual
    // page/API routes are restricted to the /cards and /api/cards prefixes.
    const SHARED_ASSETS = new Set(['/store.css', '/payments.css', '/software.css']);
    const isSharedAsset = (req.method === 'GET' || req.method === 'HEAD') && !req.path.includes('..')
      && (SHARED_ASSETS.has(req.path) || /^\/assets\//.test(req.path));
    // A visitor who deposited balance on the clearnet site needs some way to spend it here —
    // without sign-in the onion Cards Directory could never offer a "pay with balance" option.
    // Only sign-in/out and the identity check pass; account management (deposits, profile)
    // stays blocked since OxaPay's webhook can't reach this host anyway.
    const AUTH_PATHS = new Set(['/api/me', '/api/auth/signin', '/api/auth/signout']);
    // /api/orders/:token is a separate top-level route (shared with the main storefront),
    // not under /api/cards, but /cards/order?token=... (allowed above) polls it for status —
    // without this, that fetch gets redirected to /cards, fetch follows it, and the resulting
    // HTML silently parses as "{}" (order.status undefined) instead of throwing, rendering a
    // bogus "Order undefined" for what was actually a successfully paid order. Tokens are
    // opaque random bytes, so allowing lookups by token here doesn't expose anything else.
    if (isSharedAsset || req.path === '/cards' || req.path.startsWith('/cards/') || req.path.startsWith('/api/cards') || req.path === '/api/health' || AUTH_PATHS.has(req.path) || /^\/api\/orders\/[a-f0-9]{64}(\/qr\.svg)?$/.test(req.path)) return next();
    if (req.method === 'GET') return res.redirect('/cards');
    res.status(404).end();
  });
  app.post('/api/webhooks/oxapay', express.raw({type:'application/json',limit:'64kb'}), async (req,res) => {
    if (!apiKey || !Buffer.isBuffer(req.body)) return res.status(400).send('Invalid callback');
    const signature = req.get('hmac') ?? '';
    const expected = createHmac('sha512',apiKey).update(req.body).digest();
    if (!/^[a-f0-9]{128}$/i.test(signature) || !timingSafeEqual(expected,Buffer.from(signature,'hex')))
      return res.status(401).send('Invalid signature');
    try {
      const event = JSON.parse(req.body.toString('utf8'));
      const rawOrderId = String(event.order_id ?? '');
      if (rawOrderId.startsWith('deposit:')) {
        const depositId = rawOrderId.slice(8);
        const deposit = /^[\w-]{6,64}$/.test(depositId) ? await accounts().getDeposit(depositId) : undefined;
        if (!deposit || !event.track_id || (deposit.track_id && String(event.track_id) !== String(deposit.track_id)) ||
            (event.type && event.type.replaceAll('-','_') !== 'white_label'))
          return res.status(400).send('Unknown deposit');
        await reconcileDeposit(deposit, String(event.track_id));
        return res.send('ok');
      }
      const order = await orderById(event.order_id);
      if (!order) {
        const software = /^[\w-]{1,64}$/.test(String(event.order_id ?? '')) ? softwareOrders().get(event.order_id) : undefined;
        if (!software || !event.track_id || (software.track_id && String(event.track_id)!==software.track_id) ||
            (event.type && event.type.replaceAll('-','_')!=='invoice')) return res.status(400).send('Unknown invoice');
        await reconcileSoftware(software, String(event.track_id));
        return res.send('ok');
      }
      if (!event.track_id || (order.track_id && String(event.track_id)!==order.track_id) ||
          (event.type && event.type.replaceAll('-','_')!==order.payment_type)) return res.status(400).send('Unknown invoice');
      const digest = createHmac('sha256', apiKey).update(req.body).digest('hex');
      if (await store.hasEvent(digest)) return res.send('ok');
      const updated = await reconcile(order, String(event.track_id));
      await store.event(digest,order.id,updated.status);
      return res.send('ok');
    } catch { return res.status(503).send('Payment verification pending'); }
  });
  // Tor hidden service host detection. Host header alone is client-controlled and
  // forgeable on deployments without our nginx in front (e.g. Vercel/Netlify), so
  // onion-mode also requires a secret only our trusted reverse proxy injects.
  const onionProxySecret = (options.cardsOnionProxySecret ?? process.env.CARDS_ONION_PROXY_SECRET ?? '').trim();
  function isFromOnion(req) {
    const host = (req.get('host') || '').toLowerCase();
    const hostMatches = isCardsOnionEnabled && host.startsWith(cardsOnionHost.split(':')[0]);
    if (!hostMatches) return false;
    if (!onionProxySecret) return true; // no secret configured: trust host alone (dev/local)
    const given = req.get('x-tor-internal-secret') || '';
    const a = Buffer.from(given), b = Buffer.from(onionProxySecret);
    return a.length === b.length && timingSafeEqual(a, b);
  }
  // Tor configuration endpoint
  app.get('/api/cards/tor-config', (req, res) => {
    res.json({
      enabled: isCardsOnionEnabled,
      onionHost: isCardsOnionEnabled ? cardsOnionHost : null
    });
  });
  // Cards routing: access page for normal website, full SPA for onion
  app.get('/cards/order', (req, res) => {
    res.sendFile(path.join(root, 'public', 'cards', 'app.html'));
  });
  app.get('/cards', (req, res, next) => {
    if (isFromOnion(req)) return next();
    res.sendFile(path.join(root, 'public', 'cards', 'access.html'));
  });
  app.get('/cards/*splat', (req, res, next) => {
    // Only non-document asset types bypass the gate ungated — never .html, which would
    // let a clearnet request for /cards/index.html serve the full SPA via express.static.
    if (/\.(css|m?js|png|jpe?g|gif|svg|webp|ico|woff2?|ttf|eot|map)$/i.test(req.path) || isFromOnion(req)) return next();
    res.sendFile(path.join(root, 'public', 'cards', 'access.html'));
  });
  mountCards(app,{getStore:cards,express,rateLimit,isFromOnion,
    userOf:req=>verifySession(parseCookies(req).vlt_session)?.sub??null,
    isAdmin:adminSessionOk,adminActor:()=>adminEmail});
  // Cards checkout — reuses the same OxaPay pipeline as the main storefront.
  app.post('/api/cards/checkout', rateLimit({windowMs:60000,limit:req=>isFromOnion(req)?64:8,standardHeaders:'draft-8',legacyHeaders:false}), express.json({limit:'4kb'}), async(req,res) => {
    if (!apiKey) return res.status(503).json({error:'Payments are temporarily unavailable. Please try again later.'});
    // A verified onion request already proved itself (host + nginx's trusted secret) — Tor's
    // own encryption stands in for TLS there, so the https-only requirement doesn't apply.
    const onionCheckout = isFromOnion(req);
    if (!sandbox && !onionCheckout && (publicUrl.protocol!=='https:' || /^(localhost|127\.|0\.|10\.|192\.168\.|\[::1\])|\.localhost$|\.local$/i.test(publicUrl.hostname)))
      return res.status(503).json({error:'Live checkout requires a public HTTPS address.'});
    if (req.get('origin') && req.get('origin') !== publicUrl.origin) return res.status(403).json({error:'Invalid checkout origin.'});
    const {slug, email, payCurrency, network:netId, useBalance} = req.body ?? {};
    if (typeof slug!=='string' || typeof email!=='string' || email.length>254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
      return res.status(400).json({error:'Select a card and enter a valid email address.'});
    const card = cards().productBySlug(slug);
    if (!card) return res.status(404).json({error:'Card not found.'});
    const amountCents = card.annual_fee_cents > 0 ? card.annual_fee_cents : 1000;
    // Paying from the site's own account balance needs no OxaPay round-trip at all — it's an
    // internal transfer, settled the instant the debit succeeds, which also makes it the only
    // checkout path that works from the onion address (OxaPay's redirect/webhook can't reach it).
    if (useBalance === true) {
      const session = verifySession(parseCookies(req).vlt_session);
      if (!session || session.sub !== email.toLowerCase().trim())
        return res.status(401).json({error:'Sign in to pay with your balance.'});
      const user = await accounts().getUser(session.sub);
      if (!user || (user.balanceCents||0) < amountCents) return res.status(409).json({error:'Insufficient balance.'});
      const id=randomUUID(), token=randomBytes(32).toString('hex');
      const label=`${card.name} — Annual Fee`;
      try {
        await store.reserve({id,token,product_id:`card:${card.slug}:${id}`,name:label,amount_cents:amountCents,email,status:'creating',created_at:Date.now(),payment_type:'balance',track_id:'balance:'+id,payment_url:null,payment_details:null,expires_at:null,paid_at:null});
      } catch { return res.status(409).json({error:'Unable to reserve order. Please try again.'}); }
      const debited = await withUserLock(session.sub, async () => {
        try {
          const result = await accounts().adjustBalance(session.sub, -amountCents, { minResult: 0 });
          if (!result.ok) return false;
          await accounts().createDeposit({id:randomUUID(),email:session.sub,amountCents,
            note:`Card purchase (balance): ${label}`, method:'cards-balance-debit', status:'credited',
            ip:null,country:null,createdAt:Date.now(),resolvedAt:Date.now(),resolvedBy:'cards-checkout'});
          return true;
        } catch { return 'error'; }
      });
      if (debited !== true) {
        await store.mutate(id,c=>({...c,status:'failed'})).catch(()=>{});
        return debited === 'error'
          ? res.status(503).json({error:'Could not charge balance. Please try again.'})
          : res.status(409).json({error:'Insufficient balance.'});
      }
      const saved = await store.mutate(id,c=>({...c,status:'paid',paid_at:Date.now()}));
      return res.status(201).json(publicOrder(saved));
    }
    let method, selectedNetwork;
    if (payCurrency!==undefined) {
      if (typeof payCurrency!=='string'||typeof netId!=='string') return res.status(400).json({error:'Select a cryptocurrency and network.'});
      if (sandbox) return res.status(409).json({error:'Cryptocurrency payments unavailable in sandbox.'});
      try { const methods=await getPaymentMethods(); method=methods.find(m=>m.symbol===payCurrency); selectedNetwork=method?.networks.find(n=>n.id===netId); }
      catch { return res.status(503).json({error:'Payment methods unavailable. Please try again.'}); }
      if (!method||!selectedNetwork) return res.status(400).json({error:'This cryptocurrency or network is not accepted.'});
    }
    const id=randomUUID(), token=randomBytes(32).toString('hex');
    const label=`${card.name} — Annual Fee`;
    try {
      // product_id includes the order id: cards aren't scarce single-unit inventory like the main
      // storefront, so the one-active-order-per-product_id constraint must not apply across buyers.
      await store.reserve({id,token,product_id:`card:${card.slug}:${id}`,name:label,amount_cents:amountCents,email,status:'creating',created_at:Date.now(),payment_type:method?'white_label':'invoice',track_id:null,payment_url:null,payment_details:null,expires_at:null,paid_at:null});
    } catch(e) { return res.status(409).json({error:'Unable to reserve order. Please try again.'}); }
    try {
      const invoice=await provider(method?'white-label':'invoice',{amount:amountCents/100,currency:'USD',lifetime:60,
        under_paid_coverage:0,fee_paid_by_payer:0,auto_withdrawal:false,
        order_id:id,email,description:`Vltstore Cards — ${label}`,
        callback_url:`${baseUrl}/api/webhooks/oxapay`,
        ...(method?{pay_currency:method.symbol,network:selectedNetwork.id}:{mixed_payment:false,sandbox,return_url:`${baseUrl}/cards/order?token=${token}`})});
      if(!invoice.track_id||!Number.isFinite(Number(invoice.expired_at))||Number(invoice.expired_at)*1000<=Date.now()) throw Error('Invalid payment expiry');
      let paymentUrl=null, details=null;
      if (method) {
        const rn=String(invoice.network);
        if(String(invoice.pay_currency).toUpperCase()!==method.symbol||!selectedNetwork.aliases.some(a=>a.toLowerCase()===rn.toLowerCase())) throw Error('Invalid payment details');
        details=JSON.stringify({currency:method.symbol,network:selectedNetwork.name,networkId:selectedNetwork.id,amount:String(invoice.pay_amount),address:invoice.address,memo:invoice.memo||''});
      } else {
        const u=new URL(invoice.payment_url);
        if(u.protocol!=='https:'||(u.hostname!=='oxapay.com'&&!u.hostname.endsWith('.oxapay.com'))) throw Error('Invalid payment URL');
        paymentUrl=u.href;
      }
      const saved=await store.mutate(id,c=>({...c,track_id:String(invoice.track_id),payment_url:paymentUrl,payment_details:details,expires_at:Number(invoice.expired_at)*1000,status:c.status==='creating'?'pending':c.status}));
      res.status(201).json(publicOrder(saved));
    } catch(e) {
      await store.mutate(id,c=>({...c,status:c.status==='creating'?(e.definitive?'failed':'invoice_unknown'):c.status})).catch(()=>{});
      res.status(502).json({error:'Unable to start checkout. Please contact support before retrying.',orderToken:token});
    }
  });
  app.use('/api', express.json({limit:'8kb'}));
  app.get('/api/health', async(req,res) => {try{if(store.health)await store.health();res.json({ok:true,paymentsConfigured:!!apiKey,orderStore:store.kind,sandbox});}catch{res.status(503).json({ok:false,orderStore:store.kind});}});
  app.get('/api/payment-methods',async(req,res)=>{
    try{res.json({methods:await getPaymentMethods()});}
    catch{res.status(503).json({error:'Payment methods are temporarily unavailable. Please try again.'});}
  });
  app.get('/api/catalog', async(req,res,next) => {
    try {
      const held = new Map((await store.held()).map(o=>[o.product_id,o.status]));
      res.json(catalog().map(p=>({id:p.id,name:p.name,category:p.category,priceCents:p.priceCents,
        image:typeof p.image==='string' && (/^\/assets\/[a-z0-9_./-]+$/i.test(p.image) && !p.image.includes('..') || /^https:\/\//i.test(p.image)) ? p.image : null,
        description:Array.isArray(p.description) ? p.description.filter(line=>typeof line==='string').slice(0,20) : [],
        tag:typeof p.tag==='string' ? p.tag : '',
        modelUrl:typeof p.modelUrl==='string' && /^\/assets\/models\/[a-z0-9_-]+\.glb$/i.test(p.modelUrl) ? p.modelUrl : null,
        active:p.active===true,available:p.active===true&&!held.has(p.id),
        status:held.get(p.id)==='paid'?'sold':held.has(p.id)?'reserved':p.active===true?'available':'unavailable'})));
    } catch(e) { next(e); }
  });
  app.post('/api/checkout', rateLimit({windowMs:60000,limit:8,standardHeaders:'draft-8',legacyHeaders:false}), async (req,res) => {
    if (!apiKey) return res.status(503).json({error:'Payments are temporarily unavailable. Please try again later.'});
    if (!sandbox && (publicUrl.protocol!=='https:' || /^(localhost|127\.|0\.|10\.|192\.168\.|\[::1\])|\.localhost$|\.local$/i.test(publicUrl.hostname) || /^172\.(1[6-9]|2\d|3[01])\./.test(publicUrl.hostname)))
      return res.status(503).json({error:'Live checkout requires a public HTTPS address.'});
    if (req.get('origin') && req.get('origin') !== publicUrl.origin) return res.status(403).json({error:'Invalid checkout origin.'});
    const {productId,email,payCurrency,network} = req.body ?? {};
    if (typeof productId!=='string' || typeof email!=='string' || email.length>254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
      return res.status(400).json({error:'Select a product and enter a valid email address.'});
    let method,selectedNetwork;
    if(payCurrency!==undefined){
      if(typeof payCurrency!=='string'||typeof network!=='string')return res.status(400).json({error:'Select a cryptocurrency and network.'});
      if(sandbox)return res.status(409).json({error:'Cryptocurrency payments are temporarily unavailable. Please try again later.'});
      try{method=(await getPaymentMethods()).find(m=>m.symbol===payCurrency);selectedNetwork=method?.networks.find(n=>n.id===network);}
      catch{return res.status(503).json({error:'Payment methods are temporarily unavailable. Please try again.'});}
      if(!method||!selectedNetwork)return res.status(400).json({error:'This cryptocurrency or network is not accepted.'});
    }
    let product;
    try { product = catalog().find(p=>p.id===productId && p.active===true); }
    catch { return res.status(503).json({error:'Inventory is temporarily unavailable.'}); }
    if (!product || !Number.isSafeInteger(product.priceCents) || product.priceCents<100)
      return res.status(409).json({error:'This listing is currently unavailable for purchase.'});
    // Refresh an expired-looking reservation from the provider before deciding whether it is safe to sell again.
    const held = (await store.held()).find(o=>o.product_id===product.id);
    if (held?.track_id && held.status!=='paid' && held.expires_at && held.expires_at<Date.now()) {
      try { await reconcile(held); } catch { /* Hold safely until provider confirmation. */ }
    }
    if(held&&!['expired','failed'].includes((await store.get(held.id))?.status))return res.status(409).json({error:'This listing is already reserved or sold.'});
    const id = randomUUID(), token = randomBytes(32).toString('hex');
    try {
      await store.reserve({id,token,product_id:product.id,name:product.name,amount_cents:product.priceCents,email,status:'creating',created_at:Date.now(),payment_type:method?'white_label':'invoice',track_id:null,payment_url:null,payment_details:null,expires_at:null,paid_at:null});
    } catch(e) { return res.status(e.status&&e.status!==409?503:409).json({error:e.status&&e.status!==409?'Order storage is temporarily unavailable.':'This listing is already reserved or sold.'}); }
    try {
      const invoice = await provider(method?'white-label':'invoice', { amount:product.priceCents/100,currency:'USD',lifetime:60,
        under_paid_coverage:0,fee_paid_by_payer:0,auto_withdrawal:false,
        order_id:id,email,description:`Vltstore — ${product.name}`,
        callback_url:`${baseUrl}/api/webhooks/oxapay`,
        ...(method?{pay_currency:method.symbol,network:selectedNetwork.id}:{mixed_payment:false,sandbox,return_url:`${baseUrl}/?order=${token}`}) });
      if(!invoice.track_id||!Number.isFinite(Number(invoice.expired_at))||Number(invoice.expired_at)*1000<=Date.now())throw Error('Invalid payment expiry');
      let paymentUrl=null,details=null;
      if(method){
        const returnedNetwork=String(invoice.network);
        if(String(invoice.pay_currency).toUpperCase()!==method.symbol||
          !selectedNetwork.aliases.some(alias=>alias.toLowerCase()===returnedNetwork.toLowerCase())||
          String(invoice.currency).toUpperCase()!=='USD'||Math.abs(Number(invoice.amount)*100-product.priceCents)>.001||
          !Number.isFinite(Number(invoice.amount))||!Number.isFinite(Number(invoice.pay_amount))||Number(invoice.pay_amount)<=0||
          typeof invoice.address!=='string'||!invoice.address||invoice.address.length>512||/[\x00-\x1f]/.test(invoice.address)||
          (invoice.memo!=null&&(typeof invoice.memo!=='string'||invoice.memo.length>256)))throw Error('Invalid payment details');
        details=JSON.stringify({currency:method.symbol,network:selectedNetwork.name,networkId:selectedNetwork.id,
          amount:String(invoice.pay_amount),address:invoice.address,memo:invoice.memo||''});
      }else{
        const url = new URL(invoice.payment_url);
        if(url.protocol!=='https:'||(url.hostname!=='oxapay.com'&&!url.hostname.endsWith('.oxapay.com'))||url.username||url.password)throw Error('Invalid payment invoice');
        paymentUrl=url.href;
      }
      const savedOrder=await store.mutate(id,current=>{if(current.track_id&&current.track_id!==String(invoice.track_id))throw Error('Conflicting invoice identity');return {...current,track_id:String(invoice.track_id),payment_url:paymentUrl,payment_details:details,expires_at:Number(invoice.expired_at)*1000,status:current.status==='creating'?'pending':current.status};});
      res.status(201).json(publicOrder(savedOrder));
    } catch(e) {
      // A timeout may have created an invoice: retain this reservation to prevent two buyers paying for one name.
      await store.mutate(id,current=>({...current,status:current.status==='creating'?(e.definitive?'failed':'invoice_unknown'):current.status})).catch(()=>{});
      res.status(502).json({error:'Unable to start checkout. Please contact support before retrying.',orderToken:token});
    }
  });
  app.get('/api/orders/:token/qr.svg',async(req,res)=>{
    if(!/^[a-f0-9]{64}$/.test(req.params.token))return res.status(404).end();
    const order=await store.byToken(req.params.token);
    if(!order?.payment_details||!['pending','paying'].includes(order.status)||order.expires_at<=Date.now())return res.status(404).end();
    try{res.type('svg').send(await QRCode.toString(JSON.parse(order.payment_details).address,{type:'svg',margin:2,width:240,errorCorrectionLevel:'M'}));}
    catch{res.status(503).end();}
  });
  app.get('/api/orders/:token', rateLimit({windowMs:60000,limit:req=>isFromOnion(req)?900:90,standardHeaders:'draft-8',legacyHeaders:false}), async(req,res) => {
    if (!/^[a-f0-9]{64}$/.test(req.params.token)) return res.status(404).json({error:'Order not found.'});
    let order = await store.byToken(req.params.token);
    if (!order) return res.status(404).json({error:'Order not found.'});
    // Webhooks remain the primary update path; order polling also repairs a missed callback.
    if (apiKey && order.track_id && !['paid','expired','failed','refunded'].includes(order.status)) {
      try { order = await reconcile(order); } catch { /* Preserve last verified state. */ }
    }
    res.json(publicOrder(order));
  });
  app.get('/api/software-catalog', (req,res,next) => {
    try { res.json(softwareCatalog()); } catch(e) { next(e); }
  });
  app.post('/api/software/checkout', rateLimit({windowMs:60000,limit:8,standardHeaders:'draft-8',legacyHeaders:false}), async (req,res) => {
    if (!apiKey) return res.status(503).json({error:'Payments are temporarily unavailable. Please try again later.'});
    if (req.get('origin') && req.get('origin') !== publicUrl.origin) return res.status(403).json({error:'Invalid checkout origin.'});
    const publicHttps = publicUrl.protocol==='https:' &&
      !/^(localhost|127\.|0\.|10\.|192\.168\.|\[::1\])|\.localhost$|\.local$/i.test(publicUrl.hostname) &&
      !/^172\.(1[6-9]|2\d|3[01])\./.test(publicUrl.hostname);
    if (!sandbox && !publicHttps)
      return res.status(503).json({error:'Live payments require a public HTTPS address. Set OXAPAY_SANDBOX=true to test locally.'});
    const {email,items} = req.body ?? {};
    if (typeof email!=='string' || email.length>254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
      return res.status(400).json({error:'Enter a valid email address.'});
    if (!Array.isArray(items) || items.length===0 || items.length>20)
      return res.status(400).json({error:'Your cart is empty or too large.'});
    let catalogData;
    try { catalogData = softwareCatalog(); } catch { return res.status(503).json({error:'The software catalogue is temporarily unavailable.'}); }
    const packages = new Map(catalogData.packages.map(pack=>[pack.id,pack]));
    const lines=[];
    for (const item of items) {
      if (!item || typeof item!=='object') return res.status(400).json({error:'A cart item is invalid.'});
      const category = catalogData.categories.find(entry=>entry.id===item.categoryId);
      const product = category?.products.find(entry=>entry.id===item.productId);
      const pack = packages.get(item.packageId);
      if (!product || !pack) return res.status(409).json({error:'A cart item is no longer available.'});
      const quantity = Math.min(10, Math.max(1, Math.floor(Number(item.quantity)||1)));
      // Prices always come from the server catalogue, never from the request body.
      lines.push({productName:product.name,packageName:pack.name,priceCents:category.packagePrices?.[pack.id] ?? pack.priceCents,quantity});
    }
    const amountCents = lines.reduce((total,line)=>total+line.priceCents*line.quantity,0);
    if (!Number.isSafeInteger(amountCents) || amountCents<100) return res.status(409).json({error:'This order cannot be priced right now.'});
    const id = randomUUID(), token = randomBytes(32).toString('hex');
    const software = softwareOrders();
    try { await software.create({id,token,email,amount_cents:amountCents,items:lines,status:'creating',created_at:Date.now()}); }
    catch(e) { console.error('[software-create]', 'status=', e.status, 'msg=', (e.message??'').slice(0,200)); return res.status(503).json({error:'Order storage is temporarily unavailable.', code:'appwrite_create_failed'}); }
    try {
      const invoice = await provider('invoice', {
        amount: amountCents/100, currency:'USD', lifetime:60, mixed_payment:false,
        order_id:id, email, description:`Vltstore Software — ${lines.length} item(s)`,
        ...(publicHttps?{callback_url:`${baseUrl}/api/webhooks/oxapay`,return_url:`${baseUrl}/software/order?id=${id}&token=${token}`}:{}),
        ...(sandbox?{sandbox:true}:{})
      });
      if (!invoice.track_id || !Number.isFinite(Number(invoice.expired_at)) || Number(invoice.expired_at)*1000<=Date.now())
        throw Error('Invalid payment expiry');
      const url = new URL(invoice.payment_url);
      if (url.protocol!=='https:' || (url.hostname!=='oxapay.com' && !url.hostname.endsWith('.oxapay.com')) || url.username || url.password)
        throw Error('Invalid payment invoice');
      await software.setInvoice(id,{trackId:String(invoice.track_id),paymentUrl:url.href,expiresAt:Number(invoice.expired_at)*1000});
      res.status(201).json({id,amountCents,currency:'USD',status:'payment_pending',providerStatus:'pending',expiresAt:Number(invoice.expired_at)*1000,paidAt:null,paymentUrl:url.href,token});
    } catch(e) {
      try { await software.setStatus(id,e.definitive?'failed':'invoice_unknown'); } catch { /* ignore */ }
      const code = e.providerStatus===401?'provider_unauthorized'
        :e.providerStatus===400?'provider_bad_request'
        :e.httpStatus>=500?'provider_unavailable'
        :e.name==='TimeoutError'||e.name==='AbortError'?'provider_timeout'
        :e.message==='Invalid payment expiry'||e.message==='Invalid payment invoice'?'provider_invalid_response'
        :e.status===404?'appwrite_row_missing'
        :e.status>=400&&e.status<500?'appwrite_write_failed'
        :'provider_rejected';
      console.error('[software-checkout]', code, 'http=', e.httpStatus, 'providerStatus=', e.providerStatus, 'appwriteStatus=', e.status, 'name=', e.name, 'msg=', (e.providerMessage ?? e.message ?? '').slice(0,300));
      res.status(502).json({error:'Unable to start payment. Please contact support before retrying.', code});
    }
  });
  app.get('/api/software/orders/:token', rateLimit({windowMs:60000,limit:120,standardHeaders:'draft-8',legacyHeaders:false}), async(req,res) => {
    if (!/^[a-f0-9]{64}$/.test(req.params.token)) return res.status(404).json({error:'Order not found.'});
    let order = softwareOrders().byToken(req.params.token);
    if (!order) return res.status(404).json({error:'Order not found.'});
    // Webhooks are primary; polling repairs a missed callback (for example on localhost).
    if (apiKey && order.track_id && !['paid','expired','failed','refunded'].includes(order.status)) {
      try { order = await reconcileSoftware(order); } catch { /* Keep the last verified state. */ }
    }
    res.json(publicSoftwareOrder(order));
  });
  const authLimiter = rateLimit({ windowMs: 60000, limit: 20, standardHeaders: 'draft-8', legacyHeaders: false });
  app.post('/api/auth/signin', authLimiter, async (req, res) => {
    const { email, password } = req.body ?? {};
    if (typeof email !== 'string' || typeof password !== 'string' ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254 ||
        password.length < 1 || password.length > 256)
      return res.status(400).json({ error: 'Enter an email and password.' });
    const normalized = email.toLowerCase().trim();
    try {
      let user = await accounts().getUser(normalized);
      if (!user) {
        user = { email: normalized, passwordHash: newPasswordHash(password), balanceCents: 0, joinedAt: Date.now(),
          ip: visitorIp(req), country: visitorCountry(req), lastSeenAt: Date.now() };
        await accounts().upsertUser(user);
      } else {
        const { ok, needsRehash } = verifyPassword(user, password);
        if (!ok) return res.status(401).json({ error: 'Invalid email or password.' });
        if (needsRehash) user.passwordHash = newPasswordHash(password);
        user.lastSeenAt = Date.now();
        user.ip = visitorIp(req) ?? user.ip ?? null;
        user.country = visitorCountry(req) ?? user.country ?? null;
        await accounts().upsertUser(user);
      }
      setSessionCookie(res, 'vlt_session', signSession({ sub: normalized, ts: Date.now() }), 30 * 24 * 3600);
      res.json({ email: user.email, balanceCents: user.balanceCents });
    } catch (e) {
      console.error('[signin]', e.status, (e.message ?? '').slice(0, 200));
      res.status(503).json({ error: 'Account service is temporarily unavailable.' });
    }
  });
  app.post('/api/auth/signout', (req, res) => { clearSessionCookie(res, 'vlt_session'); res.json({ ok: true }); });
  app.get('/api/me', async (req, res) => {
    const session = verifySession(parseCookies(req).vlt_session);
    if (!session) return res.status(401).json({ error: 'Not signed in.' });
    try {
      const user = await accounts().getUser(session.sub);
      if (!user) return res.status(401).json({ error: 'Not signed in.' });
      res.json({ email: user.email, balanceCents: user.balanceCents, joinedAt: user.joinedAt,
        ip: user.ip, country: user.country, lastSeenAt: user.lastSeenAt });
    } catch (e) {
      console.error('[me]', e.status, (e.message ?? '').slice(0, 200));
      res.status(503).json({ error: 'Account service is temporarily unavailable.' });
    }
  });
  app.get('/api/me/deposits', async (req, res) => {
    const session = verifySession(parseCookies(req).vlt_session);
    if (!session) return res.status(401).json({ error: 'Not signed in.' });
    try {
      const all = await accounts().listDeposits();
      const mine = all.filter(d => d.email === session.sub)
        .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
        .map(d => ({ id: d.id, amountCents: d.amountCents, status: d.status,
          method: d.method, networkName: d.networkName, note: d.note,
          createdAt: d.createdAt, resolvedAt: d.resolvedAt }));
      res.json({ deposits: mine });
    } catch (e) {
      console.error('[me-deposits]', e.status, (e.message ?? '').slice(0, 200));
      res.status(503).json({ error: 'Deposit history unavailable.' });
    }
  });
  // shortcut: in-process mutex only, serializing credit/reject per deposit id to
  // stop webhook, poll, and admin clicks on the same instance from double-
  // crediting. Upgrade to an Appwrite transaction once we fan out across
  // multiple serverless instances concurrently reconciling the same deposit.
  const depositLocks = new Map();
  async function withDepositLock(depositId, work) {
    const previous = depositLocks.get(depositId) ?? Promise.resolve();
    const next = previous.catch(() => {}).then(work);
    depositLocks.set(depositId, next);
    try { return await next; }
    finally { if (depositLocks.get(depositId) === next) depositLocks.delete(depositId); }
  }
  // shortcut: same in-process-only caveat as withDepositLock, but keyed per user so every
  // balance mutation for that user (card-balance debit, deposit credit, admin adjust) is
  // serialized against the others, closing the read-check-write race between them.
  const userLocks = new Map();
  async function withUserLock(email, work) {
    const key = email.toLowerCase().trim();
    const previous = userLocks.get(key) ?? Promise.resolve();
    const next = previous.catch(() => {}).then(work);
    userLocks.set(key, next);
    try { return await next; }
    finally { if (userLocks.get(key) === next) userLocks.delete(key); }
  }
  async function reconcileDeposit(deposit, trackId = deposit.track_id) {
    const info = await provider(encodeURIComponent(trackId));
    if (String(info.track_id) !== String(trackId) || info.order_id !== 'deposit:' + deposit.id ||
        String(info.currency).toUpperCase() !== 'USD' ||
        !Number.isFinite(Number(info.amount)) || Math.abs(Number(info.amount) * 100 - deposit.amountCents) > 0.001 ||
        (info.type && info.type.replaceAll('-','_') !== 'white_label'))
      throw new Error('Payment facts do not match deposit');
    const next = ({ paid:'credited', manual_accept:'credited', paying:'paying', underpaid:'underpaid',
      expired:'expired', failed:'failed', refunded:'refunded', new:'pending', waiting:'pending' })[String(info.status).toLowerCase()];
    if (!next) throw new Error('Unrecognized payment state');
    return withDepositLock(deposit.id, async () => {
      const latest = await accounts().getDeposit(deposit.id);
      if (!latest) throw new Error('Deposit not found');
      if (latest.status === 'credited' || latest.status === 'rejected') return latest;
      if (next === 'credited') {
        await withUserLock(latest.email, async () => {
          const result = await accounts().adjustBalance(latest.email, latest.amountCents || 0);
          if (!result.ok) throw new Error('User no longer exists');
        });
      }
      latest.status = next;
      if (next === 'credited') { latest.resolvedAt = Date.now(); latest.resolvedBy = 'oxapay'; }
      await accounts().setDeposit(deposit.id, latest);
      return latest;
    });
  }
  app.post('/api/deposits', rateLimit({ windowMs: 60000, limit: 10, standardHeaders: 'draft-8', legacyHeaders: false }), async (req, res) => {
    const session = verifySession(parseCookies(req).vlt_session);
    if (!session) return res.status(401).json({ error: 'Sign in first.' });
    if (!apiKey) return res.status(503).json({ error: 'Deposits are temporarily unavailable.' });
    const { amountCents, payCurrency, network } = req.body ?? {};
    const amount = Math.floor(Number(amountCents));
    if (!Number.isSafeInteger(amount) || amount < 100 || amount > 10_000_000)
      return res.status(400).json({ error: 'Enter an amount between $1 and $100,000.' });
    if (typeof payCurrency !== 'string' || typeof network !== 'string')
      return res.status(400).json({ error: 'Choose a cryptocurrency and network.' });
    let method, selectedNetwork;
    try {
      const methods = await getPaymentMethods();
      method = methods.find(m => m.symbol === payCurrency);
      selectedNetwork = method?.networks.find(n => n.id === network);
    } catch { return res.status(503).json({ error: 'Payment methods are temporarily unavailable.' }); }
    if (!method || !selectedNetwork) return res.status(400).json({ error: 'This cryptocurrency or network is not accepted.' });
    const id = randomUUID();
    const deposit = { id, email: session.sub, amountCents: amount, status: 'creating',
      method: method.symbol, networkName: selectedNetwork.name, networkId: selectedNetwork.id,
      note: '', ip: visitorIp(req), country: visitorCountry(req),
      createdAt: Date.now(), resolvedAt: null, resolvedBy: null,
      track_id: null, payment_details: null, expires_at: null };
    try { await accounts().createDeposit(deposit); }
    catch (e) { console.error('[deposit-create]', e.status, (e.message ?? '').slice(0, 200)); return res.status(503).json({ error: 'Deposit storage is temporarily unavailable.', code: 'account_store_failed' }); }
    try {
      const invoice = await provider('white-label', { amount: amount / 100, currency: 'USD',
        lifetime: 60, under_paid_coverage: 0, fee_paid_by_payer: 0, auto_withdrawal: false,
        order_id: 'deposit:' + id, email: session.sub, description: 'Vltstore balance deposit',
        callback_url: `${baseUrl}/api/webhooks/oxapay`,
        pay_currency: method.symbol, network: selectedNetwork.id });
      if (!invoice.track_id || !Number.isFinite(Number(invoice.expired_at)) || Number(invoice.expired_at) * 1000 <= Date.now())
        throw Error('Invalid payment expiry');
      const returnedNetwork = String(invoice.network);
      if (String(invoice.pay_currency).toUpperCase() !== method.symbol ||
          !selectedNetwork.aliases.some(a => a.toLowerCase() === returnedNetwork.toLowerCase()) ||
          String(invoice.currency).toUpperCase() !== 'USD' ||
          Math.abs(Number(invoice.amount) * 100 - amount) > 0.001 ||
          !Number.isFinite(Number(invoice.pay_amount)) || Number(invoice.pay_amount) <= 0 ||
          typeof invoice.address !== 'string' || !invoice.address || invoice.address.length > 512 ||
          /[\x00-\x1f]/.test(invoice.address) ||
          (invoice.memo != null && (typeof invoice.memo !== 'string' || invoice.memo.length > 256)))
        throw Error('Invalid payment details');
      const details = { currency: method.symbol, network: selectedNetwork.name, networkId: selectedNetwork.id,
        amount: String(invoice.pay_amount), address: invoice.address, memo: invoice.memo || '' };
      deposit.status = 'pending';
      deposit.track_id = String(invoice.track_id);
      deposit.payment_details = details;
      deposit.expires_at = Number(invoice.expired_at) * 1000;
      await accounts().setDeposit(id, deposit);
      res.status(201).json({ id, amountCents: amount, status: 'pending', payment: details, expiresAt: deposit.expires_at });
    } catch (e) {
      try { await accounts().setDeposit(id, { ...deposit, status: e.definitive ? 'failed' : 'invoice_unknown' }); } catch { /* ignore */ }
      const code = e.providerStatus===401?'provider_unauthorized':e.providerStatus===400?'provider_bad_request'
        :e.httpStatus>=500?'provider_unavailable':e.message==='Invalid payment expiry'||e.message==='Invalid payment details'?'provider_invalid_response':'provider_rejected';
      console.error('[deposit-invoice]', code, 'providerStatus=', e.providerStatus, 'msg=', (e.providerMessage ?? e.message ?? '').slice(0,300));
      res.status(502).json({ error: 'Unable to start deposit payment. Please try again.', code });
    }
  });
  app.get('/api/deposits/:id', rateLimit({ windowMs: 60000, limit: 120, standardHeaders: 'draft-8', legacyHeaders: false }), async (req, res) => {
    const session = verifySession(parseCookies(req).vlt_session);
    if (!session) return res.status(401).json({ error: 'Sign in first.' });
    if (!/^[\w-]{6,64}$/.test(req.params.id)) return res.status(404).json({ error: 'Deposit not found.' });
    try {
      let deposit = await accounts().getDeposit(req.params.id);
      if (!deposit || deposit.email !== session.sub) return res.status(404).json({ error: 'Deposit not found.' });
      if (apiKey && deposit.track_id && !['credited','rejected','expired','failed','refunded'].includes(deposit.status)) {
        try { deposit = await reconcileDeposit(deposit); } catch { /* keep last verified */ }
      }
      res.json({ id: deposit.id, amountCents: deposit.amountCents, status: deposit.status,
        payment: ['pending','paying','underpaid'].includes(deposit.status) ? deposit.payment_details : null,
        expiresAt: deposit.expires_at ?? null });
    } catch (e) { console.error('[deposit-get]', e.status, (e.message ?? '').slice(0,200)); res.status(503).json({ error: 'Deposit lookup failed.' }); }
  });
  app.post('/api/admin/login', authLimiter, (req, res) => {
    const { email, password } = req.body ?? {};
    if (!adminEmail || !adminPassword) return res.status(503).json({ error: 'Admin is not configured.' });
    if (typeof email !== 'string' || typeof password !== 'string')
      return res.status(400).json({ error: 'Enter admin credentials.' });
    const normalized = email.toLowerCase().trim();
    const supplied = Buffer.from(password);
    const expected = Buffer.from(adminPassword);
    const emailOk = normalized === adminEmail;
    const passOk = expected.length === supplied.length && timingSafeEqual(expected, supplied);
    if (!emailOk || !passOk) return res.status(401).json({ error: 'Invalid admin credentials.' });
    setSessionCookie(res, 'vlt_admin', signSession({ sub: adminEmail, ts: Date.now() }), 12 * 3600);
    res.json({ ok: true });
  });
  app.post('/api/admin/logout', (req, res) => { clearSessionCookie(res, 'vlt_admin'); res.json({ ok: true }); });
  app.get('/api/admin/me', (req, res) => {
    if (!adminSessionOk(req)) return res.status(401).json({ error: 'Admin sign-in required.' });
    res.json({ email: adminEmail });
  });
  app.use('/api/admin', (req, res, next) => {
    if (req.path === '/login' || req.path === '/logout' || req.path === '/me') return next();
    if (!adminSessionOk(req)) return res.status(401).json({ error: 'Admin sign-in required.' });
    next();
  });
  app.get('/api/admin/stats', async (req, res) => {
    try {
      const [users, deposits] = await Promise.all([accounts().listUsers(), accounts().listDeposits()]);
      const now = Date.now();
      const dayAgo = now - 86400 * 1000;
      const credited = deposits.filter(d => d.status === 'credited');
      const pending = deposits.filter(d => d.status === 'pending');
      const rejected = deposits.filter(d => d.status === 'rejected');
      res.json({
        users: users.length,
        newUsersLast24h: users.filter(u => (u.joinedAt || 0) >= dayAgo).length,
        totalBalanceCents: users.reduce((sum, u) => sum + (u.balanceCents || 0), 0),
        deposits: deposits.length,
        pendingDeposits: pending.length,
        creditedDeposits: credited.length,
        rejectedDeposits: rejected.length,
        totalCreditedCents: credited.reduce((sum, d) => sum + (d.amountCents || 0), 0),
        totalPendingCents: pending.reduce((sum, d) => sum + (d.amountCents || 0), 0)
      });
    } catch (e) { console.error('[admin stats]', e.status, (e.message ?? '').slice(0, 200)); res.status(503).json({ error: 'Stats unavailable.' }); }
  });
  app.get('/api/admin/users', async (req, res) => {
    try {
      const users = await accounts().listUsers();
      res.json({ users: users.map(u => ({ email: u.email, balanceCents: u.balanceCents, joinedAt: u.joinedAt,
        ip: u.ip, country: u.country, lastSeenAt: u.lastSeenAt })).sort((a, b) => (b.joinedAt || 0) - (a.joinedAt || 0)) });
    } catch (e) { console.error('[admin users]', e.status, (e.message ?? '').slice(0, 200)); res.status(503).json({ error: 'Users unavailable.' }); }
  });
  app.get('/api/admin/deposits', async (req, res) => {
    try {
      const deposits = await accounts().listDeposits();
      res.json({ deposits: deposits.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)) });
    } catch (e) { console.error('[admin deposits]', e.status, (e.message ?? '').slice(0, 200)); res.status(503).json({ error: 'Deposits unavailable.' }); }
  });
  const RESOLVABLE = ['pending','paying','underpaid','creating','invoice_unknown','expired','failed'];
  app.post('/api/admin/deposits/:id/confirm', async (req, res) => {
    try {
      const result = await withDepositLock(req.params.id, async () => {
        const deposit = await accounts().getDeposit(req.params.id);
        if (!deposit) return { status: 404, error: 'Deposit not found.' };
        if (!RESOLVABLE.includes(deposit.status)) return { status: 409, error: 'Deposit already resolved.' };
        const credited = await withUserLock(deposit.email, () => accounts().adjustBalance(deposit.email, deposit.amountCents || 0));
        if (!credited.ok) return { status: 409, error: 'User no longer exists.' };
        deposit.status = 'credited';
        deposit.resolvedAt = Date.now();
        deposit.resolvedBy = adminEmail;
        await accounts().setDeposit(deposit.id, deposit);
        return { status: 200, deposit };
      });
      if (result.error) return res.status(result.status).json({ error: result.error });
      res.json({ ok: true, deposit: result.deposit });
    } catch (e) { console.error('[admin confirm]', e.status, (e.message ?? '').slice(0, 200)); res.status(503).json({ error: 'Could not confirm.' }); }
  });
  app.post('/api/admin/deposits/:id/reject', async (req, res) => {
    try {
      const result = await withDepositLock(req.params.id, async () => {
        const deposit = await accounts().getDeposit(req.params.id);
        if (!deposit) return { status: 404, error: 'Deposit not found.' };
        if (!RESOLVABLE.includes(deposit.status)) return { status: 409, error: 'Deposit already resolved.' };
        deposit.status = 'rejected';
        deposit.resolvedAt = Date.now();
        deposit.resolvedBy = adminEmail;
        await accounts().setDeposit(deposit.id, deposit);
        return { status: 200, deposit };
      });
      if (result.error) return res.status(result.status).json({ error: result.error });
      res.json({ ok: true, deposit: result.deposit });
    } catch (e) { console.error('[admin reject]', e.status, (e.message ?? '').slice(0, 200)); res.status(503).json({ error: 'Could not reject.' }); }
  });
  app.post('/api/admin/credit', async (req, res) => {
    const { email, amountCents, note } = req.body ?? {};
    if (typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
      return res.status(400).json({ error: 'Enter a valid user email.' });
    const amount = Math.floor(Number(amountCents));
    if (!Number.isSafeInteger(amount) || amount === 0 || amount < -10_000_000 || amount > 10_000_000)
      return res.status(400).json({ error: 'Enter an amount.' });
    try {
      const normalized = email.toLowerCase().trim();
      // minResult: -Infinity — an admin debit is allowed to floor at 0 same as before,
      // adjustBalance's own minResult can't express "clamp", so clamp after reading via a
      // plain negative-amount adjust is wrong too; instead let a negative debit that would
      // go below zero just floor at 0 by capping the delta to -(current balance) first.
      const current = await accounts().getUser(normalized);
      if (!current) return res.status(404).json({ error: 'User not found.' });
      const delta = amount < 0 ? Math.max(amount, -(current.balanceCents || 0)) : amount;
      const result = await withUserLock(normalized, () => accounts().adjustBalance(normalized, delta, { minResult: 0 }));
      if (!result.ok) return res.status(404).json({ error: 'User not found.' });
      const newBalance = result.user.balanceCents;
      const id = randomUUID();
      await accounts().createDeposit({ id, email: normalized, amountCents: Math.abs(amount),
        note: typeof note === 'string' ? note.slice(0, 500) : '',
        method: 'admin-' + (amount >= 0 ? 'credit' : 'debit'),
        status: 'credited', ip: null, country: null,
        createdAt: Date.now(), resolvedAt: Date.now(), resolvedBy: adminEmail });
      res.json({ ok: true, balanceCents: newBalance });
    } catch (e) { console.error('[admin credit]', e.status, (e.message ?? '').slice(0, 200)); res.status(503).json({ error: 'Could not credit.' }); }
  });
  app.get('/api/diagnostics', async (req,res) => {
    const token = (process.env.DIAGNOSTICS_TOKEN ?? '').trim();
    if (!token || req.get('x-diagnostics-token') !== token) return res.status(404).json({error:'Not found.'});
    const shape = v => v ? { present: true, length: v.length } : { present: false };
    const env = {
      ORDER_STORE: process.env.ORDER_STORE ?? null,
      OXAPAY_SANDBOX: process.env.OXAPAY_SANDBOX ?? null,
      PUBLIC_BASE_URL: process.env.PUBLIC_BASE_URL ?? null,
      OXAPAY_MERCHANT_API_KEY: shape((process.env.OXAPAY_MERCHANT_API_KEY ?? '').trim()),
      APPWRITE_ENDPOINT: process.env.APPWRITE_ENDPOINT ?? null,
      APPWRITE_PROJECT_ID: shape((process.env.APPWRITE_PROJECT_ID ?? '').trim()),
      APPWRITE_API_KEY: shape((process.env.APPWRITE_API_KEY ?? '').trim()),
      APPWRITE_DATABASE_ID: shape((process.env.APPWRITE_DATABASE_ID ?? '').trim()),
      APPWRITE_ORDERS_COLLECTION_ID: shape((process.env.APPWRITE_ORDERS_COLLECTION_ID ?? '').trim())
    };
    let appwrite = {ok:false};
    try { await store.health?.(); appwrite = {ok:true}; }
    catch(e) { appwrite = {ok:false, status: e.status ?? null, message: (e.message??'').slice(0,200)}; }
    let oxapay = {ok:false};
    if (apiKey) {
      try {
        const r = await fetcher('https://api.oxapay.com/v1/payment/invoice', {
          method:'POST', headers:{'Content-Type':'application/json', merchant_api_key:apiKey},
          body: JSON.stringify({amount:1, currency:'USD', lifetime:60, mixed_payment:false, order_id:'diag-'+randomUUID(), email:'diag@example.com', description:'diagnostics probe'}),
          signal: AbortSignal.timeout(10000)
        });
        const body = await r.json().catch(()=>({}));
        oxapay = {ok: r.ok && body?.status===200, httpStatus:r.status, providerStatus: body?.status ?? null, message: typeof body?.message==='string'?body.message.slice(0,200):null};
      } catch(e) { oxapay = {ok:false, message:(e.message??'').slice(0,200), name:e.name}; }
    }
    let softwareWrite = {ok:false, skipped:true};
    if (req.query.probe === 'software-write') {
      softwareWrite = {ok:false, skipped:false};
      const probeId = randomUUID();
      try {
        const sw = softwareOrders();
        await sw.create({id:probeId, token:randomBytes(32).toString('hex'), email:'probe@example.com', amount_cents:100, items:[{productName:'probe', packageName:'probe', priceCents:100, quantity:1}], status:'creating', created_at:Date.now()});
        softwareWrite = {ok:true};
      } catch(e) {
        softwareWrite = {ok:false, skipped:false, status:e.status ?? null, name:e.name, message:(e.message??'').slice(0,300)};
      }
    }
    res.json({env, appwrite, oxapay, softwareWrite, sandbox, publicBaseUrl: baseUrl});
  });
  app.use('/api', (req,res)=>res.status(404).json({error:'Endpoint not found.'}));
  // Software Catalog is an isolated extension: existing catalogue routes are untouched.
  app.get('/admin', (req,res)=>res.sendFile(path.join(root,'public','admin','index.html')));
  app.get('/account', (req,res)=>res.sendFile(path.join(root,'public','account','index.html')));
  app.get('/account/signin', (req,res)=>res.sendFile(path.join(root,'public','account','signin.html')));
  app.get('/software', (req,res)=>res.sendFile(path.join(root,'public','software','index.html')));
  app.get('/software/order', (req,res)=>res.sendFile(path.join(root,'public','software','order.html')));
  app.get(['/cards','/cards/*splat'], (req,res,next)=>/\.[a-z0-9]+$/i.test(req.path)?next():res.sendFile(path.join(root,'public','cards','app.html')));
  app.get('/cart', (req,res)=>res.sendFile(path.join(root,'public','cart','index.html')));
  app.get('/software/:category', (req,res,next) => {
    try {
      const category = softwareCatalog().categories.find(entry => entry.id === req.params.category);
      if (!category) return res.status(404).send('Software category not found');
      return res.sendFile(path.join(root,'public','software',`${category.id}.html`));
    } catch(e) { return next(e); }
  });
  app.get('/software/:category/:product', (req,res,next) => {
    try {
      const category = softwareCatalog().categories.find(entry => entry.id === req.params.category);
      const product = category?.products.find(entry => entry.id === req.params.product);
      if (!product) return res.status(404).send('Software package not found');
      return res.sendFile(path.join(root,'public','software',category.id,`${product.id}.html`));
    } catch(e) { return next(e); }
  });
  app.get(['/discord','/minecraft','/hytale','/twitter','/instagram','/tiktok'], (req,res)=>
    res.sendFile(path.join(root,'public','pages',req.path.slice(1)+'.html')));
  app.use(express.static(path.join(root,'public')));
  app.get('/checkout/:id', (req,res)=>res.sendFile(path.join(root,'public','index.html')));
  app.use((error,req,res,next)=>res.status(error.status===400?400:500).json({error:error.status===400?'Invalid request.':'Something went wrong.'}));
  app.locals.db=store.db;
  app.locals.store=store;
  app.locals.reconcile=reconcile;
  return app;
}
if (import.meta.url && process.argv[1] && path.resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT ?? 3000);
  createApp().listen(port,process.env.HOST ?? '127.0.0.1',()=>console.log(`Vltstore: http://localhost:${port}`));
}
