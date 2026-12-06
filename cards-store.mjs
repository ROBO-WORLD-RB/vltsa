// Cards Directory store. SQLite (node:sqlite), same pattern as sqliteSoftwareStore.
// Product sections (financial, rewards, eligibility, ...) are JSON columns; hot filter fields are real columns.
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { FAMILIES, NETWORKS, TIERS, NETWORK_TIERS, DEMO_ISSUER, DEMO_PRODUCTS } from './cards-seed.mjs';

export const VERIFICATION = ['Verified', 'Pending Verification', 'Unverified', 'Discontinued', 'Archived'];
const CLASSES = ['global_network', 'regional_scheme', 'domestic_scheme', 'processing_arrangement'];
const ISSUER_TYPES = ['commercial_bank', 'retail_bank', 'investment_bank', 'credit_union', 'digital_bank', 'fintech',
  'financial_institution', 'retail_issuer', 'airline_issuer', 'hotel_issuer', 'other'];
const COMMON = {
  verification: { t: 'enum', vals: VERIFICATION, def: 'Unverified' },
  source_url: { t: 'url' },
  last_verified: { t: 'date' }
};
// Field specs drive validation for every admin write. t: text|url|date|int|real|bool|enum|json|ref
export const ENTITIES = {
  families: { table: 'card_families', fields: {
    name: { t: 'text', req: 1, max: 80 }, grp: { t: 'text', max: 80 }, description: { t: 'text', max: 1000 },
    payment_support: { t: 'enum', vals: ['yes', 'limited', 'no'], def: 'yes' }, sort: { t: 'int' } } },
  networks: { table: 'card_networks', link: 'network_families', linkCol: 'network_id', fields: {
    name: { t: 'text', req: 1, max: 80 }, description: { t: 'text', max: 2000 }, origin_country: { t: 'text', max: 2 },
    countries: { t: 'json', kind: 'array' }, website: { t: 'url' }, logo_url: { t: 'url' },
    classification: { t: 'enum', vals: CLASSES, def: 'global_network' },
    availability: { t: 'enum', vals: ['active', 'limited', 'discontinued'], def: 'active' }, ...COMMON } },
  tiers: { table: 'card_tiers', fields: {
    name: { t: 'text', req: 1, max: 80 }, category: { t: 'enum', vals: ['entry', 'mid', 'premium', 'ultra', 'other'], def: 'other' },
    description: { t: 'text', max: 2000 }, benefits: { t: 'json', kind: 'array' }, eligibility_note: { t: 'text', max: 2000 },
    sort: { t: 'int' }, color1: { t: 'text', max: 9 }, color2: { t: 'text', max: 9 }, image_url: { t: 'url' }, logo_url: { t: 'url' }, ...COMMON } },
  issuers: { table: 'card_issuers', fields: {
    name: { t: 'text', req: 1, max: 120 }, type: { t: 'enum', vals: ISSUER_TYPES, def: 'other' }, description: { t: 'text', max: 2000 },
    country: { t: 'text', max: 2 }, website: { t: 'url' }, contact: { t: 'text', max: 500 }, logo_url: { t: 'url' }, ...COMMON } },
  products: { table: 'card_products', link: 'product_families', linkCol: 'product_id', fields: {
    name: { t: 'text', req: 1, max: 140 }, issuer_id: { t: 'ref', table: 'card_issuers', req: 1 },
    network_id: { t: 'ref', table: 'card_networks' }, tier_id: { t: 'ref', table: 'card_tiers' },
    brand: { t: 'text', max: 100 }, description: { t: 'text', max: 3000 }, intended_users: { t: 'text', max: 500 },
    purpose: { t: 'text', max: 200 }, status: { t: 'enum', vals: ['active', 'upcoming', 'discontinued'], def: 'active' },
    country: { t: 'text', max: 2 }, currency: { t: 'text', max: 3 }, format: { t: 'enum', vals: ['physical', 'virtual', 'both'], def: 'physical' },
    annual_fee_cents: { t: 'int' }, apr_min: { t: 'real' }, apr_max: { t: 'real' },
    features: { t: 'json', kind: 'array' }, financial: { t: 'json', kind: 'object' }, repayment: { t: 'json', kind: 'object' },
    rewards: { t: 'json', kind: 'object' }, eligibility: { t: 'json', kind: 'object' }, technology: { t: 'json', kind: 'object' },
    geography: { t: 'json', kind: 'object' }, colors: { t: 'json', kind: 'array' }, official_url: { t: 'url' },
    application_info: { t: 'text', max: 1000 }, image_url: { t: 'url' }, image_official: { t: 'bool' }, is_demo: { t: 'bool' }, ...COMMON } },
  media: { table: 'card_media', noSlug: true, fields: {
    kind: { t: 'enum', vals: ['network_logo', 'tier_artwork', 'product_image'], req: 1 }, url: { t: 'url', req: 1 },
    network_id: { t: 'ref', table: 'card_networks' }, tier_id: { t: 'ref', table: 'card_tiers' },
    product_id: { t: 'ref', table: 'card_products' }, issuer_id: { t: 'ref', table: 'card_issuers' },
    country: { t: 'text', max: 2 }, source: { t: 'text', max: 500 }, rights: { t: 'text', max: 500 },
    official: { t: 'bool' }, verification: COMMON.verification } }
};
const JSON_COLS = [...new Set(Object.values(ENTITIES).flatMap(e => Object.entries(e.fields).filter(([, f]) => f.t === 'json').map(([k]) => k)))];
const FAMILY_LINKED = { products: ['product_families', 'product_id'], networks: ['network_families', 'network_id'] };

