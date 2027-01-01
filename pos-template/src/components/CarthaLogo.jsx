/** The CarthaPOS mark (the same drawing as the web sites and installer/icon.ico). It takes the
 *  text colour; `hole` is the colour behind it. */
export default function CarthaLogo({ className = 'size-8', hole = '#fff', named = false }) {
  const mark = (
    <svg viewBox="0 0 32 32" className={`shrink-0 ${className}`} {...(named ? { 'aria-hidden': true } : { role: 'img', 'aria-label': 'CarthaPOS' })}>
      <rect width="32" height="32" rx="8" fill="currentColor" />
      <path d="M21.6 11.2a7.2 7.2 0 1 0 0 9.6" fill="none" stroke={hole} strokeWidth="3.4" strokeLinecap="round" />
      <circle cx="22.4" cy="16" r="1.9" fill={hole} />
    </svg>
  );
  return named ? <span dir="ltr" className="inline-flex items-center gap-3">{mark}<span className="text-xl font-semibold tracking-tight">CarthaPOS</span></span> : mark;
}
