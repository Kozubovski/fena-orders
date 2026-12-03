export const SUPPORTED_COUNTRIES = ['GB', 'IE'] as const;
export type Country = (typeof SUPPORTED_COUNTRIES)[number];

export const SUPPORTED_CURRENCIES = ['GBP', 'EUR'] as const;
export type Currency = (typeof SUPPORTED_CURRENCIES)[number];

export type HealthResponse = { status: 'ok' };
