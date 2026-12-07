import type { ReactNode } from 'react';
import type { ProductCategory } from '@fena/shared';

type Props = {
  productId: string;
  name: string;
  category: ProductCategory | null;
  size?: 'card' | 'thumb';
};

const keyboardKeys = Array.from({ length: 18 }, (_, i) => (
  <rect key={i} x={27 + (i % 9) * 7.5} y={41 + Math.floor(i / 9) * 8} width="5" height="5" rx="1" />
));

const ICONS: Record<string, ReactNode> = {
  sofa: (
    <>
      <rect x="26" y="28" width="68" height="26" rx="7" />
      <rect x="20" y="48" width="80" height="18" rx="5" />
      <rect x="14" y="40" width="14" height="28" rx="6" />
      <rect x="92" y="40" width="14" height="28" rx="6" />
      <path d="M24 68v6M96 68v6" />
    </>
  ),
  armchair: (
    <>
      <rect x="40" y="24" width="40" height="30" rx="8" />
      <rect x="36" y="48" width="48" height="18" rx="5" />
      <rect x="28" y="40" width="14" height="28" rx="6" />
      <rect x="78" y="40" width="14" height="28" rx="6" />
      <path d="M38 68v6M82 68v6" />
    </>
  ),
  table: (
    <>
      <rect x="16" y="32" width="88" height="9" rx="3" />
      <path d="M26 41v32M94 41v32M38 41l-4 20M82 41l4 20" />
    </>
  ),
  chair: (
    <>
      <rect x="44" y="14" width="32" height="30" rx="8" />
      <rect x="38" y="48" width="44" height="9" rx="4" />
      <path d="M60 57v12M44 72h32" />
      <circle cx="44" cy="76" r="3" />
      <circle cx="76" cy="76" r="3" />
    </>
  ),
  bookshelf: (
    <>
      <rect x="36" y="12" width="48" height="66" rx="3" />
      <path d="M36 34h48M36 56h48" />
      <rect x="42" y="18" width="6" height="16" />
      <rect x="50" y="21" width="6" height="13" />
      <rect x="62" y="40" width="6" height="16" />
      <rect x="70" y="43" width="8" height="13" />
    </>
  ),
  headphones: (
    <>
      <path d="M36 60V46a24 24 0 0 1 48 0v14" fill="none" />
      <rect x="30" y="50" width="14" height="24" rx="6" />
      <rect x="76" y="50" width="14" height="24" rx="6" />
    </>
  ),
  monitor: (
    <>
      <rect x="22" y="16" width="76" height="46" rx="4" />
      <path d="M60 62v10M44 74h32" />
    </>
  ),
  speaker: (
    <>
      <rect x="42" y="14" width="36" height="62" rx="16" />
      <circle cx="60" cy="32" r="5" />
      <circle cx="60" cy="55" r="11" />
    </>
  ),
  turntable: (
    <>
      <rect x="18" y="22" width="84" height="50" rx="6" />
      <circle cx="54" cy="47" r="18" />
      <circle cx="54" cy="47" r="3" />
      <path d="M88 30l-10 26" />
    </>
  ),
  cable: (
    <>
      <path d="M30 64C46 20 74 80 90 30" fill="none" />
      <rect x="22" y="62" width="14" height="12" rx="3" />
      <rect x="84" y="18" width="14" height="12" rx="3" />
    </>
  ),
  gift: (
    <>
      <rect x="34" y="38" width="52" height="36" rx="3" />
      <rect x="30" y="28" width="60" height="12" rx="3" />
      <path d="M60 28v46" />
      <path d="M60 28c-12-14-22-4-10 0M60 28c12-14 22-4 10 0" fill="none" />
    </>
  ),
  keyboard: (
    <>
      <rect x="20" y="34" width="80" height="26" rx="4" />
      {keyboardKeys}
    </>
  ),
  laptop: (
    <>
      <rect x="30" y="20" width="60" height="38" rx="3" />
      <path d="M20 66h80l-6-8H26z" />
    </>
  ),
  box: (
    <>
      <path d="M60 16l32 14v32L60 76 28 62V30z" />
      <path d="M28 30l32 14 32-14M60 44v32" fill="none" />
    </>
  ),
};

const KEYWORDS: [string, string][] = [
  ['armchair', 'armchair'],
  ['sofa', 'sofa'],
  ['turntable', 'turntable'],
  ['table', 'table'],
  ['chair', 'chair'],
  ['bookshelf', 'bookshelf'],
  ['headphone', 'headphones'],
  ['monitor', 'monitor'],
  ['speaker', 'speaker'],
  ['cable', 'cable'],
  ['gift', 'gift'],
  ['keyboard', 'keyboard'],
];

function iconFor(name: string, category: ProductCategory | null) {
  const lower = name.toLowerCase();
  const match = KEYWORDS.find(([keyword]) => lower.includes(keyword));
  if (match) {
    return match[1];
  }
  return category === 'furniture' ? 'chair' : category === 'electronics' ? 'laptop' : 'box';
}

function hueFor(id: string) {
  let hash = 2166136261;
  for (const char of id) {
    hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  }
  return Math.round(((hash >>> 0) * 137.508) % 360);
}

export function ProductImage({ productId, name, category, size = 'card' }: Props) {
  const hue = hueFor(productId);
  const icon = iconFor(name, category);
  return (
    <div
      className={`product-image product-image-${size}`}
      data-icon={icon}
      style={{
        background: `linear-gradient(135deg, hsl(${hue} 70% 93%), hsl(${(hue + 40) % 360} 60% 82%))`,
        color: `hsl(${hue} 45% 30%)`,
      }}
    >
      <svg viewBox="0 0 120 90" aria-hidden="true" focusable="false">
        <g
          fill="#fff"
          stroke="currentColor"
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          {ICONS[icon]}
        </g>
      </svg>
    </div>
  );
}
