// Express routes for the Cards Directory. Mounted by createApp before the global 8 KB JSON parser
// because admin product bodies carry JSON sections and need their own limit.
export function mountCards(app, { getStore, express, rateLimit, userOf, isAdmin, adminActor, isFromOnion = () => false }) {
  const json = express.json({ limit: '64kb' });
  // Every visitor to a Tor hidden service arrives through Tor's own local process, so they
  // all share one apparent source IP — an IP-keyed limit that's reasonable per real-world
  // visitor on the clearnet becomes a limit shared by every concurrent onion visitor
  // combined. Scale it up well above what one legitimate user needs there, since it can no
  // longer tell users apart; clearnet traffic keeps the original, meaningful limit.
  const limiter = (limit, onionLimit = limit * 20) => rateLimit({ windowMs: 60000, limit: req => isFromOnion(req) ? onionLimit : limit, standardHeaders: 'draft-8', legacyHeaders: false });
  const readLimit = limiter(240), writeLimit = limiter(60);
  const wrap = fn => async (req, res) => {
    try { await fn(req, res); } catch (e) {
      if (e.status && e.status < 500) return res.status(e.status).json({ error: e.message });
      console.error('[cards]', e.message?.slice(0, 200));
      res.status(500).json({ error: 'Something went wrong.' });
    }
  };
  const found = (res, v) => (v ? res.json(v) : res.status(404).json({ error: 'Not found.' }));
  const cacheable = (req, res, next) => { res.set('Cache-Control', 'public, max-age=30'); next(); };
  const needUser = (req, res, next) => { req.cardsUser = userOf(req); return req.cardsUser ? next() : res.status(401).json({ error: 'Sign in required.' }); };
  const needAdmin = (req, res, next) => (isAdmin(req) ? next() : res.status(401).json({ error: 'Admin sign-in required.' }));
  const LISTS = ['collection', 'wishlist'];
  const S = () => getStore();

  // ---- public catalogue ----
  const pub = '/api/cards';
  app.get(`${pub}/meta`, readLimit, cacheable, wrap((req, res) => res.json(S().meta())));
  app.get(`${pub}/families`, readLimit, cacheable, wrap((req, res) => res.json(S().families())));
  app.get(`${pub}/families/:slug`, readLimit, cacheable, wrap((req, res) => found(res, S().family(req.params.slug))));
  app.get(`${pub}/networks`, readLimit, cacheable, wrap((req, res) => res.json(S().networks())));
  app.get(`${pub}/networks/:slug`, readLimit, cacheable, wrap((req, res) => found(res, S().network(req.params.slug))));
  app.get(`${pub}/networks/:slug/tiers/:tier`, readLimit, cacheable, wrap((req, res) => found(res, S().tier(req.params.slug, req.params.tier))));
  app.get(`${pub}/tiers`, readLimit, cacheable, wrap((req, res) => res.json(S().tiers())));
  app.get(`${pub}/issuers`, readLimit, cacheable, wrap((req, res) => res.json(S().issuers(req.query))));
  app.get(`${pub}/issuers/:slug`, readLimit, cacheable, wrap((req, res) => found(res, S().issuer(req.params.slug))));
  app.get(`${pub}/products`, readLimit, cacheable, wrap((req, res) => res.json(S().listProducts(req.query))));
  app.get(`${pub}/products-by-slugs`, readLimit, wrap((req, res) => res.json(S().productsBySlugs(req.query.slugs))));
  app.get(`${pub}/products/:slug`, readLimit, wrap((req, res) => {
    const p = S().productBySlug(req.params.slug);
    if (p && userOf(req)) S().touchViewed(userOf(req), p.slug);
    found(res, p);
  }));
  app.get(`${pub}/media/:id/file`, readLimit, wrap((req, res) => {
    const m = S().mediaFile(Number(req.params.id));
    if (!m) return res.status(404).end();
    res.set({ 'Content-Type': m.mime, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'public, max-age=3600', 'Content-Security-Policy': "default-src 'none'" });
    res.send(Buffer.from(m.data));
  }));

  // ---- signed-in user data; guests keep the same lists in browser storage ----
  app.get(`${pub}/me/state`, readLimit, needUser, wrap((req, res) => { res.set('Cache-Control', 'no-store'); res.json(S().userState(req.cardsUser)); }));
  app.post(`${pub}/me/items`, writeLimit, json, needUser, wrap((req, res) => {
    const { list, slug, action } = req.body ?? {};
    if (!LISTS.includes(list) || typeof slug !== 'string' || slug.length > 140) return res.status(400).json({ error: 'Invalid request.' });
    const u = req.cardsUser;
    if (action === 'add') return res.json({ added: S().addItem(u, list, slug) });
    if (action === 'remove') return res.json({ removed: S().removeItem(u, list, slug) });
    if (action === 'move' && list === 'wishlist') { S().moveToCollection(u, slug); return res.json({ moved: true }); }
    res.status(400).json({ error: 'Invalid request.' });
  }));
  app.post(`${pub}/me/clear`, writeLimit, json, needUser, wrap((req, res) => {
    if (!LISTS.includes(req.body?.list)) return res.status(400).json({ error: 'Invalid request.' });
    res.json({ cleared: S().clearList(req.cardsUser, req.body.list) });
  }));
  app.post(`${pub}/me/merge`, writeLimit, json, needUser, wrap((req, res) => { S().mergeGuest(req.cardsUser, req.body ?? {}); res.json({ ok: true }); }));
  app.post(`${pub}/me/comparisons`, writeLimit, json, needUser, wrap((req, res) =>
    res.json({ id: S().saveComparison(req.cardsUser, req.body?.name, req.body?.slugs) })));
  app.delete(`${pub}/me/comparisons/:id`, writeLimit, needUser, wrap((req, res) =>
    res.json({ removed: S().deleteComparison(req.cardsUser, Number(req.params.id)) })));

  // ---- admin (same vlt_admin session as the rest of the admin) ----
  const adm = '/api/admin/cards';
  app.get(`${adm}/schema`, needAdmin, wrap((req, res) => res.json(S().schema())));
  app.get(`${adm}/audit`, needAdmin, wrap((req, res) => res.json(S().auditLogs())));
  app.get(`${adm}/network-tiers`, needAdmin, wrap((req, res) => res.json(S().networkTierLinks())));
  // Admin writes may be wrapped to also persist a backup snapshot (cards-backup.mjs on
  // serverless), in which case the store method returns a promise; awaiting a plain
  // synchronous return value is also safe, so this works identically either way.
  app.post(`${adm}/network-tiers`, writeLimit, needAdmin, json, wrap(async (req, res) => { await S().linkTier(req.body ?? {}, adminActor(req)); res.json({ ok: true }); }));
  app.delete(`${adm}/network-tiers`, writeLimit, needAdmin, json, wrap(async (req, res) => { await S().linkTier(req.body ?? {}, adminActor(req), true); res.json({ ok: true }); }));
  app.post(`${adm}/media/upload`, writeLimit, needAdmin,
    express.raw({ type: ['image/png', 'image/jpeg', 'image/webp'], limit: '512kb' }),
    wrap(async (req, res) => res.json(await S().addMedia(req.query, req.headers['content-type']?.split(';')[0], req.body, adminActor(req)))));
  app.get(`${adm}/:entity`, needAdmin, wrap((req, res) => res.json(S().adminList(req.params.entity, req.query))));
  app.post(`${adm}/:entity`, writeLimit, needAdmin, json, wrap(async (req, res) => res.status(201).json(await S().adminSave(req.params.entity, null, req.body, adminActor(req)))));
  app.put(`${adm}/:entity/:id`, writeLimit, needAdmin, json, wrap(async (req, res) => res.json(await S().adminSave(req.params.entity, Number(req.params.id), req.body, adminActor(req)))));
  app.post(`${adm}/:entity/:id/:action`, writeLimit, needAdmin, wrap(async (req, res) => res.json(await S().adminState(req.params.entity, Number(req.params.id), req.params.action, adminActor(req)))));
}
