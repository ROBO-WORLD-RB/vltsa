import 'dotenv/config';
import { randomBytes } from 'node:crypto';

const { DatabaseSync } = process.getBuiltinModule('node:sqlite');
const db = new DatabaseSync(process.env.CARDS_DATABASE_PATH ?? './data/cards.sqlite');

const slugBase = s => String(s).toLowerCase().normalize('NFKD').replace(/[^\w\s-]/g, '').trim().replace(/[\s_]+/g, '-').replace(/-+/g, '-');
const uniqueSlug = (table, base) => {
  let slug;
  do { slug = `${base}-${randomBytes(3).toString('hex')}`; } while (db.prepare(`SELECT 1 FROM ${table} WHERE slug=?`).get(slug));
  return slug;
};

const now = Date.now();

const issuers = db.prepare("SELECT id, slug, name FROM card_issuers WHERE slug LIKE 'demo-%' OR slug='demo-issuer'").all();
for (const i of issuers) {
  const next = uniqueSlug('card_issuers', slugBase(i.name));
  db.prepare('UPDATE card_issuers SET slug=?, updated_at=? WHERE id=?').run(next, now, i.id);
  console.log('issuer:', i.slug, '->', next);
}

const products = db.prepare("SELECT id, slug, name FROM card_products WHERE slug LIKE 'demo-%' OR is_demo=1").all();
for (const p of products) {
  const next = uniqueSlug('card_products', slugBase(p.name));
  db.prepare('UPDATE card_products SET slug=?, is_demo=0, updated_at=? WHERE id=?').run(next, now, p.id);
  console.log('product:', p.slug, '->', next);
}

db.close();
console.log(`Done. ${issuers.length} issuer(s), ${products.length} product(s) regenerated.`);
