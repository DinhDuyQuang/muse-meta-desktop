/**
 * Animated SVG mascot shown in the empty/new-chat state (CHAT-04).
 * Uses theme CSS variables only so it adapts to every light/dark palette,
 * and stops animating when Reduce Motion (`data-motion="reduce"` or
 * `prefers-reduced-motion: reduce`) is active.
 */
export function Mascot({ size = 84 }: { size?: number }) {
  return (
    <div className="mascot" role="img" aria-label="Linh vật Muse">
      <svg width={size} height={size} viewBox="0 0 88 88" fill="none" aria-hidden="true" focusable="false">
        <ellipse className="mascot-shadow" cx="44" cy="79" rx="22" ry="4" fill="var(--border)" />
        <g className="mascot-body">
          {/* Antenna + glowing spark */}
          <path d="M44 19v-7" stroke="var(--border)" strokeWidth="2.5" strokeLinecap="round" />
          <circle className="mascot-spark" cx="44" cy="10" r="4.5" fill="var(--accent)" />
          <circle className="mascot-spark-halo" cx="44" cy="10" r="8" fill="var(--accent-soft)" />

          {/* Ear / side pods */}
          <rect x="11" y="37" width="7" height="16" rx="3.5" fill="var(--surface2)" stroke="var(--border)" strokeWidth="2" />
          <rect x="70" y="37" width="7" height="16" rx="3.5" fill="var(--surface2)" stroke="var(--border)" strokeWidth="2" />

          {/* Head */}
          <rect x="17" y="21" width="54" height="46" rx="16" fill="var(--surface)" stroke="var(--border)" strokeWidth="2.2" />

          {/* Visor */}
          <rect x="24" y="30" width="40" height="24" rx="10" fill="var(--surface2)" stroke="var(--border)" strokeWidth="1.5" />

          {/* Expressive eyes */}
          <g className="mascot-eyes">
            <rect x="31" y="37" width="7" height="9" rx="3.5" fill="var(--accent-ink)" />
            <rect x="50" y="37" width="7" height="9" rx="3.5" fill="var(--accent-ink)" />
            <circle cx="33.5" cy="39.5" r="1.4" fill="var(--surface)" />
            <circle cx="52.5" cy="39.5" r="1.4" fill="var(--surface)" />
          </g>

          {/* Subtle coding smile */}
          <path d="M39 59q5 4 10 0" stroke="var(--muted)" strokeWidth="2.2" strokeLinecap="round" fill="none" />
        </g>
      </svg>
    </div>
  );
}
