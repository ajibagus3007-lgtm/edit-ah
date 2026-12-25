import type { ThemeMode } from "../store/useEditorStore";

interface EditAhLogoProps {
  compact?: boolean;
  theme?: ThemeMode;
}

/**
 * Official EditAh! brand kit mark & horizontal lockup (assets/brand-kit/logo-svg/).
 * Uses exact traced SVG files so Desktop & Web always match the approved identity.
 */
export function EditAhLogo({ compact = false, theme = "dark" }: EditAhLogoProps) {
  if (compact) {
    return (
      <span className="inline-flex shrink-0 items-center select-none">
        <img
          src="/icons/icon-full-color.svg"
          alt="EditAh!"
          className="h-7 w-7 shrink-0"
          draggable={false}
        />
      </span>
    );
  }

  const lockupSrc = theme === "light" ? "/icons/lockup-light.svg" : "/icons/lockup-dark.svg";

  return (
    <span className="inline-flex shrink-0 items-center select-none">
      <img
        src={lockupSrc}
        alt="EditAh!"
        className="h-7 w-auto shrink-0 sm:h-8"
        draggable={false}
      />
    </span>
  );
}
