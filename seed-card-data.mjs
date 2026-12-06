import 'dotenv/config';
import { cardsStore } from './cards-store.mjs';
import path from 'path';

const db = cardsStore(process.env.CARDS_DATABASE_PATH ?? './data/cards.sqlite');

const CARDS = {
  'demo-visa-platinum': {
    description: 'A premium rewards credit card offering elevated points on everyday spending, comprehensive travel protections, and global acceptance through the Visa network.',
    intended_users: 'Frequent travelers and high spenders seeking premium rewards',
    purpose: 'Premium rewards and travel benefits',
    features: JSON.stringify(['2x points on travel and dining', '1x point on all other purchases', 'Travel insurance coverage', 'Purchase protection', 'Zero liability on unauthorized transactions', 'Global acceptance in 200+ countries', '24/7 Visa Platinum Concierge']),
    annual_fee_cents: 9500,
    apr_min: 15.99,
    apr_max: 24.99,
    financial: JSON.stringify({ foreignTxFee: '3% of transaction amount', cashAdvanceFee: '5% or $10, whichever is greater', lateFee: 'Up to $40', creditLimit: 'Subject to creditworthiness' }),
    repayment: JSON.stringify({ revolving: 'Yes', minimumPayment: '2% of balance or $25, whichever is greater', billingCycle: 'Monthly (28–31 days)', gracePeriod: 'Up to 25 days on new purchases', installments: 'Available on select purchases' }),
    rewards: JSON.stringify({ points: '1–2x points per $1 spent', travel: '2x points on all travel purchases', dining: '2x points at restaurants worldwide', lounge: 'Priority Pass airport lounge access', concierge: '24/7 Visa Platinum Concierge', insurance: 'Travel accident, trip cancellation, baggage delay coverage', purchaseProtection: '90-day purchase protection', shopping: 'Extended warranty on eligible purchases' }),
    eligibility: JSON.stringify({ minAge: '18 years', income: 'Recommended minimum annual income: $40,000', credit: 'Good to excellent credit (700+)', residency: 'US residents', documents: 'Government-issued ID and proof of income', application: 'Apply online, by phone, or in-branch' }),
    technology: JSON.stringify({ emv: 'Chip and PIN / chip and signature', contactless: 'Visa Paywave', magstripe: 'Yes', pin: 'Yes', virtual: 'Digital card numbers available', wallets: 'Apple Pay, Google Pay, Samsung Pay', tokenization: 'Visa Token Service', online: 'Verified by Visa (3D Secure 2.0)' }),
    geography: JSON.stringify({ regions: 'United States', internationalAcceptance: 'Accepted in 200+ countries and territories', restrictions: null })
  },
  'demo-visa-classic-debit': {
    description: 'An everyday debit card linked directly to your checking account, offering broad acceptance and real-time spending control wherever Visa is accepted worldwide.',
    intended_users: 'Everyday consumers managing day-to-day spending without credit',
    purpose: 'Everyday spending, bill payments, and ATM access',
    features: JSON.stringify(['No annual fee', 'Linked directly to checking account', 'Real-time transaction alerts', 'Global ATM access', 'Online and mobile banking integration', 'Contactless tap-to-pay', 'Zero liability on unauthorized transactions']),
    annual_fee_cents: 0,
    apr_min: null,
    apr_max: null,
    financial: JSON.stringify({ monthlyFee: 'No monthly fee', foreignTxFee: '1% of transaction amount', cashAdvanceFee: 'Standard ATM fees may apply', otherFees: 'Out-of-network ATM: $2.50 per withdrawal', creditLimit: null }),
    rewards: JSON.stringify({ cashback: null, points: null, other: 'No rewards program — spends directly from account balance' }),
    eligibility: JSON.stringify({ minAge: '18 years (or 16 with parental co-signer)', income: 'No minimum income requirement', credit: 'No credit check — linked to deposit account', residency: 'US residents with a valid checking account', documents: 'Government-issued ID', application: 'Open an account online or at a branch' }),
    technology: JSON.stringify({ emv: 'Chip and PIN', contactless: 'Visa Paywave', magstripe: 'Yes', pin: 'Yes', virtual: 'Digital card available via mobile banking app', wallets: 'Apple Pay, Google Pay, Samsung Pay', tokenization: 'Visa Token Service', online: 'Verified by Visa' }),
    geography: JSON.stringify({ regions: 'United States', internationalAcceptance: 'Accepted in 200+ countries and territories', restrictions: 'Some ATM networks may charge additional fees abroad' })
  },
  'demo-mastercard-world-elite': {
    description: 'The pinnacle of the Mastercard portfolio — delivering unmatched travel privileges, premium rewards, and exclusive concierge services for the most discerning cardholders worldwide.',
    intended_users: 'High-net-worth individuals, luxury travelers, and frequent international business travelers',
    purpose: 'Ultra-premium travel, lifestyle, and rewards',
    features: JSON.stringify(['3x points on travel and dining', '2x points on all other purchases', 'Unlimited airport lounge access in 1,300+ locations', '$300 annual travel credit', 'Luxury hotel upgrades and benefits', '24/7 World Elite Mastercard Concierge', 'Comprehensive travel insurance package', 'No foreign transaction fees']),
    annual_fee_cents: 45000,
    apr_min: 18.99,
    apr_max: 27.99,
    financial: JSON.stringify({ foreignTxFee: 'No foreign transaction fee', cashAdvanceFee: '5% or $10, whichever is greater', lateFee: 'Up to $40', otherFees: '$45 returned payment fee', creditLimit: 'High credit limit — subject to creditworthiness' }),
    repayment: JSON.stringify({ revolving: 'Yes', minimumPayment: '2% of balance or $35, whichever is greater', billingCycle: 'Monthly (28–31 days)', gracePeriod: 'Up to 25 days on new purchases', installments: 'Available on select purchases' }),
    rewards: JSON.stringify({ points: '2–3x Mastercard Rewards points per $1', travel: '3x points on all travel and airline purchases', dining: '3x points at restaurants worldwide', lounge: 'Unlimited access to 1,300+ lounges via LoungeKey', concierge: '24/7 World Elite personal concierge service', insurance: 'Trip cancellation, interruption, delay, lost baggage, emergency medical', purchaseProtection: '120-day purchase protection, extended warranty', hotel: 'Complimentary room upgrades and late checkout at luxury properties', shopping: 'Exclusive shopping and entertainment access' }),
    eligibility: JSON.stringify({ minAge: '21 years', income: 'Minimum annual income: $100,000', credit: 'Excellent credit required (750+)', residency: 'US residents', documents: 'Government-issued ID, proof of income, proof of assets', application: 'By invitation or via premium banking relationships' }),
    technology: JSON.stringify({ emv: 'Chip and PIN / chip and signature', contactless: 'Mastercard Contactless', magstripe: 'Yes', pin: 'Yes', virtual: 'Virtual card numbers for online purchases', wallets: 'Apple Pay, Google Pay, Samsung Pay, Garmin Pay', tokenization: 'Mastercard Digital Enablement Service', online: 'Mastercard Identity Check (3D Secure 2.0)' }),
    geography: JSON.stringify({ regions: 'United States and international', internationalAcceptance: 'Accepted in 210+ countries and territories', restrictions: null })
  },
  'demo-mastercard-prepaid': {
    description: 'A flexible prepaid card accepted everywhere Mastercard is accepted. Load funds, control your budget, and spend online or in-store — no bank account, credit check, or monthly fees required.',
    intended_users: 'Budget-conscious consumers, travelers, gifting, those without traditional banking access',
    purpose: 'Budgeted spending, travel money, and online purchases',
    features: JSON.stringify(['No credit check required', 'Load funds instantly via bank transfer or cash', 'Accepted online and in-store worldwide', 'Mobile wallet compatible', 'Virtual card numbers for secure online shopping', 'Real-time balance updates via app', 'No overdraft — spend only what you load']),
    annual_fee_cents: 0,
    apr_min: null,
    apr_max: null,
    financial: JSON.stringify({ monthlyFee: 'No monthly fee', foreignTxFee: '2.5% of transaction amount when used abroad', cashAdvanceFee: 'ATM withdrawal: $2 per transaction', otherFees: 'Card loading fee may apply depending on method', creditLimit: null }),
    rewards: JSON.stringify({ cashback: null, points: null, other: 'No rewards program — prepaid spending card' }),
    eligibility: JSON.stringify({ minAge: '18 years (or with parental consent)', income: 'No income requirement', credit: 'No credit check', residency: 'Available to US residents', documents: 'Government-issued ID required for loads above $500', application: 'Available online, in-store, or at participating retailers' }),
    technology: JSON.stringify({ emv: 'Chip and PIN', contactless: 'Mastercard Contactless', magstripe: 'Yes', pin: 'Yes', virtual: 'Yes — virtual card numbers included', wallets: 'Apple Pay, Google Pay', tokenization: 'Mastercard Digital Enablement Service', online: 'Mastercard Identity Check' }),
    geography: JSON.stringify({ regions: 'United States', internationalAcceptance: 'Accepted in 210+ countries and territories worldwide', restrictions: 'Some ATM networks and international merchants may decline prepaid cards' })
  },
  'demo-amex-gold': {
    description: 'An iconic charge card for those who demand more. Earn Membership Rewards® points on dining and everyday shopping, enjoy premium lifestyle credits, and carry the global prestige of American Express Gold.',
    intended_users: 'Food lovers, frequent diners, grocery shoppers, and lifestyle-focused professionals',
    purpose: 'Dining rewards, everyday spending, and lifestyle benefits',
    features: JSON.stringify(['4x Membership Rewards® points at restaurants worldwide', '4x points at U.S. supermarkets (up to $25,000/year, then 1x)', '3x points on flights booked directly with airlines or via amextravel.com', '$120 annual dining credit at select partners', '$120 annual Uber Cash', 'No foreign transaction fees', 'No preset spending limit']),
    annual_fee_cents: 25000,
    apr_min: null,
    apr_max: null,
    financial: JSON.stringify({ foreignTxFee: 'No foreign transaction fee', lateFee: '2.99% of past due amount or $40, whichever is greater', otherFees: 'No overlimit fee (charge card — balance due in full)', creditLimit: 'No preset spending limit — based on spending patterns and financial profile' }),
    repayment: JSON.stringify({ revolving: 'No — charge card requires payment in full', fullBalance: 'Full balance due each billing cycle', billingCycle: 'Monthly', gracePeriod: 'None — full balance due on statement closing', installments: 'Pay Over Time option available on eligible charges' }),
    rewards: JSON.stringify({ points: '1–4x Membership Rewards® points per $1', dining: '4x points at restaurants worldwide', shopping: '4x points at U.S. supermarkets', travel: '3x points on flights booked direct with airlines', concierge: 'American Express Global Assist® Hotline', insurance: 'Baggage insurance, global assist, car rental loss and damage', purchaseProtection: 'Purchase protection for 90 days, return protection for 90 days', lounge: 'Airport lounge access available via add-on', other: '$120 dining credit + $120 Uber Cash annually' }),
    eligibility: JSON.stringify({ minAge: '18 years', income: 'No stated minimum — must demonstrate ability to pay full balance monthly', credit: 'Good to excellent credit recommended (680+)', residency: 'US residents', documents: 'Government-issued ID, Social Security Number', application: 'Apply online at americanexpress.com' }),
    technology: JSON.stringify({ emv: 'Chip and PIN / chip and signature', contactless: 'American Express Contactless', magstripe: 'Yes', pin: 'Yes', virtual: 'Virtual card numbers via Amex website', wallets: 'Apple Pay, Google Pay, Samsung Pay', tokenization: 'American Express Token Service', online: 'SafeKey® (3D Secure 2.0)' }),
    geography: JSON.stringify({ regions: 'United States', internationalAcceptance: 'Accepted at 160+ countries, 100+ million merchants worldwide', restrictions: 'Acceptance lower than Visa or Mastercard in some regions — check before traveling' })
  },
  'demo-unionpay-diamond': {
    description: 'An elite credit card for the global traveler, delivering accelerated rewards on international spending, unlimited lounge access, and comprehensive premium privileges — backed by the world\'s largest card network by transaction volume.',
    intended_users: 'High-net-worth individuals, frequent Asia-Pacific travelers, and international business executives',
    purpose: 'Elite travel rewards, premium lifestyle, and global acceptance',
    features: JSON.stringify(['5x points on international spending', '3x points on domestic spending', 'Unlimited airport lounge access in 1,000+ UnionPay Diamond lounges', 'Dedicated Diamond relationship manager', 'Comprehensive travel and life insurance', 'Global emergency card replacement within 24 hours', 'Priority airport meet-and-greet services', 'Exclusive dining and luxury lifestyle privileges']),
    annual_fee_cents: 30000,
    apr_min: 15.99,
    apr_max: 22.99,
    financial: JSON.stringify({ foreignTxFee: 'No foreign transaction fee on UnionPay network', cashAdvanceFee: '3% of amount or $10, whichever is greater', lateFee: 'Up to $38', otherFees: '$30 returned payment fee', creditLimit: 'High credit limit — individually set' }),
    repayment: JSON.stringify({ revolving: 'Yes', minimumPayment: '2% of balance or $20, whichever is greater', billingCycle: 'Monthly (28–31 days)', gracePeriod: 'Up to 25 days on purchases', installments: '0% installment plans available at select merchants' }),
    rewards: JSON.stringify({ points: '3–5x UnionPay points per transaction', travel: '5x points on all international purchases', lounge: 'Unlimited access to 1,000+ UnionPay Diamond lounges globally', concierge: '24/7 Diamond personal concierge service', insurance: 'Travel accident, medical evacuation, trip delay, lost luggage', purchaseProtection: '180-day purchase protection', hotel: 'Complimentary upgrades and benefits at luxury hotel partners', dining: 'Premium dining privileges at Michelin-starred restaurants worldwide', other: 'Global emergency assistance in 190+ countries' }),
    eligibility: JSON.stringify({ minAge: '18 years', income: 'Minimum annual income: $80,000', credit: 'Excellent credit required', residency: 'Available in select markets — international applications accepted', documents: 'Government-issued ID, proof of income, proof of assets', application: 'By invitation from participating UnionPay member banks' }),
    technology: JSON.stringify({ emv: 'Chip and PIN', contactless: 'UnionPay QuickPass', magstripe: 'Yes', pin: 'Yes', virtual: 'Virtual card available', wallets: 'Apple Pay, Google Pay, UnionPay Mobile QuickPass', tokenization: 'UnionPay Token Service', online: 'UnionPay SecurePlus (3D Secure)' }),
    geography: JSON.stringify({ regions: 'Global — primary markets in Asia-Pacific', internationalAcceptance: 'Accepted in 180+ countries and regions, 70+ million merchants', restrictions: null })
  }
};

const { DatabaseSync } = process.getBuiltinModule('node:sqlite');
const rawDb = new DatabaseSync(process.env.CARDS_DATABASE_PATH ?? './data/cards.sqlite');

for (const [slug, data] of Object.entries(CARDS)) {
  const row = rawDb.prepare('SELECT id FROM card_products WHERE slug=?').get(slug);
  if (!row) { console.log(`SKIP (not found): ${slug}`); continue; }
  const keys = Object.keys(data);
  rawDb.prepare(`UPDATE card_products SET ${keys.map(k => k+'=?').join(',')}, updated_at=? WHERE id=?`)
    .run(...keys.map(k => data[k]), Date.now(), row.id);
  console.log(`Updated: ${slug}`);
}

rawDb.close();
console.log('Done.');
