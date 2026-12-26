import { getLanguage, LANGUAGES } from '@/lib/i18n';

/** Saves the till's language, then opens the window again in it (the session is kept). */
export async function changeLanguage(id) {
  if (id === getLanguage()) return;
  await window.electronAPI?.language?.(id);
  window.location.reload();
}

/** Français / English / العربية, on the screens before the login: nobody should have to look for it. */
export default function LanguageSwitch() {
  return (
    <div role="group" aria-label="Langue / Language / اللغة" className="fixed end-4 top-4 z-10 flex gap-1 rounded-xl border bg-card p-1 shadow-sm">
      {LANGUAGES.map(({ id, name }) => (
        <button
          key={id}
          type="button"
          lang={id}
          aria-pressed={id === getLanguage()}
          onClick={() => changeLanguage(id)}
          className={`h-10 rounded-lg px-3 text-sm font-medium ${id === getLanguage() ? 'bg-primary text-primary-foreground' : 'text-foreground hover:bg-muted'}`}
        >
          {name}
        </button>
      ))}
    </div>
  );
}
