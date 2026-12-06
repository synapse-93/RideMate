"use client";

interface RideMateLogoProps {
  size?: number;
  className?: string;
}

/**
 * Custom Split-Route Pin Monogram for RideMate (Midnight Transit visual identity):
 * A geometric 'R' formed by a continuous transit curve connecting an Emerald
 * pickup node and an Electric Cobalt destination branch on Midnight Navy enamel.
 */
export function RideMateLogo({ size = 32, className = "" }: RideMateLogoProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      <defs>
        <linearGradient
          id="rm-bg-grad"
          x1="4"
          y1="4"
          x2="44"
          y2="44"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#1D4ED8" />
          <stop offset="55%" stopColor="#0F1D3A" />
          <stop offset="100%" stopColor="#0B1220" />
        </linearGradient>
      </defs>
      <rect width="48" height="48" rx="13" fill="url(#rm-bg-grad)" />
      <rect
        x="1.25"
        y="1.25"
        width="45.5"
        height="45.5"
        rx="11.75"
        stroke="#3B82F6"
        strokeOpacity="0.35"
        strokeWidth="1.5"
      />
      {/* Main 'R' transit stem & loop */}
      <path
        d="M16 34V14.5H26.2C30.8 14.5 33.8 17.2 33.8 21.4C33.8 25.5 30.8 28.2 26.2 28.2H19.5"
        stroke="#F8FAFC"
        strokeWidth="4.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* Split-route Cobalt destination leg */}
      <path
        d="M24.2 28.4L33.2 35.2"
        stroke="#60A5FA"
        strokeWidth="4.2"
        strokeLinecap="round"
      />
      {/* Emerald pickup origin dot */}
      <circle
        cx="16"
        cy="34.5"
        r="3.8"
        fill="#10B981"
        stroke="#0B1220"
        strokeWidth="1.8"
      />
      {/* Porcelain destination interchange dot */}
      <circle
        cx="33.5"
        cy="35.3"
        r="3.4"
        fill="#F8FAFC"
        stroke="#2563EB"
        strokeWidth="1.8"
      />
    </svg>
  );
}
