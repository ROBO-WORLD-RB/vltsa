// Reference taxonomy for the Cards Directory. This is structure, not verified product data:
// every network and tier is seeded as "Unverified" until an admin records a source.
// No issuers, products, fees, rates or official artwork are seeded here.

export const FAMILIES = [
  // [slug, name, group, payment_support, description]
  ['credit', 'Credit Cards', 'Financial and payment structures', 'yes', 'Revolving or deferred-payment cards issued against a credit line.'],
  ['debit', 'Debit Cards', 'Financial and payment structures', 'yes', 'Cards that draw directly on a deposit account.'],
  ['prepaid', 'Prepaid Cards', 'Financial and payment structures', 'yes', 'Cards loaded with funds before use.'],
  ['charge', 'Charge Cards', 'Financial and payment structures', 'yes', 'Cards whose balance is due in full each billing cycle.'],
  ['secured', 'Secured Cards', 'Financial and payment structures', 'yes', 'Cards backed by a deposit. A secured card can also be a credit card.'],
  ['stored-value', 'Stored-Value Cards', 'Financial and payment structures', 'yes', 'Cards that hold a stored monetary balance.'],
  ['corporate', 'Corporate Cards', 'Business and organizational cards', 'yes', 'Cards issued to organizations for employee spending.'],
  ['commercial', 'Commercial Cards', 'Business and organizational cards', 'yes', 'Cards designed for business and procurement spending.'],
  ['purchasing', 'Purchasing Cards', 'Business and organizational cards', 'yes', 'Cards used to pay suppliers for goods and services.'],
  ['fleet', 'Fleet Cards', 'Business and organizational cards', 'yes', 'Cards for vehicle fuel and maintenance spending.'],
  ['business-expense', 'Business Expense Cards', 'Business and organizational cards', 'yes', 'Cards for managing and controlling business expenses.'],
  ['virtual', 'Virtual Cards', 'Digital and specialized cards', 'yes', 'Card numbers issued digitally, with or without a physical card.'],
  ['travel', 'Travel Cards', 'Digital and specialized cards', 'yes', 'Cards designed for spending abroad or travel benefits.'],
  ['gift', 'Gift Cards', 'Digital and specialized cards', 'limited', 'Open-loop or closed-loop cards sold for gifting.'],
  ['payroll', 'Payroll Cards', 'Digital and specialized cards', 'yes', 'Cards used to pay wages without a bank account.'],
  ['healthcare-benefits', 'Healthcare and Benefits Cards', 'Digital and specialized cards', 'limited', 'Cards for health spending accounts and benefit programmes.'],
  ['campus-student', 'Campus and Student Cards', 'Digital and specialized cards', 'limited', 'Student credentials that may also carry payment functions.'],
  ['government', 'Government and Public-Service Cards', 'Digital and specialized cards', 'limited', 'Cards issued for public benefits and services.'],
  ['fuel', 'Fuel Cards', 'Digital and specialized cards', 'limited', 'Cards accepted at fuel networks.'],
  ['transit', 'Transit and Transportation Cards', 'Digital and specialized cards', 'limited', 'Fare cards, often closed-loop.'],
  ['loyalty-membership', 'Loyalty and Membership Cards', 'Digital and specialized cards', 'no', 'Identification or rewards credentials. They do not support payment transactions by themselves.'],
  ['retail-store', 'Retail and Store Cards', 'Digital and specialized cards', 'limited', 'Private-label or closed-loop cards tied to a retailer.']
];

const ALL = ['credit', 'debit', 'prepaid', 'charge', 'secured', 'stored-value', 'corporate', 'commercial', 'purchasing', 'fleet',
  'business-expense', 'virtual', 'travel', 'gift', 'payroll', 'healthcare-benefits', 'campus-student', 'government', 'fuel', 'retail-store'];

