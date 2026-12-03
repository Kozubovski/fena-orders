export const SUPPORTED_COUNTRIES = ['GB', 'IE'] as const;
export type Country = (typeof SUPPORTED_COUNTRIES)[number];

export const SUPPORTED_CURRENCIES = ['GBP', 'EUR'] as const;
export type Currency = (typeof SUPPORTED_CURRENCIES)[number];

export const PRODUCT_CATEGORIES = ['furniture', 'electronics'] as const;
export type ProductCategory = (typeof PRODUCT_CATEGORIES)[number];
