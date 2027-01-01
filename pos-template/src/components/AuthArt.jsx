/**
 * The drawing beside the sign-in, one per model (theme/authStyles.js). Plain shapes in the
 * shop's own colours: `currentColor` is the ink of the panel, --primary the shop's colour.
 * Decoration only: hidden from screen readers, and nothing here says anything.
 */
import { VIVID_PALETTE } from '../vendor/pos-ui/features/pos-builder/widgets/variants/palette';

const FULL = { className: 'absolute inset-0 h-full w-full', 'aria-hidden': true, focusable: false };

/** A drawing made for a tall panel, cropped to whatever panel it gets. */
function Picture({ box = '0 0 800 1000', align = 'xMidYMid', children }) {
  return <svg {...FULL} viewBox={box} preserveAspectRatio={`${align} slice`}>{children}</svg>;
}

/** A small motif, repeated over the whole panel. */
function Motif({ id, size, height = size, rotate = 0, opacity = 1, children }) {
  return (
    <svg {...FULL} style={{ opacity }}>
      <defs><pattern id={`auth-${id}`} width={size} height={height} patternUnits="userSpaceOnUse" patternTransform={`rotate(${rotate})`}>{children}</pattern></defs>
      <rect width="100%" height="100%" fill={`url(#auth-${id})`} />
    </svg>
  );
}

const range = (n) => Array.from({ length: n }, (_, i) => i);
const line = { fill: 'none', stroke: 'currentColor' };

