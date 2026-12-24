import { useEffect, useState } from "react";
import { LockKeyhole } from "lucide-react";
import { minPasswordLength, roles, type Role } from "../../shared/workflow";
import { AccountAccess, NewPasswordFields, PasswordInput } from "./access";
import { Panel, Table, shortButton } from "./club-view";
import { Form, Field } from "./forms";
import { api, type Desk, type InternalUser, type Session } from "./model";
import { FilterViews, TableFilters, options } from "./table-filters";

export function UserEditor({
  desk,
  item,
  student,
  saved,
}: {
  desk: Desk;
  item?: InternalUser;
  student?: Desk["students"][number];
  saved: (user: InternalUser, passwordChanged: boolean) => void;
}) {
  const [role, setRole] = useState<Role>(item?.role ?? "student");
  const [changePassword, setChangePassword] = useState(false);
  const [mismatch, setMismatch] = useState(false);
  const [studentIds, setStudentIds] = useState<number[]>(
    student
      ? [student.id]
      : (item?.students?.map((link) => link.studentId) ?? []),
  );
  const previousIds = item?.students?.map((s) => s.studentId) ?? [];
  const linksChanged =
    role === "student" &&
    (studentIds.length !== previousIds.length ||
      previousIds.some((id) => !studentIds.includes(id)));
  return (
    <Form
      label={
        student
          ? "Buat akses siswa"
          : item
            ? "Simpan perubahan"
            : "Tambah pengguna"
      }
      submit={async (v) => {
        if (changePassword && v.password !== v.confirm) {
          setMismatch(true);
          return;
        }
        const result = item
          ? await api<InternalUser>("users/" + item.id, "PUT", {
              name: v.name,
              active: v.status === "active",
              ...(changePassword && { password: v.password }),
              ...(linksChanged && {
                studentIds,
                previousStudentIds: previousIds,
              }),
            })
          : await api<InternalUser>("users", "POST", {
              name: v.name,
              email: v.email,
              password: v.password,
              role,
              coachId: role === "coach" ? Number(v.coach) : undefined,
              studentIds: role === "student" ? studentIds : [],
            });
        saved(result, changePassword);
      }}
    >
      <Field label="Nama lengkap">
        <input
          name="name"
          maxLength={100}
          defaultValue={
            item?.name ??
            (student ? (student.guardian || student.name).slice(0, 100) : "")
          }
          required
        />
      </Field>
      <Field label="Email">
        <input
          name="email"
          defaultValue={item?.email}
          readOnly={!!item}
          type="email"
          maxLength={254}
          autoCapitalize="none"
          spellCheck={false}
          autoComplete="off"
          required
        />
      </Field>
      {item ? (
        <Field label="Status">
          <select
            name="status"
            defaultValue={item.active ? "active" : "inactive"}
          >
            <option value="active">Aktif</option>
            <option value="inactive">Nonaktif</option>
          </select>
        </Field>
      ) : (
        <>
          {!student && (
            <Field label="Peran">
              <select
                value={role}
                onChange={(e) => setRole(e.target.value as Role)}
              >
                {Object.entries(roles).map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </select>
            </Field>
          )}
          {role === "coach" && (
            <Field label="Profil pelatih">
              <select name="coach" required defaultValue="">
                <option value="">Pilih pelatih</option>
                {desk.coaches
                  .filter((c) => c.active)
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
              </select>
            </Field>
          )}
          <PasswordInput
            name="password"
            label="Kata sandi awal"
            minLength={minPasswordLength}
            autoComplete="new-password"
          />
          <small>Minimal {minPasswordLength} karakter.</small>
        </>
      )}
      {role === "student" && !student && (
        <>
          <Field label="Profil siswa">
            <select
              value=""
              required={!studentIds.length}
              onChange={(e) =>
                setStudentIds([...studentIds, Number(e.target.value)])
              }
            >
              <option value="" disabled>
                {desk.students.length
                  ? "Pilih siswa"
                  : "Daftarkan siswa terlebih dahulu"}
              </option>
              {desk.students
                .filter((s) => !studentIds.includes(s.id))
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} · #{s.id}
                  </option>
                ))}
            </select>
          </Field>
          {studentIds.length > 0 && (
            <div className="table-filter-summary">
              {[...desk.students, ...(desk.removed?.students ?? [])]
                .filter((s) => studentIds.includes(s.id))
                .map((s) => (
                  <button
                    className="filter-chip"
                    data-tone="danger"
                    type="button"
                    key={s.id}
                    aria-label={"Lepas profil " + s.name + " #" + s.id}
                    onClick={() =>
                      setStudentIds(studentIds.filter((id) => id !== s.id))
                    }
                  >
                    {s.name} · #{s.id}{s.removedAt ? " (dihapus)" : ""} ×
                  </button>
                ))}
            </div>
          )}
        </>
      )}
      {item && (
        <div className="account-access" onInput={() => setMismatch(false)}>
          {changePassword && (
            <>
              <p>
                Setelah disimpan, pengguna perlu masuk lagi di semua perangkat.
              </p>
              <NewPasswordFields autoFocus />
              {mismatch && (
                <p className="error" role="alert">
                  Konfirmasi kata sandi belum sama.
                </p>
              )}
            </>
          )}
          <button
            type="button"
            className={changePassword ? "access-link" : "secondary"}
            data-tone={changePassword ? undefined : "accent"}
            aria-expanded={changePassword}
            onClick={() => {
              setMismatch(false);
              setChangePassword(!changePassword);
            }}
          >
            {!changePassword && <LockKeyhole size={15} />}
            {changePassword ? "Batal ganti kata sandi" : "Ganti kata sandi"}
          </button>
        </div>
      )}
    </Form>
  );
}

