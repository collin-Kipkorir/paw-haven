# MASTER PROJECT PROMPT: PAW HAVEN PET STORE
## Premium Physical Pet Shop & E-Commerce Platform – California, USA

### 1. PROJECT OVERVIEW
Act as a senior full-stack software engineer, UI/UX designer, database architect and e-commerce systems developer.

Build a complete, premium, modern and production-oriented pet shop management and e-commerce platform for:

- Business name: Paw Haven Pet Store
- Business model: Physical retail store + online e-commerce store
- Business location: California, United States
- Target market: Pet owners across California and the wider United States
- Currency: USD
- Animal categories: Dogs, cats, birds, fish and other small pets

Paw Haven should operate as a unified retail business where customers can visit the physical shop or purchase products online. Both channels must share the product catalog, inventory records, pricing configuration and order management system.

Build real functionality, backend services, database persistence and secure integrations. Do not deliver only a static website or visual prototype.

### 2. TECHNOLOGY STACK
Use React, Vite, TypeScript, Tailwind CSS, shadcn/ui, Lucide icons, React Router and TanStack Query where appropriate. Use Node.js and TypeScript for backend services and REST APIs. Use PostgreSQL or Firebase based on existing architecture and justified requirements. Implement secure authentication, Stripe payments, suitable shipping integrations, email notifications and cloud image storage.

Inspect the existing project before modifying it. Preserve working functionality and dependencies unless a change is justified.

### 3. BRAND IDENTITY AND VISUAL DESIGN
Create a premium, friendly, trustworthy and modern American pet retail identity.

Suggested palette:
- Forest Green: #245C45
- Warm Cream: #FFF8ED
- Soft Orange: #F4A261
- White: #FFFFFF
- Charcoal: #292929
- Light Sage: #E5EEE8

Use Poppins for headings and Inter for body text. Use professional pet photography, clean layouts, generous whitespace, attractive product cards, rounded buttons, subtle animations and responsive navigation. Avoid clutter and excessive visual effects.

### 4. WEBSITE STRUCTURE
Create:
1. Home
2. Shop All Products
3. Dogs
4. Cats
5. Birds
6. Fish & Aquatic Pets
7. Small Pets
8. Pet Food
9. Toys & Accessories
10. Grooming & Hygiene
11. Health & Wellness Products
12. Product Details
13. Cart
14. Checkout
15. About Us
16. Our Physical Store
17. Contact Us
18. FAQ
19. Shipping & Delivery
20. Returns & Refunds
21. Privacy Policy
22. Terms & Conditions
23. Customer Login and Registration
24. Customer Dashboard
25. Order Tracking
26. Wishlist

Create protected administrative and employee routes.

### 5. HOMEPAGE
Build a premium homepage with:
- Configurable announcement bar; show shipping promotions only when valid.
- Responsive navigation with logo, category links, search, account, wishlist and cart.
- Hero photography featuring dogs, cats, birds and aquarium fish.
- Headline: “Everything Your Pets Need. All in One Happy Place.”
- Supporting text: “Discover quality pet food, accessories, toys and everyday essentials for every member of your furry, feathered and aquatic family.”
- Shop Now and Explore Our Collections buttons.
- Shop-by-category cards for dogs, cats, birds, fish and small pets.
- Featured products and best sellers based on actual catalog and sales records.
- Editable promotions and seasonal campaigns.
- Verified reasons to shop at Paw Haven.
- Physical store section with configurable address, hours, contact details, photograph and map.
- Consent-based newsletter signup.
- Footer with policies, support, store details and social links.

Do not invent business contact information, customer reviews or operational claims.

### 6. PRODUCT CATALOG
Support these categories:

**Dogs:** dry and wet food, treats, collars, leashes, beds, toys, grooming, feeding and training accessories.

**Cats:** dry and wet food, treats, litter, litter boxes, scratching posts, beds, toys, grooming and feeding accessories.

**Birds:** bird food, cages, toys, perches, feeding accessories, cleaning supplies and care essentials.

**Fish & Aquatic Pets:** fish food, aquariums, filters, water conditioners, lighting, decorations, pumps and cleaning equipment.

**Small Pets:** food, cages, habitats, bedding, toys, feeding accessories and grooming essentials.

Product fields:
- Product ID, name, SKU and barcode
- Category and subcategory
- Description and multiple images
- Purchase cost and selling price
- Discount price
- Stock quantity and minimum threshold
- Variations, brand and supplier
- Weight and dimensions
- Product status and featured status
- Creation and update timestamps

Implement product search, category and brand filters, price filters, availability filters, sorting and pagination.

### 7. PHYSICAL STORE POS
Build a fast, functional Point of Sale system for store employees.

Features:
- Product search and barcode scanning
- Add, remove and change item quantities
- Authorized discounts
- Subtotal, tax and total calculations
- Cash and card payment workflows
- Approved additional payment methods
- Transaction completion
- Receipt printing and emailing
- Recent transaction history
- Authorized refunds
- Cashier attribution

