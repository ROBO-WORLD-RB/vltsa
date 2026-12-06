# 🚨 IMPORTANT: IMPLEMENTATION-FIRST INSTRUCTIONS — READ BEFORE EVERYTHING ELSE

You are working on an EXISTING, FUNCTIONAL PLATFORM.

Your task is to ADD the Global Cards Directory and its associated features to the existing platform.

**DO NOT INVESTIGATE, AUDIT, OR ANALYZE THE ENTIRE CODEBASE.**

Do not spend time performing a comprehensive project inspection, architectural review, codebase audit, or unnecessary discovery exercise.

## YOUR PRIMARY RESPONSIBILITY

Focus directly on implementing the requested features within the existing application.

Follow these instructions:

1. Do not rebuild the existing platform.
2. Do not redesign unrelated sections.
3. Do not modify existing features unnecessarily.
4. Do not replace the existing application architecture.
5. Do not create a separate application.
6. Do not perform a comprehensive codebase audit.
7. Do not waste implementation time reading unrelated files or investigating unrelated functionality.
8. Do not introduce unnecessary dependencies.
9. Do not duplicate existing components, services, database connections, authentication systems, or utilities.
10. Do not make unrelated changes.

## LIMITED CONTEXT CHECKING IS PERMITTED

Only inspect the specific files, components, routes, database tables, and utilities necessary to implement the Cards Directory.

Check only what you need to determine:

- Where the existing navigation should be extended.
- Where the new Cards pages should be integrated.
- Which existing UI components can be reused.
- How existing authenticated users are handled.
- How to connect the new functionality to the existing database.
- Which existing design conventions should be followed.
- How to implement the new features without breaking existing functionality.

Keep this inspection targeted and minimal.

If an existing component or utility already performs the required function, reuse it instead of creating another.

## IMPLEMENTATION PRIORITY

Proceed directly with:

1. Adding the Cards navigation entry.
2. Creating the Cards Directory landing page.
3. Implementing the global card family catalogue.
4. Implementing payment network listings.
5. Implementing network-specific card tiers.
6. Implementing individual card product listings and profiles.
7. Implementing issuer directories.
8. Implementing card images and visual representations.
9. Implementing search and filtering.
10. Implementing My Collection / Cart.
11. Implementing the Wishlist.
12. Implementing Card Comparison.
13. Implementing the personal Cards Dashboard.
14. Implementing the necessary database relationships.
15. Implementing the administrative management functionality.
16. Testing the newly added features.

## DATABASE AND EXISTING INFRASTRUCTURE

Use the existing database, authentication, storage, routing, and application infrastructure.

Only inspect the specific schema or services required for this implementation.

If a required database table does not exist, create it using the existing migration conventions.

If a reusable component exists, extend or reuse it.

If a required component does not exist, create it using the existing project's conventions.

Do not replace existing infrastructure simply because you prefer a different implementation.

## CHANGE MANAGEMENT

Keep all modifications scoped to the Cards Directory and its supporting functionality.

Preserve unrelated application behavior.

Avoid destructive database changes.

Do not delete or overwrite existing user data.

Ensure new routes, tables, components and services do not conflict with existing ones.

## EXECUTION EXPECTATION

Do not respond with a lengthy investigation report.

Do not stop after proposing an implementation plan.

Do not deliver only a visual mockup.

Do not ask unnecessary questions when the existing application already provides the required context.

Proceed with the actual implementation.

If you encounter a genuine technical blocker, identify the specific blocker and resolve as much of the implementation as possible without making unrelated changes.

**YOUR OBJECTIVE IS SIMPLE: ADD THE COMPLETE GLOBAL CARDS DIRECTORY AND ALL ITS REQUESTED FEATURES TO THE EXISTING PLATFORM, WHILE PRESERVING EVERYTHING THAT ALREADY WORKS.**


# MASTER IMPLEMENTATION PROMPT: GLOBAL CARDS DIRECTORY & COLLECTION PLATFORM