const ART = {
  none: () => null,

  waves: () => (
    <Picture align="xMidYMax">
      {range(9).map((i) => <path key={i} {...line} strokeWidth="2" opacity={0.08 + i * 0.035} d={`M-20 ${560 + i * 46}C160 ${480 + i * 40} 300 ${680 + i * 30} 460 ${590 + i * 42}S720 ${520 + i * 44} 840 ${620 + i * 36}`} />)}
    </Picture>
  ),

  mosaic: () => {
    // [column, row, width, height] on a grid of 4 x 5.
    const tiles = [[0, 0, 2, 1], [2, 0, 1, 1], [3, 0, 1, 2], [0, 1, 1, 1], [1, 1, 2, 2], [0, 2, 1, 2], [3, 2, 1, 1], [1, 3, 1, 1], [2, 3, 2, 1], [0, 4, 1, 1], [1, 4, 2, 1], [3, 4, 1, 1]];
    return (
      <>
        <Picture>
          {tiles.map(([x, y, w, h], i) => <rect key={i} x={x * 200 + 6} y={y * 200 + 6} width={w * 200 - 12} height={h * 200 - 12} rx="18" fill={VIVID_PALETTE[(i * 3) % VIVID_PALETTE.length]} />)}
          <g fill="none" stroke="#fff" strokeWidth="9" strokeLinecap="round" opacity="0.5">
            <circle cx="400" cy="400" r="92" /><circle cx="400" cy="400" r="56" />
            <path d="M660 700h80M660 730h80M660 760h80M480 650v60a40 40 0 0 0 80 0v-60M520 750v50" />
            <path d="M80 480h50v110a25 25 0 0 1-50 0zM130 510h14a18 18 0 0 1 0 40h-14" />
          </g>
        </Picture>
        <div className="absolute inset-0 bg-gradient-to-b from-black/45 via-transparent to-black/70" />
      </>
    );
  },

  arches: () => (
    <Picture>
      <g transform="translate(0 -300)">
      <g fill="var(--muted)">
        <path d="M90 1000V430a150 150 0 0 1 300 0v570zM430 1000V560a140 140 0 0 1 280 0v440z" />
      </g>
      <g {...line} strokeWidth="3">
        <path d="M120 1000V430a120 120 0 0 1 240 0v570M460 1000V560a110 110 0 0 1 220 0v440" opacity="0.35" />
        <path d="M150 560h180M240 560v-34a14 14 0 1 1 14-14M150 560l-24 26h228l-24-26M150 586l14 250h152l14-250" />
        <path d="M500 740h140v150H500zM530 740v-22a40 40 0 0 1 80 0v22M40 1000h720" />
      </g>
      </g>
    </Picture>
  ),

  barcode: () => (
    <Motif id="barcode" size={420} height={2000} opacity={0.2}>
      {[[0, 10], [18, 4], [30, 18], [58, 6], [72, 4], [86, 22], [118, 8], [136, 4], [148, 14], [174, 4], [186, 10], [206, 26], [242, 4], [254, 8], [272, 16], [300, 4], [312, 10], [332, 6], [350, 20], [382, 4], [396, 12]].map(([x, w]) => <rect key={x} x={x} width={w} height="2000" fill="currentColor" />)}
    </Motif>
  ),

  posters: () => (
    <Picture box="0 0 1600 1000">
      <rect x="-60" y="-40" width="420" height="560" rx="34" fill={VIVID_PALETTE[4]} />
      <circle cx="150" cy="240" r="120" fill="#fff" opacity="0.16" />
      <rect x="-60" y="560" width="420" height="500" rx="34" fill="var(--primary)" />
      <path d="M40 960 200 660l160 300z" fill="#000" opacity="0.18" />
      <rect x="1240" y="-40" width="420" height="420" rx="34" fill={VIVID_PALETTE[1]} />
      <path d="M1240 170h420M1240 230h420M1240 290h420" stroke="#fff" strokeWidth="18" opacity="0.2" />
      <rect x="1240" y="420" width="420" height="640" rx="34" fill={VIVID_PALETTE[0]} />
      <circle cx="1450" cy="740" r="150" fill="none" stroke="#fff" strokeWidth="40" opacity="0.18" />
    </Picture>
  ),

  petals: () => (
    <Picture>
      {[[610, 250, 300], [180, 640, 240], [640, 850, 200]].map(([x, y, r], flower) => (
        <g key={flower} transform={`translate(${x} ${y})`} fill="var(--primary)">
          {range(8).map((i) => <ellipse key={i} rx={r * 0.24} ry={r * 0.5} cy={-r * 0.5} transform={`rotate(${i * 45})`} opacity="0.13" />)}
          <circle r={r * 0.12} opacity="0.4" />
        </g>
      ))}
    </Picture>
  ),

  speed: () => (
    <Motif id="speed" size={150} rotate={-24} opacity={0.22}>
      <rect y="8" width="96" height="16" rx="8" fill="currentColor" /><rect x="70" y="58" width="120" height="10" rx="5" fill="currentColor" />
      <rect x="-80" y="58" width="120" height="10" rx="5" fill="currentColor" /><rect x="20" y="108" width="70" height="22" rx="11" fill="currentColor" />
    </Motif>
  ),

  initial: ({ name }) => (
    <Picture align="xMinYMid">
      <text x="-30" y="860" fontSize="1020" fontWeight="700" fill="currentColor" opacity="0.14" style={{ letterSpacing: '-0.06em' }}>{(name.match(/[\p{L}\p{N}]/u) ?? ['C'])[0].toUpperCase()}</text>
      <rect x="0" y="0" width="28" height="1000" fill="currentColor" opacity="0.9" />
    </Picture>
  ),

  grid: () => (
    <>
      <Motif id="grid" size={64} opacity={0.12}><path d="M64 0H0v64" {...line} strokeWidth="1" /></Motif>
      <div className="absolute inset-0" style={{ background: 'radial-gradient(60% 60% at 15% 10%, color-mix(in srgb, var(--primary) 55%, transparent), transparent 70%), radial-gradient(50% 55% at 90% 95%, color-mix(in srgb, var(--primary) 35%, transparent), transparent 70%)' }} />
    </>
  ),

  crosses: () => (
    <Motif id="crosses" size={92} opacity={0.14}>
      <path d="M16 6h12v10h10v12H28v10H16V28H6V16h10z" fill="var(--primary)" />
      <path d="M62 56h8v8h8v8h-8v8h-8v-8h-8v-8h8z" fill="none" stroke="var(--primary)" strokeWidth="3" />
    </Motif>
  ),

  cups: () => (
    <Picture align="xMidYMax">
      <g transform="translate(170 215)" fill="var(--primary)">
        <path d="M0 150h390v120a180 180 0 0 1-180 180h-30A180 180 0 0 1 0 270z" />
        <path d="M390 180h40a75 75 0 0 1 0 150h-46" fill="none" stroke="var(--primary)" strokeWidth="34" />
        <rect x="-50" y="476" width="490" height="26" rx="13" opacity="0.35" />
        <g fill="none" stroke="var(--primary)" strokeWidth="18" strokeLinecap="round" opacity="0.35">
          <path d="M110 100c-34-46 34-70 0-122M200 100c-34-46 34-70 0-122M290 100c-34-46 34-70 0-122" />
        </g>
      </g>
      <circle cx="730" cy="150" r="190" fill="var(--primary)" opacity="0.1" />
    </Picture>
  ),

  ornament: () => (
    <Motif id="ornament" size={56} opacity={0.16}><path d="M28 6 50 28 28 50 6 28zM28 20l8 8-8 8-8-8z" {...line} strokeWidth="1.6" /></Motif>
  ),

  checker: () => (
    <>
      <div className="absolute inset-x-0 bottom-0 h-1/2 opacity-90" style={{ maskImage: 'linear-gradient(transparent, #000 70%)' }}>
        <Motif id="checker" size={120}><path d="M0 0h60v60H0zM60 60h60v60H60z" fill="currentColor" /></Motif>
      </div>
    </>
  ),

  frames: () => (
    <Picture box="0 0 1600 1000">
      <g fill="var(--card)" stroke="var(--primary)" strokeWidth="6">
        <rect x="60" y="90" width="260" height="330" rx="14" /><rect x="110" y="480" width="330" height="250" rx="14" /><rect x="50" y="790" width="230" height="300" rx="14" />
        <rect x="1230" y="60" width="330" height="250" rx="14" /><rect x="1290" y="370" width="260" height="340" rx="14" /><rect x="1180" y="770" width="330" height="280" rx="14" />
      </g>
      <g fill="var(--primary)" opacity="0.22">
        <circle cx="190" cy="255" r="80" /><path d="M150 700 260 540l90 160zM80 1000V880a80 80 0 0 1 170 0v120z" />
        <path d="M1280 270c0-90 230-90 230 0z" /><path d="M1420 430c90 90 90 180 0 220-90-40-90-130 0-220z" /><circle cx="1345" cy="910" r="86" />
      </g>
    </Picture>
  ),

  lamps: () => (
    <>
      <Picture align="xMidYMin">
        <defs><radialGradient id="auth-glow"><stop offset="0" stopColor="#FFC987" stopOpacity="0.75" /><stop offset="0.25" stopColor="#F2994A" stopOpacity="0.3" /><stop offset="1" stopColor="#F2994A" stopOpacity="0" /></radialGradient></defs>
        {[[130, 210], [300, 340], [480, 180], [660, 300]].map(([x, y]) => (
          <g key={x}>
            <circle cx={x} cy={y + 40} r="210" fill="url(#auth-glow)" />
            <path d={`M${x} 0v${y - 26}`} stroke="#fff" strokeOpacity="0.35" strokeWidth="3" />
            <rect x={x - 13} y={y - 28} width="26" height="30" rx="5" fill="#8A6A4C" />
            <path d={`M${x - 13} ${y + 2}h26c4 22 20 28 20 50a33 33 0 0 1-66 0c0-22 16-28 20-50z`} fill="#FFD9A6" />
          </g>
        ))}
      </Picture>
    </>
  ),

  confetti: () => (
    <Motif id="confetti" size={260} opacity={0.9}>
      <circle cx="40" cy="48" r="26" fill="#FFD166" /><rect x="138" y="22" width="52" height="52" rx="14" fill="#7BDFF2" transform="rotate(14 164 48)" />
      <path d="M40 150l34 58H6z" fill="#F7A6C4" /><path d="M128 178a34 34 0 0 1 68 0z" fill="#B8F2B0" />
      <circle cx="226" cy="222" r="14" fill="#fff" /><path d="M214 128l22-22" stroke="#FFD166" strokeWidth="13" strokeLinecap="round" /><circle cx="104" cy="112" r="9" fill="#fff" />
    </Motif>
  ),

  plates: () => (
    <Motif id="plates" size={300} height={220} opacity={0.24}>
      <g {...line} strokeWidth="5" strokeLinecap="round">
        <circle cx="150" cy="110" r="72" /><circle cx="150" cy="110" r="44" />
        <path d="M34 42v44a16 16 0 0 0 32 0V42M50 42v136M252 178V42c26 14 30 52 0 76" />
      </g>
    </Motif>
  ),

  curve: () => (
    <Picture box="0 0 1600 300" align="xMidYMax">
      <defs><linearGradient id="auth-curve"><stop offset="0.2" stopColor="#fff" stopOpacity="0" /><stop offset="0.45" stopColor="#A9C6F5" /></linearGradient></defs>
      <g stroke="currentColor" opacity="0.12">{range(6).map((i) => <path key={i} d={`M0 ${50 * i + 25}H1600`} />)}</g>
      {range(32).map((i) => <rect key={i} x={i * 50 + 8} width="34" y={300 - (50 + ((i * 37) % 90) + i * 2.4)} height="300" fill="currentColor" opacity="0.1" />)}
      <path d="M0 240C140 210 190 250 320 190S560 210 690 140 930 170 1080 96s250 20 520-70" fill="none" stroke="url(#auth-curve)" strokeWidth="6" />
    </Picture>
  ),
};

export const ART_NAMES = Object.keys(ART);

export default function AuthArt({ art, name = '' }) {
  const Drawing = ART[art] ?? ART.none;
  return <Drawing name={name} />;
}
