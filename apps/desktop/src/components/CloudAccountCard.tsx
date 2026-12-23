import { useState } from "react";
import { Cloud, LogOut, Trash2, UploadCloud } from "lucide-react";
import { useEditorStore } from "../store/useEditorStore";

interface CloudUser {
  id: string;
  email: string;
  displayName: string;
  plan: "free" | "plus";
}

interface CloudEntitlement {
  plan: "free" | "plus";
  remaining: {
    transcriptionSec: number;
    translationSec: number;
    syncStorageBytes: number;
  };
}

/**
 * Optional EditAh! Cloud account card (PRD ACC-001..003, AI-002..005, SYNC-001..002).
 * NEVER collects user-supplied provider API keys (ADR-010 LOCKED).
 * Offline editing stays 100% functional when signed out or unreachable.
 */
export function CloudAccountCard() {
  const project = useEditorStore((s) => s.history.present);
  const setToast = useEditorStore((s) => s.setToast);

  const [cloudUrl, setCloudUrl] = useState("http://127.0.0.1:4176");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<CloudUser | null>(null);
  const [entitlement, setEntitlement] = useState<CloudEntitlement | null>(null);
  const [consentSync, setConsentSync] = useState(false);
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string>("Offline-first (login opsional).");

  const apiBase = cloudUrl.replace(/\/+$/, "");

  const handleAuth = async (mode: "login" | "register") => {
    setBusy(true);
    try {
      const resp = await fetch(`${apiBase}/api/v1/auth/${mode}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password, displayName: email.split("@")[0] }),
      });
      const data = (await resp.json()) as {
        token?: string;
        user?: CloudUser;
        entitlement?: CloudEntitlement;
        error?: string;
      };
      if (!resp.ok || !data.token || !data.user) {
        setStatusMsg(data.error ?? "Gagal autentikasi cloud.");
        return;
      }
      setToken(data.token);
      setUser(data.user);
      setEntitlement(data.entitlement ?? null);
      setPassword("");
      setStatusMsg(`Terhubung sebagai ${data.user.email} (${data.user.plan.toUpperCase()}).`);
    } catch {
      setStatusMsg("Server cloud belum berjalan atau tidak terjangkau. Editing offline tetap normal.");
    } finally {
      setBusy(false);
    }
  };

  const handleLogout = async () => {
    if (token) {
      await fetch(`${apiBase}/api/v1/auth/logout`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      }).catch(() => undefined);
    }
    setToken(null);
    setUser(null);
    setEntitlement(null);
    setStatusMsg("Keluar dari cloud. Editing lokal tetap berjalan.");
  };

  const handleManualSync = async () => {
    if (!token) return;
    if (!consentSync) {
      setStatusMsg("Centang persetujuan upload cloud-sync terlebih dahulu.");
      return;
    }
    setBusy(true);
    try {
      await fetch(`${apiBase}/api/v1/consent`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          purpose: "cloud-sync",
          retentionDays: 7,
          accepted: true,
        }),
      });

      const exportResp = await fetch("/api/project/export");
      if (!exportResp.ok) throw new Error("Gagal membuat paket .editah lokal.");
      const bytes = new Uint8Array(await exportResp.arrayBuffer());
      const digest = await crypto.subtle.digest("SHA-256", bytes);
      const sha256 = Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, "0"))
        .join("");

      const initResp = await fetch(`${apiBase}/api/v1/sync/uploads`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          projectId: project.id,
          projectName: project.title,
          baseVersion: 0,
          totalBytes: bytes.length,
          sha256,
          fileName: `${project.id}.editah`,
        }),
      });
      const initData = (await initResp.json()) as { uploadId?: string; error?: string };
      if (!initResp.ok || !initData.uploadId) {
        throw new Error(initData.error ?? "Gagal memulai upload sync.");
      }

      const chunkResp = await fetch(`${apiBase}/api/v1/sync/uploads/${initData.uploadId}/chunks/0`, {
        method: "PUT",
        headers: { Authorization: `Bearer ${token}` },
        body: bytes,
      });
      if (!chunkResp.ok) throw new Error("Gagal mengunggah paket proyek.");

      const compResp = await fetch(`${apiBase}/api/v1/sync/uploads/${initData.uploadId}/complete`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
      const compData = (await compResp.json()) as {
        ok?: boolean;
        conflict?: boolean;
        record?: { version: number; projectId: string };
        error?: string;
      };
      if (!compResp.ok || !compData.ok) {
        throw new Error(compData.error ?? "Gagal menyelesaikan sinkronisasi.");
      }
      const msg = compData.conflict
        ? `Versi konflik terdeteksi; disimpan aman sebagai Conflict Copy (${compData.record?.projectId}).`
        : `Proyek tersinkron (v${compData.record?.version ?? 1}).`;
      setStatusMsg(msg);
      setToast({ kind: compData.conflict ? "info" : "success", text: msg });
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : "Sync gagal.");
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteAccount = async () => {
    if (!token) return;
    setBusy(true);
    try {
      await fetch(`${apiBase}/api/v1/account`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      setToken(null);
      setUser(null);
      setEntitlement(null);
      setStatusMsg("Akun dan data cloud dihapus permanen.");
      setToast({ kind: "info", text: "Akun cloud berhasil dihapus." });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      data-testid="cloud-account-card"
      className="rounded-lg border p-2.5 space-y-2 text-[11px]"
      style={{ backgroundColor: "var(--bg-elevated)", borderColor: "var(--border)" }}
    >
      <p className="flex items-center gap-1.5 text-xs font-semibold">
        <Cloud className="h-3.5 w-3.5" style={{ color: "var(--accent)" }} aria-hidden="true" />
        <span>Akun &amp; Cloud Sync (Opsional)</span>
      </p>

      <input
        type="text"
        aria-label="Alamat EditAh Cloud"
        value={cloudUrl}
        onChange={(e) => setCloudUrl(e.target.value)}
        className="h-7 w-full rounded border px-2 font-mono text-[10px]"
        style={{
          backgroundColor: "var(--bg-app)",
          borderColor: "var(--border)",
          color: "var(--text-primary)",
        }}
      />

      {!user ? (
        <div className="space-y-1.5">
          <input
            type="email"
            placeholder="Email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="h-7 w-full rounded border px-2 text-[11px]"
            style={{
              backgroundColor: "var(--bg-app)",
              borderColor: "var(--border)",
              color: "var(--text-primary)",
            }}
          />
          <input
            type="password"
            placeholder="Password (min. 8 karakter)"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="h-7 w-full rounded border px-2 text-[11px]"
            style={{
              backgroundColor: "var(--bg-app)",
              borderColor: "var(--border)",
              color: "var(--text-primary)",
            }}
          />
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              disabled={busy || !email || password.length < 8}
              onClick={() => void handleAuth("login")}
              className="h-7 rounded border font-semibold hover:bg-[var(--bg-hover)] disabled:opacity-50"
              style={{ borderColor: "var(--border)", color: "var(--text-primary)" }}
            >
              Masuk
            </button>
            <button
              type="button"
              disabled={busy || !email || password.length < 8}
              onClick={() => void handleAuth("register")}
              className="h-7 rounded font-bold disabled:opacity-50"
              style={{ backgroundColor: "var(--accent)", color: "var(--accent-ink)" }}
            >
              Daftar
            </button>
          </div>
          <p className="text-[10px] leading-snug" style={{ color: "var(--text-muted)" }}>
            Tidak pernah meminta API key pribadi. Layanan cloud bersifat opsional.
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="truncate font-semibold">{user.email}</span>
            <span
              className="rounded px-1.5 py-0.5 text-[9px] font-bold uppercase"
              style={{ backgroundColor: "var(--accent-soft)", color: "var(--accent)" }}
            >
              {entitlement?.plan ?? user.plan}
            </span>
          </div>
          {entitlement && (
            <p className="font-mono text-[10px]" style={{ color: "var(--text-muted)" }}>
              AI Transkrip: {Math.round(entitlement.remaining.transcriptionSec / 60)}m | Terjemah:{" "}
              {Math.round(entitlement.remaining.translationSec / 60)}m | Storage:{" "}
              {Math.round(entitlement.remaining.syncStorageBytes / (1024 * 1024))}MB
            </p>
          )}
          <label className="flex items-start gap-1.5 text-[10px]">
            <input
              type="checkbox"
              checked={consentSync}
              onChange={(e) => setConsentSync(e.target.checked)}
              className="mt-0.5 accent-[var(--accent)]"
            />
            <span>Saya setuju mengunggah paket .editah ke cloud (retensi 7 hari, tanpa training AI).</span>
          </label>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleManualSync()}
              className="flex h-7 flex-1 items-center justify-center gap-1 rounded font-bold"
              style={{ backgroundColor: "var(--accent)", color: "var(--accent-ink)" }}
            >
              <UploadCloud className="h-3 w-3" aria-hidden="true" />
              <span>Sync Manual</span>
            </button>
            <button
              type="button"
              onClick={() => void handleLogout()}
              title="Keluar"
              className="flex h-7 w-7 items-center justify-center rounded border hover:bg-[var(--bg-hover)]"
              style={{ borderColor: "var(--border)" }}
            >
              <LogOut className="h-3 w-3" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => void handleDeleteAccount()}
              title="Hapus akun & semua data cloud"
              className="flex h-7 w-7 items-center justify-center rounded border hover:bg-[var(--bg-hover)]"
              style={{ borderColor: "var(--border)", color: "var(--danger)" }}
            >
              <Trash2 className="h-3 w-3" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      <p className="text-[10px] leading-snug" style={{ color: "var(--text-muted)" }}>
        {statusMsg}
      </p>
    </div>
  );
}