## 1. PROJECT OBJECTIVE

Extend the existing listing platform by introducing a comprehensive, visually rich, globally structured **Cards Directory**.

This must be implemented as a fully integrated feature within the existing application, respecting its current architecture, design system, authentication, database, routing, components, and established conventions.

The Cards Directory must support all major card families worldwide, including credit cards, debit cards, prepaid cards, charge cards, corporate cards, commercial cards, virtual cards, gift cards, fleet cards, purchasing cards, travel cards, payroll cards, healthcare cards, campus cards, and government cards.

The experience should combine:

- A global card directory.
- A comprehensive card classification system.
- A payment network directory.
- A card tier exploration system.
- Individual card product listings.
- Issuer and financial institution profiles.
- High-quality card imagery.
- Advanced search and filtering.
- A personal card collection/cart.
- A wishlist.
- Card comparison functionality.
- User collection statistics.
- Administrative management capabilities.

The goal is to create a sophisticated global card discovery platform, not merely a static list of card names.

**CRITICAL PRODUCT EXPERIENCE REQUIREMENT:**

The collection/cart functionality is strictly for browsing, saving, organizing, and visually collecting card products. Implement the collection experience without implementing transaction processing or a purchase flow.

Do not display checkout-related messaging, payment-unavailability notices, or statements explaining that checkout is not supported. Do not create a checkout page, payment page, purchase button, or transaction flow. The interface should simply present the cart as a personal card collection experience.

---

# 2. FIRST STEP: INSPECT THE EXISTING APPLICATION

Before writing or modifying code:

1. Inspect the entire existing project structure.
2. Identify the frontend framework and version.
3. Identify the backend architecture.
4. Identify the database and existing schema.
5. Identify the authentication system.
6. Identify existing user roles and permissions.
7. Inspect the existing navigation and listing pages.
8. Inspect existing design tokens, themes, typography, components, and responsive layouts.
9. Identify reusable components and existing UI patterns.
10. Identify the appropriate integration points for the Cards Directory.

Do not unnecessarily rebuild existing functionality.

Do not replace the existing application architecture with a new architecture.

Do not create duplicate authentication, database connections, user profiles, navigation systems, or design systems.

Reuse the existing application wherever possible.

If the platform already has a listing or catalogue architecture, extend it intelligently.

Before implementing, establish an implementation plan based on the actual codebase.

---

# 3. MAIN NAVIGATION

Add a prominent **Cards** entry to the existing platform navigation.

The Cards section should have its own dedicated landing page.

Recommended navigation structure:

- Cards
  - Explore Cards
  - Card Families
  - Payment Networks
  - Card Tiers
  - Issuers
  - My Collection
  - Wishlist
  - Compare Cards

Integrate the navigation using the application's existing routing and menu conventions.

Do not create an entirely separate application or disconnected dashboard.

---

# 4. GLOBAL CARD FAMILY CLASSIFICATION

The system must support the following initial card families.

## A. Financial and payment structures

1. Credit Cards
2. Debit Cards
3. Prepaid Cards
4. Charge Cards
5. Secured Cards
6. Stored-Value Cards

## B. Business and organizational cards

7. Corporate Cards
8. Commercial Cards
9. Purchasing Cards
10. Fleet Cards
11. Business Expense Cards

## C. Digital and specialized cards

12. Virtual Cards
13. Travel Cards
14. Gift Cards
15. Payroll Cards
16. Healthcare and Benefits Cards
17. Campus and Student Cards
18. Government and Public-Service Cards
19. Fuel Cards
20. Transit and Transportation Cards
21. Loyalty and Membership Cards
22. Retail and Store Cards

These categories must be extensible.

IMPORTANT:

The categories above are not mutually exclusive. A corporate card can also be virtual. A travel card can be prepaid. A secured card can be a credit card.

Implement a flexible classification model that allows a product to belong to multiple relevant categories without creating duplicate product records.