Receipts must include business details, receipt number, date, cashier, items, quantities, prices, discounts, taxes, total and payment method.

Use a properly integrated payment terminal or provider for card payments. Never store raw card details. Apply backend role permissions; employees must not gain unrestricted access to financial settings, sensitive customer records or unauthorized refunds.

### 8. UNIFIED INVENTORY
The online shop and physical POS must use shared inventory records.

Implement:
- Stock receiving and adjustments
- Stock transfers
- Low-stock and out-of-stock alerts
- Inventory movement history
- Supplier records and purchase orders
- Inventory valuation and reports
- Transactional stock updates and stock reservations

Online orders must update available inventory after the appropriate verified order/payment event. POS sales must update the same inventory records. Prevent overselling and negative stock under concurrent sales.

Record each adjustment with product, previous and new quantity, reason, employee/admin and timestamp.

Initially support one physical store and one online channel, but design for additional branches later.

### 9. SUPPLIERS AND PURCHASING
Maintain supplier name, contact person, email, phone, address, products supplied, payment terms and notes.

Allow authorized users to create purchase orders, receive inventory, track outstanding orders and view purchasing history. Update stock only after received quantities are checked and receipt is confirmed.

### 10. ONLINE CART AND CHECKOUT
Implement cart add/remove/update, persistent cart state, valid discount codes, subtotal, shipping, applicable taxes and total.

Checkout fields:
- Customer name, email and phone
- Shipping address, city, state and ZIP code
- Delivery instructions

Support configured fulfillment options:
1. Home delivery
2. In-store pickup
3. Local delivery where available

Only display options supported by the customer's address and actual business operations.

Integrate Stripe securely. Implement payment initiation, verified webhooks, failed-payment handling, duplicate-payment prevention, refunds and transaction records. Never mark an order paid based only on a frontend success message.

### 11. CUSTOMER ACCOUNTS
Implement secure registration, login, logout, password recovery, email verification where supported, profiles, saved addresses, wishlist, order history, order tracking, returns requests and notification preferences.

Customers may only access their own data and orders.

### 12. PET PROFILES
Allow customers to create and manage profiles for dogs, cats, birds, fish and other small pets.

Fields may include pet name, category, breed where applicable, age/date of birth, optional gender, optional photo, food preferences and product preferences.

Use profiles to improve product discovery. Do not provide automated medical diagnoses or unsupported veterinary advice. Customers must be able to edit and delete their profiles.

### 13. PRODUCT RECOMMENDATIONS
Recommend actual catalog products using pet category, age range, product category, purchase history and browsing preferences. Explain recommendations clearly and avoid unsupported health claims.

### 14. ORDERS AND DELIVERY
Store order number, customer, products, quantities, subtotal, discounts, taxes, shipping, total, payment status, fulfillment status, delivery method, shipping address, tracking number and timestamps.

Support statuses:
- Pending Payment
- Paid
- Processing
- Ready for Pickup
- Shipped
- In Transit
- Delivered
- Cancelled
- Refunded

Authorized employees may update fulfillment information. Customers can view tracking. Only show carrier events and delivery estimates received from real integrations.

### 15. ADMIN DASHBOARD
Build a protected dashboard showing actual data:
- Total, daily and monthly sales
- Online and physical store sales
- Total orders and customers
- Product count
- Low-stock and out-of-stock products
- Pending orders

Provide date filters and charts. Clearly distinguish verified revenue from unpaid, cancelled or refunded orders.

Admin modules:
- Product and category management
- Inventory and stock movement
- Supplier and purchase order management
- Online and POS sales
- Transactions and authorized refunds
- Customer management
- Employee accounts, roles and permissions
- Daily, weekly, monthly and annual reports
- Product performance and inventory reports
- CSV and PDF exports

Generate reports from actual database records, never fabricated figures.

### 16. PROMOTIONS AND LOYALTY
Support percentage and fixed-value discounts, product/category promotions, seasonal campaigns and featured products.

Implement configurable loyalty points for eligible verified purchases. Administrators can configure earning rules, redemption thresholds, eligible products and expiry rules. Prevent duplicate reward transactions and explain terms to customers.

### 17. SUBSCRIPTIONS
Allow recurring orders for eligible products such as pet food. Support frequency selection, upcoming order views, pause, resume, cancellation and payment method management. Clearly disclose renewal dates, charges and cancellation terms. Do not charge without valid customer authorization and provider confirmation.

### 18. PHYSICAL STORE PAGE
Create an Our Store page with configurable store name, address, photographs, map, directions, phone, email, opening hours and holiday hours. Do not invent these details.

### 19. CUSTOMER SUPPORT
Implement contact forms, FAQs, support tickets, order/product enquiries, returns enquiries and conversation history. Allow authorized staff to respond and send notifications through a configured email provider.

### 20. CALIFORNIA AND US REQUIREMENTS
Configure USD, US address fields, California state support, ZIP validation, jurisdiction-aware sales tax, applicable privacy requirements, accessibility, clear refund policies and shipping policies.

Do not hardcode a universal California tax percentage. Use a suitable tax service or verified jurisdiction-specific configuration.