const slugify = s => String(s).toLowerCase().normalize('NFKD').replace(/[^\w\s-]/g, '').trim().replace(/[\s_]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '').slice(0, 80);
const bad = msg => Object.assign(new Error(msg), { status: 400 });
const parseJ = v => { try { return v == null ? null : JSON.parse(v); } catch { return null; } };
const like = s => '%' + String(s).replace(/[\\%_]/g, c => '\\' + c) + '%';
const qs = list => list.map(() => '?').join(',');
const arr = v => (v == null || v === '' ? [] : Array.isArray(v) ? v : String(v).split(',')).map(s => String(s).trim()).filter(Boolean);

const colSql = f => ({ int: 'INTEGER', bool: 'INTEGER NOT NULL DEFAULT 0', real: 'REAL', ref: 'INTEGER' })[f.t] ?? 'TEXT';
function tableSql(e) {
  const cols = Object.entries(e.fields).map(([k, f]) => `${k} ${colSql(f)}`);
  if (e.noSlug) cols.push('mime TEXT', 'data BLOB');
  return `CREATE TABLE IF NOT EXISTS ${e.table}(id INTEGER PRIMARY KEY, ${e.noSlug ? '' : 'slug TEXT UNIQUE NOT NULL,'}
    ${cols.join(',')}, state TEXT NOT NULL DEFAULT 'published', created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);`;
}

const PRODUCT_SELECT = `SELECT p.*, i.name issuer_name, i.slug issuer_slug, n.name network_name, n.slug network_slug,
  n.classification network_class, n.logo_url network_logo, t.name tier_name, t.slug tier_slug, t.color1, t.color2
  FROM card_products p JOIN card_issuers i ON i.id=p.issuer_id
  LEFT JOIN card_networks n ON n.id=p.network_id LEFT JOIN card_tiers t ON t.id=p.tier_id`;

