/** ShelfMind mark: three shelves under a warm lamp, one shelf lit in mint. */
export function LogoMark({ className = "w-10 h-10" }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 40" className={className} aria-hidden="true">
      <defs>
        <radialGradient id="sm-lamp" cx="50%" cy="0%" r="90%">
          <stop offset="0%" stopColor="#f2b544" stopOpacity="0.55" />
          <stop offset="100%" stopColor="#f2b544" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect x="0.5" y="0.5" width="39" height="39" rx="11" fill="#0d1e18" stroke="#f2b544" strokeOpacity="0.35" />
      <rect x="0.5" y="0.5" width="39" height="39" rx="11" fill="url(#sm-lamp)" />
      <rect x="15" y="5.5" width="10" height="2.5" rx="1.25" fill="#f2b544" />
      <rect x="9" y="14" width="22" height="2.4" rx="1.2" fill="#e4eee9" fillOpacity="0.9" />
      <rect x="9" y="22" width="22" height="2.4" rx="1.2" fill="#5fe3b0" />
      <rect x="9" y="30" width="22" height="2.4" rx="1.2" fill="#e4eee9" fillOpacity="0.9" />
      <rect x="12" y="17.6" width="4" height="4" rx="0.8" fill="#e4eee9" fillOpacity="0.55" />
      <rect x="18" y="25.6" width="4" height="4" rx="0.8" fill="#5fe3b0" fillOpacity="0.7" />
      <rect x="24" y="17.6" width="4" height="4" rx="0.8" fill="#f2b544" fillOpacity="0.8" />
    </svg>
  );
}

export function Wordmark({ className = "" }: { className?: string }) {
  return (
    <span className={`font-display text-[1.05rem] tracking-tight text-slate-100 ${className}`} style={{ lineHeight: 1 }}>
      ShelfMind
    </span>
  );
}
