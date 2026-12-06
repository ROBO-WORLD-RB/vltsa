import 'dotenv/config';
import { randomBytes } from 'node:crypto';

const { DatabaseSync } = process.getBuiltinModule('node:sqlite');
const db = new DatabaseSync(process.env.CARDS_DATABASE_PATH ?? './data/cards.sqlite');
const now = Date.now();

const slugBase = s => String(s).toLowerCase().normalize('NFKD').replace(/[^\w\s-]/g, '').trim().replace(/[\s_]+/g, '-').replace(/-+/g, '-');
const uniqueSlug = base => { let s; do { s = `${base}-${randomBytes(3).toString('hex')}`; } while (db.prepare('SELECT 1 FROM card_products WHERE slug=?').get(s)); return s; };
const idOf = (table, slug) => db.prepare(`SELECT id FROM ${table} WHERE slug=?`).get(slug)?.id;

// ---- issuers: keep the existing one, add three more for variety ----
const NEW_ISSUERS = [
  ['Meridian Bank', 'commercial_bank', 'US', 'Meridian Bank issues premium credit and charge cards for established professionals and frequent travelers.'],
  ['Northgate Financial', 'digital_bank', 'US', 'Northgate Financial is a digital-first bank issuing premium cards with fast, app-based account management.'],
  ['Clearwater Trust', 'financial_institution', 'US', 'Clearwater Trust issues premium and private-banking cards for high-net-worth clients.']
];
for (const [name, type, country, description] of NEW_ISSUERS) {
  if (db.prepare('SELECT 1 FROM card_issuers WHERE name=?').get(name)) continue;
  const slug = uniqueSlug(slugBase(name));
  db.prepare(`INSERT INTO card_issuers(slug,name,type,country,description,verification,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?)`)
    .run(slug, name, type, country, description, 'Unverified', now, now);
}
const issuerIds = db.prepare('SELECT id FROM card_issuers ORDER BY id').all().map(r => r.id);

const NETWORK_BRAND = {
  visa: { contactless: 'Visa Paywave', wallets: 'Apple Pay, Google Pay, Samsung Pay', tokenization: 'Visa Token Service', online: 'Verified by Visa (3D Secure 2.0)' },
  mastercard: { contactless: 'Mastercard Contactless', wallets: 'Apple Pay, Google Pay, Samsung Pay, Garmin Pay', tokenization: 'Mastercard Digital Enablement Service', online: 'Mastercard Identity Check (3D Secure 2.0)' },
  'american-express': { contactless: 'American Express Contactless', wallets: 'Apple Pay, Google Pay, Samsung Pay', tokenization: 'American Express Token Service', online: 'SafeKey® (3D Secure 2.0)' },
  unionpay: { contactless: 'UnionPay QuickPass', wallets: 'Apple Pay, Google Pay, UnionPay Mobile QuickPass', tokenization: 'UnionPay Token Service', online: 'UnionPay SecurePlus (3D Secure)' },
  jcb: { contactless: 'J/Speedy', wallets: 'Apple Pay, Google Pay', tokenization: 'JCB Token Service', online: 'J/Secure (3D Secure)' },
  rupay: { contactless: 'RuPay Contactless', wallets: 'Google Pay, Paytm', tokenization: 'RuPay Token Service', online: 'RuPay Secure (3D Secure)' }
};

const SUFFIXES = ['Odyssey', 'Horizon', 'Vantage', 'Apex', 'Meridian', 'Summit', 'Pinnacle', 'Journey', 'Nova', 'Zenith',
  'Atlas', 'Quantum', 'Sterling', 'Crest', 'Voyager', 'Element', 'Ascend', 'Prime', 'Elevate', 'Legacy'];

// Every premium-category tier that is actually linked to at least one network.
const COMBOS = db.prepare(`
  SELECT n.slug net_slug, n.name net_name, t.slug tier_slug, t.id tier_id, t.name tier_name, n.id net_id
  FROM network_tiers nt JOIN card_networks n ON n.id=nt.network_id JOIN card_tiers t ON t.id=nt.tier_id
  WHERE t.category='premium' GROUP BY n.id, t.id`).all();