export function cardsStore(dbPath, { demo = false } = {}) {
  const { DatabaseSync } = process.getBuiltinModule('node:sqlite');
  if (dbPath !== ':memory:') mkdirSync(path.dirname(dbPath), { recursive: true });
  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000; PRAGMA foreign_keys=ON;');
  db.exec(Object.values(ENTITIES).map(tableSql).join('\n'));
  db.exec(`
    CREATE TABLE IF NOT EXISTS network_families(network_id INTEGER NOT NULL REFERENCES card_networks(id), family_id INTEGER NOT NULL REFERENCES card_families(id), PRIMARY KEY(network_id,family_id));
    CREATE TABLE IF NOT EXISTS product_families(product_id INTEGER NOT NULL REFERENCES card_products(id), family_id INTEGER NOT NULL REFERENCES card_families(id), PRIMARY KEY(product_id,family_id));
    -- Controls exactly which tiers a network offers; family_id 0 = every family, country '*' = every market.
    CREATE TABLE IF NOT EXISTS network_tiers(network_id INTEGER NOT NULL REFERENCES card_networks(id), tier_id INTEGER NOT NULL REFERENCES card_tiers(id),
      family_id INTEGER NOT NULL DEFAULT 0, country TEXT NOT NULL DEFAULT '*', sort INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(network_id,tier_id,family_id,country));
    CREATE TABLE IF NOT EXISTS user_card_items(user_key TEXT NOT NULL, list TEXT NOT NULL CHECK(list IN ('collection','wishlist')),
      product_id INTEGER NOT NULL REFERENCES card_products(id), added_at INTEGER NOT NULL, PRIMARY KEY(user_key,list,product_id));
    CREATE TABLE IF NOT EXISTS card_comparisons(id INTEGER PRIMARY KEY, user_key TEXT NOT NULL, name TEXT NOT NULL, product_ids TEXT NOT NULL, created_at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS recently_viewed_cards(user_key TEXT NOT NULL, product_id INTEGER NOT NULL REFERENCES card_products(id), viewed_at INTEGER NOT NULL, PRIMARY KEY(user_key,product_id));
    CREATE TABLE IF NOT EXISTS card_audit_logs(id INTEGER PRIMARY KEY, at INTEGER NOT NULL, actor TEXT NOT NULL, entity TEXT NOT NULL, entity_id INTEGER, action TEXT NOT NULL, detail TEXT);
    CREATE INDEX IF NOT EXISTS idx_products_network ON card_products(network_id,tier_id,state);
    CREATE INDEX IF NOT EXISTS idx_products_issuer ON card_products(issuer_id,state);
    CREATE INDEX IF NOT EXISTS idx_products_country ON card_products(country,currency);
    CREATE INDEX IF NOT EXISTS idx_pf_family ON product_families(family_id);
    CREATE INDEX IF NOT EXISTS idx_items_user ON user_card_items(user_key,list,added_at);
    CREATE INDEX IF NOT EXISTS idx_cmp_user ON card_comparisons(user_key);
    CREATE INDEX IF NOT EXISTS idx_viewed_user ON recently_viewed_cards(user_key,viewed_at);`);

  const now = () => Date.now();
  function tx(fn) {
    db.exec('BEGIN IMMEDIATE');
    try { const out = fn(); db.exec('COMMIT'); return out; } catch (e) { db.exec('ROLLBACK'); throw e; }
  }
  const all = (sql, ...p) => db.prepare(sql).all(...p);
  const one = (sql, ...p) => db.prepare(sql).get(...p);
  const run = (sql, ...p) => db.prepare(sql).run(...p);
  const audit = (actor, entity, id, action, detail) =>
    run('INSERT INTO card_audit_logs(at,actor,entity,entity_id,action,detail) VALUES (?,?,?,?,?,?)', now(), actor, entity, id ?? null, action, detail ? JSON.stringify(detail).slice(0, 4000) : null);
  const parseRow = row => { if (!row) return row; for (const k of JSON_COLS) if (k in row) row[k] = parseJ(row[k]); return row; };
  const idOf = (table, slug) => one(`SELECT id FROM ${table} WHERE slug=?`, slug)?.id;

  // ---- seed (idempotent: only when the taxonomy is empty) ----
  if (!one('SELECT 1 x FROM card_families LIMIT 1')) tx(() => {
    const t = now();
    for (const [i, [slug, name, grp, support, description]] of FAMILIES.entries())
      run('INSERT INTO card_families(slug,name,grp,description,payment_support,sort,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?)', slug, name, grp, description, support, i, t, t);
    for (const [slug, name, origin, countries, website, cls, fams, description, availability] of NETWORKS) {
      const { lastInsertRowid: id } = run(`INSERT INTO card_networks(slug,name,origin_country,countries,website,classification,description,availability,verification,created_at,updated_at)
        VALUES (?,?,?,?,?,?,?,?,'Unverified',?,?)`, slug, name, origin, JSON.stringify(countries), website, cls, description, availability, t, t);
      for (const f of fams) run('INSERT INTO network_families(network_id,family_id) VALUES (?,?)', id, idOf('card_families', f));
    }
    for (const [slug, name, category, sort, c1, c2] of TIERS)
      run(`INSERT INTO card_tiers(slug,name,category,sort,color1,color2,description,verification,created_at,updated_at) VALUES (?,?,?,?,?,?,?,'Unverified',?,?)`,
        slug, name, category, sort, c1, c2, `${name} is a product label. Its meaning and benefits depend on the network and the issuer.`, t, t);
    for (const [net, tiers] of Object.entries(NETWORK_TIERS))
      for (const [i, [tier, country = '*']] of tiers.entries())
        run('INSERT INTO network_tiers(network_id,tier_id,family_id,country,sort) VALUES (?,?,0,?,?)', idOf('card_networks', net), idOf('card_tiers', tier), country, i);
  });
  if (demo && !one('SELECT 1 x FROM card_issuers LIMIT 1')) tx(() => {
    const t = now();
    const { lastInsertRowid: iss } = run(`INSERT INTO card_issuers(slug,name,type,country,description,verification,created_at,updated_at)
      VALUES (?,?,?,?,NULL,'Unverified',?,?)`, DEMO_ISSUER.slug, DEMO_ISSUER.name, DEMO_ISSUER.type, DEMO_ISSUER.country, t, t);
    for (const [slug, name, net, tier, fams, purpose] of DEMO_PRODUCTS) {
      const { lastInsertRowid: id } = run(`INSERT INTO card_products(slug,name,issuer_id,network_id,tier_id,description,purpose,country,currency,format,is_demo,verification,created_at,updated_at)
        VALUES (?,?,?,?,?,NULL,?,'US','USD',?,1,'Unverified',?,?)`,
        slug, name, iss, idOf('card_networks', net), idOf('card_tiers', tier), purpose, fams.includes('virtual') ? 'both' : 'physical', t, t);
      for (const f of fams) run('INSERT INTO product_families(product_id,family_id) VALUES (?,?)', id, idOf('card_families', f));
    }
  });

  // ---- shaping ----
  function withFamilies(rows, table, col) {
    if (!rows.length) return rows;
    const map = new Map();
    for (const r of all(`SELECT l.${col} k, f.slug, f.name FROM ${table} l JOIN card_families f ON f.id=l.family_id WHERE l.${col} IN (${qs(rows)}) ORDER BY f.sort`, ...rows.map(r => r.id)))
      (map.get(r.k) ?? map.set(r.k, []).get(r.k)).push({ slug: r.slug, name: r.name });
    for (const r of rows) r.families = map.get(r.id) ?? [];
    return rows;
  }
  const shapeProducts = rows => withFamilies(rows.map(parseRow), 'product_families', 'product_id');
  const shapeNetworks = rows => withFamilies(rows.map(parseRow), 'network_families', 'network_id');

  function productWhere(q, admin) {
    const w = [], p = [];
    if (!admin) w.push("p.state='published'");
    else if (q.state) { w.push('p.state=?'); p.push(q.state); }
    const inList = (col, v) => { const l = arr(v); if (l.length) { w.push(`${col} IN (${qs(l)})`); p.push(...l); } };
    inList('n.slug', q.network); inList('t.slug', q.tier); inList('i.slug', q.issuer); inList('p.status', q.status);
    inList('p.verification', q.verification);
    inList('p.country', arr(q.country).map(s => s.toUpperCase())); inList('p.currency', arr(q.currency).map(s => s.toUpperCase()));
    const fam = arr(q.family);
    if (fam.length) { w.push(`EXISTS(SELECT 1 FROM product_families pf JOIN card_families f ON f.id=pf.family_id WHERE pf.product_id=p.id AND f.slug IN (${qs(fam)}))`); p.push(...fam); }
    const fmt = arr(q.format).filter(f => ['physical', 'virtual'].includes(f));
    if (fmt.length) { w.push(`p.format IN (${qs(fmt)},'both')`); p.push(...fmt); }
    const rew = arr(q.rewards);
    if (rew.length) { w.push(`EXISTS(SELECT 1 FROM json_each(p.rewards,'$.types') WHERE value IN (${qs(rew)}))`); p.push(...rew); }
    const ben = arr(q.benefits);
    if (ben.length) { w.push(`EXISTS(SELECT 1 FROM json_each(p.features) WHERE value IN (${qs(ben)}))`); p.push(...ben); }
    const num = k => (q[k] == null || q[k] === '' || !Number.isFinite(Number(q[k])) ? null : Number(q[k]));
    if (num('fee_max') != null) { w.push('p.annual_fee_cents IS NOT NULL AND p.annual_fee_cents<=?'); p.push(Math.round(num('fee_max') * 100)); }
    if (num('fee_min') != null) { w.push('p.annual_fee_cents IS NOT NULL AND p.annual_fee_cents>=?'); p.push(Math.round(num('fee_min') * 100)); }
    if (num('apr_max') != null) { w.push('p.apr_min IS NOT NULL AND p.apr_min<=?'); p.push(num('apr_max')); }
    if (num('apr_min') != null) { w.push('COALESCE(p.apr_max,p.apr_min) IS NOT NULL AND COALESCE(p.apr_max,p.apr_min)>=?'); p.push(num('apr_min')); }
    for (const tok of String(q.q ?? '').trim().split(/\s+/).filter(Boolean).slice(0, 6)) {
      w.push(`(p.name LIKE ? ESCAPE '\\' OR p.brand LIKE ? ESCAPE '\\' OR p.description LIKE ? ESCAPE '\\' OR p.purpose LIKE ? ESCAPE '\\'
        OR p.features LIKE ? ESCAPE '\\' OR p.rewards LIKE ? ESCAPE '\\' OR i.name LIKE ? ESCAPE '\\' OR n.name LIKE ? ESCAPE '\\' OR t.name LIKE ? ESCAPE '\\'
        OR p.country LIKE ? ESCAPE '\\' OR EXISTS(SELECT 1 FROM product_families pf JOIN card_families f ON f.id=pf.family_id WHERE pf.product_id=p.id AND f.name LIKE ? ESCAPE '\\'))`);
      p.push(...Array(11).fill(like(tok)));
    }
    return { where: w.length ? 'WHERE ' + w.join(' AND ') : '', params: p };
  }
  const SORTS = { name: 'p.name COLLATE NOCASE', fee: 'p.annual_fee_cents IS NULL, p.annual_fee_cents, p.name COLLATE NOCASE',
    newest: 'p.created_at DESC, p.id DESC', network: 'n.name COLLATE NOCASE, t.sort, p.name COLLATE NOCASE' };
  function listProducts(q = {}, { admin = false } = {}) {
    const { where, params } = productWhere(q, admin);
    const limit = Math.min(Math.max(parseInt(q.limit) || 24, 1), 60);
    const page = Math.max(parseInt(q.page) || 1, 1);
    const total = one(`SELECT COUNT(*) c FROM card_products p JOIN card_issuers i ON i.id=p.issuer_id LEFT JOIN card_networks n ON n.id=p.network_id LEFT JOIN card_tiers t ON t.id=p.tier_id ${where}`, ...params).c;
    const rows = all(`${PRODUCT_SELECT} ${where} ORDER BY ${SORTS[q.sort] ?? SORTS.name} LIMIT ? OFFSET ?`, ...params, limit, (page - 1) * limit);
    return { items: shapeProducts(rows), total, page, pages: Math.max(Math.ceil(total / limit), 1), limit };
  }
  const productBySlug = (slug, admin) => shapeProducts(all(`${PRODUCT_SELECT} WHERE p.slug=? ${admin ? '' : "AND p.state='published'"}`, String(slug)))[0] ?? null;
  const productsBySlugs = slugs => { const l = [...new Set(arr(slugs))].slice(0, 60); return l.length ? shapeProducts(all(`${PRODUCT_SELECT} WHERE p.state='published' AND p.slug IN (${qs(l)})`, ...l)) : []; };
  const PUB = "state='published'";

  function facets() {
    const pub = "p.state='published'";
    return {
      families: all(`SELECT f.slug,f.name,COUNT(p.id) n FROM card_families f LEFT JOIN product_families pf ON pf.family_id=f.id LEFT JOIN card_products p ON p.id=pf.product_id AND ${pub} WHERE f.${PUB} GROUP BY f.id ORDER BY f.sort`),
      networks: all(`SELECT n.slug,n.name,COUNT(p.id) n FROM card_networks n LEFT JOIN card_products p ON p.network_id=n.id AND ${pub} WHERE n.${PUB} GROUP BY n.id ORDER BY n.name COLLATE NOCASE`),
      tiers: all(`SELECT t.slug,t.name,COUNT(p.id) n FROM card_tiers t LEFT JOIN card_products p ON p.tier_id=t.id AND ${pub} WHERE t.${PUB} GROUP BY t.id ORDER BY t.sort`),
      issuers: all(`SELECT i.slug,i.name,COUNT(p.id) n FROM card_issuers i JOIN card_products p ON p.issuer_id=i.id AND ${pub} WHERE i.${PUB} GROUP BY i.id ORDER BY i.name COLLATE NOCASE`),
      countries: all(`SELECT DISTINCT p.country v FROM card_products p WHERE ${pub} AND p.country IS NOT NULL ORDER BY 1`).map(r => r.v),
      currencies: all(`SELECT DISTINCT p.currency v FROM card_products p WHERE ${pub} AND p.currency IS NOT NULL ORDER BY 1`).map(r => r.v),
      rewards: all(`SELECT DISTINCT j.value v FROM card_products p, json_each(p.rewards,'$.types') j WHERE ${pub} ORDER BY 1`).map(r => r.v),
      benefits: all(`SELECT DISTINCT j.value v FROM card_products p, json_each(p.features) j WHERE ${pub} ORDER BY 1 LIMIT 100`).map(r => r.v),
      statuses: ['active', 'upcoming', 'discontinued']
    };
  }

  // ---- public catalogue ----
  const families = () => all(`SELECT f.*, (SELECT COUNT(*) FROM product_families pf JOIN card_products p ON p.id=pf.product_id WHERE pf.family_id=f.id AND p.state='published') products,
    (SELECT COUNT(*) FROM network_families nf JOIN card_networks n ON n.id=nf.network_id WHERE nf.family_id=f.id AND n.state='published') networks
    FROM card_families f WHERE f.${PUB} ORDER BY f.sort`);
  function family(slug) {
    const f = one(`SELECT * FROM card_families WHERE slug=? AND ${PUB}`, slug);
    if (!f) return null;
    f.networkList = shapeNetworks(all(`SELECT n.* FROM card_networks n JOIN network_families nf ON nf.network_id=n.id WHERE nf.family_id=? AND n.${PUB} ORDER BY n.name COLLATE NOCASE`, f.id));
    f.products = listProducts({ family: slug, limit: 12 });
    return f;
  }
  const networks = () => shapeNetworks(all(`SELECT n.*, (SELECT COUNT(*) FROM card_products p WHERE p.network_id=n.id AND p.state='published') products,
    (SELECT COUNT(*) FROM network_tiers nt JOIN card_tiers t ON t.id=nt.tier_id WHERE nt.network_id=n.id AND t.state='published') tiers FROM card_networks n WHERE n.${PUB} ORDER BY n.name COLLATE NOCASE`));
  const networkTiers = nid => {
    const g = new Map();
    for (const r of all(`SELECT t.*, nt.country, nt.family_id, nt.sort nsort, f.slug family_slug FROM network_tiers nt JOIN card_tiers t ON t.id=nt.tier_id
      LEFT JOIN card_families f ON f.id=nt.family_id WHERE nt.network_id=? AND t.${PUB} ORDER BY nt.sort, t.sort`, nid)) {
      const e = g.get(r.id) ?? g.set(r.id, { ...parseRow(r), countries: [], familySlugs: [] }).get(r.id);
      if (!e.countries.includes(r.country)) e.countries.push(r.country);
      if (r.family_slug && !e.familySlugs.includes(r.family_slug)) e.familySlugs.push(r.family_slug);
      delete e.country; delete e.family_slug;
    }
    return [...g.values()];
  };
  function network(slug) {
    const n = one(`SELECT * FROM card_networks WHERE slug=? AND ${PUB}`, slug);
    if (!n) return null;
    shapeNetworks([n]);
    n.tierList = networkTiers(n.id);
    n.issuers = all(`SELECT DISTINCT i.slug,i.name,i.country,i.logo_url FROM card_issuers i JOIN card_products p ON p.issuer_id=i.id WHERE p.network_id=? AND p.state='published' AND i.${PUB} ORDER BY i.name COLLATE NOCASE`, n.id);
    n.products = listProducts({ network: slug, sort: 'newest', limit: 12 });
    return n;
  }
  function tier(netSlug, tierSlug) {
    const n = one(`SELECT id,slug,name,logo_url FROM card_networks WHERE slug=? AND ${PUB}`, netSlug);
    const t = n && networkTiers(n.id).find(x => x.slug === tierSlug);   // only tiers linked to this network exist here
    if (!t) return null;
    t.network = n;
    t.issuers = all(`SELECT DISTINCT i.slug,i.name,i.country FROM card_issuers i JOIN card_products p ON p.issuer_id=i.id WHERE p.network_id=? AND p.tier_id=? AND p.state='published' AND i.${PUB} ORDER BY i.name COLLATE NOCASE`, n.id, t.id);
    t.products = listProducts({ network: netSlug, tier: tierSlug, limit: 24 });
    return t;
  }
  const tiers = () => all(`SELECT t.* FROM card_tiers t WHERE t.${PUB} ORDER BY t.sort`).map(t => ({ ...parseRow(t),
    networks: all(`SELECT DISTINCT n.slug,n.name FROM network_tiers nt JOIN card_networks n ON n.id=nt.network_id WHERE nt.tier_id=? AND n.${PUB} ORDER BY n.name COLLATE NOCASE`, t.id) }));
  const issuers = q => {
    const w = [`i.${PUB}`], p = [];
    if (q?.country) { w.push('i.country=?'); p.push(String(q.country).toUpperCase()); }
    if (q?.q) { w.push("i.name LIKE ? ESCAPE '\\'"); p.push(like(q.q)); }
    return all(`SELECT i.*, (SELECT COUNT(*) FROM card_products p WHERE p.issuer_id=i.id AND p.state='published') products FROM card_issuers i WHERE ${w.join(' AND ')} ORDER BY i.name COLLATE NOCASE LIMIT 200`, ...p);
  };
  function issuer(slug) {
    const i = one(`SELECT * FROM card_issuers WHERE slug=? AND ${PUB}`, slug);
    if (!i) return null;
    i.networks = all("SELECT DISTINCT n.slug,n.name FROM card_networks n JOIN card_products p ON p.network_id=n.id WHERE p.issuer_id=? AND p.state='published'", i.id);
    i.families = all("SELECT DISTINCT f.slug,f.name FROM card_families f JOIN product_families pf ON pf.family_id=f.id JOIN card_products p ON p.id=pf.product_id WHERE p.issuer_id=? AND p.state='published' ORDER BY f.sort", i.id);
    i.products = listProducts({ issuer: slug, limit: 48 });
    return i;
  }
  const meta = () => ({ families: families(), networks: networks().map(({ slug, name, logo_url, classification }) => ({ slug, name, logo_url, classification })), facets: facets() });

  // ---- user data (signed-in users; guests keep theirs in the browser) ----
  const MAX_ITEMS = 500;
  function userState(user) {
    const list = l => shapeProducts(all(`${PRODUCT_SELECT} JOIN user_card_items u ON u.product_id=p.id WHERE u.user_key=? AND u.list=? AND p.state='published' ORDER BY u.added_at DESC`, user, l));
    const recent = shapeProducts(all(`${PRODUCT_SELECT} JOIN recently_viewed_cards r ON r.product_id=p.id WHERE r.user_key=? AND p.state='published' ORDER BY r.viewed_at DESC LIMIT 12`, user));
    return { collection: list('collection'), wishlist: list('wishlist'), recent, comparisons: comparisons(user) };
  }
  function addItem(user, list, slug) {
    const id = idOf('card_products', slug);
    if (!id || !one("SELECT 1 x FROM card_products WHERE id=? AND state='published'", id)) throw Object.assign(new Error('Card not found.'), { status: 404 });
    if (one('SELECT COUNT(*) c FROM user_card_items WHERE user_key=? AND list=?', user, list).c >= MAX_ITEMS) throw bad('List is full.');
    return run('INSERT OR IGNORE INTO user_card_items(user_key,list,product_id,added_at) VALUES (?,?,?,?)', user, list, id, now()).changes > 0;
  }
  const removeItem = (user, list, slug) => run('DELETE FROM user_card_items WHERE user_key=? AND list=? AND product_id=(SELECT id FROM card_products WHERE slug=?)', user, list, slug).changes > 0;
  const clearList = (user, list) => run('DELETE FROM user_card_items WHERE user_key=? AND list=?', user, list).changes;
  const moveToCollection = (user, slug) => tx(() => { addItem(user, 'collection', slug); removeItem(user, 'wishlist', slug); });
  // Sign-in merge: guest lists from the browser are added without duplicates.
  const mergeGuest = (user, { collection = [], wishlist = [] }) => tx(() => {
    for (const [list, slugs] of [['collection', collection], ['wishlist', wishlist]])
      for (const s of arr(slugs).slice(0, 100)) try { addItem(user, list, s); } catch { /* skip unknown or full */ }
  });
  function comparisons(user) {
    return all('SELECT * FROM card_comparisons WHERE user_key=? ORDER BY id DESC', user).map(c => ({ id: c.id, name: c.name, created_at: c.created_at, slugs: parseJ(c.product_ids) ?? [] }));
  }
  function saveComparison(user, name, slugs) {
    const l = [...new Set(arr(slugs))].slice(0, 4);
    if (l.length < 2) throw bad('Pick at least two cards to compare.');
    if (productsBySlugs(l).length !== l.length) throw bad('Unknown card in comparison.');
    if (one('SELECT COUNT(*) c FROM card_comparisons WHERE user_key=?', user).c >= 20) throw bad('Too many saved comparisons.');
    const n = String(name || '').trim().slice(0, 80) || 'Comparison ' + new Date().toISOString().slice(0, 10);
    return run('INSERT INTO card_comparisons(user_key,name,product_ids,created_at) VALUES (?,?,?,?)', user, n, JSON.stringify(l), now()).lastInsertRowid;
  }
  const deleteComparison = (user, id) => run('DELETE FROM card_comparisons WHERE id=? AND user_key=?', id, user).changes > 0;
  function touchViewed(user, slug) {
    const id = idOf('card_products', slug);
    if (!id) return;
    run('INSERT INTO recently_viewed_cards(user_key,product_id,viewed_at) VALUES (?,?,?) ON CONFLICT(user_key,product_id) DO UPDATE SET viewed_at=excluded.viewed_at', user, id, now());
    run('DELETE FROM recently_viewed_cards WHERE user_key=? AND product_id NOT IN (SELECT product_id FROM recently_viewed_cards WHERE user_key=? ORDER BY viewed_at DESC LIMIT 30)', user, user);
  }

  // ---- admin ----
  const URL_RE = /^(https:\/\/[^\s/][^\s]{0,500}|\/(?!\/)[^\s]{0,500})$/;
  function clean(entity, body, existing) {
    const spec = ENTITIES[entity].fields, out = {};
    for (const [k, f] of Object.entries(spec)) {
      let v = body[k];
      if (v === undefined) { if (existing) continue; v = f.def ?? null; }
      if (typeof v === 'string') v = v.trim();
      if (v === '' || v === null) {
        if (f.req) throw bad(`${k} is required.`);
        out[k] = f.t === 'bool' ? 0 : f.def && existing ? f.def : null; continue;
      }
      switch (f.t) {
        case 'text':
          if (typeof v !== 'string' || v.length > (f.max ?? 500)) throw bad(`${k} must be text up to ${f.max ?? 500} characters.`);
          if (k === 'country' || k === 'origin_country') { if (!/^[A-Za-z]{2}$/.test(v)) throw bad(`${k} must be a 2-letter country code.`); v = v.toUpperCase(); }
          if (k === 'currency') { if (!/^[A-Za-z]{3}$/.test(v)) throw bad('currency must be a 3-letter code.'); v = v.toUpperCase(); }
          if (k === 'color1' || k === 'color2') { if (!/^#[0-9a-fA-F]{6}$/.test(v)) throw bad(`${k} must be a #rrggbb colour.`); }
          break;
        case 'url': if (typeof v !== 'string' || !URL_RE.test(v)) throw bad(`${k} must be an https URL or a site path.`); break;
        case 'date': if (!/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(Date.parse(v))) throw bad(`${k} must be YYYY-MM-DD.`); break;
        case 'int': v = Number(v); if (!Number.isSafeInteger(v) || (k !== 'sort' && v < 0)) throw bad(`${k} must be a whole number.`); break;
        case 'real': v = Number(v); if (!Number.isFinite(v) || v < 0 || v > 1000) throw bad(`${k} must be a number between 0 and 1000.`); break;
        case 'bool': v = v === true || v === 1 || v === '1' || v === 'true' ? 1 : 0; break;
        case 'enum': if (!f.vals.includes(v)) throw bad(`${k} must be one of: ${f.vals.join(', ')}.`); break;
        case 'json': {
          if (typeof v === 'string') { try { v = JSON.parse(v); } catch { throw bad(`${k} must be valid JSON.`); } }
          const okKind = f.kind === 'array' ? Array.isArray(v) : v && typeof v === 'object' && !Array.isArray(v);
          if (!okKind) throw bad(`${k} must be a JSON ${f.kind}.`);
          v = JSON.stringify(v); if (v.length > 20000) throw bad(`${k} is too large.`); break;
        }
        case 'ref': v = Number(v); if (!Number.isSafeInteger(v) || !one(`SELECT 1 x FROM ${f.table} WHERE id=?`, v)) throw bad(`${k} does not exist.`); break;
      }
      out[k] = v;
    }
    return out;
  }
  function checkRules(entity, merged, familyIds) {
    if ('verification' in ENTITIES[entity].fields && 'source_url' in ENTITIES[entity].fields) {
      if (merged.verification === 'Verified' && !(merged.source_url && merged.last_verified)) throw bad('Verified records need a source URL and a last-verified date.');
    }
    if (entity !== 'products') return;
    if (merged.is_demo && merged.verification === 'Verified') throw bad('Demonstration records cannot be marked Verified.');
    if (merged.apr_min != null && merged.apr_max != null && merged.apr_min > merged.apr_max) throw bad('apr_min cannot exceed apr_max.');
    if (merged.tier_id != null) {
      if (merged.network_id == null) throw bad('A tier needs a network.');
      const rows = all('SELECT family_id, country FROM network_tiers WHERE network_id=? AND tier_id=?', merged.network_id, merged.tier_id);
      const okFam = r => r.family_id === 0 || familyIds.includes(r.family_id);
      const okCountry = r => r.country === '*' || r.country === merged.country;
      if (!rows.some(r => okFam(r) && okCountry(r))) throw bad('That tier is not offered by this network for the chosen family and country. Link it under Network tiers first.');
    }
    if (merged.network_id != null && familyIds.length) {
      const supported = all('SELECT family_id FROM network_families WHERE network_id=?', merged.network_id).map(r => r.family_id);
      if (supported.length && !familyIds.every(f => supported.includes(f))) throw bad('This network does not support one of the selected card families.');
    }
  }
  function adminSave(entity, id, body, actor) {
    const e = ENTITIES[entity];
    if (!e) throw bad('Unknown entity.');
    if (!body || typeof body !== 'object') throw bad('Invalid body.');
    return tx(() => {
      const existing = id ? one(`SELECT * FROM ${e.table} WHERE id=?`, id) : null;
      if (id && !existing) throw Object.assign(new Error('Not found.'), { status: 404 });
      const vals = clean(entity, body, existing);
      let familyIds = null;
      if (e.link) {
        if (body.family_ids !== undefined) {
          familyIds = [...new Set(arr(body.family_ids).map(Number))];
          if (familyIds.some(f => !Number.isSafeInteger(f) || !one('SELECT 1 x FROM card_families WHERE id=?', f))) throw bad('Unknown card family.');
        } else familyIds = existing ? all(`SELECT family_id FROM ${e.link} WHERE ${e.linkCol}=?`, existing.id).map(r => r.family_id) : [];
      }
      checkRules(entity, { ...(existing ?? {}), ...vals }, familyIds ?? []);
      const t = now();
      let rowId = id;
      if (existing) {
        const keys = Object.keys(vals);
        if (keys.length) run(`UPDATE ${e.table} SET ${keys.map(k => k + '=?').join(',')}, updated_at=? WHERE id=?`, ...keys.map(k => vals[k]), t, id);
      } else {
        const base = e.noSlug ? null : slugify(body.slug || vals.name) || 'item';
        let slug = base, n = 2;
        while (!e.noSlug && one(`SELECT 1 x FROM ${e.table} WHERE slug=?`, slug)) slug = `${base}-${n++}`;
        const keys = [...(e.noSlug ? [] : ['slug']), ...Object.keys(vals)];
        rowId = run(`INSERT INTO ${e.table}(${keys.join(',')},state,created_at,updated_at) VALUES (${qs(keys)},'unpublished',?,?)`,
          ...keys.map(k => (k === 'slug' ? slug : vals[k])), t, t).lastInsertRowid;
      }
      if (e.link && body.family_ids !== undefined) {
        run(`DELETE FROM ${e.link} WHERE ${e.linkCol}=?`, rowId);
        for (const f of familyIds) run(`INSERT INTO ${e.link}(${e.linkCol},family_id) VALUES (?,?)`, rowId, f);
      }
      audit(actor, entity, rowId, existing ? 'update' : 'create', { ...vals, ...(familyIds ? { family_ids: familyIds } : {}) });
      return adminGet(entity, rowId);
    });
  }
  function adminGet(entity, id) {
    const e = ENTITIES[entity];
    const row = parseRow(one(`SELECT ${e.noSlug ? 'id,kind,url,network_id,tier_id,product_id,issuer_id,country,source,rights,official,verification,state,created_at,updated_at' : '*'} FROM ${e.table} WHERE id=?`, id));
    if (row && e.link) row.family_ids = all(`SELECT family_id FROM ${e.link} WHERE ${e.linkCol}=?`, id).map(r => r.family_id);
    return row;
  }
  function adminList(entity, q = {}) {
    const e = ENTITIES[entity];
    if (!e) throw bad('Unknown entity.');
    const w = [], p = [];
    if (q.state) { w.push('state=?'); p.push(q.state); }
    if (q.q && !e.noSlug) { w.push("(name LIKE ? ESCAPE '\\' OR slug LIKE ? ESCAPE '\\')"); p.push(like(q.q), like(q.q)); }
    const cols = e.noSlug ? 'id,kind,url,network_id,tier_id,product_id,issuer_id,country,source,rights,official,verification,state,created_at,updated_at' : '*';
    const rows = all(`SELECT ${cols} FROM ${e.table} ${w.length ? 'WHERE ' + w.join(' AND ') : ''} ORDER BY id DESC LIMIT 500`, ...p).map(parseRow);
    if (e.link) for (const r of rows) r.family_ids = all(`SELECT family_id FROM ${e.link} WHERE ${e.linkCol}=?`, r.id).map(x => x.family_id);
    return rows;
  }
  function adminState(entity, id, action, actor) {
    const e = ENTITIES[entity];
    const next = { publish: 'published', unpublish: 'unpublished', archive: 'archived', restore: 'unpublished' }[action];
    if (!e || !next) throw bad('Unknown entity or action.');
    const row = one(`SELECT state FROM ${e.table} WHERE id=?`, id);
    if (!row) throw Object.assign(new Error('Not found.'), { status: 404 });
    if (action === 'publish' && row.state === 'archived') throw bad('Restore an archived record before publishing it.');
    if (action === 'restore' && row.state !== 'archived') throw bad('Only archived records can be restored.');
    run(`UPDATE ${e.table} SET state=?, updated_at=? WHERE id=?`, next, now(), id);
    audit(actor, entity, id, action, { from: row.state, to: next });
    return adminGet(entity, id);
  }
  const networkTierLinks = () => all(`SELECT nt.*, n.name network_name, t.name tier_name FROM network_tiers nt JOIN card_networks n ON n.id=nt.network_id JOIN card_tiers t ON t.id=nt.tier_id ORDER BY n.name, nt.sort`);
  function linkTier({ network_id, tier_id, family_id = 0, country = '*', sort = 0 }, actor, remove = false) {
    const nid = Number(network_id), tid = Number(tier_id), fid = Number(family_id) || 0, srt = Number(sort) || 0;
    const c = String(country || '*').toUpperCase();
    if (!one('SELECT 1 x FROM card_networks WHERE id=?', nid) || !one('SELECT 1 x FROM card_tiers WHERE id=?', tid)) throw bad('Unknown network or tier.');
    if (fid && !one('SELECT 1 x FROM card_families WHERE id=?', fid)) throw bad('Unknown family.');
    if (c !== '*' && !/^[A-Z]{2}$/.test(c)) throw bad('country must be * or a 2-letter code.');
    if (remove) run('DELETE FROM network_tiers WHERE network_id=? AND tier_id=? AND family_id=? AND country=?', nid, tid, fid, c);
    else run('INSERT OR REPLACE INTO network_tiers(network_id,tier_id,family_id,country,sort) VALUES (?,?,?,?,?)', nid, tid, fid, c, srt);
    audit(actor, 'network_tiers', nid, remove ? 'unlink' : 'link', { tid, fid, c });
  }
  const MIME_OK = { 'image/png': 1, 'image/jpeg': 1, 'image/webp': 1 };
  function addMedia(meta, mime, buf, actor) {
    if (!MIME_OK[mime]) throw bad('Only PNG, JPEG or WebP images are allowed.');
    if (!buf?.length || buf.length > 512 * 1024) throw bad('Images must be under 512 KB.');
    const magic = buf.subarray(0, 12);
    const sniff = magic[0] === 0x89 && magic[1] === 0x50 ? 'image/png' : magic[0] === 0xff && magic[1] === 0xd8 ? 'image/jpeg'
      : magic.subarray(0, 4).toString() === 'RIFF' && magic.subarray(8, 12).toString() === 'WEBP' ? 'image/webp' : null;
    if (sniff !== mime) throw bad('File content does not match its type.');
    const vals = clean('media', { ...meta, url: '/pending' }, null);
    const t = now();
    const keys = Object.keys(vals);
    const id = run(`INSERT INTO card_media(${keys.join(',')},mime,data,state,created_at,updated_at) VALUES (${qs(keys)},?,?,'unpublished',?,?)`, ...keys.map(k => vals[k]), mime, buf, t, t).lastInsertRowid;
    run('UPDATE card_media SET url=? WHERE id=?', `/api/cards/media/${id}/file`, id);
    audit(actor, 'media', id, 'upload', { kind: vals.kind, bytes: buf.length, mime });
    return adminGet('media', id);
  }
  const mediaFile = id => one("SELECT mime,data FROM card_media WHERE id=? AND state!='archived'", id);
  const auditLogs = () => all('SELECT * FROM card_audit_logs ORDER BY id DESC LIMIT 200').map(r => ({ ...r, detail: parseJ(r.detail) }));
  const schema = () => ({ entities: Object.fromEntries(Object.entries(ENTITIES).map(([k, e]) => [k, { fields: e.fields, familyLinked: !!e.link, noSlug: !!e.noSlug }])), verification: VERIFICATION });

  return {
    kind: 'cards-sqlite', db, tx, meta, facets, families, family, networks, network, tier, tiers, issuers, issuer,
    listProducts, productBySlug, productsBySlugs,
    userState, addItem, removeItem, clearList, moveToCollection, mergeGuest, comparisons, saveComparison, deleteComparison, touchViewed,
    adminList, adminGet, adminSave, adminState, networkTierLinks, linkTier, addMedia, mediaFile, auditLogs, schema,
    close() { db.close(); }
  };
}
