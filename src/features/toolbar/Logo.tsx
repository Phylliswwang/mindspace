export function Logo({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" className="brand-logo">
      <defs>
        <linearGradient id="ms-logo-grad" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#5B5BF0" />
          <stop offset="1" stopColor="#8B5CF6" />
        </linearGradient>
      </defs>
      <rect x="2" y="2" width="60" height="60" rx="16" fill="url(#ms-logo-grad)" />
      <line x1="23" y1="32" x2="43" y2="20.5" stroke="#FFFFFF" strokeOpacity="0.9" strokeWidth="3.2" strokeLinecap="round" />
      <line x1="23" y1="32" x2="43" y2="43.5" stroke="#FFFFFF" strokeOpacity="0.9" strokeWidth="3.2" strokeLinecap="round" />
      <line x1="43" y1="20.5" x2="43" y2="43.5" stroke="#FFFFFF" strokeOpacity="0.9" strokeWidth="2.6" strokeLinecap="round" />
      <circle cx="23" cy="32" r="6.4" fill="#FFFFFF" />
      <circle cx="43" cy="20.5" r="5" fill="#FFFFFF" />
      <circle cx="43" cy="43.5" r="5" fill="#FFFFFF" />
      <circle cx="23" cy="32" r="2.2" fill="#FDE68A" />
    </svg>
  );
}
