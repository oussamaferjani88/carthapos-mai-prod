import type { ReactNode } from 'react';

import { DEFAULT_TOKENS } from '../../contract/designTokens';
import { designPages } from '../../designs/applyDesign';
import type { Design } from '../../designs/designTypes';
import { SALES_PAGE_ID } from '../../templates/posPages';
import { resolveVariant } from '../../widgets/variants/catalog';
import { CATEGORY_PALETTE } from '../../widgets/variants/palette';

/**
 * The model's till screen in miniature, drawn from the model itself: its palette, its
 * frame (menu and header colours), and each block of its Ventes page at its real place,
 * in its own style. A model that changes redraws its own card.
 */

const W = 160;
const H = 96;
const INK = '#16191C';
const ON_INK = '#E9EBEB';
const SERVICE_ACTIONS = ['#C2410C', '#1D4ED8', '#A16207', '#BE185D', '#6D28D9', '#B91C1C'];

interface Box {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}
type Colors = Record<'primary' | 'background' | 'text' | 'muted' | 'card' | 'border', string>;

const swatch = (index: number) => CATEGORY_PALETTE[index % CATEGORY_PALETTE.length]!;
const mix = (a: string, percent: number, b: string) => `color-mix(in srgb, ${a} ${percent}%, ${b})`;
const range = (count: number) => Array.from({ length: Math.max(0, count) }, (_, index) => index);
const rect = (box: Box) => ({ x: box.x, y: box.y, width: Math.max(0, box.w), height: Math.max(0, box.h) });

/** `columns` x `rows` cells filling a box. */
function cells(box: Box, columns: number, rows: number, gap: number): readonly Box[] {
  const w = (box.w - gap * (columns - 1)) / columns;
  const h = (box.h - gap * (rows - 1)) / rows;
  return range(columns * rows).map((i) => ({ x: box.x + (i % columns) * (w + gap), y: box.y + Math.floor(i / columns) * (h + gap), w, h }));
}

/** A line of "text". */
const line = (x: number, y: number, w: number, fill: string, h = 1.6, opacity = 1) => (
  <rect x={x} y={y} width={Math.max(0, w)} height={h} rx={h / 2} fill={fill} opacity={opacity} />
);

function Carte({ box, c }: { readonly box: Box; readonly c: Colors }) {
  const half = (box.w - 14) / 2;
  return (
    <>
      <rect {...rect(box)} fill={c.card} />
      <rect x={box.x + 2} y={box.y + 2} width={box.w - 4} height={box.h - 4} fill="none" stroke={c.primary} strokeWidth={0.5} opacity={0.6} />
      {[0, 1].map((col) =>
        range(8).map((row) => {
          const x = box.x + 5 + col * (half + 4);
          const y = box.y + 6 + row * 7.6;
          if (row % 4 === 0) return <g key={`${col}-${row}`}>{line(x + half / 2 - 9, y, 18, c.primary, 2.4)}</g>;
          return (
            <g key={`${col}-${row}`}>
              {line(x, y, 13 + ((row * 5 + col * 3) % 8), c.text, 1.6, 0.75)}
              <line x1={x + 23} x2={x + half - 8} y1={y + 1.4} y2={y + 1.4} stroke={c.text} strokeWidth={0.6} strokeDasharray="0.8 1.4" opacity={0.6} />
              {line(x + half - 6, y, 6, c.text, 1.6, 0.75)}
            </g>
          );
        }),
      )}
    </>
  );
}

function Lines({ box, c }: { readonly box: Box; readonly c: Colors }) {
  return (
    <>
      {cells(box, 2, 7, 5).map((cell, i) => (
        <g key={i}>
          {line(cell.x, cell.y + 1.2, 14 + ((i * 7) % 12), c.text, 1.7)}
          {line(cell.x, cell.y + 4.2, 9, c.muted, 1.1, 0.6)}
          <circle cx={cell.x + cell.w - 3} cy={cell.y + 3.2} r={2.6} fill={i === 2 ? c.primary : 'none'} stroke={c.text} strokeWidth={0.5} />
          <rect x={cell.x} y={cell.y + cell.h + 2} width={cell.w} height={0.5} fill={c.border} />
        </g>
      ))}
    </>
  );
}

