// Tops up every published tier to 20 published products, matching the style and
// detail level populate-premium-cards.mjs already established for the premium tiers.
// Tiers already at >=20 (platinum, diamond, signature, world, select) are untouched.
// Tiers with zero network_tiers links get one added first (visa, or a rotation for
// variety) so a product can reference a valid network_id.
import 'dotenv/config';
import { randomBytes } from 'node:crypto';

const { DatabaseSync } = process.getBuiltinModule('node:sqlite');
const db = new DatabaseSync(process.env.CARDS_DATABASE_PATH ?? './data/cards.sqlite');
const now = Date.now();
const TARGET = 20;

const slugBase = s => String(s).toLowerCase().normalize('NFKD').replace(/[^\w\s-]/g, '').trim().replace(/[\s_]+/g, '-').replace(/-+/g, '-');
const uniqueSlug = base => { let s; do { s = `${base}-${randomBytes(3).toString('hex')}`; } while (db.prepare('SELECT 1 FROM card_products WHERE slug=?').get(s)); return s; };
const idOf = (table, slug) => db.prepare(`SELECT id FROM ${table} WHERE slug=?`).get(slug)?.id;

const issuerIds = db.prepare('SELECT id FROM card_issuers ORDER BY id').all().map(r => r.id);
if (!issuerIds.length) throw new Error('No issuers found — run populate-premium-cards.mjs first.');

const NETWORK_BRAND = {
  visa: { contactless: 'Visa Paywave', wallets: 'Apple Pay, Google Pay, Samsung Pay', tokenization: 'Visa Token Service', online: 'Verified by Visa (3D Secure 2.0)' },
  mastercard: { contactless: 'Mastercard Contactless', wallets: 'Apple Pay, Google Pay, Samsung Pay, Garmin Pay', tokenization: 'Mastercard Digital Enablement Service', online: 'Mastercard Identity Check (3D Secure 2.0)' },
  'american-express': { contactless: 'American Express Contactless', wallets: 'Apple Pay, Google Pay, Samsung Pay', tokenization: 'American Express Token Service', online: 'SafeKey® (3D Secure 2.0)' },
  unionpay: { contactless: 'UnionPay QuickPass', wallets: 'Apple Pay, Google Pay, UnionPay Mobile QuickPass', tokenization: 'UnionPay Token Service', online: 'UnionPay SecurePlus (3D Secure)' },
  jcb: { contactless: 'J/Speedy', wallets: 'Apple Pay, Google Pay', tokenization: 'JCB Token Service', online: 'J/Secure (3D Secure)' },
  rupay: { contactless: 'RuPay Contactless', wallets: 'Google Pay, Paytm', tokenization: 'RuPay Token Service', online: 'RuPay Secure (3D Secure)' },
  discover: { contactless: 'Discover Contactless', wallets: 'Apple Pay, Google Pay, Samsung Pay', tokenization: 'Discover Token Service', online: 'ProtectBuy (3D Secure)' },
  'diners-club': { contactless: 'Diners Club Contactless', wallets: 'Apple Pay, Google Pay', tokenization: 'Diners Club Token Service', online: 'Diners Club ProtectBuy' }
};
const defaultBrand = { contactless: 'Contactless', wallets: 'Apple Pay, Google Pay', tokenization: 'Network Token Service', online: '3D Secure 2.0' };

const SUFFIXES = ['Odyssey', 'Horizon', 'Vantage', 'Apex', 'Meridian', 'Summit', 'Pinnacle', 'Journey', 'Nova', 'Zenith',
  'Atlas', 'Quantum', 'Sterling', 'Crest', 'Voyager', 'Element', 'Ascend', 'Prime', 'Elevate', 'Legacy'];

// Rotate which network gets linked to a tier that currently has none, for variety.
const LINK_ROTATION = ['visa', 'mastercard', 'american-express', 'unionpay', 'jcb', 'rupay'];
let rotationIndex = 0;

function ensureNetworkLink(tierId) {
  const existing = db.prepare('SELECT network_id FROM network_tiers WHERE tier_id=?').all(tierId);
  if (existing.length) return existing.map(r => r.network_id);
  const netSlug = LINK_ROTATION[rotationIndex++ % LINK_ROTATION.length];
  const netId = idOf('card_networks', netSlug);
  db.prepare('INSERT INTO network_tiers(network_id,tier_id,family_id,country,sort) VALUES (?,?,0,?,0)').run(netId, tierId, '*');
  return [netId];
}

