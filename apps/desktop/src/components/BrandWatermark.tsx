interface BrandWatermarkProps {
  className?: string;
  fixed?: boolean;
}

/**
 * Subtle creator watermark requested by Ajie Bagus Maulana (10% opacity, 8pt, bottom-right).
 * Strictly UI chrome only; never burned into user exported MP4 videos.
 */
export function BrandWatermark({ className = "", fixed = false }: BrandWatermarkProps) {
  return (
    <span
      aria-hidden="true"
      className={`${fixed ? "fixed" : "absolute"} bottom-1.5 right-2.5 z-20 pointer-events-none select-none font-medium tracking-wide whitespace-nowrap ${className}`}
      style={{
        fontSize: "8pt",
        lineHeight: 1.1,
        opacity: 0.1,
        color: "var(--text-primary)",
      }}
    >
      EditAh! By Ajie Bagus Maulana
    </span>
  );
}