Also distinguish actual payment cards from adjacent products such as loyalty credentials or access cards. Clearly identify their functionality and whether they support payment transactions.

---

# 5. PAYMENT NETWORK DIRECTORY

Create a comprehensive payment network catalogue.

Populate it initially with the following networks and regional payment schemes:

1. Visa
2. Mastercard
3. American Express
4. Discover
5. UnionPay
6. JCB
7. Diners Club International
8. RuPay
9. Elo
10. Mir
11. Troy
12. Verve
13. eftpos
14. Cartes Bancaires
15. Interac
16. mada
17. BC Card
18. NETS
19. girocard
20. Bancontact
21. Dankort
22. Multibanco
23. KNET
24. Benefit
25. HUMO
26. Uzcard
27. TROY
28. Local and domestic card schemes added through administration.

Avoid duplicate network records. For example, TROY must not appear twice simply because it is represented with different capitalization.

IMPORTANT NETWORK RULES:

- Not every payment network supports every card family.
- Not every network offers credit cards.
- Some networks are primarily domestic.
- Some networks are processing arrangements rather than independently issued card products.
- Some products operate through private-label or closed-loop arrangements.
- Some payment schemes support debit products but not credit products.

Represent these differences accurately.

Every network should have:

- Network name.
- Official logo.
- Description.
- Country of origin.
- Countries of operation.
- Supported card families.
- Website.
- Network classification.
- Availability status.
- Verification status.
- Associated card tiers.
- Associated products.

---

# 6. CARD TIER SYSTEM

Create a flexible tier classification system.

The initial tier catalogue should support:

- Basic
- Classic
- Standard
- Entry
- Silver
- Gold
- Titanium
- Platinum
- Premium
- Signature
- World
- World Elite
- Diamond
- Select
- Infinite
- Infinite Privilege
- Black
- Centurion
- Elite
- Private Banking
- Ultra-Premium
- Prestige
- Preferred
- Premier

These are possible tier or product labels, not a universal ranking.

CRITICAL:

Do not automatically assign every tier to every network.

For example:

Visa may have products using Classic, Gold, Platinum, Signature, Infinite and Infinite Privilege classifications.

Mastercard has its own tier structure, including Standard, Gold, Platinum, World and World Elite.

American Express uses a different product family and naming structure, including Green, Gold, Platinum and Centurion.

Other networks have their own regional and issuer-specific naming conventions.

Build a database relationship that controls exactly which tiers are available under each network, card family, and country.

An administrator must be able to create additional tiers and associate them with the appropriate networks and markets.

## Tier details

Every tier should support:

- Tier name.
- Associated network.
- Description.
- Position or display ordering.
- Representative image.
- Logo.
- Tier category.
- Country availability.
- Supported card families.
- Benefits overview.
- Eligibility information.
- Verification status.

---

# 7. REQUIRED USER NAVIGATION EXPERIENCE

The main discovery journey should work as follows:

CARDS → CARD FAMILY → PAYMENT NETWORK → AVAILABLE TIERS → ISSUER → INDIVIDUAL CARD PRODUCTS → PRODUCT DETAILS.

However, do not force every product through this exact sequence.

Support alternative navigation paths:

- Browse by payment network.
- Browse by card family.
- Browse by tier.
- Browse by issuer.
- Browse by country.
- Browse by card purpose.
- Browse by benefits.
- Browse by card technology.

For products without conventional network tiers, provide a direct path to the relevant issuer or product listing.

## Example: Visa navigation

When a user opens Visa, show:

- Visa logo and identity.
- Network overview.
- Description.
- Country availability.
- Supported card families.
- Available verified tiers.
- Featured card products.
- Associated issuers.

When a user selects Visa Platinum, show:

- Platinum tier overview.
- Representative card imagery.
- Benefits and features.
- Countries where the tier is supported.
- Banks issuing relevant products.
- Individual Visa Platinum products.

