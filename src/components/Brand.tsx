export function BrandMark({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M3 14h18l-2.2 5.2a2 2 0 0 1-1.8 1.2H7a2 2 0 0 1-1.8-1.2L3 14Z" />
      <path d="M7 14V9h10v5M12 9V4" />
    </svg>
  );
}
