import React from "react";

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  State
> {
  public state: State = { hasError: false, message: "" };

  public static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error?.message || "Terjadi kesalahan tampilan yang tidak terduga.",
    };
  }

  public componentDidCatch(error: Error): void {
    console.error("[Edit Ah! ErrorBoundary]", error);
  }

  public render(): React.ReactNode {
    if (this.state.hasError) {
      return (
        <div
          className="flex h-screen w-full flex-col items-center justify-center gap-3 p-6 text-center"
          style={{
            backgroundColor: "var(--bg-app, #0B0E11)",
            color: "var(--text-primary, #F4F4F5)",
          }}
        >
          <h1 className="text-base font-bold">Edit Ah! Mengalami Gangguan Tampilan</h1>
          <p
            className="max-w-md text-xs leading-relaxed"
            style={{ color: "var(--text-secondary, #A1A1AA)" }}
          >
            Proyek kamu tetap aman tersimpan di disk lokal. Silakan muat ulang aplikasi untuk melanjutkan editing.
          </p>
          <p className="max-w-md rounded border px-3 py-1.5 font-mono text-[11px] opacity-80">
            {this.state.message}
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="h-9 rounded-md px-4 text-xs font-bold"
            style={{
              backgroundColor: "var(--accent, #FF7A18)",
              color: "var(--accent-ink, #0B0E11)",
            }}
          >
            Muat Ulang Edit Ah!
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}