When the user opens a specific product, display its full product profile.

Repeat the same intelligent navigation approach for other networks, respecting their actual tier structures.

---

# 8. VISUAL CARD CATALOGUE

Visual presentation is a major requirement.

Cards should be represented using high-quality images.

Create three separate image categories:

## A. Payment network logos

Examples:

- Visa logo.
- Mastercard logo.
- American Express logo.
- Discover logo.
- UnionPay logo.
- JCB logo.
- Other network logos.

## B. Representative tier artwork

Create or source representative card designs for:

- Standard.
- Classic.
- Gold.
- Platinum.
- Titanium.
- Signature.
- World.
- World Elite.
- Infinite.
- Infinite Privilege.
- Other supported tiers.

Use distinct visual styles to make the catalogue visually engaging.

Label illustrative designs appropriately.

Do not represent generated artwork as an official bank-issued product.

## C. Actual individual card product images

Where possible, use verified official or authorized card artwork from the issuing institution.

Every image should support:

- Image URL or storage reference.
- Image type.
- Associated network.
- Associated tier.
- Associated card product.
- Associated issuer.
- Country.
- Source.
- Usage rights or permissions.
- Verification status.

If a real product image is unavailable, display a professionally designed placeholder rather than inventing official card artwork.

Do not use random or unrelated stock images.

---

# 9. INDIVIDUAL CARD PRODUCT PROFILES

Every individual card product must have a detailed profile.

Create the following information sections.

## A. Identity

- Product name.
- Product ID.
- Product brand.
- Card family.
- Payment network.
- Tier.
- Issuing institution.
- Country.

## B. Product overview

- Product description.
- Intended users.
- Primary purpose.
- Key features.
- Product status.

## C. Visual identity

- Main card image.
- Additional card designs.
- Front and back images where authorized.
- Physical or virtual format.
- Available color variants.

## D. Financial information

Where applicable:

- Annual fee.
- Monthly fee.
- Interest rate.
- APR.
- Introductory APR.
- Foreign transaction fees.
- Cash advance fees.
- Late payment fees.
- Other relevant charges.
- Credit limit information.

Never invent financial values.

Display unavailable information as undisclosed or unavailable.

## E. Repayment information

Where applicable:

- Revolving credit.
- Full balance payment.
- Minimum payment.
- Installment options.
- Billing cycle.
- Grace period.
- Repayment terms.

## F. Rewards and benefits

- Cashback.
- Points.
- Airline miles.
- Hotel rewards.
- Travel benefits.
- Airport lounge access.
- Concierge.
- Insurance.
- Purchase protection.
- Dining privileges.
- Shopping benefits.
- Other privileges.

## G. Eligibility

- Minimum age.
- Income requirements.
- Credit requirements.
- Residency requirements.
- Required documents.
- Application requirements.

## H. Technology

- EMV chip.
- Contactless.
- Magnetic stripe.
- PIN support.
- Virtual card availability.
- Mobile wallet compatibility.
- Tokenization.
- Online transaction support.

## I. Geographic availability

- Country.
- Currency.
- Supported regions.
- International acceptance.
- Regional restrictions.

## J. Application and official information

- Official product URL.
- Official issuer website.
- Application information.
- Verification source.
- Last verified date.

All product information must be country-specific where necessary.

---

# 10. ISSUER DIRECTORY

Create a dedicated issuer classification.

Support:

- Commercial banks.
- Retail banks.
- Investment banks.
- Credit unions.
- Digital banks.
- Fintech institutions.
- Financial institutions.
- Retail issuers.
- Airline issuers.
- Hotel issuers.
- Other authorized issuing institutions.

Every issuer profile should contain:

- Institution name.
- Logo.
- Description.
- Country.
- Official website.
- Contact information where publicly available.
- Supported networks.
- Card families.
- Card products.
- Verification status.

Support multiple issuers under the same network and tier.