function Dense({ box, c }: { readonly box: Box; readonly c: Colors }) {
  return (
    <>
      <rect {...rect(box)} fill={c.card} stroke={c.border} strokeWidth={0.5} />
      {cells(box, 3, 12, 0).map((cell, i) => (
        <g key={i}>
          <rect x={cell.x} y={cell.y + 1.2} width={1.3} height={cell.h - 2.4} fill={swatch(Math.floor(i / 5))} />
          {line(cell.x + 3, cell.y + cell.h / 2 - 0.7, 11 + ((i * 5) % 9), c.text, 1.4, 0.8)}
          {line(cell.x + cell.w - 7, cell.y + cell.h / 2 - 0.7, 5, c.text, 1.4, 0.8)}
          <rect x={cell.x} y={cell.y + cell.h - 0.4} width={cell.w} height={0.4} fill={c.border} />
        </g>
      ))}
    </>
  );
}

/** One product tile, in each tile style. */
function Tile({ cell, variant, color, c }: { readonly cell: Box; readonly variant: string; readonly color: string; readonly c: Colors }) {
  const { x, y, w, h } = cell;
  switch (variant) {
    case 'keys':
      return (
        <>
          <rect {...rect(cell)} rx={2} fill={color} />
          <rect x={x} y={y + h - 2} width={w} height={2} rx={1} fill="#000" opacity={0.22} />
          {line(x + 3, y + 3.4, w * 0.55, '#fff', 2.4)}
          {line(x + 3, y + 8, w * 0.3, '#fff', 1.6, 0.75)}
        </>
      );
    case 'tiles':
      return (
        <>
          <rect {...rect(cell)} rx={4} fill={mix(color, 26, c.card)} />
          <circle cx={x + w / 2} cy={y + h * 0.38} r={3.4} fill={c.card} />
          <circle cx={x + w / 2} cy={y + h * 0.38} r={1.5} fill={color} />
          {line(x + w * 0.24, y + h - 4.6, w * 0.52, mix(color, 70, c.text), 1.7)}
        </>
      );
    case 'buttons':
      return (
        <>
          <rect {...rect(cell)} rx={1.6} fill={INK} />
          <rect x={x} y={y} width={2} height={h} rx={0.8} fill={color} />
          {line(x + 4, y + 2.6, w * 0.55, ON_INK, 1.8)}
          {line(x + 4, y + h - 4, w * 0.28, ON_INK, 1.3, 0.55)}
        </>
      );
    case 'glow':
      return (
        <>
          <rect {...rect(cell)} rx={2.4} fill={c.card} stroke={c.border} strokeWidth={0.5} />
          <circle cx={x + w - 4.6} cy={y + 4.6} r={4.2} fill={color} opacity={0.75} />
          {line(x + 2.4, y + h - 6.6, w * 0.55, c.text, 1.6)}
          {line(x + 2.4, y + h - 3.6, w * 0.3, mix(c.primary, 60, '#fff'), 1.5)}
        </>
      );
    case 'photo':
      return (
        <>
          <rect {...rect(cell)} rx={2.6} fill={c.card} stroke={c.border} strokeWidth={0.4} />
          <path
            d={`M${x} ${y + h * 0.64} V${y + 2.6} a2.6 2.6 0 0 1 2.6 -2.6 H${x + w - 2.6} a2.6 2.6 0 0 1 2.6 2.6 V${y + h * 0.64} Z`}
            fill={mix(color, 38, c.card)}
          />
          <circle cx={x + w / 2} cy={y + h * 0.34} r={3.4} fill={mix(color, 80, c.card)} />
          {line(x + 2.4, y + h * 0.74, w * 0.6, c.text, 1.5, 0.8)}
          {line(x + 2.4, y + h * 0.74 + 2.6, w * 0.35, c.primary, 1.4)}
        </>
      );
    case 'comptoir':
      return (
        <>
          <rect {...rect(cell)} rx={2.4} fill={c.card} stroke={c.border} strokeWidth={0.5} />
          <rect x={x + 2.2} y={y + 2.2} width={5} height={5} rx={1.4} fill={mix(color, 32, c.card)} />
          {line(x + 2.4, y + h - 6.2, w * 0.6, c.text, 1.6)}
          {line(x + 2.4, y + h - 3.4, w * 0.32, c.muted, 1.2, 0.7)}
        </>
      );
    default:
      return (
        <>
          <rect {...rect(cell)} rx={1.4} fill={c.card} stroke={c.border} strokeWidth={0.5} />
          <rect x={x + 1.4} y={y + 1.4} width={Math.max(0, w - 2.8)} height={h * 0.4} rx={1} fill={mix(color, 22, c.card)} />
          {line(x + 1.6, y + h - 6, w * 0.6, c.text, 1.4, 0.8)}
          {line(x + 1.6, y + h - 3.2, w * 0.36, c.primary, 1.4)}
        </>
      );
  }
}

