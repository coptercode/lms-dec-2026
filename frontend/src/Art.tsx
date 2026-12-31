const line = { stroke: "#3b4a6b", strokeWidth: 2.5, strokeLinejoin: "round", strokeLinecap: "round" } as const;
export const Logo = ({ className = "" }: { className?: string }) => (
  <svg viewBox="0 0 48 48" className={className} aria-hidden="true"><rect width="48" height="48" rx="12" fill="#d6ebfb" /><path d="M24 12 6 21l18 9 18-9zM14 27v7q10 7 20 0v-7" fill="none" {...line} /></svg>
);
/** Study desk on a soft blue shape: laptop, book, bulb and pencil. */
export const Scene = () => (
  <svg viewBox="0 0 600 380" preserveAspectRatio="xMidYMid meet" className="h-full w-full" aria-hidden="true">
    <path d="M120 60C220-20 330 50 420 30s170 40 150 140 20 180-100 190-160-40-260-20S20 290 60 200 40 120 120 60Z" fill="#7ea9dc" />
    <path d="M90 150q120-60 220 0t240-20M80 250q130-50 240 0t230-10" fill="none" stroke="#fff" strokeOpacity=".25" strokeWidth="8" />
    <rect x="190" y="110" width="220" height="140" rx="10" fill="#c9d6f5" {...line} /><rect x="204" y="124" width="192" height="112" fill="#fff" {...line} />
    <path d="M225 210v-35h25v35M262 210v-60h25v60M299 210v-48h25v48M336 210v-70h25v70" fill="#ffb3cd" {...line} />
    <path d="M160 270h280l-22-20H182zM160 270v10h280v-10" fill="#c9d6f5" {...line} />
    <g transform="rotate(-8 130 270)"><rect x="80" y="245" width="90" height="70" rx="6" fill="#ff9dbf" {...line} /><rect x="95" y="258" width="55" height="14" fill="#fdf3b8" {...line} /></g>
    <circle cx="470" cy="90" r="34" fill="#ffd45c" {...line} /><path d="M456 120h28v22h-28zM456 130h28" fill="#d6ebfb" {...line} />
    <g transform="rotate(25 490 260)"><path d="M478 190h24v120l-12 24-12-24z" fill="#ffd45c" {...line} /><rect x="478" y="178" width="24" height="18" rx="5" fill="#ff9dbf" {...line} /></g>
    <ellipse cx="140" cy="100" rx="42" ry="12" fill="none" stroke="#ffd45c" strokeWidth="3" transform="rotate(-20 140 100)" /><circle cx="140" cy="100" r="22" fill="#d9b8f5" />
    <path d="M240 60v18M231 69h18M530 190v14M523 197h14M250 320v14M243 327h14" stroke="#fff" strokeWidth="3" strokeLinecap="round" />
  </svg>
);