// [slug, name, originCountry, countries, website, classification, families, description, availability]
// classification: global_network | regional_scheme | domestic_scheme | processing_arrangement
export const NETWORKS = [
  ['visa', 'Visa', 'US', ['Worldwide'], 'https://www.visa.com', 'global_network', ALL.filter(f => f !== 'charge'), 'Global payment network.', 'active'],
  ['mastercard', 'Mastercard', 'US', ['Worldwide'], 'https://www.mastercard.com', 'global_network', ALL.filter(f => f !== 'charge'), 'Global payment network.', 'active'],
  ['american-express', 'American Express', 'US', ['Worldwide'], 'https://www.americanexpress.com', 'global_network',
    ['credit', 'charge', 'prepaid', 'corporate', 'commercial', 'purchasing', 'business-expense', 'virtual', 'travel', 'gift'], 'Global payment network that also issues cards directly.', 'active'],
  ['discover', 'Discover', 'US', ['US'], 'https://www.discover.com', 'global_network', ['credit', 'debit', 'prepaid', 'secured', 'campus-student'], 'Payment network with principal operations in the United States.', 'active'],
  ['unionpay', 'UnionPay', 'CN', ['Worldwide'], 'https://www.unionpayintl.com', 'global_network', ['credit', 'debit', 'prepaid', 'virtual', 'travel'], 'Payment network originating in China.', 'active'],
  ['jcb', 'JCB', 'JP', ['Worldwide'], 'https://www.global.jcb', 'global_network', ['credit', 'debit', 'prepaid', 'corporate', 'commercial'], 'Payment network originating in Japan.', 'active'],
  ['diners-club', 'Diners Club International', 'US', ['Worldwide'], 'https://www.dinersclub.com', 'global_network', ['credit', 'charge', 'corporate', 'travel', 'prepaid'], 'Global payment network.', 'active'],
  ['rupay', 'RuPay', 'IN', ['IN'], 'https://www.rupay.co.in', 'domestic_scheme', ['credit', 'debit', 'prepaid', 'transit', 'travel'], 'Domestic payment scheme of India.', 'active'],
  ['elo', 'Elo', 'BR', ['BR'], 'https://www.elo.com.br', 'domestic_scheme', ['credit', 'debit', 'prepaid'], 'Domestic payment scheme of Brazil.', 'active'],
  ['mir', 'Mir', 'RU', ['RU'], 'https://mironline.ru', 'domestic_scheme', ['credit', 'debit', 'prepaid'], 'Domestic payment scheme of Russia.', 'active'],
  ['troy', 'Troy', 'TR', ['TR'], 'https://www.troyodeme.com', 'domestic_scheme', ['credit', 'debit', 'prepaid'], 'Domestic payment scheme of Turkey.', 'active'],
  ['verve', 'Verve', 'NG', ['NG'], 'https://www.verveworldwide.com', 'regional_scheme', ['debit', 'prepaid', 'credit'], 'Payment scheme originating in Nigeria.', 'active'],
  ['eftpos', 'eftpos', 'AU', ['AU'], 'https://www.eftposaustralia.com.au', 'domestic_scheme', ['debit'], 'Domestic debit scheme of Australia.', 'active'],
  ['cartes-bancaires', 'Cartes Bancaires', 'FR', ['FR'], 'https://www.cartes-bancaires.com', 'domestic_scheme', ['credit', 'debit'], 'Domestic card scheme of France, usually co-badged with an international network.', 'active'],
  ['interac', 'Interac', 'CA', ['CA'], 'https://www.interac.ca', 'domestic_scheme', ['debit'], 'Domestic debit scheme of Canada. It does not offer credit products.', 'active'],
  ['mada', 'mada', 'SA', ['SA'], 'https://www.mada.com.sa', 'domestic_scheme', ['debit', 'prepaid'], 'Domestic debit scheme of Saudi Arabia.', 'active'],
  ['bc-card', 'BC Card', 'KR', ['KR'], 'https://www.bccard.com', 'processing_arrangement', ['credit', 'debit'], 'Korean card company and processing arrangement.', 'active'],
  ['nets', 'NETS', 'SG', ['SG'], 'https://www.nets.com.sg', 'processing_arrangement', ['debit', 'prepaid', 'transit'], 'Payments and processing provider in Singapore.', 'active'],
  ['girocard', 'girocard', 'DE', ['DE'], 'https://www.girocard.eu', 'domestic_scheme', ['debit'], 'Domestic debit scheme of Germany.', 'active'],
  ['bancontact', 'Bancontact', 'BE', ['BE'], 'https://www.bancontact.com', 'domestic_scheme', ['debit'], 'Domestic debit scheme of Belgium.', 'active'],
  ['dankort', 'Dankort', 'DK', ['DK'], 'https://www.nets.eu', 'domestic_scheme', ['debit'], 'Domestic debit scheme of Denmark.', 'active'],
  ['multibanco', 'Multibanco', 'PT', ['PT'], 'https://www.sibs.com', 'domestic_scheme', ['debit'], 'Domestic interbank network of Portugal.', 'active'],
  ['knet', 'KNET', 'KW', ['KW'], 'https://www.knet.com.kw', 'domestic_scheme', ['debit'], 'Domestic debit network of Kuwait.', 'active'],
  ['benefit', 'Benefit', 'BH', ['BH'], 'https://www.benefit.bh', 'domestic_scheme', ['debit'], 'Domestic payment network of Bahrain.', 'active'],
  ['humo', 'HUMO', 'UZ', ['UZ'], 'https://humocard.uz', 'domestic_scheme', ['debit', 'prepaid'], 'Domestic payment scheme of Uzbekistan.', 'active'],
  ['uzcard', 'Uzcard', 'UZ', ['UZ'], 'https://uzcard.uz', 'domestic_scheme', ['debit', 'prepaid'], 'Domestic payment scheme of Uzbekistan.', 'active']
];

