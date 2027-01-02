/**
 * Signing in, the locked till and the first account: one frame, drawn in the character of the
 * shop's model (theme/authStyles.js). The shop's name and the time are on its own side, large
 * enough to be read across the room; what is asked is beside them.
 */
import { useEffect, useState } from 'react';

import { getLocale } from '@/lib/i18n';
import { authStyleOf } from '@/theme/authStyles';
import AuthArt from './AuthArt';
import CarthaLogo from './CarthaLogo';
import './auth-scene.css';

function Clock({ style, compact }) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);
  return (
    <div className="auth-clock" data-time={style} data-compact={compact || undefined}>
      <p className="auth-hour">{now.toLocaleTimeString(getLocale(), { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })}</p>
      <p className="auth-day">{now.toLocaleDateString(getLocale(), { weekday: 'long', day: 'numeric', month: 'long' })}</p>
    </div>
  );
}

/** CarthaPOS, above the shop's name whatever the model; black and white like the logo. */
const Brand = () => <div className="auth-brand" data-testid="auth-brand"><CarthaLogo named className="size-9" hole="var(--auth-hole)" /></div>;

export default function AuthScene({ config, className = '', children }) {
  const style = authStyleOf(config);
  const name = config?.theme?.businessName || config?.businessName || 'CarthaPOS';
  const logo = config?.theme?.logo || config?.logo;
  const { layout } = style;
  const shop = (
    <div className="auth-shop">
      <Brand />
      {logo || name !== 'CarthaPOS' ? (
        <div className="auth-who-shop">
          {logo ? <img src={logo} alt="" className="auth-logo" /> : null}
          {name !== 'CarthaPOS' ? <p className="auth-name">{name}</p> : null}
        </div>
      ) : null}
    </div>
  );

  return (
    <div className={`auth-scene ${className}`} data-testid="auth-scene" data-layout={layout} data-people={style.people} data-face={style.face}>
      <div className="auth-side" data-tone={style.tone}>
        <AuthArt art={style.art} name={name} />
        <div className="auth-words">{shop}<Clock style={style.time} compact={!['start', 'end', 'bare'].includes(layout)} /></div>
      </div>
      <div className="auth-ask">
        <div className="auth-card">
          {/* Where a small window hides the shop's side. */}
          <div className="auth-small"><Brand />{name !== 'CarthaPOS' ? <p className="auth-name">{name}</p> : null}</div>
          {children}
        </div>
      </div>
    </div>
  );
}
