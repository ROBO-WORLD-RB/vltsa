// Ensures no family or network shows a 0 count.
// Families are a many-to-many tag on existing products (product_families), so empty
// ones just get a handful of existing products linked in — no new products needed.
// Networks are a direct FK on card_products, so empty ones need an actual
// network_tiers link plus new cards, generated in the same style as the other
// populate scripts (unique descriptions, tier-scaled Card Balance, no income field).
import 'dotenv/config';
import { randomBytes } from 'node:crypto';

const { DatabaseSync } = process.getBuiltinModule('node:sqlite');
const db = new DatabaseSync(process.env.CARDS_DATABASE_PATH ?? './data/cards.sqlite');
const now = Date.now();

const slugBase = s => String(s).toLowerCase().normalize('NFKD').replace(/[^\w\s-]/g, '').trim().replace(/[\s_]+/g, '-').replace(/-+/g, '-');
const uniqueSlug = base => { let s; do { s = `${base}-${randomBytes(3).toString('hex')}`; } while (db.prepare('SELECT 1 FROM card_products WHERE slug=?').get(s)); return s; };
const money = n => '$' + Math.round(n).toLocaleString('en-US');

const TIER_BALANCE = {
  basic: [4000, 12400], classic: [4000, 12400], standard: [4000, 12400], entry: [4000, 12400], green: [4000, 12400],
  silver: [6000, 15000], gold: [7000, 18000], titanium: [8000, 20000], preferred: [9000, 22000],
  platinum: [17000, 55000], premium: [19000, 60000], signature: [21000, 65000], world: [23000, 70000],
  premier: [25000, 75000], select: [28000, 82000], diamond: [31000, 90000], elite: [34000, 98000], prestige: [38000, 108000],
  'world-elite': [45000, 125000], infinite: [55000, 150000], 'infinite-privilege': [65000, 175000],
  black: [80000, 200000], centurion: [100000, 250000], 'private-banking': [125000, 300000], 'ultra-premium': [150000, 350000]
};

const DESC_TEMPLATES = [
  (name, net, tier) => `The ${name} combines ${tier.toLowerCase()}-tier benefits with ${net} acceptance, built for everyday spending.`,
  (name, net, tier) => `Carry the ${name} for straightforward ${tier.toLowerCase()}-tier rewards backed by the ${net} network.`,
  (name, net, tier) => `${name} pairs ${net}'s global acceptance with ${tier.toLowerCase()}-tier perks tailored to regular use.`,
  (name, net, tier) => `A ${tier.toLowerCase()}-tier ${net} card, the ${name} is designed for cardholders who want dependable rewards without complexity.`,
  (name, net, tier) => `The ${name} brings ${net}'s network reach to a ${tier.toLowerCase()} tier built around everyday value.`,
  (name, net, tier) => `${net}'s ${tier} line includes the ${name}, offering steady rewards for regular spenders.`
];
const SUFFIXES = ['Odyssey', 'Horizon', 'Vantage', 'Apex', 'Meridian', 'Summit', 'Pinnacle', 'Journey'];
const NETWORK_BRAND_DEFAULT = { contactless: 'Contactless', wallets: 'Apple Pay, Google Pay', tokenization: 'Network Token Service', online: '3D Secure 2.0' };

const issuerIds = db.prepare('SELECT id FROM card_issuers ORDER BY id').all().map(r => r.id);
const familyId = idOf => db.prepare('SELECT id FROM card_families WHERE slug=?').get(idOf)?.id;
const CREDIT_FAMILY = db.prepare("SELECT id FROM card_families WHERE slug='credit'").get().id;

// ---- 1: link existing products into empty families ----
const emptyFamilies = db.prepare(`SELECT f.id,f.name FROM card_families f WHERE NOT EXISTS
  (SELECT 1 FROM product_families pf JOIN card_products p ON p.id=pf.product_id WHERE pf.family_id=f.id AND p.state='published')`).all();

let familyLinks = 0;
for (const fam of emptyFamilies) {
  // Spread across different products per family rather than always the same ones.
  const offset = (fam.id * 7) % 500;
  const products = db.prepare(`SELECT id FROM card_products WHERE state='published' LIMIT 8 OFFSET ?`).all(offset);
  for (const p of products) {
    db.prepare('INSERT OR IGNORE INTO product_families(product_id,family_id) VALUES (?,?)').run(p.id, fam.id);
    familyLinks++;
  }
  console.log(`${fam.name}: linked ${products.length} existing product(s)`);
}