const ROWS: Readonly<Record<string, number>> = { photo: 3, keys: 4, buttons: 5, tiles: 4 };

function Products({ box, variant, columns, c }: { readonly box: Box; readonly variant: string; readonly columns: number; readonly c: Colors }) {
  if (variant === 'menu') return <Carte box={box} c={c} />;
  if (variant === 'list') return <Lines box={box} c={c} />;
  if (variant === 'dense') return <Dense box={box} c={c} />;
  // Families change every few tiles, like a real catalogue.
  return (
    <>
      {cells(box, Math.max(2, columns), ROWS[variant] ?? 4, variant === 'keys' ? 3 : 2.6).map((cell, i) => (
        <g key={i}>
          <Tile cell={cell} variant={variant} color={swatch(Math.floor(i / 3))} c={c} />
        </g>
      ))}
    </>
  );
}

function Families({ box, variant, c }: { readonly box: Box; readonly variant: string; readonly c: Colors }) {
  if (variant === 'column') {
    return (
      <>
        {cells(box, 1, 6, 2.4).map((cell, i) => (
          <g key={i}>
            <rect {...rect(cell)} rx={2} fill={i === 0 ? c.text : c.card} stroke={c.border} strokeWidth={0.4} />
            <circle cx={cell.x + cell.w / 2} cy={cell.y + cell.h * 0.38} r={2} fill={i === 0 ? c.card : swatch(i - 1)} />
            {line(cell.x + cell.w * 0.25, cell.y + cell.h * 0.7, cell.w * 0.5, i === 0 ? c.card : c.text, 1.2, 0.8)}
          </g>
        ))}
      </>
    );
  }
  const count = Math.max(3, Math.min(7, Math.floor(box.w / 18)));
  return (
    <>
      {cells({ ...box, y: box.y + box.h / 2 - 3, h: 6 }, count, 1, 2.4).map((cell, i) => {
        const on = i === 0;
        if (variant === 'carte' || variant === 'underline') {
          return (
            <g key={i}>
              {line(cell.x + 2, cell.y + 1.4, cell.w - 5, on ? c.primary : c.text, 1.8, on ? 1 : 0.7)}
              {on ? line(cell.x + 1, cell.y + 5, cell.w - 3, c.primary, 0.9) : null}
            </g>
          );
        }
        if (variant === 'tabs') {
          return (
            <g key={i}>
              <rect {...rect(cell)} rx={1} fill={on ? c.text : c.card} />
              {on ? null : <rect x={cell.x} y={cell.y + cell.h - 1.4} width={cell.w} height={1.4} fill={swatch(i - 1)} />}
            </g>
          );
        }
        if (variant === 'chips-icons') {
          return (
            <g key={i}>
              <rect {...rect(cell)} rx={3} fill={on ? c.primary : mix(swatch(i - 1), 18, c.card)} />
              <circle cx={cell.x + 3} cy={cell.y + 3} r={1.9} fill={on ? c.card : swatch(i - 1)} />
            </g>
          );
        }
        return <rect key={i} {...rect(cell)} rx={3} fill={on ? (variant === 'classic' ? c.primary : c.text) : c.card} stroke={c.border} strokeWidth={0.4} />;
      })}
    </>
  );
}