function createCard(networkId, tierId, tierName, suffixIndex, createdSoFar) {
  const network = db.prepare('SELECT slug,name FROM card_networks WHERE id=?').get(networkId);
  const brand = NETWORK_BRAND[network.slug] ?? defaultBrand;
  const familyId = idOf('card_families', 'credit');
  const travelFamilyId = idOf('card_families', 'travel');
  const name = `${network.name} ${tierName} ${SUFFIXES[suffixIndex % SUFFIXES.length]}`;
  const slug = uniqueSlug(slugBase(name));
  const issuerId = issuerIds[createdSoFar % issuerIds.length];
  const annualFeeCents = 5000 + suffixIndex * 1500;
  const aprMin = Math.round((14.99 + (suffixIndex % 5)) * 100) / 100;
  const aprMax = Math.round((aprMin + 6 + (suffixIndex % 3)) * 100) / 100;
  const creditLimits = ['$5,000', '$10,000', '$15,000', '$20,000', '$25,000'];
  const incomes = ['$25,000', '$35,000', '$50,000', '$65,000'];
  const multiplier = 1 + (suffixIndex % 3) * 0.5;

  const financial = JSON.stringify({
    monthlyFee: 'No monthly fee.', introApr: 'No introductory APR offer currently available.',
    foreignTxFee: 'No foreign transaction fee', cashAdvanceFee: '5% or $10, whichever is greater',
    lateFee: 'Up to $40', creditLimit: `${creditLimits[suffixIndex % creditLimits.length]} starting credit line, with higher limits available based on creditworthiness.`
  });
  const repayment = JSON.stringify({
    revolving: 'Yes', minimumPayment: '2% of balance or $25, whichever is greater',
    billingCycle: 'Monthly (28–31 days)', gracePeriod: 'Up to 25 days on new purchases', installments: 'Available on select purchases'
  });
  const rewards = JSON.stringify({
    points: `${multiplier}x points per $1 on everyday purchases`, dining: `${multiplier}x points at restaurants`,
    cashback: 'Not offered on this points-based card.', insurance: 'Purchase protection coverage',
    purchaseProtection: '90-day purchase protection', miles: 'Points transfer to select airline and hotel partners.'
  });
  const eligibility = JSON.stringify({
    minAge: '18 years', income: `Recommended minimum annual income: ${incomes[suffixIndex % incomes.length]}`,
    credit: 'Fair to good credit (650+)', residency: 'US residents',
    documents: 'Government-issued ID and proof of income', application: 'Apply online, by phone, or in-branch'
  });
  const technology = JSON.stringify({
    emv: 'Chip and PIN / chip and signature', contactless: brand.contactless, magstripe: 'Yes', pin: 'Yes',
    virtual: 'Digital card numbers available', wallets: brand.wallets, tokenization: brand.tokenization, online: brand.online
  });
  const geography = JSON.stringify({ regions: 'United States', internationalAcceptance: 'Accepted in 190+ countries and territories', restrictions: 'No additional restrictions.' });
  const features = JSON.stringify([`${multiplier}x points on everyday purchases`, 'Purchase protection', 'Zero liability on unauthorized transactions', '24/7 customer service']);

  const { lastInsertRowid: id } = db.prepare(`INSERT INTO card_products
    (slug,name,issuer_id,network_id,tier_id,brand,description,intended_users,purpose,status,country,currency,format,
     annual_fee_cents,apr_min,apr_max,features,financial,repayment,rewards,eligibility,technology,geography,
     is_demo,verification,created_at,updated_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,0,'Unverified',?,?)`).run(
    slug, name, issuerId, networkId, tierId, network.name,
    `A ${tierName.toLowerCase()}-tier ${network.name} card offering everyday rewards and standard protections.`,
    'Everyday spenders seeking a straightforward rewards card', 'Everyday spending and rewards', 'active',
    'US', 'USD', 'physical', annualFeeCents, aprMin, aprMax, features, financial, repayment, rewards, eligibility, technology, geography,
    now, now
  );
  db.prepare('INSERT INTO product_families(product_id,family_id) VALUES (?,?)').run(id, familyId);
  return id;
}

const tiers = db.prepare(`SELECT t.id,t.slug,t.name,
  (SELECT COUNT(*) FROM card_products p WHERE p.tier_id=t.id AND p.state='published') published
  FROM card_tiers t ORDER BY t.sort`).all();

let totalCreated = 0;
for (const tier of tiers) {
  const deficit = TARGET - tier.published;
  if (deficit <= 0) { console.log(`${tier.name}: already ${tier.published}, skipped`); continue; }
  const networkIds = ensureNetworkLink(tier.id);
  for (let i = 0; i < deficit; i++) {
    const networkId = networkIds[i % networkIds.length];
    createCard(networkId, tier.id, tier.name, i, totalCreated);
    totalCreated++;
  }
  console.log(`${tier.name}: +${deficit} cards (now ${TARGET})`);
}

db.exec('PRAGMA wal_checkpoint(TRUNCATE);');
db.close();
console.log(`Done. ${totalCreated} card(s) created.`);