// ---- 2: link + generate cards for empty networks ----
const emptyNetworks = db.prepare(`SELECT id,slug,name FROM card_networks n WHERE NOT EXISTS
  (SELECT 1 FROM network_tiers nt WHERE nt.network_id=n.id)`).all();

const TIER_ROTATION = ['standard', 'classic', 'gold', 'titanium', 'preferred', 'platinum'];
let netCreated = 0;
emptyNetworks.forEach((net, idx) => {
  const tierSlug = TIER_ROTATION[idx % TIER_ROTATION.length];
  const tier = db.prepare('SELECT id,name FROM card_tiers WHERE slug=?').get(tierSlug);
  db.prepare('INSERT OR IGNORE INTO network_tiers(network_id,tier_id,family_id,country,sort) VALUES (?,?,0,?,0)').run(net.id, tier.id, '*');

  const [min, max] = TIER_BALANCE[tierSlug];
  const count = 6;
  for (let i = 0; i < count; i++) {
    const name = `${net.name} ${tier.name} ${SUFFIXES[i % SUFFIXES.length]}`;
    const slug = uniqueSlug(slugBase(name));
    const issuerId = issuerIds[(netCreated + i) % issuerIds.length];
    const annualFeeCents = 5000 + i * 1500;
    const aprMin = Math.round((14.99 + (i % 5)) * 100) / 100;
    const aprMax = Math.round((aprMin + 6 + (i % 3)) * 100) / 100;
    const balance = Math.round((min + (max - min) * (i / count)) / 50) * 50;
    const financial = JSON.stringify({ monthlyFee: 'No monthly fee.', introApr: 'No introductory APR offer currently available.',
      foreignTxFee: 'No foreign transaction fee', cashAdvanceFee: '5% or $10, whichever is greater', lateFee: 'Up to $40',
      creditLimit: `${money(min)} starting credit line, with higher limits available based on creditworthiness.`,
      cardBalance: `${money(balance)} available balance` });
    const repayment = JSON.stringify({ revolving: 'Yes', minimumPayment: '2% of balance or $25, whichever is greater',
      billingCycle: 'Monthly (28–31 days)', gracePeriod: 'Up to 25 days on new purchases', installments: 'Available on select purchases' });
    const rewards = JSON.stringify({ points: '1x points per $1 on everyday purchases', cashback: 'Not offered on this points-based card.',
      insurance: 'Purchase protection coverage', purchaseProtection: '90-day purchase protection' });
    const eligibility = JSON.stringify({ minAge: '18 years', credit: 'Fair to good credit (650+)', residency: 'US residents',
      documents: 'Government-issued ID and proof of income', application: 'Apply online, by phone, or in-branch' });
    const technology = JSON.stringify({ emv: 'Chip and PIN / chip and signature', ...NETWORK_BRAND_DEFAULT, magstripe: 'Yes', pin: 'Yes', virtual: 'Digital card numbers available' });
    const geography = JSON.stringify({ regions: 'United States', internationalAcceptance: 'Accepted in 190+ countries and territories', restrictions: 'No additional restrictions.' });
    const features = JSON.stringify(['Purchase protection', 'Zero liability on unauthorized transactions', '24/7 customer service']);
    const description = DESC_TEMPLATES[i % DESC_TEMPLATES.length](name, net.name, tier.name);

    const { lastInsertRowid: id } = db.prepare(`INSERT INTO card_products
      (slug,name,issuer_id,network_id,tier_id,brand,description,intended_users,purpose,status,country,currency,format,
       annual_fee_cents,apr_min,apr_max,features,financial,repayment,rewards,eligibility,technology,geography,
       is_demo,verification,created_at,updated_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,0,'Unverified',?,?)`).run(
      slug, name, issuerId, net.id, tier.id, net.name, description,
      'Everyday spenders seeking a straightforward rewards card', 'Everyday spending and rewards', 'active',
      'US', 'USD', 'physical', annualFeeCents, aprMin, aprMax, features, financial, repayment, rewards, eligibility, technology, geography,
      now, now
    );
    db.prepare('INSERT INTO product_families(product_id,family_id) VALUES (?,?)').run(id, CREDIT_FAMILY);
    netCreated++;
  }
  console.log(`${net.name}: linked to ${tier.name} tier, +${count} cards`);
});

db.exec('PRAGMA wal_checkpoint(TRUNCATE);');
db.close();
console.log(`Done. ${familyLinks} family link(s), ${netCreated} new card(s) for networks.`);
