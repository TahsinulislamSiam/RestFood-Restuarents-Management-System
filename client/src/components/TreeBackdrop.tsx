import { useMemo } from 'react';

/**
 * Decorative tree animation for the whole site:
 * a softly swaying gold tree silhouette in the bottom corners plus a few
 * leaves drifting down the screen. Purely visual — it never blocks clicks.
 */

type Leaf = {
  left: number;
  delay: number;
  duration: number;
  scale: number;
  spin: number;
};

const LEAF_COUNT = 12;

function TreeSvg({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 220 260" className={className} fill="none" aria-hidden="true">
      {/* trunk */}
      <path
        d="M110 260 L110 196 C110 164 100 146 74 132 M110 200 C110 172 122 152 148 140"
        stroke="#c9a227"
        strokeWidth="7"
        strokeLinecap="round"
      />
      {/* branches */}
      <path
        d="M110 186 C104 158 88 140 62 130 M110 172 C118 146 134 130 158 122 M92 150 C86 132 74 120 58 112"
        stroke="#c9a227"
        strokeWidth="4"
        strokeLinecap="round"
      />
      {/* canopy */}
      <circle cx="62" cy="108" r="30" fill="#c9a227" fillOpacity="0.55" />
      <circle cx="104" cy="86" r="36" fill="#c9a227" fillOpacity="0.5" />
      <circle cx="148" cy="104" r="30" fill="#c9a227" fillOpacity="0.55" />
      <circle cx="86" cy="62" r="22" fill="#c9a227" fillOpacity="0.45" />
      <circle cx="128" cy="58" r="20" fill="#c9a227" fillOpacity="0.45" />
    </svg>
  );
}

function LeafSvg({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <path
        d="M17 3 C10 3 4 7 3 16 C10 16 17 12 17 3 Z"
        fill="#c9a227"
        fillOpacity="0.8"
      />
    </svg>
  );
}

export default function TreeBackdrop() {
  const leaves = useMemo<Leaf[]>(
    () =>
      Array.from({ length: LEAF_COUNT }, (_, index) => ({
        left: (index * 8.3 + 7) % 100,
        delay: (index * 1.9) % 12,
        duration: 11 + (index % 5) * 2.5,
        scale: 0.55 + (index % 4) * 0.18,
        spin: (index * 47) % 360,
      })),
    [],
  );

  return (
    <div className="tree-backdrop" aria-hidden="true">
      {/* swaying trees, bottom corners */}
      <TreeSvg className="tree-sway tree-left" />
      <TreeSvg className="tree-sway tree-right" />

      {/* drifting leaves */}
      {leaves.map((leaf, index) => (
        <span
          key={index}
          className="leaf-fall"
          style={{
            left: `${leaf.left}%`,
            animationDelay: `${leaf.delay}s`,
            animationDuration: `${leaf.duration}s`,
            transform: `scale(${leaf.scale})`,
          }}
        >
          <span style={{ display: 'inline-block', transform: `rotate(${leaf.spin}deg)` }}>
            <LeafSvg />
          </span>
        </span>
      ))}
    </div>
  );
}