function Users({
  session,
  desk,
  notify,
}: {
  session: Session;
  desk: Desk;
  notify: (msg: string) => void;
}) {
  const [users, setUsers] = useState<InternalUser[] | null>(null);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const [editor, edit] = useState<InternalUser | "new" | null>(null);
  const [q, search] = useState("");
  const [status, filter] = useState("");
  useEffect(() => {
    let active = true;
    let retryTimer: number | undefined;
    setError("");
    async function load(mayRetry: boolean) {
      try {
        const rows = await api<InternalUser[]>("users");
        if (active) setUsers(rows);
      } catch (e) {
        if (!active) return;
        if (e instanceof TypeError) {
          if (mayRetry && navigator.onLine) {
            retryTimer = window.setTimeout(() => void load(false), 800);
            return;
          }
          setError(
            "Koneksi ke server terputus. Coba muat ulang daftar pengguna.",
          );
          window.addEventListener("online", reconnect, { once: true });
        } else {
          setError(
            e instanceof Error ? e.message : "Daftar pengguna gagal dimuat.",
          );
        }
      }
    }
    function reconnect() {
      setRetry((attempt) => attempt + 1);
    }
    void load(true);
    return () => {
      active = false;
      window.clearTimeout(retryTimer);
      window.removeEventListener("online", reconnect);
    };
  }, [retry]);
  if (!users)
    return (
      <Panel title="Manajemen pengguna">
        <div className="user-form">
          {error ? (
            <>
              <p role="alert">{error}</p>
              {shortButton(
                "Coba lagi",
                () => setRetry((attempt) => attempt + 1),
                "accent",
              )}
            </>
          ) : (
            "Memuat pengguna…"
          )}
        </div>
      </Panel>
    );
  if (editor) {
    const item = editor === "new" ? undefined : editor;
    return (
      <Panel
        title={item ? "Edit pengguna" : "Tambah pengguna"}
        action={shortButton("Kembali", () => edit(null))}
      >
        <div className="user-form">
          <UserEditor
            desk={desk}
            item={item}
            saved={(result, passwordChanged) => {
              setUsers((old) =>
                item
                  ? old!.map((u) => (u.id === result.id ? result : u))
                  : [...old!, result],
              );
              edit(null);
              notify(
                passwordChanged
                  ? "Kata sandi diganti. Semua sesi pengguna ini telah diakhiri."
                  : item
                    ? "Perubahan pengguna tersimpan."
                    : "Pengguna ditambahkan.",
              );
            }}
          />
        </div>
      </Panel>
    );
  }
  const rows = users.filter(
    (u) =>
      (!status || u.active === (status === "Aktif")) &&
      (u.name + " " + u.email).toLowerCase().includes(q.trim().toLowerCase()),
  );
  return (
    <Panel
      title="Manajemen pengguna"
      action={shortButton("Tambah pengguna", () => edit("new"), "primary")}
    >
      <TableFilters
        search={q}
        changeSearch={search}
        hint="Cari nama atau email"
        fields={[
          {
            label: "Status",
            all: "Semua status",
            options: options(["Aktif", "Nonaktif"]),
            value: status,
            change: filter,
          },
        ]}
        count={rows.length}
        unit="pengguna"
      />
      <Table
        rows={rows}
        filters={[q, status]}
        heads={["Nama", "Email", "Akses", "Status", ""]}
        empty="Pengguna tidak ditemukan."
      >
        {(u) => (
          <tr key={u.id}>
            <td>{u.name}</td>
            <td>{u.email}</td>
            <td>{u.id === 1 ? "Admin utama" : roles[u.role]}</td>
            <td>{u.active ? "Aktif" : "Nonaktif"}</td>
            <td>
              {u.id === session.id
                ? "Akun saya"
                : u.id === 1
                  ? "Dilindungi"
                  : shortButton("Edit", () => edit(u), "accent")}
            </td>
          </tr>
        )}
      </Table>
    </Panel>
  );
}
export function UserSettings({
  session,
  desk,
  signOut,
  onProfile,
  notify,
}: {
  session: Session;
  desk?: Desk;
  signOut: (msg: string) => void;
  onProfile: (name: string) => void;
  notify: (msg: string) => void;
}) {
  const [view, setView] = useState("Akun saya");
  return (
    <div className="user-settings">
      {session.canManageUsers && (
        <FilterViews
          label="Bagian pengaturan"
          views={["Akun saya", "Manajemen pengguna"]}
          value={view}
          change={setView}
        />
      )}
      {view === "Manajemen pengguna" && session.canManageUsers && desk ? (
        <Users desk={desk} session={session} notify={notify} />
      ) : (
        <Panel title="Akun saya">
          <div className="user-form account-settings-grid">
            <Form
              label="Simpan nama"
              submit={async (v) => {
                const account = await api<InternalUser>("auth/profile", "PUT", {
                  name: v.name,
                });
                onProfile(account.name);
                notify("Nama akun tersimpan.");
              }}
            >
              <Field label="Nama lengkap">
                <input
                  name="name"
                  defaultValue={session.name}
                  maxLength={100}
                  required
                />
              </Field>
              <Field label="Email">
                <input readOnly value={session.email} />
              </Field>
            </Form>
            <AccountAccess
              role={session.id === 1 ? "Admin utama" : roles[session.role]}
              signOut={signOut}
            />
          </div>
        </Panel>
      )}
    </div>
  );
}