For example, Visa Platinum products from different banks must remain separate products with independent fees, features, images and eligibility requirements.

---

# 11. PERSONAL CARD COLLECTION / CART

This is a major interactive feature.

Create a personal collection experience that allows users to add any card product to their cart.

The cart is intended for browsing, saving, organizing, and visually collecting cards.

## Add to Cart

Every eligible card product should display a prominent Add to Cart button.

After adding a card:

- Update the cart count immediately.
- Provide a subtle success notification.
- Change the button to an appropriate added state.
- Prevent accidental duplicate entries.
- Preserve the user's collection.

Allow cards from different families and networks to coexist in one collection.

## My Collection page

Create a dedicated My Collection page with:

- Card images.
- Product names.
- Card family.
- Network.
- Tier.
- Issuer.
- Quick-view functionality.
- Remove functionality.
- Compare selection.
- Wishlist functionality.

Support:

- Grid view.
- List view.
- Sorting.
- Filtering.
- Search within collection.
- Clear collection.
- Individual removal.

## Collection statistics

Show:

- Total selected cards.
- Number of networks represented.
- Number of card families represented.
- Number of tiers represented.
- Number of issuers represented.

Do not describe collected products as owned cards.

The experience should feel like a personal visual catalogue.

## Persistence

For authenticated users, persist collections in the existing backend.

For guest users, use appropriate browser-side persistence where compatible with the existing application.

Synchronize user collections across devices for authenticated users.

---

# 12. WISHLIST

Implement a separate wishlist.

Users should be able to:

- Save interesting card products.
- Remove saved cards.
- Move a card into their collection.
- View saved products.
- Filter saved products.
- Open individual product details.

Do not confuse wishlist entries with collection entries.

---

# 13. CARD COMPARISON SYSTEM

Implement a side-by-side comparison feature.

Allow users to select multiple products and compare them.

Comparison attributes should include:

- Card family.
- Network.
- Tier.
- Issuer.
- Country.
- Annual fees.
- APR.
- Rewards.
- Cashback.
- Travel benefits.
- Insurance.
- Eligibility.
- Repayment structure.
- Technology.
- Foreign transaction fees.
- Other applicable features.

Only compare fields that are relevant to the selected products.

For example, APR should not be forced onto a prepaid gift card.

Use clear unavailable-value indicators.

Allow users to:

- Add cards to comparison.
- Remove cards.
- Clear comparison.
- Save comparison sessions.
- Return to individual product profiles.

Make the comparison table responsive and easy to use on mobile.

---

# 14. MY CARD DASHBOARD

Create a personal dashboard that summarizes user activity.

Include:

- Total cards in collection.
- Total wishlist entries.
- Total comparisons.
- Networks explored.
- Card families explored.
- Tiers explored.
- Recently viewed products.
- Recently added cards.
- Suggested cards to discover.

Add visual statistics and attractive summary cards.

Use actual user data.

Do not fabricate collection statistics.

---

# 15. ADVANCED SEARCH AND FILTERING

Create a global search experience across the Cards Directory.

Search should support:

- Card name.
- Network.
- Tier.
- Issuer.
- Card family.
- Country.
- Brand.
- Product features.
- Rewards.
- Card purpose.

Implement filters for:

- Family.
- Network.
- Tier.
- Issuer.
- Country.
- Currency.
- Physical or virtual.
- Rewards type.
- Annual fee range.
- APR range.
- Benefits.
- Card status.

Allow multiple filters simultaneously.

Provide clear filters and sensible empty states.

---

# 16. ADMINISTRATION SYSTEM

Administrators must have the ability to manage the entire Cards Directory.

Create management interfaces for:

1. Card families.
2. Payment networks.
3. Network tiers.
4. Card products.
5. Issuers.
6. Card programs.
7. Product benefits.
8. Rewards.
9. Fees.
10. Interest rates.
11. Eligibility.
12. Countries.
13. Card images.
14. Product sources.
15. Verification records.

