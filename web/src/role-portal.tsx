import { useCallback, useEffect, useRef, useState } from "react";
import {
  LayoutGrid,
  CalendarDays,
  Layers,
  UserRound,
  Menu,
} from "lucide-react";
import { api, type Lesson, type Session, type Plan } from "./model";
import { shortButton } from "./club-view";
import { Field } from "./forms";
import { ProfileMenu } from "./profile-menu";
import { NavigationSidebar } from "./navigation-sidebar";
import { ThemeSwitch } from "./theme-switch";
import { UserSettings } from "./user-settings";
import {
  FamilyView,
  nextPortalRefresh,
  type FamilyStudent,
} from "./family-view";
import { CoachView } from "./coach-view";
import { ReminderCenter } from "./reminders";
import { ServiceCatalog } from "./service-catalog";
type Data = { lessons?: Lesson[]; students?: FamilyStudent[]; plans?: Plan[] };
const sections = {
  dashboard: { name: "Dashboard", icon: LayoutGrid },
  lessons: { name: "Jadwal & Sesi", icon: CalendarDays },
  plans: { name: "Katalog Layanan", icon: Layers },
  settings: { name: "Akun saya", icon: UserRound },
};

function portalRoute(coach: boolean) {
  const hash = location.hash.slice(1);
  if (hash === "settings" || hash === "plans") return hash;
  if (
    coach &&
    (["attendance", "reports", "lessons", "calendar"].includes(hash) ||
      /^lessons\/\d+(?:\/(?:kehadiran|laporan)(?:\/\d+)?)?$/.test(hash))
  )
    return hash;
  if (!coach && ["members", "history"].includes(hash)) return hash;
  return "dashboard";
}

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
  const [page, setPage] = useState(() => portalRoute(coach)),
    [mobile, setMobile] = useState(false);
  const menuToggle = useRef<HTMLButtonElement>(null);
  const [data, setData] = useState<Data | null>(null),
    [error, setError] = useState(""),
    [message, notify] = useState("");
  const [childId, setChild] = useState(0);
  const [selectedBooking, selectBooking] = useState<number>();
  const request = useRef(0);
  const reload = useCallback(async () => {
    const revision = ++request.current;
    const data = await api<Data>("portal");
    if (revision !== request.current) return;
    setData(data);
    setError("");
  }, []);
  useEffect(() => {
    void reload().catch((e) => setError(e.message));
    const navigate = () => {
      setPage(portalRoute(coach));

      setMobile(false);
      notify("");
    };
    window.addEventListener("hashchange", navigate);
    return () => window.removeEventListener("hashchange", navigate);
  }, [session.id, coach, reload]);
  useEffect(() => {
    if (!data?.students) return;
    let active = true;
    let timer: number;
    const refresh = () => {
      window.clearTimeout(timer);
      void reload().catch(() => {
        if (active) timer = window.setTimeout(refresh, 30000);
      });
    };
    timer = window.setTimeout(
      refresh,
      nextPortalRefresh(data.students) - Date.now() + 200,
    );
    window.addEventListener("focus", refresh);
    return () => {
      active = false;
      window.clearTimeout(timer);
      window.removeEventListener("focus", refresh);
    };
  }, [data, reload]);
  const nav = (p: string, bookingId?: number) => {
    selectBooking(bookingId);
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
  const section =
    page === "settings" || page === "plans"
      ? page
      : coach && page !== "dashboard"
        ? "lessons"
        : "dashboard";
  const title =
    section === "dashboard"
      ? coach
        ? "Dashboard Pelatih"
        : "Beranda"
      : sections[section].name;
  const menu = coach
    ? (["dashboard", "lessons", "plans"] as const)
    : (["dashboard", "plans"] as const);
  return (
    <div className="shell">
      <NavigationSidebar open={mobile} setOpen={setMobile} toggle={menuToggle}>
        <div className="brand">
          <img src="/fsc-logo.webp" alt="Fun Swimming Course" />
          <b>Management Dashboard</b>
          <small>Club Operations</small>
        </div>
        <nav>
          <div className="nav-group">
            <h2>{coach ? "Area Pelatih" : "Area Siswa"}</h2>
            {menu.map((p) => {
              const Icon = sections[p].icon;
              return (
                <button
                  key={p}
                  aria-current={section === p ? "page" : undefined}
                  onClick={() => nav(p)}
                >
                  <Icon size={16} />
                  {p === "dashboard" && !coach ? "Beranda" : sections[p].name}
                </button>
              );
            })}
          </div>
        </nav>
      </NavigationSidebar>
      <main className="workspace" inert={mobile}>
        <div className="topbar">
          <button
            ref={menuToggle}
            aria-controls="app-navigation"
            className="icon mobile-toggle"
            aria-label="Menu"
            aria-expanded={mobile}
            onClick={() => setMobile(!mobile)}
          >
            <Menu size={18} />
          </button>
          <span className="crumb">
            Fun Swimming Course <i>›</i> <b>{title}</b>
          </span>
          <div className="top-actions">
            <ReminderCenter
              revision={data}
              go={async (r) => {
                selectBooking(undefined);
                await reload();
                if (coach)
                  nav("lessons/" + r.lessonId + "/laporan/" + r.bookingId);
                else {
                  setChild(r.studentId);
                  nav(
                    r.kind === "published" ? "history" : "dashboard",
                    r.bookingId,
                  );
                }
              }}
            />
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
              <h1>{title}</h1>
            </div>
            {!coach &&
              (data?.students?.length ?? 0) > 1 &&
              child &&
              page !== "settings" &&
              page !== "plans" && (
                <Field label="Profil siswa">
                  <select
                    aria-label="Profil siswa"
                    value={child.id}
                    onChange={(e) => {
                      selectBooking(undefined);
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
              {page === "plans" ? (
                <ServiceCatalog plans={data.plans ?? []} />
              ) : coach ? (
                <CoachView
                  page={page}
                  lessons={lessons}
                  nav={nav}
                  saved={saved}
                />
              ) : child ? (
                <FamilyView
                  key={child.id}
                  selectedBooking={selectedBooking}
                  student={child}
                  view={
                    page === "history"
                      ? "Riwayat & progres"
                      : page === "members"
                        ? "Paket saya"
                        : "Ringkasan"
                  }
                  nav={nav}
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