If live animal sales or adoption listings are introduced, keep them in a separately controlled module that cannot be activated until the business verifies applicable licensing, animal welfare, sourcing, disclosure and local legal requirements. Do not assume every animal sale is permitted. Do not make unverified animal health or product safety claims.

### 21. SEO AND MARKETING
Implement SEO-friendly URLs, unique titles and descriptions, Open Graph metadata, product and organization structured data, sitemap, robots.txt, image alt text, optimized images, fast loading and mobile-friendly layouts.

Allow administrators to configure SEO metadata, social links and promotional content. Prepare for local search visibility in California.

### 22. SECURITY
Implement:
- Secure password handling and sessions
- Login rate limiting
- Backend role-based authorization
- Resource ownership checks
- Input validation and API rate limiting
- Protection against SQL injection, XSS, CSRF where applicable and IDOR
- Verified webhooks and replay protection where appropriate
- HTTPS and secure data handling
- Secrets management; never expose credentials
- Safe file upload validation and access controls
- Sensitive information minimization and appropriate retention
- Secure payment processing without storing raw card data

### 23. PERFORMANCE AND SCALABILITY
Use database indexes, efficient queries, pagination, image optimization, lazy loading, caching where appropriate, efficient rendering, reliable error handling and safe concurrent inventory operations. Design for additional branches without requiring a full rebuild.

### 24. MANDATORY DEVELOPMENT WORKFLOW

**Phase 1 – Inspection**
Inspect project structure, framework, dependencies, environment, database schemas, APIs, authentication, integrations, defects and affected files. Do not assume how an existing system works.

**Phase 2 – Planning**
Prepare architecture, database design, API structure, authentication strategy, role/permission matrix, payment plan, inventory synchronization design and test strategy.

**Phase 3 – Implementation**
Use modular components and separate UI, business logic, APIs, database operations, authentication, payment, inventory and reporting. Validate inputs and handle errors. Do not leave required features as TODOs or nonfunctional buttons.

**Phase 4 – Testing**
Test registration, login, catalog, product management, cart, checkout, payment verification, POS, inventory updates, concurrent stock operations, refunds, orders, employee permissions, admin permissions, reports and mobile responsiveness. Fix identified defects.

**Phase 5 – Security Audit**
Review authentication, authorization, SQL injection, XSS, CSRF where applicable, IDOR, exposed secrets, file uploads, API access, webhooks and dependency vulnerabilities.

**Phase 6 – Production Readiness**
Verify build, environment, database connectivity, payments, authentication, authorization, email, shipping, logging, monitoring, deployment and critical end-to-end workflows.

### 25. STRICT ENGINEERING RULES
1. Inspect before implementing.
2. Preserve working functionality.
3. Never rewrite the project unnecessarily.
4. Never delete production records without authorization.
5. Never reset a database without authorization.
6. Use controlled migrations.
7. Implement real backend functionality.
8. Never pass fake operational data off as real.
9. Clearly identify demonstration data.
10. Never fabricate payment confirmations.
11. Never fabricate sales or revenue.
12. Never claim unverified integrations work.
13. Never expose API credentials.
14. Validate all incoming requests.
15. Enforce backend authorization.
16. Handle loading, success, empty and error states.
17. Prevent duplicate submissions.
18. Maintain database integrity.
19. Test important workflows.
20. Document significant technical decisions.

Obtain authorization before destructive or high-impact changes.

### 26. FINAL DELIVERABLES
Deliver:

**Customer Website:** premium homepage, catalog, pet categories, product pages, cart, checkout, accounts, wishlist, pet profiles, tracking and support.

**Physical Store System:** POS, barcode scanning, sales recording, receipts, employee accounts, payment workflows and shared inventory.

**Business Management:** admin dashboard, products, inventory, suppliers, purchasing, orders, customers, employees, reports, promotions and loyalty.

**Integrations:** Stripe, shipping providers, email, maps and secure storage.

Configure and test integrations before describing them as operational.

### 27. MANDATORY COMPLETION REPORT
At completion, report:

A. Implementation summary  
B. Files modified and changes made  
C. Database changes, migrations, indexes and integrity measures  
D. Integrations and actual verification status  
E. Tests executed, passed, failed and build results  
F. Security review, fixes and unresolved risks  
G. Outstanding issues, missing credentials and blockers  
H. Production readiness

Use statuses accurately:
- Not Implemented
- Implemented
- Build Verified
- Test Verified
- Integration Verified
- Production Ready

Never assign a status without evidence.

### FINAL INSTRUCTION
Build Paw Haven Pet Store as a professional, secure, scalable and genuinely operational retail platform.

Prioritize the customer shopping experience, reliable physical-store POS operations, accurate shared inventory, secure payments and comprehensive business administration.

The physical shop and online shop must function as two connected sales channels of one business.

Do not deliver a superficial demonstration. Inspect before changing existing systems, preserve working components, implement real functionality, test thoroughly and report honestly.

The objective is a premium pet retail platform that Paw Haven can operate as a real business in California, USA.