function Ticket({ box, variant, c }: { readonly box: Box; readonly variant: string; readonly c: Colors }) {
  const ink = variant === 'ink';
  const hairline = variant === 'line';
  const bill = variant === 'bill';
  const dense = variant === 'dense';
  const text = ink ? ON_INK : c.text;
  const x = box.x + (hairline ? 5 : 3);
  const w = box.w - (hairline ? 5 : 6);
  const bottom = box.y + box.h;
  const payH = dense ? 6 : 8;
  const step = dense ? 5 : 7;
  const rows = Math.max(1, Math.min(6, Math.floor((box.h - 34) / step)));
  const teeth = Math.floor(box.w / 4);
  const torn = range(teeth)
    .map((i) => `L${box.x + box.w - (box.w / teeth) * (i + 0.5)} ${bottom} L${box.x + box.w - (box.w / teeth) * (i + 1)} ${bottom - 2}`)
    .join(' ');
  const payFill = (index: number) => (hairline && index === 1 ? 'none' : variant === 'order' ? '#15803D' : c.primary);
  return (
    <>
      {hairline ? (
        <rect x={box.x + 1} y={box.y} width={0.6} height={box.h} fill={c.text} />
      ) : bill ? (
        <path d={`M${box.x} ${box.y} H${box.x + box.w} V${bottom - 2} ${torn} Z`} fill={c.card} />
      ) : (
        <rect {...rect(box)} rx={2.4} fill={ink ? INK : c.card} stroke={ink ? 'none' : c.border} strokeWidth={0.5} />
      )}
      {variant === 'order' ? <rect x={x} y={box.y + 2.4} width={w} height={5.4} rx={1.2} fill={c.text} /> : line(x, box.y + 4, w * 0.45, text, 2)}
      {bill ? <path d={`M${x} ${box.y + 8.6} h${w} M${x} ${box.y + 9.8} h${w}`} stroke={c.text} strokeWidth={0.4} /> : null}
      {range(rows).map((i) => {
        const y = box.y + 13 + i * step;
        return (
          <g key={i}>
            {line(x, y, w * (0.4 + ((i * 2) % 3) * 0.08), text, 1.4, 0.75)}
            {line(x + w - 6, y, 6, text, 1.4, 0.75)}
            <line x1={x} x2={x + w} y1={y + 3.2} y2={y + 3.2} stroke={text} strokeWidth={0.3} opacity={0.35} strokeDasharray={bill ? '1 1' : undefined} />
          </g>
        );
      })}
      {line(x + w - 17, bottom - payH - 9, 17, ink ? mix(c.primary, 55, '#fff') : c.text, 3)}
      {variant === 'ticket' ? (
        <rect x={x} y={bottom - payH - 3.4} width={w} height={payH} rx={2} fill={c.primary} />
      ) : (
        [0, 1].map((i) => (
          <rect
            key={i}
            x={x + i * (w / 2 + 0.8)}
            y={bottom - payH - (bill ? 4.4 : 3.4)}
            width={w / 2 - 0.8}
            height={payH}
            rx={1.6}
            fill={payFill(i)}
            stroke={hairline ? c.text : 'none'}
            strokeWidth={0.6}
          />
        ))
      )}
    </>
  );
}

function Pad({ box, variant, c }: { readonly box: Box; readonly variant: string; readonly c: Colors }) {
  const service = variant === 'service-actions';
  return (
    <>
      {cells(box, 3, service ? 2 : 6, 1.8).map((cell, i) => (
        <rect
          key={i}
          {...rect(cell)}
          rx={1.2}
          fill={service ? SERVICE_ACTIONS[i % SERVICE_ACTIONS.length] : i < 3 ? mix(swatch(i), 26, c.card) : c.card}
          stroke={service ? 'none' : c.border}
          strokeWidth={0.5}
        />
      ))}
    </>
  );
}

/** The side or top menu, in its tone. */
function Menu({ width, top, right, tone, c }: { readonly width: number; readonly top: number; readonly right: boolean; readonly tone: string; readonly c: Colors }) {
  const light = tone === 'light';
  const fill = light ? c.card : tone === 'ink' ? INK : c.primary;
  const mark = light ? c.muted : '#FFFFFF';
  if (width === 0) {
    return (
      <>
        <rect y={top} width={W} height={6} fill={fill} />
        {range(8).map((i) => (
          <g key={i}>{line(4 + i * 15, top + 2.2, 10, light && i === 1 ? c.primary : mark, 1.4, i === 1 ? 1 : 0.6)}</g>
        ))}
        {light ? <rect y={top + 5.6} width={W} height={0.5} fill={c.border} /> : null}
      </>
    );
  }
  const active = light ? mix(c.primary, 18, c.card) : tone === 'ink' ? c.primary : 'rgba(255,255,255,0.22)';
  return (
    <g transform={right ? `translate(${W - width} 0)` : undefined}>
      <rect width={width} height={H} fill={fill} />
      {light ? <rect x={right ? 0 : width - 0.5} width={0.5} height={H} fill={c.border} /> : null}
      {range(8).map((i) => {
        const color = light && i === 1 ? c.primary : mark;
        return (
          <g key={i}>
            {i === 1 ? <rect x={1.4} y={9 + i * 8.4} width={width - 2.8} height={6} rx={1.4} fill={active} /> : null}
            <rect x={width > 10 ? 3.4 : 2.7} y={10.7 + i * 8.4} width={2.6} height={2.6} rx={0.8} fill={color} opacity={i === 1 ? 1 : 0.7} />
            {width > 10 ? line(8, 11.2 + i * 8.4, 9 + ((i * 3) % 4), color, 1.4, i === 1 ? 1 : 0.65) : null}
          </g>
        );
      })}
    </g>
  );
}

