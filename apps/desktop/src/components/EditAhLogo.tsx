interface EditAhLogoProps {
  compact?: boolean;
}

/**
 * Opsi 1 (HORE-Inspired Playful Rounded Ligature) EditAh! brand mark.
 * Features the curled playful "E" + white play triangle (E▶) squircle icon
 * and the sweeping Ah underline ligature with an angled playhead "!".
 */
export function EditAhLogo({ compact = false }: EditAhLogoProps) {
  return (
    <span className="inline-flex items-center gap-1.5 shrink-0 select-none">
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 512 512"
        className="h-7 w-7 shrink-0"
        fill="none"
        aria-hidden="true"
      >
        <rect width="512" height="512" rx="116" fill="#FF6B1A" />
        <path
          d="M168 188C168 140 130 120 100 136C72 152 68 192 92 214C106 227 124 224 128 210"
          stroke="#FFFDF9"
          strokeWidth="34"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path d="M162 152H268" stroke="#FFFDF9" strokeWidth="58" strokeLinecap="round" />
        <path d="M162 152V358" stroke="#FFFDF9" strokeWidth="58" strokeLinecap="round" />
        <path d="M162 254H242" stroke="#FFFDF9" strokeWidth="52" strokeLinecap="round" />
        <path d="M162 358H274" stroke="#FFFDF9" strokeWidth="58" strokeLinecap="round" />
        <path
          d="M324 176L434 240C448 248 448 268 434 276L324 340C310 348 292 338 292 322V194C292 178 310 168 324 176Z"
          fill="#FFFDF9"
        />
      </svg>

      {!compact && (
        <span
          className="relative inline-flex items-baseline whitespace-nowrap tracking-tight leading-none pb-[2px]"
          style={{
            fontFamily:
              "'Fredoka', 'Nunito', 'Arial Rounded MT Bold', 'Plus Jakarta Sans', sans-serif",
            fontWeight: 700,
            fontSize: "19px",
            color: "var(--text-primary)",
          }}
        >
          <span>Edit</span>
          <span className="relative inline-block" style={{ color: "#FF6B1A" }}>
            Ah
            <svg
              viewBox="0 0 36 8"
              className="pointer-events-none absolute -bottom-[3px] left-0 w-full h-[5px]"
              fill="none"
              aria-hidden="true"
            >
              <path
                d="M2 2C11 7 25 7 34 2"
                stroke="#FF6B1A"
                strokeWidth="3.2"
                strokeLinecap="round"
              />
            </svg>
          </span>
          <span
            className="inline-block ml-[1px]"
            style={{
              color: "#FF6B1A",
              transform: "rotate(7deg)",
              transformOrigin: "bottom center",
            }}
          >
            !
          </span>
        </span>
      )}
    </span>
  );
}
