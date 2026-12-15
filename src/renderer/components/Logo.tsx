import { useId } from 'react';

/** Muse Desktop logo B (design/logo-b-bubble.svg): the Muse face in a chat bubble. */
export function Logo({ size = 32, title }: { size?: number; title?: string }) {
  const gid = `logo-bg-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 256 256"
      className="logo"
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      focusable="false"
    >
      <defs>
        <linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fbf6ee" />
          <stop offset="1" stopColor="#efe5d6" />
        </linearGradient>
      </defs>
      <rect width="256" height="256" rx="58" fill={`url(#${gid})`} />
      <path d="M128 44c-50 0-86 34-86 78 0 26 12 48 32 62l-8 30 34-18c9 3 18 4 28 4 50 0 86-34 86-78s-36-78-86-78z" fill="#ffffff" stroke="#e2d6c4" strokeWidth="4" />
      <ellipse cx="128" cy="126" rx="50" ry="40" fill="#f7e9dc" />
      <ellipse cx="110" cy="122" rx="6.5" ry="8.5" fill="#2b2622" />
      <ellipse cx="146" cy="122" rx="6.5" ry="8.5" fill="#2b2622" />
      <ellipse cx="96" cy="139" rx="9" ry="5.5" fill="#f2a9a4" />
      <ellipse cx="160" cy="139" rx="9" ry="5.5" fill="#f2a9a4" />
      <path d="M119 140q9 8 18 0" stroke="#2b2622" strokeWidth="4" fill="none" strokeLinecap="round" />
      <circle cx="196" cy="66" r="14" fill="#c94f63" />
      <path d="M190 66h12M196 60v12" stroke="#fff" strokeWidth="4" strokeLinecap="round" />
    </svg>
  );
}
