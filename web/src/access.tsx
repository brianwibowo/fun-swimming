import { useState, type FormEvent } from "react";
import {
  ArrowLeft,
  Eye,
  EyeOff,
  LifeBuoy,
  LockKeyhole,
  LogOut,
} from "lucide-react";
import { LogoutDialog } from "./profile-menu";
import { api } from "./model";
import { minPasswordLength } from "../../shared/workflow";
import { Field } from "./forms";

export function PasswordInput({
  name,
  label,
  autoComplete,
  minLength,
  autoFocus,
}: {
  name: string;
  label: string;
  autoComplete: string;
  minLength?: number;
  autoFocus?: boolean;
}) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="field auth-field">
      <label htmlFor={name}>{label}</label>
      <div className="password-input">
        <input
          id={name}
          type={visible ? "text" : "password"}
          name={name}
          autoComplete={autoComplete}
          autoFocus={autoFocus}
          minLength={minLength}
          maxLength={256}
          required
        />
        <button
          type="button"
          aria-label={
            (visible ? "Sembunyikan " : "Tampilkan ") + label.toLowerCase()
          }
          aria-pressed={visible}
          onClick={() => setVisible(!visible)}
        >
          {visible ? <EyeOff size={17} /> : <Eye size={17} />}
        </button>
      </div>
    </div>
  );
}
export function NewPasswordFields({ autoFocus }: { autoFocus?: boolean }) {
  return (
    <>
      <PasswordInput
        name="password"
        label="Kata sandi baru"
        autoComplete="new-password"
        autoFocus={autoFocus}
        minLength={minPasswordLength}
      />
      <small className="password-hint">
        Minimal {minPasswordLength} karakter.
      </small>
      <PasswordInput
        name="confirm"
        label="Konfirmasi kata sandi baru"
        autoComplete="new-password"
      />
    </>
  );
}
function CredentialsForm({
  mode,
  submit,
  back,
}: {
  mode: "login" | "recover" | "change";
  submit: (values: FormData) => Promise<void>;
  back?: () => void;
}) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const onSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (busy) return;
    setError("");
    const values = new FormData(e.currentTarget);
    if (mode !== "login" && values.get("password") !== values.get("confirm")) {
      setError("Konfirmasi kata sandi belum sama.");
      return;
    }
    setBusy(true);
    try {
      await submit(values);
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Permintaan gagal. Silakan coba kembali.",
      );
    } finally {
      setBusy(false);
    }
  };
  return (
    <form onSubmit={onSubmit}>
      {mode !== "change" && (
        <Field label="Email">
          <input
            autoComplete="username"
            type="email"
            name="email"
            autoCapitalize="none"
            spellCheck={false}
            required
            maxLength={254}
          />
        </Field>
      )}
      {mode === "recover" && (
        <Field label="Kode pemulihan">
          <input
            name="code"
            autoComplete="one-time-code"
            spellCheck={false}
            autoCapitalize="none"
            required
            maxLength={100}
          />
        </Field>
      )}
      {mode === "change" && (
        <PasswordInput
          name="current"
          label="Kata sandi saat ini"
          autoComplete="current-password"
        />
      )}
      {mode === "login" ? (
        <PasswordInput
          name="password"
          label="Kata sandi"
          autoComplete="current-password"
        />
      ) : (
        <NewPasswordFields />
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <button type="submit" className="primary access-submit" disabled={busy}>
        {busy
          ? "Memproses…"
          : mode === "login"
            ? "Masuk ke dashboard"
            : "Simpan kata sandi baru"}
      </button>
      {back && (
        <button
          type="button"
          className="access-link"
          onClick={back}
          disabled={busy}
        >
          <ArrowLeft size={15} /> Kembali ke login
        </button>
      )}
    </form>
  );
}
export function Login({
  onLogin,
  message,
}: {
  onLogin: () => Promise<void>;
  message: string;
}) {
  const [recovery, setRecovery] = useState(false),
    [localMessage, setLocalMessage] = useState("");
  const view = (recover: boolean) => {
    setLocalMessage("");
    setRecovery(recover);
  };
  return (
    <main className="access-page">
      <div className="access-layout">
        <section className="access-brand">
          <img
            src="/fsc-logo.webp"
            alt="Fun Swimming Course"
            width="178"
            height="130"
          />
          <div className="access-brand-title">
            <span>Fun Swimming Course</span>
            <h2>Management Dashboard</h2>
          </div>
          <div className="pool-lines" aria-hidden="true">
            <i />
            <i />
            <i />
            <i />
          </div>
        </section>
        <section className="access-form">
          <div className="access-heading">
            {recovery ? <LifeBuoy size={22} /> : <LockKeyhole size={22} />}
          </div>
          <h1>{recovery ? "Pulihkan akun" : "Masuk ke ERP"}</h1>
          {recovery && (
            <p>
              Minta kode sekali pakai kepada pengelola server. Kode berlaku
              selama 15 menit.
            </p>
          )}
          {!recovery && (localMessage || message) && (
            <p className="access-message" role="status">
              {localMessage || message}
            </p>
          )}
          <CredentialsForm
            key={String(recovery)}
            mode={recovery ? "recover" : "login"}
            back={recovery ? () => view(false) : undefined}
            submit={async (values) => {
              const data = Object.fromEntries(values);
              if (recovery) {
                await api("auth/recover", "POST", {
                  email: data.email,
                  code: data.code,
                  password: data.password,
                });
                setRecovery(false);
                setLocalMessage(
                  "Kata sandi berhasil direset. Masuk dengan kata sandi baru.",
                );
              } else {
                await api("auth/login", "POST", {
                  email: data.email,
                  password: data.password,
                });
                await onLogin();
              }
            }}
          />
          {!recovery && (
            <button className="access-link" onClick={() => view(true)}>
              Lupa kata sandi?
            </button>
          )}
        </section>
      </div>
    </main>
  );
}
export function AccountAccess({
  role,
  signOut,
}: {
  role: string;
  signOut: (message: string) => void;
}) {
  const [change, setChange] = useState(false),
    [confirmLogout, setConfirmLogout] = useState(false);
  return (
    <div className="account-access">
      <p>
        Akses akun · <b>{role}</b>
      </p>
      {change ? (
        <>
          <p>
            Simpan kata sandi baru untuk mengakhiri semua sesi akun ini. Setelah
            itu, masuk kembali.
          </p>
          <CredentialsForm
            mode="change"
            submit={async (v) => {
              await api("auth/password", "POST", {
                current: v.get("current"),
                password: v.get("password"),
              });
              signOut(
                "Kata sandi berhasil diubah. Masuk kembali dengan kata sandi baru.",
              );
            }}
          />
          <button className="access-link" onClick={() => setChange(false)}>
            Batal
          </button>
        </>
      ) : (
        <div className="toolbar">
          <button
            className="secondary"
            data-tone="accent"
            onClick={() => setChange(true)}
          >
            <LockKeyhole size={15} aria-hidden="true" />
            Ganti kata sandi
          </button>
          <button
            className="secondary"
            data-tone="danger"
            onClick={() => setConfirmLogout(true)}
          >
            <LogOut size={15} aria-hidden="true" />
            Keluar
          </button>
        </div>
      )}
      {confirmLogout && (
        <LogoutDialog close={() => setConfirmLogout(false)} signOut={signOut} />
      )}
    </div>
  );
}