const HEADER = 7;

export function DesignMiniature({ design }: { readonly design: Design }) {
  const color = { ...DEFAULT_TOKENS.color, ...design.tokens.color };
  const c: Colors = {
    primary: color.primary,
    background: color.background,
    text: color.text,
    muted: color.muted,
    card: color.cardBackground,
    border: color.cardBorder,
  };
  const { sidebar, tone = 'brand', side, header = 'light' } = design.shell;
  const navW = sidebar === 'rail' ? 8 : sidebar === 'labeled' ? 22 : 0;
  const right = side === 'right' && navW > 0;
  const left = right ? 0 : navW;
  const topH = sidebar === 'top' ? 6 : 0;
  const area: Box = { x: left + 3, y: HEADER + topH + 3, w: W - navW - 6, h: H - HEADER - topH - 6 };

  const page = designPages(design).find((entry) => entry.pageId === SALES_PAGE_ID)!;
  const blocks: ReactNode[] = page.placements.desktop.map((placement) => {
    const instance = page.instances.find((entry) => entry.instanceId === placement.instanceId)!;
    const edge = { l: placement.x === 0 ? 0 : 1, t: placement.y === 0 ? 0 : 1, r: placement.x + placement.w === 12 ? 0 : 1, b: placement.y + placement.h === 22 ? 0 : 1 };
    const box: Box = {
      x: area.x + (placement.x / 12) * area.w + edge.l,
      y: area.y + (placement.y / 22) * area.h + edge.t,
      w: (placement.w / 12) * area.w - edge.l - edge.r,
      h: (placement.h / 22) * area.h - edge.t - edge.b,
    };
    const variant = resolveVariant(instance.type, instance.props);
    const key = instance.instanceId;
    switch (instance.type) {
      case 'product-grid':
        return <Products key={key} box={box} variant={variant} columns={Number(instance.props.columns) || 4} c={c} />;
      case 'category-bar':
        return <Families key={key} box={box} variant={variant} c={c} />;
      case 'cart':
        return <Ticket key={key} box={box} variant={variant} c={c} />;
      case 'payment-pad':
        return <Pad key={key} box={box} variant={variant} c={c} />;
      case 'search-barcode':
        return <rect key={key} x={box.x} y={box.y + box.h / 2 - 3} width={box.w} height={6} rx={1.4} fill={c.card} stroke={c.border} strokeWidth={0.6} />;
      default:
        return null;
    }
  });

  return (
    <svg className="pbe-design-mini" viewBox={`0 0 ${W} ${H}`} aria-hidden data-mini-model={design.id}>
      <rect width={W} height={H} fill={c.background} />
      <rect x={left} width={W - navW} height={HEADER} fill={header === 'brand' ? c.primary : header === 'ink' ? INK : c.card} />
      {line(left + 4, 2.8, 16, header === 'light' ? c.muted : '#FFFFFF', 1.6, 0.85)}
      <circle cx={W - (right ? navW : 0) - 5} cy={3.5} r={1.8} fill={header === 'light' ? c.primary : '#FFFFFF'} opacity={0.9} />
      {header === 'light' ? <rect x={left} y={HEADER - 0.4} width={W - navW} height={0.5} fill={c.border} /> : null}
      <Menu width={navW} top={HEADER} right={right} tone={tone} c={c} />
      {blocks}
    </svg>
  );
}
