import { useEditorStore } from "../store/useEditorStore";
import { BrandWatermark } from "./BrandWatermark";

/**
 * First-load brand splash screen using the official stacked EditAh! lockup
 * and motion tokens from assets/brand-kit/tokens.css (with prefers-reduced-motion fallback).
 */
export function SplashLoader() {
  const theme = useEditorStore((s) => s.theme);
  const stackedSrc =
    theme === "light" ? "/icons/lockup-stacked-light.svg" : "/icons/lockup-stacked-dark.svg";

  return (
    <div
      className="flex h-[100dvh] w-full flex-col items-center justify-center gap-4 p-6 text-center"
      style={{ backgroundColor: "var(--bg-panel)", color: "var(--text-primary)" }}
      role="status"
      aria-live="polite"
    >
      <style>{`
        @keyframes editah-splash-in {
          from { opacity: 0; transform: scale(0.92) translateY(10px); }
          to   { opacity: 1; transform: scale(1) translateY(0); }
        }
        @keyframes editah-bar-slide {
          0%   { transform: translateX(-100%); }
          100% { transform: translateX(220%); }
        }
        .editah-splash-card {
          animation: editah-splash-in var(--editah-dur-enter, 360ms) var(--editah-ease-enter, cubic-bezier(0.34, 1.56, 0.64, 1)) both;
        }
        .editah-splash-bar-fill {
          animation: editah-bar-slide 1400ms var(--editah-ease-move, cubic-bezier(0.65, 0, 0.35, 1)) infinite;
        }
        @media (prefers-reduced-motion: reduce) {
          .editah-splash-card { animation: none; }
          .editah-splash-bar-fill { animation: none; width: 100%; transform: none; }
        }
      `}</style>

      <div className="editah-splash-card flex flex-col items-center gap-5">
        <img
          src={stackedSrc}
          alt="EditAh!"
          className="h-auto w-44 sm:w-52 select-none"
          draggable={false}
        />

        <div
          className="h-1.5 w-48 overflow-hidden rounded-full"
          style={{ backgroundColor: "var(--border)" }}
          aria-hidden="true"
        >
          <div
            className="editah-splash-bar-fill h-full w-2/5 rounded-full"
            style={{ backgroundColor: "var(--editah-tangerine, #FF6B1A)" }}
          />
        </div>

        <p className="text-xs font-medium" style={{ color: "var(--text-secondary)" }}>
          Menyiapkan timeline dan memeriksa hardware encoder...
        </p>
      </div>
      <BrandWatermark fixed />
    </div>
  );
}
