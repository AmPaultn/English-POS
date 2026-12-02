/**
 * Global Application Configuration
 * 
 * Provides unified business information, currency formatting, and default settings.
 * All properties read from environment variables first, with sensible defaults.
 */

export interface AppConfig {
  business: {
    name: string;
    legalName: string;
    tagline: string;
    address: string;
    phone: string;
    email: string;
    taxId: string; // Matricule Fiscale or equivalent
    websiteUrl: string;
    portalUrl: string;
    logoUrl: string;
  };
  currency: {
    code: string;       // e.g. "TND", "USD", "EUR"
    symbol: string;     // e.g. "TND", "$", "€"
    decimals: number;   // 3 for TND, 2 for USD/EUR
    position: 'prefix' | 'suffix';
  };
  tax: {
    defaultRate: number; // e.g. 0.19 for 19%
    fiscalStamp: number; // e.g. 1.000 for Tunisia
    withholdingTaxRate: number; // e.g. 0.015
  };
}

export const APP_CONFIG: AppConfig = {
  business: {
    name: process.env.NEXT_PUBLIC_BUSINESS_NAME || 'English Center Management',
    legalName: process.env.NEXT_PUBLIC_BUSINESS_LEGAL_NAME || 'Your Legal Entity Name',
    tagline: process.env.NEXT_PUBLIC_BUSINESS_TAGLINE || 'Welcome to English Center Management',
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
    defaultRate: parseFloat(process.env.NEXT_PUBLIC_TAX_DEFAULT_RATE || '0.10'),
    fiscalStamp: parseFloat(process.env.NEXT_PUBLIC_TAX_FISCAL_STAMP || '0.00'),
    withholdingTaxRate: parseFloat(process.env.NEXT_PUBLIC_TAX_WITHHOLDING_RATE || '0.00'),
  },
};

/**
 * Formats a monetary number using the configured currency and decimal rules.
 * Examples:
 *   formatCurrency(12.5) -> "12.500 TND" (if code is TND, decimals is 3)
 *   formatCurrency(12.5) -> "$12.50" (if symbol is $, prefix, decimals 2)
 */
export function formatCurrency(
  amount: number | null | undefined,
  overrideDecimals?: number
): string {
  if (amount === null || amount === undefined || isNaN(amount)) {
    amount = 0;
  }

  const decimals = overrideDecimals !== undefined ? overrideDecimals : APP_CONFIG.currency.decimals;
  const formattedNumber = amount.toLocaleString(undefined, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });

  if (APP_CONFIG.currency.position === 'prefix') {
    return `${APP_CONFIG.currency.symbol}${formattedNumber}`;
  }
  return `${formattedNumber} ${APP_CONFIG.currency.symbol}`;
}