Administrative capabilities:

- Create.
- Edit.
- View.
- Archive.
- Restore.
- Publish.
- Unpublish.
- Upload images.
- Manage relationships.
- Manage country availability.
- Update verification status.

Use existing administrative authentication and permissions.

Do not expose administrative operations to ordinary users.

Implement appropriate validation and audit logging.

---

# 17. DATABASE ARCHITECTURE

Design a relational and extensible data model using the database already present in the application.

Suggested entities:

- card_families
- card_networks
- card_tiers
- network_tiers
- card_issuers
- card_products
- product_families
- product_networks
- product_tiers
- card_programs
- product_programs
- card_purposes
- product_purposes
- card_features
- product_features
- card_rewards
- product_rewards
- card_fees
- card_rates
- card_eligibility
- card_countries
- card_technologies
- card_media
- card_sources
- user_carts
- user_cart_items
- user_wishlists
- user_wishlist_items
- card_comparisons
- card_comparison_items
- recently_viewed_cards
- card_audit_logs

Adapt the exact schema to the existing database.

Use appropriate:

- Primary keys.
- Foreign keys.
- Unique constraints.
- Indexes.
- Timestamps.
- Soft deletion where appropriate.
- Referential integrity.
- Database transactions.
- Access policies.

Avoid storing duplicate copies of the same card product.

Use junction tables for many-to-many relationships.

A product may belong to multiple families, purposes, networks or programs where that is factually accurate.

Use country-specific product relationships.

The database must accommodate future networks, tiers, card families, issuers and products without requiring schema redesign.

---

# 18. SECURITY AND PERMISSIONS

Use the existing authentication architecture.

Implement proper ownership rules for:

- User collections.
- Wishlists.
- Saved comparisons.
- Recently viewed products.

Users must not be able to modify another user's collection.

Administrative operations must require appropriate permissions.

Validate all submitted information on the server.

Use secure file uploads and validate image types and sizes.

Never expose private database credentials.

If the platform uses Supabase, implement appropriate Row Level Security policies.

If the platform uses another backend, follow its established security architecture.

---

# 19. DESIGN AND USER EXPERIENCE

The Cards Directory must look like a premium international financial product discovery platform.

Design goals:

- Modern.
- Sophisticated.
- Clean.
- Visually rich.
- Easy to navigate.
- Responsive.
- Consistent with the existing application.

Use the existing platform's branding and design system.

Do not introduce an unrelated design language.

## Catalogue design

Use attractive card grids with:

- Card artwork.
- Network logo.
- Product name.
- Tier.
- Issuer.
- Card family.
- Country.
- Short description.
- Add to Cart.
- Wishlist action.

## Network pages

Use prominent network branding and clear tier navigation.

## Tier pages

Use image-rich card collections.

## Product pages

Use a clear visual hierarchy with the card artwork prominently displayed.

## Collection pages

Make the experience resemble a personal card gallery.

## Interaction design

Add:

- Smooth transitions.
- Hover states.
- Loading skeletons.
- Helpful tooltips.
- Subtle notifications.
- Empty states.
- Responsive menus.
- Accessible buttons.
- Keyboard navigation.

Avoid unnecessary animations.

Prioritize usability and performance.

---

# 20. GLOBAL DATA QUALITY AND VERIFICATION

This is extremely important.

The Cards Directory must be globally extensible but must not invent financial product information.

Use the following verification statuses:

- Verified.
- Pending Verification.
- Unverified.
- Discontinued.
- Archived.

For every card network and product:

- Use authoritative issuer or network information wherever possible.
- Store source URLs.
- Record last verification dates.
- Distinguish official artwork from illustrative artwork.
- Avoid fabricated card tiers.
- Avoid fabricated benefits.
- Avoid invented fees and interest rates.
- Avoid assuming that all countries have the same products.

If information is unavailable, display a clear unavailable-value indicator.