// [slug, name, category, sort, color1, color2]
export const TIERS = [
  ['basic', 'Basic', 'entry', 10, '#64748b', '#334155'], ['classic', 'Classic', 'entry', 20, '#3b82f6', '#1e3a8a'],
  ['standard', 'Standard', 'entry', 30, '#475569', '#1e293b'], ['entry', 'Entry', 'entry', 40, '#0ea5e9', '#0c4a6e'],
  ['green', 'Green', 'entry', 45, '#22c55e', '#14532d'],
  ['silver', 'Silver', 'mid', 50, '#cbd5e1', '#64748b'], ['gold', 'Gold', 'mid', 60, '#fcd34d', '#b45309'],
  ['titanium', 'Titanium', 'mid', 70, '#94a3b8', '#334155'], ['preferred', 'Preferred', 'mid', 75, '#2dd4bf', '#134e4a'],
  ['platinum', 'Platinum', 'premium', 80, '#e2e8f0', '#64748b'], ['premium', 'Premium', 'premium', 90, '#a78bfa', '#4c1d95'],
  ['signature', 'Signature', 'premium', 100, '#1e293b', '#0f172a'], ['world', 'World', 'premium', 110, '#111827', '#374151'],
  ['premier', 'Premier', 'premium', 115, '#f472b6', '#831843'], ['select', 'Select', 'premium', 120, '#6366f1', '#312e81'],
  ['diamond', 'Diamond', 'premium', 130, '#a5f3fc', '#0e7490'], ['elite', 'Elite', 'premium', 135, '#f59e0b', '#451a03'],
  ['prestige', 'Prestige', 'premium', 140, '#9333ea', '#3b0764'],
  ['world-elite', 'World Elite', 'ultra', 150, '#0f172a', '#7f1d1d'], ['infinite', 'Infinite', 'ultra', 160, '#020617', '#475569'],
  ['infinite-privilege', 'Infinite Privilege', 'ultra', 170, '#000000', '#78350f'], ['black', 'Black', 'ultra', 180, '#000000', '#27272a'],
  ['centurion', 'Centurion', 'ultra', 190, '#09090b', '#a1a1aa'], ['private-banking', 'Private Banking', 'ultra', 200, '#1c1917', '#a16207'],
  ['ultra-premium', 'Ultra-Premium', 'ultra', 210, '#18181b', '#b45309']
];

// network -> [tier slug, country ('*' = every market)]. Absence means the pairing is not offered.
export const NETWORK_TIERS = {
  visa: [['classic'], ['gold'], ['platinum'], ['signature'], ['infinite'], ['infinite-privilege', 'CA']],
  mastercard: [['standard'], ['gold'], ['platinum'], ['titanium'], ['world'], ['world-elite']],
  'american-express': [['green'], ['gold'], ['platinum'], ['centurion']],
  unionpay: [['classic'], ['gold'], ['platinum'], ['diamond']],
  jcb: [['classic'], ['gold'], ['platinum']],
  rupay: [['classic'], ['platinum'], ['select']]
};

export const TIER_NOTE = 'Tier labels are not a universal ranking. Benefits, eligibility and availability are set by the network and each issuer.';

// Opt-in demonstration records (CARDS_DEMO_SEED=true). Marked is_demo and never "Verified".
export const DEMO_ISSUER = { slug: 'demo-issuer', name: 'Global Financial', type: 'financial_institution', country: 'US' };
export const DEMO_PRODUCTS = [
  ['demo-visa-platinum', 'Visa Platinum', 'visa', 'platinum', ['credit'], 'credit'],
  ['demo-visa-classic-debit', 'Visa Classic Debit', 'visa', 'classic', ['debit'], 'debit'],
  ['demo-mastercard-world-elite', 'Mastercard World Elite', 'mastercard', 'world-elite', ['credit', 'travel'], 'credit'],
  ['demo-mastercard-prepaid', 'Mastercard Prepaid', 'mastercard', 'standard', ['prepaid', 'virtual'], 'prepaid'],
  ['demo-amex-gold', 'American Express Gold', 'american-express', 'gold', ['charge'], 'charge'],
  ['demo-unionpay-diamond', 'UnionPay Diamond', 'unionpay', 'diamond', ['credit'], 'credit']
];
