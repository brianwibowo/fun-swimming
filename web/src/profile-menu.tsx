import { useEffect, useId, useRef, useState } from "react";
import { ChevronDown, LogOut, UserRound } from "lucide-react";
import { roles } from "../../shared/workflow";
import { Dialog } from "./dialog";
import { api, type Session } from "./model";

type SignOut = (message: string) => void;

export function LogoutDialog({
  close,
  signOut,
}: {
  close: () => void;
  signOut: SignOut;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function logout() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await api("auth/logout", "POST");
      signOut("Kamu sudah keluar.");
    } catch (e) {
      setError(
        e instanceof TypeError
          ? "Koneksi terputus. Coba keluar lagi."
          : (e as Error).message,
      );
      setBusy(false);
    }
  }
  return (
    <Dialog title="Keluar dari akun?" close={close} dismissible={!busy}>
      <p>Sesi di browser ini akan diakhiri.</p>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="logout-actions">
        <button
          type="button"
          className="secondary"
          disabled={busy}
          onClick={close}
        >
          Batal
        </button>
        <button
          type="button"
          className="primary"
          data-tone="danger"
          disabled={busy}
          onClick={logout}
        >
          {busy ? "Sedang keluar…" : "Keluar"}
        </button>
      </div>
    </Dialog>
  );
}

export function ProfileMenu({
  session,
  settings,
  signOut,
}: {
  session: Session;
  settings: () => void;
  signOut: SignOut;
}) {
  const [open, setOpen] = useState<"hover" | "click" | null>(null);
  const [confirm, setConfirm] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) return;
    function outside(e: PointerEvent) {
      if (!root.current?.contains(e.target as Node)) setOpen(null);
    }
    function escape(e: KeyboardEvent) {
      if (e.key !== "Escape") return;
      if (root.current?.contains(document.activeElement))
        trigger.current?.focus();
      setOpen(null);
    }
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  return (
    <>
      <div
        className="profile-menu"
        ref={root}
        onPointerEnter={(e) => {
          if (e.pointerType === "mouse" && !confirm)
            setOpen((current) => current ?? "hover");
        }}
        onPointerLeave={() => {
          if (!root.current?.contains(document.activeElement))
            setOpen((current) => (current === "hover" ? null : current));
        }}
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget)) setOpen(null);
        }}
      >
        <button
          ref={trigger}
          className="account"
          aria-label="Menu profil"
          aria-expanded={!!open}
          aria-controls={menuId}
          onClick={() =>
            setOpen((current) => (current === "click" ? null : "click"))
          }
        >
          <span className="avatar">
            {session.name.slice(0, 2).toUpperCase()}
          </span>
          <span>
            <b>{session.name}</b>
            <small>
              {session.id === 1 ? "Admin utama" : roles[session.role]}
            </small>
          </span>
          <ChevronDown size={13} aria-hidden="true" />
        </button>
        {open && (
          <div className="profile-popover" id={menuId}>
            <div className="profile-options">
              <button
                type="button"
                onClick={() => {
                  setOpen(null);
                  trigger.current?.focus();
                  settings();
                }}
              >
                <UserRound size={16} />
                Pengaturan akun
              </button>
              <button
                type="button"
                data-tone="danger"
                onClick={() => {
                  setOpen(null);
                  trigger.current?.focus();
                  setConfirm(true);
                }}
              >
                <LogOut size={16} />
                Keluar
              </button>
            </div>
          </div>
        )}
      </div>
      {confirm && (
        <LogoutDialog close={() => setConfirm(false)} signOut={signOut} />
      )}
    </>
  );
}