let created = 0;
for (const combo of COMBOS) {
  const brand = NETWORK_BRAND[combo.net_slug] ?? NETWORK_BRAND.visa;
  const familyId = idOf('card_families', 'credit');
  const travelFamilyId = idOf('card_families', 'travel');
  for (let i = 0; i < 20; i++) {
    const name = `${combo.net_name} ${combo.tier_name} ${SUFFIXES[i]}`;
    const slug = uniqueSlug(slugBase(name));
    const issuerId = issuerIds[(created + i) % issuerIds.length];
    const annualFeeCents = 15000 + i * 2500; // $150 .. $625
    const aprMin = Math.round((14.99 + (i % 5)) * 100) / 100;
    const aprMax = Math.round((aprMin + 6 + (i % 3)) * 100) / 100;
    const creditLimits = ['$20,000', '$25,000', '$30,000', '$35,000', '$40,000'];
    const incomes = ['$60,000', '$75,000', '$90,000', '$100,000'];
    const multiplier = 1.5 + (i % 4) * 0.5;

    const financial = JSON.stringify({
      monthlyFee: 'No monthly fee.',
      introApr: 'No introductory APR offer currently available.',
      foreignTxFee: 'No foreign transaction fee',
      cashAdvanceFee: '5% or $10, whichever is greater',
      lateFee: 'Up to $40',
      creditLimit: `${creditLimits[i % creditLimits.length]} starting credit line, with higher limits available based on creditworthiness.`
    });
    const repayment = JSON.stringify({
      revolving: 'Yes', minimumPayment: '2% of balance or $25, whichever is greater',
      billingCycle: 'Monthly (28–31 days)', gracePeriod: 'Up to 25 days on new purchases',
      installments: 'Available on select purchases'
    });
    const rewards = JSON.stringify({
      points: `${multiplier}x points per $1 on travel and dining, 1x on all other purchases`,
      travel: `${multiplier}x points on travel purchases`,
      dining: `${multiplier}x points at restaurants worldwide`,
      lounge: 'Priority Pass airport lounge access',
      concierge: '24/7 premium concierge service',
      insurance: 'Travel accident, trip cancellation and baggage delay coverage',
      purchaseProtection: '90-day purchase protection',
      cashback: 'Not offered on this points-based card.',
      miles: 'Points transfer to 10+ airline and hotel partners.'
    });
    const eligibility = JSON.stringify({
      minAge: '18 years', income: `Recommended minimum annual income: ${incomes[i % incomes.length]}`,
      credit: 'Good to excellent credit (700+)', residency: 'US residents',
      documents: 'Government-issued ID and proof of income', application: 'Apply online, by phone, or in-branch'
    });
    const technology = JSON.stringify({
      emv: 'Chip and PIN / chip and signature', contactless: brand.contactless, magstripe: 'Yes', pin: 'Yes',
      virtual: 'Digital card numbers available', wallets: brand.wallets, tokenization: brand.tokenization, online: brand.online
    });
    const geography = JSON.stringify({ regions: 'United States', internationalAcceptance: 'Accepted in 190+ countries and territories', restrictions: 'No additional restrictions.' });
    const features = JSON.stringify([
      `${multiplier}x points on travel and dining`, 'Priority Pass airport lounge access', 'Travel insurance coverage',
      'Purchase protection', 'Zero liability on unauthorized transactions', '24/7 premium concierge service'
    ]);

    const { lastInsertRowid: id } = db.prepare(`INSERT INTO card_products
      (slug,name,issuer_id,network_id,tier_id,brand,description,intended_users,purpose,status,country,currency,format,
       annual_fee_cents,apr_min,apr_max,features,financial,repayment,rewards,eligibility,technology,geography,
       is_demo,verification,created_at,updated_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,0,'Unverified',?,?)`).run(
      slug, name, issuerId, combo.net_id, combo.tier_id, combo.net_name,
      `A ${combo.tier_name.toLowerCase()}-tier ${combo.net_name} card offering elevated rewards, travel protections and premium service for frequent spenders.`,
      'Frequent travelers and high spenders seeking premium rewards', 'Premium rewards and travel benefits', 'active',
      'US', 'USD', 'physical', annualFeeCents, aprMin, aprMax, features, financial, repayment, rewards, eligibility, technology, geography,
      now, now
    );

    db.prepare('INSERT INTO product_families(product_id,family_id) VALUES (?,?)').run(id, familyId);
    if (['world', 'signature', 'diamond'].includes(combo.tier_slug) && travelFamilyId)
      db.prepare('INSERT INTO product_families(product_id,family_id) VALUES (?,?)').run(id, travelFamilyId);

    created++;
  }
  console.log(`${combo.net_name} ${combo.tier_name}: 20 cards created`);
}

db.close();
console.log(`Done. ${created} card(s) created across ${COMBOS.length} tier/network combo(s).`);
