/**
 * What the program is called on Windows: « CarthaPOS-<business> », with dashes for spaces.
 * The installer gives the same name to its shortcuts ($appLabel in nsis-installer.nsh).
 */
const BRAND = 'CarthaPOS';

export function appName(businessName) {
  const shop = String(businessName ?? '').trim().replace(/[\s-]+/g, '-').replace(/^-|-$/g, '');
  return !shop || shop.toLowerCase() === BRAND.toLowerCase() ? BRAND : `${BRAND}-${shop}`;
}
