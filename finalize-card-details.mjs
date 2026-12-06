import 'dotenv/config';

const { DatabaseSync } = process.getBuiltinModule('node:sqlite');
const db = new DatabaseSync(process.env.CARDS_DATABASE_PATH ?? './data/cards.sqlite');

const get = (slug) => {
  const row = db.prepare('SELECT * FROM card_products WHERE slug=?').get(slug);
  if (!row) return null;
  const parsed = { ...row };
  for (const k of ['financial', 'repayment', 'rewards', 'eligibility', 'technology', 'geography', 'features']) {
    try { parsed[k] = row[k] == null ? null : JSON.parse(row[k]); } catch { parsed[k] = null; }
  }
  return parsed;
};

// Locked until purchase — the paywall hook. These two fields stay null on purpose so the UI
// shows "Unlock card to view full details" and the Get Card button has something to sell.
const LOCKED = { official_url: null, application_info: null };

const PATCH = {
  'demo-visa-platinum': {
    brand: 'Visa',
    financial: { creditLimit: '$25,000 starting credit line, with higher limits available based on creditworthiness and income verification.' },
    rewards: { cashback: 'Not offered on this points-based card.', miles: 'Points transfer to 12+ airline and hotel loyalty partners at a 1:1 ratio.' },
    geography: { restrictions: 'No additional restrictions.' }
  },
  'demo-visa-classic-debit': {
    brand: 'Visa',
    financial: { otherFees: 'Out-of-network ATM: $2.50 per withdrawal · Everyday spending power up to $8,000, based on your linked checking account balance.' },
    rewards: { miles: 'Not applicable — this account draws directly from your checking balance.', hotel: 'Not applicable.', travel: 'Not applicable.', lounge: 'Not applicable.', concierge: 'Not applicable.', insurance: 'Not applicable.', purchaseProtection: 'Not applicable.', dining: 'Not applicable.', shopping: 'Not applicable.' }
  },
  'demo-mastercard-world-elite': {
    brand: 'Mastercard',
    financial: { creditLimit: '$50,000 starting credit line for World Elite cardholders, with individually assessed increases.' },
    rewards: { cashback: 'Not offered on this points-based card.', miles: 'Points transfer to 15+ airline and hotel partners.' },
    geography: { restrictions: 'No additional restrictions.' }
  },
  'demo-mastercard-prepaid': {
    brand: 'Mastercard',
    financial: { otherFees: 'Card loading fee may apply depending on method · Maximum loadable balance: $8,000, refillable at any time.' },
    rewards: { miles: 'Not applicable — this is a prepaid spending card.', hotel: 'Not applicable.', travel: 'Not applicable.', lounge: 'Not applicable.', concierge: 'Not applicable.', insurance: 'Not applicable.', purchaseProtection: 'Not applicable.', dining: 'Not applicable.', shopping: 'Not applicable.' }
  },
  'demo-amex-gold': {
    brand: 'American Express',
    financial: { creditLimit: 'Dynamic spending power, typically $15,000–$30,000, based on your card use, payment history and financial profile. No preset spending limit.' },
    rewards: { cashback: 'Not offered on this points-based card.', miles: 'Membership Rewards® points transfer to 20+ airline and hotel partners.' }
  },
  'demo-unionpay-diamond': {
    brand: 'UnionPay',
    financial: { creditLimit: '$35,000 starting credit line for Diamond cardholders, with individually assessed increases.' },
    rewards: { cashback: 'Not offered on this points-based card.', miles: 'Points transfer to partner airline programs across Asia-Pacific.' }
  }
};

const now = Date.now();
for (const [slug, patch] of Object.entries(PATCH)) {
  const row = get(slug);
  if (!row) { console.log('SKIP (not found):', slug); continue; }
  const merged = { ...row, ...LOCKED };
  for (const [col, obj] of Object.entries(patch)) {
    if (col === 'brand') { merged.brand = obj; continue; }
    merged[col] = { ...(row[col] ?? {}), ...obj };
  }
  db.prepare(`UPDATE card_products SET brand=?, financial=?, rewards=?, geography=?, official_url=?, application_info=?, updated_at=? WHERE slug=?`).run(
    merged.brand,
    JSON.stringify(merged.financial),
    JSON.stringify(merged.rewards),
    JSON.stringify(merged.geography),
    merged.official_url,
    merged.application_info,
    now,
    slug
  );
  console.log('Updated:', slug);
}
db.close();
console.log('Done.');
