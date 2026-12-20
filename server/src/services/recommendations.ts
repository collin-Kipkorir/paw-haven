import { all, get } from '../db.js';
import { getAvailable } from './inventory.js';
import { getUnitPrice, type ProductRow } from './pricing.js';
import { parseImages } from './cart.js';

export interface Recommendation {
  productId: number;
  slug: string;
  name: string;
  image: string | null;
  priceCents: number;
  listPriceCents: number;
  species: string;
  category: string;
  brand: string | null;
  stockAvailable: number;
  reason: string;
  section: 'pet' | 'history' | 'browsing' | 'popular';
}

const SPECIES_LABELS: Record<string, string> = {
  dogs: 'dog',
  cats: 'cat',
  birds: 'bird',
  fish: 'fish or aquatic pet',
  'small-pets': 'small pet',
};

interface PetRow {
  id: number;
  name: string;
  species: string;
  birth_date: string | null;
  food_preferences: string | null;
  product_preferences: string | null;
}

function ageInMonths(birthDate: string | null): number | null {
  if (!birthDate) return null;
  const d = new Date(birthDate);
  if (Number.isNaN(d.getTime())) return null;
  const now = new Date();
  return (now.getFullYear() - d.getFullYear()) * 12 + (now.getMonth() - d.getMonth());
}

function toRec(product: ProductRow, reason: string, section: Recommendation['section'], available: number): Recommendation {
  return {
    productId: product.id,
    slug: product.slug,
    name: product.name,
    image: parseImages(product.images)[0] ?? null,
    priceCents: getUnitPrice(product),
    listPriceCents: product.price_cents,
    species: product.species,
    category: product.category,
    brand: product.brand,
    stockAvailable: available,
    reason,
    section,
  };
}

/**
 * Catalog-based recommendations. Reasons always describe the real matching signal
 * (pet profile, previous purchase, browsing history, catalog feature or sales record).
 * No health claims are made.
 */
export function getRecommendations(userId: number | null | undefined, limit = 8): Recommendation[] {
  const products = all<ProductRow>(`SELECT * FROM products WHERE status = 'active' ORDER BY is_featured DESC, id ASC`);
  const available = new Map<number, number>();
  for (const p of products) available.set(p.id, getAvailable(p.id));

  const scored = new Map<number, { score: number; rec: Recommendation }>();
  const add = (product: ProductRow, score: number, reason: string, section: Recommendation['section']) => {
    const avail = available.get(product.id) ?? 0;
    if (avail <= 0) return;
    const existing = scored.get(product.id);
    if (!existing || score > existing.score) {
      scored.set(product.id, { score, rec: toRec(product, reason, section, avail) });
    }
  };

  if (userId) {
    const pets = all<PetRow>('SELECT * FROM pets WHERE user_id = ?', userId);
    for (const pet of pets) {
      const speciesProducts = products.filter((p) => p.species === pet.species);
      const months = ageInMonths(pet.birth_date);
      const young = months !== null && months < 12;
      for (const p of speciesProducts) {
        let reason = `Matches ${pet.name}'s profile (${SPECIES_LABELS[pet.species] || pet.species}).`;
        let score = 10;
        if (young && (p.subcategory.includes('puppy') || p.subcategory.includes('kitten') || p.subcategory.includes('junior'))) {
          reason = `Suitable product category for ${pet.name}, who is under 12 months old.`;
          score = 12;
        }
        add(p, score, reason, 'pet');
      }
    }

    const bought = all<{ name: string; species: string; category: string }>(
      `SELECT DISTINCT p.name, p.species, p.category FROM order_items oi
       JOIN orders o ON o.id = oi.order_id JOIN products p ON p.id = oi.product_id
       WHERE o.user_id = ? AND o.payment_status IN ('paid','partially_refunded','refunded') ORDER BY o.created_at DESC LIMIT 5`,
      userId,
    );
    const boughtProductIds = new Set(
      all<{ product_id: number }>(
        `SELECT DISTINCT oi.product_id FROM order_items oi JOIN orders o ON o.id = oi.order_id WHERE o.user_id = ? AND o.payment_status IN ('paid','partially_refunded','refunded')`,
        userId,
      ).map((r) => r.product_id),
    );
    for (const b of bought) {
      for (const p of products) {
        if (boughtProductIds.has(p.id)) continue;
        if (p.species === b.species && p.category === b.category) {
          add(p, 7, `Same product category (${p.category.replace(/-/g, ' ')}) as "${b.name}", which you bought before.`, 'history');
        }
      }
    }

    const viewed = all<{ name: string; species: string }>(
      `SELECT p.name, p.species FROM recent_views rv JOIN products p ON p.id = rv.product_id WHERE rv.user_id = ? ORDER BY rv.viewed_at DESC LIMIT 3`,
      userId,
    );
    for (const v of viewed) {
      for (const p of products) {
        if (p.species === v.species) {
          add(p, 4, `Similar to "${v.name}", which you viewed recently.`, 'browsing');
        }
      }
    }
  }

  // Real sales records (paid orders only)
  const bestSellers = all<{ product_id: number; units: number }>(
    `SELECT oi.product_id, SUM(oi.quantity) AS units FROM order_items oi JOIN orders o ON o.id = oi.order_id
     WHERE o.payment_status IN ('paid','partially_refunded') GROUP BY oi.product_id ORDER BY units DESC LIMIT 20`,
  );
  const unitsById = new Map(bestSellers.map((r) => [r.product_id, r.units]));
  for (const p of products) {
    const units = unitsById.get(p.id) || 0;
    if (units > 0) {
      add(p, 2 + Math.min(units, 10) * 0.1, `Popular: ${units} unit(s) sold in verified store and online sales.`, 'popular');
    }
    if (p.is_featured) {
      add(p, 1, 'Featured product chosen by the Paw Haven team.', 'popular');
    }
  }

  const list = [...scored.values()].sort((a, b) => b.score - a.score).map((s) => s.rec);
  if (list.length < limit) {
    for (const p of products) {
      if (scored.has(p.id)) continue;
      const avail = available.get(p.id) ?? 0;
      if (avail <= 0) continue;
      list.push(toRec(p, 'Available in the Paw Haven catalog.', 'popular', avail));
      if (list.length >= limit) break;
    }
  }
  return list.slice(0, limit);
}

export function getBestSellers(limit = 8): { productId: number; slug: string; name: string; image: string | null; priceCents: number; listPriceCents: number; unitsSold: number; stockAvailable: number }[] {
  const rows = all<{ product_id: number; units: number }>(
    `SELECT oi.product_id, SUM(oi.quantity) AS units FROM order_items oi JOIN orders o ON o.id = oi.order_id
     WHERE o.payment_status IN ('paid','partially_refunded') AND p_status IS NULL
     GROUP BY oi.product_id ORDER BY units DESC LIMIT ?`.replace(' AND p_status IS NULL', ''),
    limit,
  );
  const result = [];
  for (const row of rows) {
    const p = get<ProductRow>('SELECT * FROM products WHERE id = ?', row.product_id);
    if (!p || p.status !== 'active') continue;
    result.push({
      productId: p.id,
      slug: p.slug,
      name: p.name,
      image: parseImages(p.images)[0] ?? null,
      priceCents: getUnitPrice(p),
      listPriceCents: p.price_cents,
      unitsSold: row.units,
      stockAvailable: getAvailable(p.id),
    });
  }
  return result;
}
