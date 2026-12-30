/**
 * Signing in and the locked till, on one screen: the time and the shop's name on its own
 * colour, large enough to be read across the room, and beside them what is asked.
 */
import { useEffect, useState } from 'react';

import { getLocale } from '@/lib/i18n';

export default function AuthScene({ config, className = '', children }) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);
  const name = config?.theme?.businessName || config?.businessName || 'CarthaPOS';
  const logo = config?.theme?.logo || config?.logo;

  return (
    <div className={`grid min-h-screen grid-cols-1 bg-background lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)] ${className}`} data-testid="auth-scene">
      {/* The shade over the shop's colour keeps white words readable, however pale the colour. */}
      <div className="relative hidden overflow-hidden bg-primary text-white lg:block">
        <div className="absolute inset-0 bg-gradient-to-br from-black/60 to-black/80" />
        <div className="relative flex h-full flex-col justify-between p-12">
          <div className="flex items-center gap-4">
            {logo ? <img src={logo} alt="" className="h-14 max-w-[180px] rounded-xl bg-white object-contain p-1.5" /> : null}
            <p className="min-w-0 truncate text-2xl font-bold tracking-tight">{name}</p>
          </div>
          <div>
            <p className="text-8xl font-bold leading-none tracking-tighter tabular-nums">{now.toLocaleTimeString(getLocale(), { hour: '2-digit', minute: '2-digit' })}</p>
            <p className="mt-4 text-2xl first-letter:uppercase">{now.toLocaleDateString(getLocale(), { weekday: 'long', day: 'numeric', month: 'long' })}</p>
          </div>
        </div>
      </div>
      <div className="flex min-h-0 min-w-0 flex-col items-center justify-center overflow-y-auto p-8">{children}</div>
    </div>
  );
}
