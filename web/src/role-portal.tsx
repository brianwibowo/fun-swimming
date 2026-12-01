import { useEffect, useState } from "react";
import {
  LayoutGrid,
  CalendarDays,
  CheckSquare,
  FileText,
  CreditCard,
  Layers,
  UserRound,
  Menu,
} from "lucide-react";
import { api, type Lesson, type Session, type Plan } from "./model";
import { shortButton } from "./club-view";
import { Field } from "./forms";
import { ProfileMenu } from "./profile-menu";
import { ThemeSwitch } from "./theme-switch";
import { UserSettings } from "./user-settings";
import { FamilyView, type FamilyStudent } from "./family-view";
import { CoachView } from "./coach-view";
import { ServiceCatalog } from "./service-catalog";
type Data = { lessons?: Lesson[]; students?: FamilyStudent[]; plans?: Plan[] };
const sections = {
  dashboard: { name: "Dashboard", icon: LayoutGrid },
  lessons: { name: "Kelas & Jadwal", icon: CalendarDays },
  attendance: { name: "Kehadiran", icon: CheckSquare },
  reports: { name: "Report & Progress", icon: FileText },
  members: { name: "Program Saya", icon: CreditCard },
  plans: { name: "Katalog Layanan", icon: Layers },
  settings: { name: "Akun saya", icon: UserRound },
};
type Page = keyof typeof sections;

export function RolePortal({
  session,
  signOut,
  onProfile,
}: {
  session: Session;
  signOut: (s: string) => void;
  onProfile: (s: string) => void;
}) {
  const coach = session.role === "coach";
  const pages: Page[] = coach
    ? ["dashboard", "lessons", "attendance", "reports", "settings"]
    : ["dashboard", "members", "plans", "settings"];
  const route = () =>
    pages.find((p) => p === location.hash.slice(1)) ?? "dashboard";
  const [page, setPage] = useState<Page>(route),
    [mobile, setMobile] = useState(false);
  const [data, setData] = useState<Data | null>(null),
    [error, setError] = useState(""),
    [message, notify] = useState("");
  const [childId, setChild] = useState(0);
  async function reload() {
    const data = await api<Data>("portal");
    setData(data);
    setError("");
  }
  useEffect(() => {
    void reload().catch((e) => setError(e.message));
    const navigate = () => {
      setPage(route());

      setMobile(false);
      notify("");
    };
    window.addEventListener("hashchange", navigate);
    return () => window.removeEventListener("hashchange", navigate);
  }, [session.id]);
  const nav = (p: Page) => {
    location.hash = p;
    setPage(p);

    setMobile(false);
  };
  const lessons = data?.lessons ?? [],
    child =
      data?.students?.find((s) => s.id === childId) ?? data?.students?.[0];
  const saved = async (msg: string) => {
    await reload();
    notify(msg);
  };
  const title =
    page === "dashboard"
      ? coach
        ? "Dashboard Pelatih"
        : "Dashboard Siswa"
      : coach && page === "lessons"
        ? "Jadwal Mengajar"
        : coach && page === "attendance"
          ? "Absensi Sesi"
          : coach && page === "reports"
            ? "Report & Progress Murid"
            : sections[page].name;
  return (
    <div className="shell">
      {mobile && (
        <button
          className="menu-scrim"
          aria-label="Tutup navigasi"
          onClick={() => setMobile(false)}
        />
      )}
      <aside className={mobile ? "open" : ""} aria-label="Navigasi utama">
        <div className="brand">
          <img src="/fsc-logo.webp" alt="Fun Swimming Course" />
          <b>Management Dashboard</b>
          <small>Club Operations</small>
        </div>
        <nav>
          {[
            { label: "Overview", items: ["dashboard"] as Page[] },
            {
              label: coach ? "Operasional" : "Area Siswa",
              items: pages.filter((p) => p !== "dashboard" && p !== "settings"),
            },
          ].map((group) => (
            <div className="nav-group" key={group.label}>
              <h2>{group.label}</h2>
              {group.items.map((p) => {
                const Icon = sections[p].icon;
                return (
                  <button
                    key={p}
                    aria-current={page === p ? "page" : undefined}
                    onClick={() => nav(p)}
                  >
                    <Icon size={16} />
                    {sections[p].name}
                  </button>
                );
              })}
            </div>
          ))}
        </nav>
      </aside>
      <main className="workspace">
        <div className="topbar">
          <button
            className="icon mobile-toggle"
            aria-label="Menu"
            onClick={() => setMobile(!mobile)}
          >
            <Menu size={18} />
          </button>
          <span className="crumb">
            Fun Swimming Course <i>›</i> <b>{title}</b>
          </span>
          <div className="top-actions">
            <ThemeSwitch />
            <ProfileMenu
              session={session}
              settings={() => nav("settings")}
              signOut={signOut}
            />
          </div>
        </div>
        <div className="content">
          <header className="heading">
            <div>
              <small className="eyebrow">
                Fun Swimming Course / Management
              </small>
              <h1>{title}</h1>
              {page === "dashboard" && (
                <p>
                  {coach
                    ? "Ringkasan murid, sesi, dan kehadiran Anda."
                    : "Pantau absensi dan perkembangan latihanmu."}
                </p>
              )}
            </div>
            {!coach &&
              page === "dashboard" &&
              shortButton("Program Saya", () => nav("members"))}
            {session.role === "guardian" &&
              (data?.students?.length ?? 0) > 1 &&
              child &&
              page !== "settings" &&
              page !== "plans" && (
                <Field label="Profil siswa">
                  <select
                    value={child.id}
                    onChange={(e) => {
                      setChild(Number(e.target.value));
                      notify("");
                    }}
                  >
                    {data?.students?.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </Field>
              )}
          </header>
          {message && (
            <p className="inset" role="status">
              {message}
            </p>
          )}
          {page === "settings" ? (
            <UserSettings
              session={session}
              onProfile={onProfile}
              signOut={signOut}
              notify={notify}
            />
          ) : error ? (
            <p role="alert">
              {error}{" "}
              {shortButton(
                "Coba lagi",
                () => void reload().catch((e) => setError(e.message)),
              )}
            </p>
          ) : !data ? (
            <p>Memuat data…</p>
          ) : (
            <>
              {coach ? (
                <CoachView
                  key={page}
                  page={page}
                  lessons={lessons}
                  name={session.name}
                  nav={nav}
                  saved={saved}
                />
              ) : page === "plans" ? (
                <ServiceCatalog plans={data.plans ?? []} />
              ) : child ? (
                <FamilyView
                  key={child.id}
                  student={child}
                  program={page === "members"}
                  onProgram={() => nav("members")}
                  saved={saved}
                />
              ) : (
                <p className="inset">Belum ada profil siswa yang ditautkan.</p>
              )}
            </>
          )}
        </div>
      </main>
    </div>
  );
}
