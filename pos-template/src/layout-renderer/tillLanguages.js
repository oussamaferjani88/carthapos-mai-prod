/**
 * The Arabic of the editor's blocks (i18n/ar.json here). The editor itself speaks French and
 * English only, so this language is added on the till, over the vendored bundles.
 */
import { i18n, POS_BUILDER_NAMESPACE } from '../vendor/pos-ui';
import ar from './i18n/ar.json';

export function registerTillLanguages() {
  i18n.addResourceBundle('ar', POS_BUILDER_NAMESPACE, ar);
}