Never create fake issuers or pretend that illustrative card products are real.

---

# 21. PERFORMANCE AND SCALABILITY

The system should be designed to accommodate thousands of products and potentially much larger catalogues.

Implement:

- Server-side pagination where appropriate.
- Database-level filtering.
- Search optimization.
- Efficient image loading.
- Image optimization.
- Lazy loading.
- Caching where appropriate.
- Reusable components.
- Efficient relationship queries.
- Appropriate database indexes.

Avoid loading the entire global catalogue into the browser.

Make sure the system remains performant as the number of products increases.

---

# 22. REQUIRED FRONTEND PAGES

Implement the following pages using the existing routing architecture:

1. Cards landing page.
2. All card families page.
3. Individual card family page.
4. Payment networks directory.
5. Individual network page.
6. Network tier listing page.
7. Individual tier page.
8. Issuer directory.
9. Individual issuer page.
10. Global card products listing.
11. Individual card product detail page.
12. Search results page.
13. My Collection page.
14. Wishlist page.
15. Card Comparison page.
16. My Card Dashboard.
17. Administrative card management pages.

Ensure appropriate navigation between all pages.

---

# 23. TESTING REQUIREMENTS

After implementation, test the complete experience.

Verify:

- Cards appears correctly in existing navigation.
- Every card family can be explored.
- Payment networks display correctly.
- Tiers are associated with the correct networks.
- Invalid tier combinations are not displayed.
- Issuers link to their products.
- Products display accurate information.
- Card images load correctly.
- Search works.
- Filters work together.
- Add to Cart works.
- Duplicate collection entries are prevented.
- Remove from Collection works.
- Wishlist works.
- Comparisons work.
- Collections persist correctly.
- Guest collection behavior works.
- Authenticated collections synchronize.
- Mobile layouts work.
- Administrative permissions work.
- Database relationships remain consistent.

Test loading, empty, error and success states.

Do not consider the feature complete simply because the pages render.

---

# 24. IMPLEMENTATION RULES

1. Work inside the existing project.
2. Preserve existing functionality.
3. Reuse established components.
4. Reuse the existing authentication system.
5. Reuse the existing database.
6. Do not create unnecessary duplicate infrastructure.
7. Do not hardcode dynamic catalogue information in frontend components.
8. Store catalogue records in the database.
9. Use reusable components for card designs, tier listings and network profiles.
10. Ensure all important actions work.
11. Do not use fake data as verified real-world product information.
12. Clearly separate demo data from verified production records.
13. Make the system extensible.
14. Maintain clean, readable, maintainable code.
15. Add appropriate migrations and documentation.
16. Run existing tests and relevant new tests.
17. Fix regressions introduced by the implementation.

Do not stop at a visual prototype. Implement the functional database, backend, frontend, interactions and administrative capabilities appropriate to the existing stack.

If external information or image sources are unavailable, create the correct data structures and administrative workflows rather than inventing information.

---

# 25. FINAL ACCEPTANCE CRITERIA

The implementation is complete when:

- The Cards Directory is integrated into the existing platform.
- All initial card families are represented.
- Payment networks can be explored.
- Network-specific tiers are correctly represented.
- Individual card products can be explored.
- Issuer relationships work.
- Images are displayed appropriately.
- Users can search and filter.
- Users can add products to their personal collection.
- Users can maintain wishlists.
- Users can compare products.
- Users have a personal collection dashboard.
- Administrators can manage the catalogue.
- The system supports future card families, networks, issuers and products.
- Security and access controls are implemented.
- The application works responsively.
- Existing application functionality remains intact.

**FINAL PRODUCT VISION**

Build a world-class Global Cards Directory where people can discover, explore, understand, compare and collect card products from financial institutions, payment networks and card programs around the world.

It should be comprehensive, visually engaging, technically robust, data-driven, extensible and seamlessly integrated into the existing platform.

Treat this as a production-quality platform feature, not a temporary demonstration.
