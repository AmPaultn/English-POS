/**
 * Global Application Configuration
 *
 * Provides unified white-label center information, currency formatting, tax defaults,
 * and configurable academic settings. All properties read from environment variables
 * first and are overridden at runtime by Firestore (`settings/business`).
 */

export interface AppConfig {
  business: {
    name: string;
    legalName: string;
    tagline: string;
    country: string;
    timezone: string;
    locale: string;
    brandColor: string;
    address: string;
    phone: string;
    email: string;
    taxId: string;
    websiteUrl: string;
    portalUrl: string;
    logoUrl: string;
  };
  currency: {
    code: string;       // e.g. "USD", "EUR", "GBP", "MAD", "TND"
    symbol: string;     // e.g. "$", "€", "£", "TND"
    decimals: number;   // 2 for USD/EUR, 3 for TND/KWD, 0 for JPY
    position: 'prefix' | 'suffix';
  };
  tax: {
    label: string;      // e.g. "VAT", "Sales Tax", "GST", "TVA"
    defaultRate: number; // e.g. 0.10 for 10%
    fiscalStamp: number; // Optional fixed fee on cash invoices (0 if none)
    withholdingTaxRate: number;
  };
  academic: {
    levels: string[];
    defaultSessionMinutes: number;
    defaultGroupCapacity: number;
  };
}

export const DEFAULT_ACADEMIC_LEVELS = [
  'Beginner (A1)',
  'Elementary (A2)',
  'Intermediate (B1)',
  'Upper-Intermediate (B2)',
  'Advanced (C1)',
  'Proficiency (C2)',
  'Kids & Teens',
  'IELTS / Exam Prep',
  'Business English',
];

export const APP_CONFIG: AppConfig = {
  business: {
    name: process.env.NEXT_PUBLIC_BUSINESS_NAME || 'English Center Management',
    legalName: process.env.NEXT_PUBLIC_BUSINESS_LEGAL_NAME || 'Your Legal Entity Name',
    tagline: process.env.NEXT_PUBLIC_BUSINESS_TAGLINE || 'Empowering English learners worldwide.',
    country: process.env.NEXT_PUBLIC_BUSINESS_COUNTRY || 'Global',
    timezone: process.env.NEXT_PUBLIC_BUSINESS_TIMEZONE || 'UTC',
    locale: process.env.NEXT_PUBLIC_BUSINESS_LOCALE || 'en-US',
    brandColor: process.env.NEXT_PUBLIC_BRAND_COLOR || '#2563eb',
    address: process.env.NEXT_PUBLIC_BUSINESS_ADDRESS || '123 Main Street, City, Country',
    phone: process.env.NEXT_PUBLIC_BUSINESS_PHONE || '+1 000 000 0000',
    email: process.env.NEXT_PUBLIC_BUSINESS_EMAIL || 'learn@lancercommunities.com',
    taxId: process.env.NEXT_PUBLIC_BUSINESS_TAX_ID || 'TAX-000000',
    websiteUrl: process.env.NEXT_PUBLIC_WEBSITE_URL || 'https://your-domain.com',
    portalUrl: process.env.NEXT_PUBLIC_PORTAL_URL || 'https://your-domain.com/portal',
    logoUrl: process.env.NEXT_PUBLIC_LOGO_URL || '',
  },
  currency: {
    code: process.env.NEXT_PUBLIC_CURRENCY_CODE || 'USD',
    symbol: process.env.NEXT_PUBLIC_CURRENCY_SYMBOL || '$',
    decimals: parseInt(process.env.NEXT_PUBLIC_CURRENCY_DECIMALS || '2', 10),
    position: (process.env.NEXT_PUBLIC_CURRENCY_POSITION as 'prefix' | 'suffix') || 'prefix',
  },
  tax: {
    label: process.env.NEXT_PUBLIC_TAX_LABEL || 'VAT / Tax',
    defaultRate: parseFloat(process.env.NEXT_PUBLIC_TAX_DEFAULT_RATE || '0.10'),
    fiscalStamp: parseFloat(process.env.NEXT_PUBLIC_TAX_FISCAL_STAMP || '0.00'),
    withholdingTaxRate: parseFloat(process.env.NEXT_PUBLIC_TAX_WITHHOLDING_RATE || '0.00'),
  },
  academic: {
    levels: DEFAULT_ACADEMIC_LEVELS,
    defaultSessionMinutes: 90,
    defaultGroupCapacity: 12,
  },
};

/**
 * Formats a monetary value using a live AppConfig (from Firestore settings/business)
 * or falls back to static APP_CONFIG defaults.
 */
export function formatMoney(
  amount: number | null | undefined,
  config?: Pick<AppConfig, 'currency'> | null,
  overrideDecimals?: number
): string {
  const safe = amount === null || amount === undefined || isNaN(amount) ? 0 : amount;
  const currency = config?.currency || APP_CONFIG.currency;
  const decimals = overrideDecimals !== undefined ? overrideDecimals : (currency.decimals ?? 2);
  const formattedNumber = safe.toLocaleString(undefined, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });

  if (currency.position === 'prefix') {
    return `${currency.symbol}${formattedNumber}`;
  }
  return `${formattedNumber} ${currency.symbol}`;
}

/**
 * Formats a monetary number using the static configured currency and decimal rules.
 */
export function formatCurrency(
  amount: number | null | undefined,
  overrideDecimals?: number
): string {
  return formatMoney(amount, APP_CONFIG, overrideDecimals);
}
