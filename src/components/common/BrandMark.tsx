// Fintra's mark: the receipt, a white bill with a torn edge and a green
// "logged" dot on brand blue. Same shape as the app icon
// (scripts/android/make-icons.mjs) and public/icon.svg: change all three together.

const RECEIPT =
  "M35 26 H73 A5 5 0 0 1 78 31 V81 L72 76 L66 81 L60 76 L54 81 L48 76 L42 81 L36 76 L30 81 V31 A5 5 0 0 1 35 26 Z" +
  " M41 37 A3 3 0 0 0 41 43 H67 A3 3 0 0 0 67 37 Z" +
  " M41 49 A3 3 0 0 0 41 55 H55 A3 3 0 0 0 55 49 Z"

export function BrandMark({ size = 38, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 108 108" aria-hidden className={className}>
      <rect width="108" height="108" rx="26" fill="#3355e0" />
      <g transform="translate(54,54) scale(1.25) translate(-54,-54)">
        <path d={RECEIPT} fill="#fff" fillRule="evenodd" />
        <circle cx="65" cy="64" r="6.5" fill="#3ddc8f" />
      </g>
    </svg>
  )
}
