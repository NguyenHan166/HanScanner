interface AppLogoProps {
  size?: number;
  className?: string;
}

export function AppLogo({ size = 32, className = '' }: AppLogoProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 128 128"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <rect width="128" height="128" rx="28" fill="#0F172A" />
      <rect x="2" y="2" width="124" height="124" rx="26" stroke="#26354F" strokeWidth="3" />
      <path
        d="M26 42V32a6 6 0 0 1 6-6h10M86 26h10a6 6 0 0 1 6 6v10M102 86v10a6 6 0 0 1-6 6H86M42 102H32a6 6 0 0 1-6-6V86"
        stroke="#3B82F6"
        strokeWidth="8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <rect
        x="40"
        y="38"
        width="48"
        height="52"
        rx="7"
        fill="#152038"
        stroke="#F3F6FC"
        strokeWidth="4"
      />
      <line x1="50" y1="53" x2="78" y2="53" stroke="#9FB0CA" strokeWidth="4.5" strokeLinecap="round" />
      <line x1="50" y1="75" x2="70" y2="75" stroke="#9FB0CA" strokeWidth="4.5" strokeLinecap="round" />
      <line x1="34" y1="64" x2="94" y2="64" stroke="#3B82F6" strokeWidth="5.5" strokeLinecap="round" />
    </svg>
  );
}
