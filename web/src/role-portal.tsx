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

type FamilySelection = { childId?: number; bookingId?: number };

// Keep a tab's current profile and report on reload and back/forward.
// IDs are resolved only against the signed-in family's current portal data.
function familySelection(accountId: number): FamilySelection {
  const view = window.history.state?.fscFamily;
  return view?.accountId === accountId ? view : {};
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
  const [selection, select] = useState(() => familySelection(session.id));
  const coachLesson =
    coach && page.startsWith("lessons/")
      ? page.split("/").slice(0, 3).join("/")
      : undefined;
  const request = useRef(0);
  const reload = useCallback(async () => {
    const revision = ++request.current;
    try {
      const result = await api<Data>("portal");
      if (revision !== request.current) return;
      setData(result);
      setError("");
    } catch (e) {
      if (revision === request.current) throw e;
    }
  }, []);
  const refresh = useCallback(() => {
    void reload().catch((e) => setError(e.message));
  }, [reload]);
  useEffect(() => {
    refresh();
    if (!coachLesson) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") refresh();
    }, 30000);
    return () => window.clearInterval(timer);
  }, [coachLesson, refresh]);
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible") refresh();
    };
    const navigate = () => {
      setPage(portalRoute(coach));
      if (!coach) select(familySelection(session.id));
      setMobile(false);
      notify("");
    };
    window.addEventListener("hashchange", navigate);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      request.current++;
      window.removeEventListener("hashchange", navigate);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [session.id, coach, refresh]);
  useEffect(() => {
    if (!data?.students) return;
    let active = true;
    let timer: number;
    const atBoundary = () => {
      void reload().catch(() => {
        if (active) timer = window.setTimeout(atBoundary, 30000);
      });
    };
    timer = window.setTimeout(
      atBoundary,
      nextPortalRefresh(data.students) - Date.now() + 200,
    );
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [data, reload]);
  const lessons = data?.lessons ?? [],
    child =
      data?.students?.find((s) => s.id === selection.childId) ??
      data?.students?.[0];
  function selectFamily(childId?: number, bookingId?: number) {
    const view = { accountId: session.id, childId, bookingId };
    window.history.replaceState(
      { ...window.history.state, fscFamily: view },
      "",
    );
    select(view);
  }
  const nav = (p: string, bookingId?: number, childId = child?.id) => {
    location.hash = p;
    if (!coach) selectFamily(childId, bookingId);
    setPage(p);
    setMobile(false);
  };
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
                await reload();
                if (coach)
                  nav("lessons/" + r.lessonId + "/laporan/" + r.bookingId);
                else {
                  nav(
                    r.kind === "published" ? "history" : "dashboard",
                    r.bookingId,
                    r.studentId,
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
          {(coach || !child || section !== "dashboard") && (
            <header className="heading">
              <div>
                <h1>{title}</h1>
              </div>
            </header>
          )}
          {message && (
            <p className="inset" role="status">
              {message}
            </p>
          )}
          {error && page !== "settings" && (
            <p role="alert">
              {data && "Gagal memperbarui data. "}
              {error} {shortButton("Coba lagi", refresh, "accent")}
            </p>
          )}
          {page === "settings" ? (
            <UserSettings
              session={session}
              onProfile={onProfile}
              signOut={signOut}
              notify={notify}
            />
          ) : !data ? (
            !error && <p>Memuat data…</p>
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
                  selectedBooking={
                    child.id === selection.childId
                      ? selection.bookingId
                      : undefined
                  }
                  student={child}
                  profiles={data.students ?? []}
                  selectProfile={(id) => {
                    selectFamily(id);
                    notify("");
                  }}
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
