/**
 * First-load brand splash screen (rare/first-time delight budget per `animate` skill).
 * Animates transform, opacity, and SVG stroke-dashoffset only, with prefers-reduced-motion fallback.
 */
export function SplashLoader() {
  return (
    <div
      className="flex h-[100dvh] w-full flex-col items-center justify-center gap-4 p-6 text-center"
      style={{ backgroundColor: "var(--bg-app)", color: "var(--text-primary)" }}
      role="status"
      aria-live="polite"
    >
      <style>{`
        @keyframes editah-splash-in {
          from { opacity: 0; transform: scale(0.93) translateY(8px); }
          to   { opacity: 1; transform: scale(1) translateY(0); }
        }
        @keyframes editah-swoosh-draw {
          from { stroke-dashoffset: 64; }
          to   { stroke-dashoffset: 0; }
        }
        @keyframes editah-play-nudge {
          0%, 100% { transform: translateX(0); }
          50%      { transform: translateX(14px); }
        }
        .editah-splash-card {
          animation: editah-splash-in 380ms cubic-bezier(0.23, 1, 0.32, 1) both;
        }
        .editah-swoosh-path {
          stroke-dasharray: 64;
          animation: editah-swoosh-draw 460ms 120ms cubic-bezier(0.23, 1, 0.32, 1) both;
        }
        .editah-play-tri {
          animation: editah-play-nudge 1100ms ease-in-out infinite;
        }
        @media (prefers-reduced-motion: reduce) {
          .editah-splash-card { animation: none; }
          .editah-swoosh-path { stroke-dashoffset: 0; animation: none; }
          .editah-play-tri { animation: none; }
        }
      `}</style>

      <div className="editah-splash-card flex flex-col items-center gap-3">
        <svg
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 512 512"
          className="h-16 w-16"
          fill="none"
          aria-hidden="true"
        >
          <rect width="512" height="512" rx="102" fill="#FF6B1A" />
          <path
            d="M158 196C156 146 124 128 96 144C68 160 68 198 90 216C102 226 116 222 120 210"
            stroke="#FFFDF9"
            strokeWidth="34"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path d="M162 156H258" stroke="#FFFDF9" strokeWidth="56" strokeLinecap="round" />
          <path d="M162 156V356" stroke="#FFFDF9" strokeWidth="56" strokeLinecap="round" />
          <path d="M162 256H234" stroke="#FFFDF9" strokeWidth="50" strokeLinecap="round" />
          <path d="M162 356H262" stroke="#FFFDF9" strokeWidth="56" strokeLinecap="round" />
          <path
            className="editah-play-tri"
            d="M326 194L428 256L326 318Z"
            fill="#FFFDF9"
            stroke="#FFFDF9"
            strokeWidth="22"
            strokeLinejoin="round"
          />
        </svg>

        <div
          className="relative inline-flex items-baseline leading-none tracking-tight"
          style={{
            fontFamily:
              "'Fredoka', 'Nunito', 'Arial Rounded MT Bold', 'Plus Jakarta Sans', sans-serif",
            fontWeight: 700,
            fontSize: "30px",
          }}
        >
          <span>Edit</span>
          <span className="relative inline-block" style={{ color: "#FF6B1A" }}>
            Ah
            <svg
              viewBox="0 0 60 12"
              className="pointer-events-none absolute -bottom-[5px] left-0 w-full h-[8px]"
              fill="none"
              aria-hidden="true"
            >
              <path
                className="editah-swoosh-path"
                d="M3 3C18 11 42 11 57 3"
                stroke="#FF6B1A"
                strokeWidth="4.5"
                strokeLinecap="round"
              />
            </svg>
          </span>
          <span
            className="inline-block ml-[1px]"
            style={{ color: "#FF6B1A", transform: "rotate(7deg)", transformOrigin: "bottom center" }}
          >
            !
          </span>
        </div>

        <p className="text-xs" style={{ color: "var(--text-muted)" }}>
          Memeriksa hardware encoder dan memuat proyek lokal...
        </p>
      </div>
    </div>
  );
}
