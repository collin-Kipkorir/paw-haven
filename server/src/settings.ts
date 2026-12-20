import { get, run } from './db.js';
import { nowIso } from './utils.js';

export interface StoreInfo {
  name: string;
  email: string;
  phone: string;
  supportHours: string;
}

export interface AnnouncementSettings {
  enabled: boolean;
  text: string;
}

export interface ShippingMethodConfig {
  enabled: boolean;
  flatCents?: number;
  freeOverCents?: number;
  etaMinDays?: number;
  etaMaxDays?: number;
  zipPrefixes?: string[];
  note?: string;
}

export interface ShippingSettings {
  methods: {
    home_delivery: ShippingMethodConfig;
    local_delivery: ShippingMethodConfig;
  };
}

export interface LoyaltySettings {
  enabled: boolean;
  earnPointsPerDollar: number;
  redeemPointsPerDollar: number;
  minRedeemPoints: number;
  expiryDays: number;
}

export interface SeoSettings {
  title: string;
  description: string;
  ogImage: string;
  social: { instagram: string; facebook: string; x: string; yelp: string };
}

export interface CatalogSettings {
  demoData: boolean;
  demoNotice: string;
}

export interface ReservationSettings {
  holdMinutes: number;
}

export interface SettingsMap {
  store: StoreInfo;
  announcement: AnnouncementSettings;
  shipping: ShippingSettings;
  loyalty: LoyaltySettings;
  seo: SeoSettings;
  reservations: ReservationSettings;
  catalog: CatalogSettings;
}

const DEFAULTS: SettingsMap = {
  store: {
    name: 'Paw Haven Pet Store',
    email: '',
    phone: '',
    supportHours: '',
  },
  announcement: { enabled: false, text: '' },
  shipping: {
    methods: {
      home_delivery: { enabled: true, flatCents: 995, freeOverCents: 7500, etaMinDays: 3, etaMaxDays: 7, note: 'Ships to addresses in the United States.' },
      local_delivery: { enabled: false, flatCents: 1295, etaMinDays: 0, etaMaxDays: 1, zipPrefixes: [], note: '' },
    },
  },
  loyalty: { enabled: true, earnPointsPerDollar: 1, redeemPointsPerDollar: 100, minRedeemPoints: 100, expiryDays: 365 },
  seo: {
    title: 'Paw Haven Pet Store | Pet Food, Supplies and Essentials',
    description:
      'Paw Haven Pet Store sells quality food, toys, accessories and everyday essentials for dogs, cats, birds, fish and small pets. Shop online with delivery in California.',
    ogImage: '/images/hero.jpg',
    social: { instagram: '', facebook: '', x: '', yelp: '' },
  },
  reservations: { holdMinutes: 30 },
  catalog: { demoData: false, demoNotice: '' },
};

export type SettingKey = keyof SettingsMap;

export function getSetting<K extends SettingKey>(key: K): SettingsMap[K] {
  const row = get<{ value: string }>('SELECT value FROM settings WHERE key = ?', key);
  const fallback = DEFAULTS[key];
  if (!row) return structuredClone(fallback);
  try {
    const parsed = JSON.parse(row.value) as Record<string, unknown>;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return { ...(structuredClone(fallback) as object), ...parsed } as unknown as SettingsMap[K];
    }
    return parsed as unknown as SettingsMap[K];
  } catch {
    return structuredClone(fallback);
  }
}

export function getRawSetting<T = unknown>(key: string, fallback: T): T {
  const row = get<{ value: string }>('SELECT value FROM settings WHERE key = ?', key);
  if (!row) return fallback;
  try {
    return JSON.parse(row.value) as T;
  } catch {
    return fallback;
  }
}

export function setSetting(key: string, value: unknown, userId?: number | null): void {
  const now = nowIso();
  run(
    `INSERT INTO settings (key, value, updated_at, updated_by) VALUES (?, ?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at, updated_by = excluded.updated_by`,
    key,
    JSON.stringify(value),
    now,
    userId ?? null,
  );
}

/** Public storefront configuration. Never include private settings. */
export function getPublicSettings() {
  const store = getSetting('store');
  const shipping = getSetting('shipping');
  const loyalty = getSetting('loyalty');
  const seo = getSetting('seo');
  const announcement = getSetting('announcement');
  const catalog = getSetting('catalog');

  // Announcement bar: custom text only shows when an admin enabled it.
  // Shipping promotion text is generated only when a real free-shipping threshold is configured.
  let announcementText = '';
  if (announcement.enabled && announcement.text.trim()) {
    announcementText = announcement.text.trim();
  } else if (shipping.methods.home_delivery.enabled && (shipping.methods.home_delivery.freeOverCents || 0) > 0) {
    const dollars = ((shipping.methods.home_delivery.freeOverCents || 0) / 100).toFixed(2).replace(/\.00$/, '');
    announcementText = `Free home delivery on orders of $${dollars} or more`;
  }

  return {
    store: {
      name: store.name,
      email: store.email,
      phone: store.phone,
      supportHours: store.supportHours,
    },
    announcement: { enabled: !!announcement.enabled && !!announcement.text.trim(), text: announcement.text.trim(), displayText: announcementText },
    shipping: {
      methods: {
        home_delivery: { enabled: !!shipping.methods.home_delivery.enabled },
        local_delivery: { enabled: !!shipping.methods.local_delivery.enabled },
      },
    },
    loyalty: { enabled: !!loyalty.enabled, earnPointsPerDollar: loyalty.earnPointsPerDollar, redeemPointsPerDollar: loyalty.redeemPointsPerDollar, minRedeemPoints: loyalty.minRedeemPoints, expiryDays: loyalty.expiryDays },
    seo,
    catalog: { demoData: !!catalog.demoData, demoNotice: catalog.demoNotice },
  };
}
