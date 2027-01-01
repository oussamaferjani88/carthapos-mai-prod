/**
 * The till before it has its design: no shop, no colours yet, so CarthaPOS's own black and
 * white. The way through on one side, the key on the other.
 */
import { tr } from '@/lib/i18n';
import CarthaLogo from './CarthaLogo';
import LanguageSwitch from './LanguageSwitch';

/** CarthaPOS's colours, whatever theme was there before. */
const BRAND = {
  '--background': '#fff', '--foreground': '#111317', '--card': '#fff', '--card-foreground': '#111317',
  '--primary': '#111317', '--primary-foreground': '#fff', '--primary-text': '#111317', '--primary-soft': '#ececec',
  '--muted': '#f3f3f4', '--muted-foreground': '#5b6068', '--accent': '#f3f3f4', '--accent-foreground': '#111317',
  '--border': '#dddfe3', '--input': '#c9ccd2', '--ring': '#111317',
};

export default function ActivationScene({ children }) {
  const steps = [tr('Collez votre clé d\'activation'), tr('Votre design et vos modules arrivent'), tr('Créez votre compte et vendez')];
  return (
    <div style={BRAND} className="grid min-h-screen bg-background text-foreground lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]" data-testid="activation-scene">
      <LanguageSwitch />
      <div className="relative hidden overflow-hidden bg-[#0b0c0e] text-white lg:block">
        <svg className="absolute inset-0 h-full w-full" viewBox="0 0 800 1000" preserveAspectRatio="xMidYMid slice" aria-hidden>
          <g fill="none" stroke="#fff" strokeLinecap="round">
            {[330, 420, 510, 600, 690].map((r, i) => <circle key={r} cx="720" cy="250" r={r} strokeWidth="1.5" opacity={0.2 - i * 0.03} />)}
            <path d="M880 90a226 226 0 1 0 0 320" strokeWidth="84" opacity="0.1" />
          </g>
        </svg>
        <div className="relative flex h-full flex-col justify-between p-14">
          <CarthaLogo named className="size-11" hole="#0b0c0e" />
          <div>
            <h2 className="max-w-[12ch] text-6xl font-bold leading-[1.05] tracking-tight">{tr('Votre aventure commence ici.')}</h2>
            <ol className="mt-10 space-y-4">
              {steps.map((step, i) => (
                <li key={step} className="flex items-center gap-4 text-lg">
                  <span className={`flex size-9 shrink-0 items-center justify-center rounded-full text-base font-bold ${i === 0 ? 'bg-white text-[#0b0c0e]' : 'border border-white/40'}`}>{i + 1}</span>
                  <span className={i === 0 ? '' : 'text-white/70'}>{step}</span>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </div>
      <div className="flex min-w-0 flex-col items-center justify-center p-8 pt-24">
        <div className="w-full max-w-md">
          <CarthaLogo className="mb-6 size-14 lg:hidden" />
          {children}
        </div>
      </div>
    </div>
  );
}
