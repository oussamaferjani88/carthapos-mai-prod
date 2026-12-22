import i18next from 'i18next';

/**
 * The language of the EDITOR's own interface (top bar, panels, inspector, palette).
 *
 * Not to be confused with the Brand panel's language (`tokens.locale.language`), which
 * configures the GENERATED POS and is saved in the document. This one is a per-browser
 * preference: it is never saved in the document, never undoable and never marks it dirty.
 *
 * The editor shares the portal's i18next instance (see register.ts), so switching it
 * also switches the portal around it — one language for the operator's whole screen.
 */

export const EDITOR_LANGUAGES = ['fr', 'en'] as const;
export type EditorLanguage = (typeof EDITOR_LANGUAGES)[number];

export const EDITOR_LANGUAGE_STORAGE_KEY = 'pb:editor-language';

function isEditorLanguage(value: unknown): value is EditorLanguage {
  return typeof value === 'string' && (EDITOR_LANGUAGES as readonly string[]).includes(value);
}

/** The editor language in effect: `fr` for any French locale (`fr-FR`, `fr-CA`…), else `en`. */
export function currentEditorLanguage(language: string | undefined = i18next.language): EditorLanguage {
  return typeof language === 'string' && language.toLowerCase().startsWith('fr') ? 'fr' : 'en';
}

export function storedEditorLanguage(): EditorLanguage | null {
  try {
    const value = window.localStorage.getItem(EDITOR_LANGUAGE_STORAGE_KEY);
    return isEditorLanguage(value) ? value : null;
  } catch {
    return null;
  }
}

/** Switch the editor (instantly: every `useTranslation` re-renders) and remember the choice. */
export async function setEditorLanguage(language: EditorLanguage): Promise<void> {
  if (!isEditorLanguage(language)) return;
  try {
    window.localStorage.setItem(EDITOR_LANGUAGE_STORAGE_KEY, language);
  } catch {
    // Private mode / storage disabled: the switch still applies for this session.
  }
  if (currentEditorLanguage() !== language || i18next.language !== language) {
    try {
      await i18next.changeLanguage(language);
    } catch {
      // The portal's language detector also caches the language in localStorage and
      // throws when storage is unavailable (private mode, quota), which aborts the
      // switch. Make its cache write best-effort, then switch again.
      makeDetectorCacheSafe();
      await i18next.changeLanguage(language);
    }
  }
}

interface CachingDetector {
  cacheUserLanguage?: (language: string) => void;
  __pbSafe?: boolean;
}

function makeDetectorCacheSafe(): void {
  const detector = (i18next.services as { languageDetector?: CachingDetector } | undefined)?.languageDetector;
  if (!detector || detector.__pbSafe || typeof detector.cacheUserLanguage !== 'function') return;
  const original = detector.cacheUserLanguage.bind(detector);
  detector.cacheUserLanguage = (language: string) => {
    try {
      original(language);
    } catch {
      // Storage unavailable: the language still applies for this session.
    }
  };
  detector.__pbSafe = true;
}

/** On mount: apply the remembered editor language, if any. */
export function applyStoredEditorLanguage(): void {
  const stored = storedEditorLanguage();
  if (stored && i18next.language !== stored) void i18next.changeLanguage(stored);
}
