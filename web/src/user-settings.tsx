import { useEffect, useState } from "react";
import { minPasswordLength, roles, type Role } from "../../shared/workflow";
import { AccountAccess, PasswordInput } from "./access";
import { Panel, Table, shortButton } from "./club-view";
import { Form, Field } from "./forms";
import { api, type Desk, type InternalUser, type Session } from "./model";
import { FilterViews, TableFilters, options } from "./table-filters";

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
  const [role, setRole] = useState<Role>("student");
  const [children, selectChildren] = useState<number[]>([]);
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
              {shortButton("Coba lagi", () =>
                setRetry((attempt) => attempt + 1),
              )}
            </>
          ) : (
            "Memuat pengguna…"
          )}
        </div>
      </Panel>
    );
  if (editor) {
    const item = editor === "new" ? null : editor;
    return (
      <Panel
        title={item ? "Edit pengguna" : "Tambah pengguna"}
        action={shortButton("Kembali", () => edit(null))}
      >
        <div className="user-form">
          <Form
            label={item ? "Simpan perubahan" : "Tambah pengguna"}
            submit={async (v) => {
              const result = item
                ? await api<InternalUser>("users/" + item.id, "PUT", {
                    name: v.name,
                    active: v.status === "active",
                  })
                : await api<InternalUser>("users", "POST", {
                    name: v.name,
                    email: v.email,
                    password: v.password,
                    role,
                    coachId: role === "coach" ? Number(v.coach) : undefined,
                    studentIds:
                      role === "student"
                        ? [Number(v.student)]
                        : role === "guardian"
                          ? children
                          : [],
                  });
              setUsers((old) =>
                item
                  ? old!.map((u) => (u.id === result.id ? result : u))
                  : [...old!, result],
              );
              edit(null);
              notify(
                item
                  ? "Perubahan pengguna tersimpan."
                  : "Pengguna ditambahkan.",
              );
            }}
          >
            <Field label="Nama lengkap">
              <input
                name="name"
                maxLength={100}
                defaultValue={item?.name}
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
                {role === "student" && (
                  <Field label="Profil siswa">
                    <select name="student" required defaultValue="">
                      <option value="">Pilih siswa</option>
                      {desk.students.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name} · #{s.id}
                        </option>
                      ))}
                    </select>
                  </Field>
                )}
                {role === "guardian" && (
                  <fieldset>
                    <legend>Siswa yang diasuh</legend>
                    {!desk.students.length && (
                      <p>Daftarkan siswa terlebih dahulu.</p>
                    )}
                    {desk.students.map((s) => (
                      <label className="child-option" key={s.id}>
                        <input
                          type="checkbox"
                          checked={children.includes(s.id)}
                          onChange={(e) =>
                            selectChildren(
                              e.target.checked
                                ? [...children, s.id]
                                : children.filter((id) => id !== s.id),
                            )
                          }
                        />
                        {s.name} · #{s.id}
                      </label>
                    ))}
                  </fieldset>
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
          </Form>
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
      action={shortButton("Tambah pengguna", () => {
        setRole("student");
        selectChildren([]);
        edit("new");
      })}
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
                  : shortButton("Edit", () => edit(u))}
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
