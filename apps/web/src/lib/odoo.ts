const DEFAULT_ODOO_URL = 'http://localhost:8069';

export function getOdooUrl(): string | null {
  const configuredUrl = process.env.NEXT_PUBLIC_ODOO_URL?.trim() || DEFAULT_ODOO_URL;

  try {
    const url = new URL(configuredUrl);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    return url.toString().replace(/\/$/, '');
  } catch {
    return null;
  }
}
