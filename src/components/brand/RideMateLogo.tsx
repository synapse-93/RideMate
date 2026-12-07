"use client";

interface RideMateLogoProps {
  size?: number;
  className?: string;
}

/**
 * Monochrome Apple-minimalist RideMate emblem:
 * Crisp Solid Black square with pure White route 'R', Status Green origin dot,
 * and monochrome destination square.
 */
export function RideMateLogo({ size = 28, className = "" }: RideMateLogoProps) {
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
      <rect width="48" height="48" rx="13" fill="var(--primary)" />
      <path
        d="M16 34V14.5H26.2C30.8 14.5 33.8 17.2 33.8 21.4C33.8 25.5 30.8 28.2 26.2 28.2H19.5"
        stroke="var(--on-primary)"
        strokeWidth="4.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M24.2 28.4L33.2 35.2"
        stroke="var(--on-primary)"
        strokeWidth="4.2"
        strokeLinecap="round"
      />
      <circle
        cx="16"
        cy="34.5"
        r="3.6"
        fill="var(--status-green)"
        stroke="var(--primary)"
        strokeWidth="1.6"
      />
      <rect
        x="30.2"
        y="32"
        width="6.4"
        height="6.4"
        rx="1.6"
        fill="var(--on-primary)"
        stroke="var(--primary)"
        strokeWidth="1.4"
      />
    </svg>
  );
}
