import React from "react";

// Simplified Dock icons in the macOS style, drawn here (not copied artwork).
type P = { size?: number };
const sq = "M50 2C88 2 98 12 98 50S88 98 50 98 2 88 2 50 12 2 50 2Z"; // squircle

export function FinderIcon({ size = 70 }: P) {
  return (
    <svg width={size} height={size} viewBox="0 0 100 100">
      <defs>
        <linearGradient id="fi-r" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#F2F7FD" /><stop offset="1" stopColor="#C9DCF0" /></linearGradient>
        <linearGradient id="fi-l" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#7CCBFF" /><stop offset="1" stopColor="#1E88EF" /></linearGradient>
        <clipPath id="fi-c"><path d={sq} /></clipPath>
      </defs>
      <path d={sq} fill="url(#fi-r)" />
      <path clipPath="url(#fi-c)" d="M0 0H55C47 26 44 46 49 62H41C42 76 45 88 49 100H0Z" fill="url(#fi-l)" />
      <rect x="30" y="31" width="5.5" height="15" rx="2.75" fill="#14263B" />
      <rect x="64.5" y="31" width="5.5" height="15" rx="2.75" fill="#14263B" />
      <path d="M25 66C40 77 60 77 75 66" stroke="#14263B" strokeWidth="4.5" fill="none" strokeLinecap="round" />
    </svg>
  );
}

export function MessagesIcon({ size = 70 }: P) {
  return (
    <svg width={size} height={size} viewBox="0 0 100 100">
      <defs><linearGradient id="me-g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#6CF27E" /><stop offset="1" stopColor="#12BF33" /></linearGradient></defs>
      <path d={sq} fill="url(#me-g)" />
      <ellipse cx="50" cy="47" rx="30" ry="24" fill="#fff" />
      <path d="M30 62C29 69 25 74 20 77C29 77 36 74 41 69Z" fill="#fff" />
    </svg>
  );
}

export function ChromeIcon({ size = 70 }: P) {
  return (
    <svg width={size} height={size} viewBox="0 0 100 100">
      <circle cx="50" cy="50" r="44" fill="#fff" />
      <path d="M50 50L13.63 29A42 42 0 0 1 86.37 29Z" fill="#E94235" />
      <path d="M50 50L86.37 29A42 42 0 0 1 50 92Z" fill="#FBBC04" />
      <path d="M50 50L50 92A42 42 0 0 1 13.63 29Z" fill="#34A853" />
      <circle cx="50" cy="50" r="20" fill="#fff" />
      <circle cx="50" cy="50" r="15.5" fill="#1A73E8" />
    </svg>
  );
}

export function SettingsIcon({ size = 70 }: P) {
  const teeth = Array.from({ length: 12 }, (_, i) => i * 30);
  return (
    <svg width={size} height={size} viewBox="0 0 100 100">
      <defs><linearGradient id="se-g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#E4E4E8" /><stop offset="1" stopColor="#8E8E95" /></linearGradient></defs>
      <path d={sq} fill="url(#se-g)" />
      <g fill="#4A4A50">
        {teeth.map((a) => <rect key={a} x="46" y="14" width="8" height="14" rx="2" transform={`rotate(${a} 50 50)`} />)}
        <circle cx="50" cy="50" r="27" />
      </g>
      <circle cx="50" cy="50" r="19" fill="#C8C8CE" />
      <circle cx="50" cy="50" r="9" fill="#4A4A50" />
    </svg>
  );
}

// the app's own mark: the eye in a white squircle, from extension/public/icons/glance.svg.
// open: 1 = open, 0 = shut. The lid closes by squashing the eye towards its middle line.
// mono: draw only the eye, in this colour, with no tile behind it (the end card's all-white mark).
// look: where the pupil points, x and y from -1 to 1, so the mark can follow the gaze.
export function GlanceMark({ size = 64, open = 1, bg = true, mono, look = [0, 0] }: P & { open?: number; bg?: boolean; mono?: string; look?: [number, number] }) {
  const sy = Math.max(0.06, open);
  const ink = mono ?? "#141414";
  if (mono) bg = false;
  return (
    <svg width={size} height={size} viewBox={mono ? "26 26 76 76" : "0 0 128 128"}>
      {bg && <path d="M64 3.8C113 3.8 124.2 15 124.2 64S113 124.2 64 124.2 3.8 113 3.8 64 15 3.8 64 3.8Z" fill="#fff" stroke="#141414" strokeOpacity=".08" />}
      {open < 0.3 ? (
        // Shut: a soft lid line with lashes, so it reads as closed and calm, not as a dash.
        <g stroke={ink} strokeWidth="5.76" strokeLinecap="round" fill="none">
          <path d="M31 62Q64 82 97 62" />
          <path d="M44 71l-5 8M64 75v9M84 71l5 8" />
        </g>
      ) : (
        <g transform={`translate(0 64) scale(1 ${sy}) translate(0 -64)`}>
          <path d="M29.44,64A44.21,44.21 0 0 1 98.56,64A44.21,44.21 0 0 1 29.44,64Z" fill="none" stroke={ink} strokeWidth="5.76" strokeLinejoin="round" />
          <circle cx={64 + look[0] * 16} cy={64 + look[1] * 5} r="9.6" fill={ink} />
        </g>
      )}
    </svg>
  );
}
