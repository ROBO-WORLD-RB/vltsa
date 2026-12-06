import 'dotenv/config';

const { DatabaseSync } = process.getBuiltinModule('node:sqlite');
const db = new DatabaseSync(process.env.CARDS_DATABASE_PATH ?? './data/cards.sqlite');

const BY_CATEGORY = {
  entry: {
    benefits: ['No or low annual fee', 'Core payment functionality with wide network acceptance', 'Straightforward eligibility for first-time cardholders', 'Fraud monitoring and real-time account alerts'],
    eligibility_note: 'Suited to first-time cardholders, students, and anyone building a payment history. Most entry tiers ask only for a valid ID and, where applicable, a modest income or account balance.'
  },
  mid: {
    benefits: ['Moderate annual fee offset by everyday rewards', 'Purchase protection and extended warranty coverage', 'Access to select travel and retail partner offers', 'Priority customer support channels'],
    eligibility_note: 'Typically suited to established cardholders with a steady income and a fair-to-good credit history, or an existing banking relationship with the issuer.'
  },
  premium: {
    benefits: ['Elevated rewards multipliers on travel, dining and everyday spend', 'Airport lounge access or travel credits at most issuers', 'Concierge service and premium travel insurance', 'Higher spending power with fewer transaction limits'],
    eligibility_note: 'Positioned for established professionals and frequent spenders, usually with good-to-excellent credit and a verifiable income.'
  },
  ultra: {
    benefits: ['Top-tier, largely uncapped rewards multipliers', 'Unlimited or near-unlimited airport lounge access worldwide', 'Dedicated relationship manager and 24/7 concierge', 'Premium lifestyle perks, with some tiers invitation-based'],
    eligibility_note: 'Reserved for high-net-worth individuals and top-tier spenders; several issuers require an existing premium banking relationship or a formal invitation.'
  },
  other: {
    benefits: ['Benefits vary by issuer and network for this product label'],
    eligibility_note: 'Eligibility is set by the issuing network and bank for this specific tier.'
  }
};

const rows = db.prepare('SELECT id, slug, category, benefits, eligibility_note FROM card_tiers').all();
const now = Date.now();
let updated = 0;
for (const r of rows) {
  const preset = BY_CATEGORY[r.category] ?? BY_CATEGORY.other;
  db.prepare('UPDATE card_tiers SET benefits=?, eligibility_note=?, updated_at=? WHERE id=?')
    .run(JSON.stringify(preset.benefits), preset.eligibility_note, now, r.id);
  updated++;
}
db.close();
console.log(`Updated ${updated} tier(s).`);
