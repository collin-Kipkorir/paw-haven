import { get, run, tx } from './db.js';
import { hashPassword } from './auth.js';
import { nowIso } from './utils.js';
import { setSetting } from './settings.js';
import { changeStock, MAIN_BRANCH_ID } from './services/inventory.js';

/**
 * Seeds the database with an evaluation catalog and demo accounts.
 * The seed runs only on an empty database. It never deletes or resets existing records.
 * Demo data is marked in the `catalog` setting so the storefront shows a notice.
 */

const now = nowIso();

function seed() {
  const userCount = get<{ n: number }>('SELECT COUNT(*) AS n FROM users')!.n;
  if (userCount > 0) {
    console.log('Database already contains data. Seed skipped (existing records are never deleted or reset).');
    return;
  }

  const adminPassword = process.env.SEED_ADMIN_PASSWORD || 'Admin#PawHaven1';
  const managerPassword = process.env.SEED_MANAGER_PASSWORD || 'Manager#PawHaven1';
  const employeePassword = process.env.SEED_EMPLOYEE_PASSWORD || 'Employee#PawHaven1';
  const customerPassword = process.env.SEED_CUSTOMER_PASSWORD || 'Customer#PawHaven1';

  tx(() => {
    // ---------------- settings
    setSetting('store', {
      name: 'Paw Haven Pet Store',
      email: '',
      phone: '',
      supportHours: '',
    });
    setSetting('announcement', { enabled: false, text: '' });
    setSetting('shipping', {
      methods: {
        home_delivery: { enabled: true, flatCents: 995, freeOverCents: 7500, etaMinDays: 3, etaMaxDays: 7, note: 'Ships to addresses in the United States. Delivery window is an estimate set by the store.' },
        local_delivery: { enabled: false, flatCents: 1295, etaMinDays: 0, etaMaxDays: 1, zipPrefixes: [], note: 'Local delivery is enabled by the store administrator for selected ZIP codes.' },
      },
    });
    setSetting('loyalty', { enabled: true, earnPointsPerDollar: 1, redeemPointsPerDollar: 100, minRedeemPoints: 100, expiryDays: 365 });
    setSetting('seo', {
      title: 'Paw Haven Pet Store | Pet Food, Supplies and Essentials',
      description: 'Paw Haven Pet Store sells quality food, toys, accessories and everyday essentials for dogs, cats, birds, fish and small pets. Shop online with delivery in California.',
      ogImage: '/images/hero.jpg',
      social: { instagram: '', facebook: '', x: '', yelp: '' },
    });
    setSetting('reservations', { holdMinutes: 30 });
    setSetting('catalog', {
      demoData: true,
      demoNotice: 'Demo catalog: product names, SKUs, prices and stock in this catalog are sample data for evaluation. Replace them with real store data before selling.',
    });

    // ---------------- fulfilment location (online stock location, not a shop)
    run('INSERT INTO branches (id, name, code, address, is_active, created_at) VALUES (1, ?, ?, NULL, 1, ?)', 'Paw Haven Fulfilment Center', 'MAIN', now);

    // ---------------- demo accounts
    const insertUser = (name: string, email: string, password: string, role: string, verified: number, points = 0) =>
      run(
        `INSERT INTO users (email, password_hash, name, role, active, email_verified, notification_prefs, loyalty_points, created_at, updated_at) VALUES (?, ?, ?, ?, 1, ?, ?, ?, ?, ?)`,
        email,
        hashPassword(password),
        name,
        role,
        verified,
        JSON.stringify({ orderUpdates: true, promotions: false, support: true }),
        points,
        now,
        now,
      );

    insertUser('Paw Haven Admin', 'admin@pawhaven.example', adminPassword, 'admin', 1);
    insertUser('Store Manager', 'manager@pawhaven.example', managerPassword, 'manager', 1);
    insertUser('Store Associate', 'employee@pawhaven.example', employeePassword, 'employee', 1);
    insertUser('Demo Customer', 'customer@pawhaven.example', customerPassword, 'customer', 1, 150);

    // ---------------- suppliers (demo records)
    const suppliers = [
      ['Golden State Pet Distribution (demo)', 'Jordan Lee', 'orders@goldenstatepet.example', '+1-555-0100', 'California, USA', 'Net 30', 'Demo supplier record. Replace with real details.'],
      ['Pacific Pet Supply Co. (demo)', 'Taylor Kim', 'sales@pacificpet.example', '+1-555-0101', 'California, USA', 'Net 15', 'Demo supplier record. Replace with real details.'],
      ['Sierra Animal Nutrition (demo)', 'Sam Rivera', 'accounts@sierranutrition.example', '+1-555-0102', 'Nevada, USA', 'Net 30', 'Demo supplier record. Replace with real details.'],
    ];
    for (const s of suppliers) {
      run('INSERT INTO suppliers (name, contact_person, email, phone, address, payment_terms, notes, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)', ...s, now, now);
    }

    // ---------------- demo catalog
    interface SeedProduct {
      name: string;
      species: 'dogs' | 'cats' | 'birds' | 'fish' | 'small-pets';
      category: 'pet-food' | 'toys-accessories' | 'grooming-hygiene' | 'health-wellness';
      subcategory: string;
      brand: string;
      supplier: number;
      cost: number;
      price: number;
      discount?: number;
      stock: number;
      threshold: number;
      featured?: boolean;
      subscription?: boolean;
      description: string;
      image: string;
      variations?: unknown[];
    }

    const products: SeedProduct[] = [
      // Dogs
      { name: 'Paw Haven Daily Dry Dog Food, Chicken & Rice, 24 lb', species: 'dogs', category: 'pet-food', subcategory: 'dry-food', brand: 'Paw Haven Basics', supplier: 3, cost: 2899, price: 4999, stock: 40, threshold: 8, featured: true, subscription: true, image: '/images/dog.jpg', description: 'Complete everyday dry food for adult dogs. Chicken and rice recipe in a resealable 24 lb bag.' },
      { name: 'Puppy Growth Formula Dry Food, 12 lb', species: 'dogs', category: 'pet-food', subcategory: 'puppy-food', brand: 'Paw Haven Basics', supplier: 3, cost: 1899, price: 3299, stock: 25, threshold: 6, subscription: true, image: '/images/dog.jpg', description: 'Dry food made for puppies. Small kibble size for growing puppies. Follow the feeding guide on the bag.' },
      { name: 'Grain-Free Wet Dog Food Case, 12 x 13 oz', species: 'dogs', category: 'pet-food', subcategory: 'wet-food', brand: 'Sierra Kitchen', supplier: 3, cost: 2199, price: 3799, stock: 18, threshold: 5, subscription: true, image: '/images/dog.jpg', description: 'Case of twelve 13 oz cans of grain-free wet dog food. Serve alone or mixed with dry food.' },
      { name: 'Soft-Baked Chicken Training Treats, 16 oz', species: 'dogs', category: 'pet-food', subcategory: 'treats', brand: 'Paw Haven Treats', supplier: 1, cost: 499, price: 999, stock: 60, threshold: 10, subscription: true, image: '/images/dog.jpg', description: 'Soft-baked chicken treats that break easily for training rewards. Resealable 16 oz pouch.' },
      { name: 'Reflective Nylon Dog Leash, 6 ft', species: 'dogs', category: 'toys-accessories', subcategory: 'leashes', brand: 'Trail Paws', supplier: 2, cost: 450, price: 1099, stock: 30, threshold: 6, image: '/images/dog.jpg', description: '6 ft nylon leash with reflective stitching for evening walks and a padded handle.' },
      { name: 'Padded Adjustable Dog Collar', species: 'dogs', category: 'toys-accessories', subcategory: 'collars', brand: 'Trail Paws', supplier: 2, cost: 350, price: 899, stock: 45, threshold: 8, image: '/images/dog.jpg', description: 'Adjustable padded collar with a quick-release buckle. Choose size S, M or L.', variations: [{ name: 'Size', options: ['S', 'M', 'L'] }] },
      { name: 'Orthopedic Memory Foam Dog Bed', species: 'dogs', category: 'toys-accessories', subcategory: 'beds', brand: 'Cozy Den', supplier: 1, cost: 3200, price: 6999, discount: 5999, stock: 8, threshold: 3, featured: true, image: '/images/dog.jpg', description: 'Memory foam dog bed with a removable, machine-washable cover. Medium size for dogs up to 60 lb.' },
      { name: 'Durable Rubber Chew Toy, 3-Pack', species: 'dogs', category: 'toys-accessories', subcategory: 'toys', brand: 'Play Pack', supplier: 2, cost: 600, price: 1499, stock: 50, threshold: 10, image: '/images/dog.jpg', description: 'Three durable rubber chew toys in different shapes. Rinse with water after play.' },
      { name: 'Deshedding Dog Brush', species: 'dogs', category: 'grooming-hygiene', subcategory: 'grooming', brand: 'Fresh Coat', supplier: 1, cost: 500, price: 1299, stock: 35, threshold: 6, image: '/images/dog.jpg', description: 'Stainless steel deshedding brush with a comfortable grip for regular coat care.' },
      { name: 'Oatmeal Dog Shampoo, 20 oz', species: 'dogs', category: 'grooming-hygiene', subcategory: 'grooming', brand: 'Fresh Coat', supplier: 1, cost: 480, price: 1199, stock: 28, threshold: 6, image: '/images/dog.jpg', description: 'Gentle oatmeal shampoo for dogs. 20 oz bottle. Read the label before use.' },
      { name: 'Everyday Joint Support Soft Chews for Dogs, 120 ct', species: 'dogs', category: 'health-wellness', subcategory: 'supplements', brand: 'Well Paws', supplier: 3, cost: 1400, price: 2799, stock: 20, threshold: 5, image: '/images/dog.jpg', description: 'Daily soft chew with glucosamine and chondroitin for adult dogs. This is a supplement, not a medicine. Ask your veterinarian before use.' },
      { name: 'Dental Stick Value Pack for Dogs', species: 'dogs', category: 'health-wellness', subcategory: 'dental', brand: 'Well Paws', supplier: 3, cost: 700, price: 1599, stock: 30, threshold: 6, image: '/images/dog.jpg', description: 'Chewable dental sticks that help clean teeth through chewing. Always supervise your dog during chewing.' },
      // Cats
      { name: 'Indoor Dry Cat Food, Salmon Recipe, 12 lb', species: 'cats', category: 'pet-food', subcategory: 'dry-food', brand: 'Paw Haven Basics', supplier: 3, cost: 1599, price: 2899, stock: 35, threshold: 8, featured: true, subscription: true, image: '/images/cat.jpg', description: 'Complete dry food for indoor adult cats. Salmon recipe in a 12 lb bag.' },
      { name: 'Kitten Formula Dry Cat Food, 6 lb', species: 'cats', category: 'pet-food', subcategory: 'kitten-food', brand: 'Paw Haven Basics', supplier: 3, cost: 999, price: 1899, stock: 22, threshold: 6, subscription: true, image: '/images/cat.jpg', description: 'Dry food for kittens up to 12 months. Small kibble design for young cats.' },
      { name: 'Pate Wet Cat Food Variety Pack, 12 Cans', species: 'cats', category: 'pet-food', subcategory: 'wet-food', brand: 'Sierra Kitchen', supplier: 3, cost: 1299, price: 2399, stock: 26, threshold: 6, subscription: true, image: '/images/cat.jpg', description: 'Twelve 3 oz cans of pate wet cat food in chicken, turkey and salmon flavors.' },
      { name: 'Freeze-Dried Tuna Cat Treats', species: 'cats', category: 'pet-food', subcategory: 'treats', brand: 'Paw Haven Treats', supplier: 1, cost: 400, price: 899, stock: 40, threshold: 8, subscription: true, image: '/images/cat.jpg', description: 'Single-ingredient freeze-dried tuna treats for cats. Use as a reward or topper.' },
      { name: 'Clumping Clay Litter, 20 lb', species: 'cats', category: 'grooming-hygiene', subcategory: 'litter', brand: 'Fresh Coat', supplier: 1, cost: 700, price: 1399, stock: 55, threshold: 10, subscription: true, image: '/images/cat.jpg', description: 'Unscented clumping clay litter for daily scooping. 20 lb bag.' },
      { name: 'Covered Litter Box with Filter', species: 'cats', category: 'grooming-hygiene', subcategory: 'litter-boxes', brand: 'Fresh Coat', supplier: 2, cost: 1700, price: 3599, stock: 15, threshold: 4, image: '/images/cat.jpg', description: 'Covered litter box with a carbon filter and a swing door. Easy to clean base tray.' },
      { name: 'Sisal Scratching Post, 24 in', species: 'cats', category: 'toys-accessories', subcategory: 'scratching-posts', brand: 'Cozy Den', supplier: 2, cost: 1200, price: 2799, stock: 14, threshold: 4, image: '/images/cat.jpg', description: '24 inch sisal rope scratching post with a stable base and a hanging toy.' },
      { name: 'Feather Wand Cat Toy', species: 'cats', category: 'toys-accessories', subcategory: 'toys', brand: 'Play Pack', supplier: 2, cost: 200, price: 599, stock: 60, threshold: 10, image: '/images/cat.jpg', description: 'Interactive wand toy with feather attachments for active indoor play.' },
      { name: 'Wall Self-Grooming Cat Brush', species: 'cats', category: 'grooming-hygiene', subcategory: 'grooming', brand: 'Fresh Coat', supplier: 1, cost: 250, price: 699, stock: 40, threshold: 8, image: '/images/cat.jpg', description: 'Wall-mounted grooming brush with adhesive strips and screws included.' },
      // Birds
      { name: 'Fortified Parakeet Seed Blend, 5 lb', species: 'birds', category: 'pet-food', subcategory: 'bird-food', brand: 'Wing Song', supplier: 2, cost: 500, price: 1199, stock: 30, threshold: 6, subscription: true, image: '/images/bird.jpg', description: 'Seed blend for parakeets and budgies in a 5 lb bag. Close the bag after use.' },
      { name: 'Cockatiel Daily Food, 4 lb', species: 'birds', category: 'pet-food', subcategory: 'bird-food', brand: 'Wing Song', supplier: 2, cost: 650, price: 1499, stock: 20, threshold: 5, subscription: true, image: '/images/bird.jpg', description: 'Daily food mix for cockatiels with seeds, grains and pellets. 4 lb bag.' },
      { name: 'Medium Bird Cage with Perches', species: 'birds', category: 'toys-accessories', subcategory: 'cages', brand: 'Wing Song', supplier: 2, cost: 3500, price: 7999, stock: 6, threshold: 2, featured: true, image: '/images/bird.jpg', description: 'Powder-coated steel bird cage with two wooden perches and two feeding cups. Suitable for small to medium pet birds.' },
      { name: 'Natural Wood Bird Perch Set', species: 'birds', category: 'toys-accessories', subcategory: 'perches', brand: 'Wing Song', supplier: 2, cost: 500, price: 1299, stock: 25, threshold: 5, image: '/images/bird.jpg', description: 'Set of natural wood perches in three sizes with wing nuts for easy mounting.' },
      { name: 'Bird Foraging Shredder Toys, 6-Pack', species: 'birds', category: 'toys-accessories', subcategory: 'toys', brand: 'Play Pack', supplier: 1, cost: 450, price: 1099, stock: 24, threshold: 5, image: '/images/bird.jpg', description: 'Paper and rattan shredding toys that encourage natural foraging behavior.' },
      // Fish
      { name: 'Tropical Flake Fish Food, 2.5 oz', species: 'fish', category: 'pet-food', subcategory: 'fish-food', brand: 'Blue Current', supplier: 1, cost: 250, price: 699, stock: 45, threshold: 8, subscription: true, image: '/images/aquarium.jpg', description: 'Flake food for tropical freshwater fish. Feed only what the fish eat in a few minutes.' },
      { name: '20-Gallon Glass Aquarium Starter Tank', species: 'fish', category: 'toys-accessories', subcategory: 'aquariums', brand: 'Blue Current', supplier: 1, cost: 4200, price: 8999, stock: 7, threshold: 3, featured: true, image: '/images/aquarium.jpg', description: '20 gallon glass aquarium with a hood and LED light. Filter and heater sold separately.' },
      { name: 'Hang-On Power Filter for 20-30 Gallon Tanks', species: 'fish', category: 'toys-accessories', subcategory: 'filters', brand: 'Blue Current', supplier: 1, cost: 1300, price: 2899, stock: 16, threshold: 4, image: '/images/aquarium.jpg', description: 'Hang-on-back aquarium filter with adjustable flow for tanks from 20 to 30 gallons.' },
      { name: 'Aquarium Water Conditioner, 16 oz', species: 'fish', category: 'health-wellness', subcategory: 'water-care', brand: 'Blue Current', supplier: 1, cost: 350, price: 899, stock: 40, threshold: 8, image: '/images/aquarium.jpg', description: 'Treats tap water before adding it to a freshwater aquarium. Read the label for dosage.' },
      { name: 'LED Aquarium Light, 24 in', species: 'fish', category: 'toys-accessories', subcategory: 'lighting', brand: 'Blue Current', supplier: 1, cost: 1500, price: 3299, stock: 12, threshold: 4, image: '/images/aquarium.jpg', description: '24 inch LED light bar for planted and community aquariums with a daylight-white output.' },
      // Small pets
      { name: 'Timothy Hay Forage, 5 lb', species: 'small-pets', category: 'pet-food', subcategory: 'hay', brand: 'Meadow Patch', supplier: 3, cost: 600, price: 1499, stock: 30, threshold: 6, featured: true, subscription: true, image: '/images/small-pets.jpg', description: 'Fresh-cut timothy hay for rabbits, guinea pigs and chinchillas. 5 lb bag.' },
      { name: 'Rabbit & Guinea Pig Pellets, 10 lb', species: 'small-pets', category: 'pet-food', subcategory: 'dry-food', brand: 'Meadow Patch', supplier: 3, cost: 900, price: 1999, stock: 24, threshold: 6, subscription: true, image: '/images/small-pets.jpg', description: 'Timothy-based pellets for adult rabbits and guinea pigs. 10 lb bag.' },
      { name: 'Small Pet Habitat Cage with Hideout', species: 'small-pets', category: 'toys-accessories', subcategory: 'habitats', brand: 'Cozy Den', supplier: 2, cost: 2500, price: 5599, stock: 9, threshold: 3, image: '/images/small-pets.jpg', description: 'Wire habitat with a deep base tray, a wooden hideout and a water bottle holder. Suitable for guinea pigs and rabbits.' },
      { name: 'Paper Bedding, 40 L', species: 'small-pets', category: 'grooming-hygiene', subcategory: 'bedding', brand: 'Meadow Patch', supplier: 3, cost: 700, price: 1599, stock: 30, threshold: 6, image: '/images/small-pets.jpg', description: 'Soft paper bedding for small pet habitats. Absorbent and dust-free. 40 liter bag.' },
      { name: 'Small Animal Chew Toys, 5-Pack', species: 'small-pets', category: 'toys-accessories', subcategory: 'toys', brand: 'Play Pack', supplier: 1, cost: 300, price: 799, stock: 36, threshold: 8, image: '/images/small-pets.jpg', description: 'Natural wood chew toys in five shapes for rabbits, guinea pigs and hamsters.' },
    ];

    const speciesPrefix: Record<string, string> = { dogs: 'DOG', cats: 'CAT', birds: 'BRD', fish: 'FSH', 'small-pets': 'SML' };
    let n = 0;
    for (const p of products) {
      n += 1;
      const sku = `PH-${speciesPrefix[p.species]}-${String(n).padStart(3, '0')}`;
      const barcode = `8500000${String(n).padStart(5, '0')}`;
      const slug = p.name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 80);
      const ins = run(
        `INSERT INTO products (slug, name, sku, barcode, species, category, subcategory, brand, supplier_id, description, images, cost_cents, price_cents, discount_price_cents,
          low_stock_threshold, weight_grams, variations, status, is_featured, is_subscription_eligible, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, 'active', ?, ?, ?, ?)`,
        slug,
        p.name,
        sku,
        barcode,
        p.species,
        p.category,
        p.subcategory,
        p.brand,
        p.supplier,
        p.description,
        JSON.stringify([p.image]),
        p.cost,
        p.price,
        p.discount ?? null,
        p.threshold,
        JSON.stringify(p.variations ?? []),
        p.featured ? 1 : 0,
        p.subscription ? 1 : 0,
        now,
        now,
      );
      run('INSERT INTO inventory (product_id, branch_id, quantity, reserved) VALUES (?, ?, 0, 0)', ins.lastInsertRowid, MAIN_BRANCH_ID);
      changeStock({
        productId: ins.lastInsertRowid,
        branchId: MAIN_BRANCH_ID,
        type: 'receive',
        delta: p.stock,
        reason: 'Opening stock from demo catalog seed',
        userId: null,
        referenceType: 'seed',
        referenceId: sku,
      });
    }

    // ---------------- demo promotion
    run(
      `INSERT INTO discounts (code, name, type, value, scope, scope_value, min_subtotal_cents, starts_at, ends_at, active, usage_limit, created_at)
       VALUES ('WELCOME10', 'Welcome 10% off (demo code)', 'percentage', 1000, 'all', NULL, 3500, NULL, NULL, 1, NULL, ?)`,
      now,
    );
  });

  console.log('Seed complete.');
  console.log('Demo accounts (change these passwords before any real use):');
  console.log(`  Admin:    admin@pawhaven.example    / ${adminPassword}`);
  console.log(`  Manager:  manager@pawhaven.example  / ${managerPassword}`);
  console.log(`  Employee: employee@pawhaven.example / ${employeePassword}`);
  console.log(`  Customer: customer@pawhaven.example / ${customerPassword}`);
  console.log('Store contact details and tax rates are empty on purpose. Set them in Admin > Settings before selling.');
  console.log('This build is online-only: there is no POS, walk-in or pickup flow.');
}

seed();
