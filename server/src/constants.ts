export interface SpeciesCategory {
  slug: string;
  name: string;
  tagline: string;
  description: string;
  image: string;
}

export const SPECIES_CATEGORIES: SpeciesCategory[] = [
  {
    slug: 'dogs',
    name: 'Dogs',
    tagline: 'Food, treats, toys and everyday gear',
    description: 'Dry and wet food, treats, collars, leashes, beds, toys, grooming, feeding and training accessories for dogs.',
    image: '/images/dog.jpg',
  },
  {
    slug: 'cats',
    name: 'Cats',
    tagline: 'Food, litter, scratchers and comfort',
    description: 'Dry and wet food, treats, litter, litter boxes, scratching posts, beds, toys, grooming and feeding accessories for cats.',
    image: '/images/cat.jpg',
  },
  {
    slug: 'birds',
    name: 'Birds',
    tagline: 'Seed, cages, perches and play',
    description: 'Bird food, cages, toys, perches, feeding accessories, cleaning supplies and care essentials for pet birds.',
    image: '/images/bird.jpg',
  },
  {
    slug: 'fish',
    name: 'Fish & Aquatic Pets',
    tagline: 'Aquariums, filters and water care',
    description: 'Fish food, aquariums, filters, water conditioners, lighting, decorations, pumps and cleaning equipment.',
    image: '/images/aquarium.jpg',
  },
  {
    slug: 'small-pets',
    name: 'Small Pets',
    tagline: 'Habitats, bedding, hay and treats',
    description: 'Food, cages, habitats, bedding, toys, feeding accessories and grooming essentials for rabbits, guinea pigs, hamsters and other small pets.',
    image: '/images/small-pets.jpg',
  },
];

export interface ProductCategory {
  slug: string;
  name: string;
  tagline: string;
  image: string;
}

export const PRODUCT_CATEGORIES: ProductCategory[] = [
  { slug: 'pet-food', name: 'Pet Food', tagline: 'Everyday meals, treats and chews', image: '/images/dog.jpg' },
  { slug: 'toys-accessories', name: 'Toys & Accessories', tagline: 'Play, rest, walk and explore', image: '/images/cat.jpg' },
  { slug: 'grooming-hygiene', name: 'Grooming & Hygiene', tagline: 'Brushes, washes, litter and cleanup', image: '/images/small-pets.jpg' },
  { slug: 'health-wellness', name: 'Health & Wellness', tagline: 'Supplements, dental care and daily care', image: '/images/aquarium.jpg' },
];

export const SPECIES_LABELS: Record<string, string> = {
  dogs: 'Dogs',
  cats: 'Cats',
  birds: 'Birds',
  fish: 'Fish & Aquatic Pets',
  'small-pets': 'Small Pets',
};

export const CATEGORY_LABELS: Record<string, string> = {
  'pet-food': 'Pet Food',
  'toys-accessories': 'Toys & Accessories',
  'grooming-hygiene': 'Grooming & Hygiene',
  'health-wellness': 'Health & Wellness',
};

export const US_STATES = [
  'AL', 'AK', 'AZ', 'AR', 'CA', 'CO', 'CT', 'DE', 'FL', 'GA', 'HI', 'ID', 'IL', 'IN', 'IA', 'KS', 'KY', 'LA', 'ME', 'MD',
  'MA', 'MI', 'MN', 'MS', 'MO', 'MT', 'NE', 'NV', 'NH', 'NJ', 'NM', 'NY', 'NC', 'ND', 'OH', 'OK', 'OR', 'PA', 'RI', 'SC',
  'SD', 'TN', 'TX', 'UT', 'VT', 'VA', 'WA', 'WV', 'WI', 'WY', 'DC',
];

export const FULFILLMENT_LABELS: Record<string, string> = {
  home_delivery: 'Home delivery',
  local_delivery: 'Local delivery',
};

export const ORDER_STATUS_LABELS: Record<string, string> = {
  pending_payment: 'Pending Payment',
  paid: 'Paid',
  processing: 'Processing',
  packed: 'Packed',
  shipped: 'Shipped',
  in_transit: 'In Transit',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
  refunded: 'Refunded',
};
