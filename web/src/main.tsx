import { SwimGroups } from "./swim-groups";
import { ReminderCenter } from "./reminders";
import { RemovedButton, RemovalDialog, type Removal } from "./roster-removal";
import { StudentImport } from "./student-import";
import { ServiceBooking, RecentBookings } from "./service-booking";
import { LessonCalendar } from "./lesson-calendar";
import { PaginatedList } from "./pagination";
import { Dialog, DialogExit } from "./dialog";
import { TableFilters, FilterViews, options } from "./table-filters";
import React, { useEffect, useRef, useState } from "react";
import { ThemeProvider } from "next-themes";
import { ProfileMenu } from "./profile-menu";
import { NavigationSidebar } from "./navigation-sidebar";
import { ThemeSwitch } from "./theme-switch";
import { createRoot } from "react-dom/client";
import { CalendarDays, ListChecks, Menu, Plus } from "lucide-react";
import { dayInJakarta, questions, statuses } from "../../shared/workflow";
import {
  api,
  displayDate,
  type Desk,
  type Detail,
  type Session,
  type Lesson,
} from "./model";
import {
  Attendance,
  EditPlan,
  Issue,
  NewLesson,
  Register,
  ScheduleStudent,
} from "./forms";
import {
  AttendancePage,
  Catalog,
  Dashboard,
  Membership,
  Panel,
  StudentsTable,
  groups,
  pages,
  sessionTabs,
  passStatus,
  shortButton,
  type Page,
} from "./club-view";
import { Coaches, CoachForm, Reports, ReportForm } from "./operations";
import { exportCsv } from "./export";
import { UserEditor, UserSettings } from "./user-settings";
import { RolePortal } from "./role-portal";
import { Login } from "./access";
import { SelectAttendance } from "./forms";
import {
  Finance,
  InvoiceDetail,
  NewInvoice,
  SelectPayment,
  invoiceBalance,
} from "./finance";
import "@fontsource-variable/plus-jakarta-sans";
import "./theme/theme.css";
import "./style.css";
import "./admin.css";
import "./button-tones.css";

type Modal =
  | {
      type:
        | "newLesson"
        | "alerts"
        | "newPlan"
        | "newCoach"
        | "newPayment"
        | "selectAttendance";
    }
  | {
      type: "newInvoice";
      passId?: number;
      returnStudentId?: number;
      returnLessonId?: number;
    }
  | { type: "register" | "anyPass"; planId?: number }
  | {
      type:
        | "detail"
        | "issue"
        | "schedulePass"
        | "attendance"
        | "editPlan"
        | "editCoach"
        | "editLesson"
        | "report"
        | "serviceBooking"
        | "invoice";
      id: number;
      pay?: boolean;
      passId?: number;
      planId?: number;
      returnLessonId?: number;
      bookingId?: number;
      returnStudentId?: number;
    };
function Brand() {
  return (
    <div className="brand">
      <img
        src="/fsc-logo.webp"
        alt="Logo Fun Swimming Course"
        width="178"
        height="130"
      />
      <b>Fun Swimming Course</b>
      <small>Administrasi klub</small>
    </div>
  );
}
function Profile({
  id,
  desk,
  issue,
  schedule,
  createInvoice,
  invoice,
  updated,
}: {
  id: number;
  desk: Desk;
  issue: () => void;
  schedule: (passId: number) => void;
  createInvoice: (passId: number) => void;
  invoice: (invoiceId: number, pay: boolean) => void;
  updated: () => Promise<void>;
}) {
  const [detail, setDetail] = useState<Detail | null>(null),
    [error, setError] = useState("");
  useEffect(() => {
    let live = true;
    api<Detail>("students/" + id)
      .then((d) => {
        if (live) setDetail(d);
      })
      .catch((e) => {
        if (live) setError(e.message);
      });
    return () => {
      live = false;
    };
  }, [id]);
  const [editing, setEditing] = useState<"profile" | "access" | null>(null);
  const requestExit = React.useContext(DialogExit);
  if (!detail) return <p>{error || "Memuat profil…"}</p>;
  const d = detail;
  const progress = d.bookings.filter((b) => b.status === "present" && b.progress);
  if (d.removedAt) return <p className="inset">Profil {d.name} sudah dihapus. Pulihkan lewat menu Dihapus di Data Murid untuk membukanya lagi.</p>;
  if (editing === "access")
    return (
      <>
        {shortButton("Kembali ke profil", () => requestExit(() => setEditing(null)))}
        <h3>Akses siswa · {d.name}</h3>
        <UserEditor desk={desk} student={d} saved={({ id, email, active }) => {
          setDetail({ ...d, accounts: [...(d.accounts ?? []), { account: { id, email, active } }] });
          setEditing(null);
        }} />
      </>
    );
  if (editing === "profile")
    return (
      <>
        <button className="secondary" onClick={() => requestExit(() => setEditing(null))}>
          Kembali ke profil
        </button>
        <Register
          initial={d}
          saved={async () => {
            setDetail(await api<Detail>("students/" + id));
            setEditing(null);
            await updated();
          }}
        />
      </>
    );
  return (
    <>
      <div className="profile-top">
        <span className="avatar">{initials(d.name)}</span>
        <div>
          <h3>{d.name}</h3>
          <small>
            {d.kind ? (d.kind === "child" ? "Anak" : "Dewasa / Lansia") : "Profil belum lengkap"}
            {d.contact && " · +" + d.contact.phone}
          </small>
        </div>
      </div>
      <div className="toolbar">
        {shortButton("Edit profil", () => setEditing("profile"), "accent")}
        {!d.accounts?.length &&
          shortButton("Buat akses siswa", () => setEditing("access"), "primary")}
        {shortButton("Cetak progres", () => window.print())}
      </div>
      {!!d.accounts?.length && (
        <section aria-label="Akses siswa">
          <h3>Akses siswa</h3>
          {d.accounts.map(({ account }) => (
            <p key={account.id}>{account.email} · {account.active ? "Aktif" : "Nonaktif"}</p>
          ))}
        </section>
      )}
      <article className="progress-print">
        <h3>Perkembangan {d.name}</h3>
        {progress.map((b) => (
          <p key={b.id}>
            <b>
              {displayDate(b.lesson.date)} · {b.lesson.program}
            </b>
            <br />
            {b.progress}
          </p>
        ))}
        {!progress.length && <p>Belum ada evaluasi sesi.</p>}
      </article>
      <details>
        <summary>Data pendaftaran dan jawaban WhatsApp</summary>
        <dl>
          <dt>Tempat, tanggal lahir</dt>
          <dd>
            {[d.birthPlace, d.birthDate && displayDate(d.birthDate)].filter(Boolean).join(", ") || "Belum diisi"}
          </dd>
          {d.guardian && (
            <>
              <dt>Orang tua / wali</dt>
              <dd>{d.guardian}</dd>
              <dt>Alamat</dt>
              <dd>{d.address || "Belum diisi"}</dd>
            </>
          )}
          {d.kind && questions[d.kind].map((q) => (
            <React.Fragment key={q.key}>
              <dt>{q.label}</dt>
              <dd>{d.answers[q.key] || "Belum diisi"}</dd>
            </React.Fragment>
          ))}
        </dl>
      </details>
      {d.importInfo && (
        <details>
          <summary>Data kelas saat impor</summary>
          <dl>
            <dt>Jenis kelas</dt><dd>{d.importInfo.program || "—"}</dd>
            <dt>Kelompok</dt><dd>{d.importInfo.groupName || "—"}</dd>
            <dt>Hari latihan</dt><dd>{d.importInfo.trainingDay || "—"}</dd>
            <dt>Pelatih</dt><dd>{d.importInfo.coach || "—"}</dd>
            <dt>Status keanggotaan</dt><dd>{d.importInfo.membership || "—"}</dd>
          </dl>
        </details>
      )}
      <div className="section-title">
        <h3>Paket murid</h3>
        <button className="secondary" data-tone="accent" onClick={issue}>
          <Plus size={16} /> Tambah paket
        </button>
      </div>
      {d.passes.length ? (
        d.passes.map((p) => {
          const bill = desk.invoices.find(
            (i) => i.passId === p.id && !i.cancelled,
          );
          const payable = !!bill && invoiceBalance(bill) > 0;
          return (
            <div className="pass" key={p.id}>
              <div>
                <b>{p.name}</b>
                <small>
                  #{p.id} · {displayDate(p.start)}
                  {p.end
                    ? " – " + displayDate(p.end)
                    : " · tanpa batas tanggal"}
                </small>
                <div className="toolbar">
                  {p.access === "active" &&
                    p.remaining > 0 &&
                    (!p.end || p.end >= dayInJakarta()) &&
                    shortButton("Jadwalkan sesi", () => schedule(p.id), "accent")}
                  {bill
                    ? shortButton(
                        payable ? "Catat pembayaran" : "Lihat invoice",
                        () => invoice(bill.id, payable),
                        payable ? "primary" : undefined,
                      )
                    : shortButton(
                        "Buat invoice",
                        () => createInvoice(p.id),
                        "primary",
                      )}
                </div>
              </div>
              <span className="badge">
                {passStatus(p)} · {p.remaining}/{p.credits} sesi
              </span>
            </div>
          );
        })
      ) : (
        <p className="subtle">Belum ada paket.</p>
      )}
      <h3>Riwayat pertemuan dan pemakaian</h3>
      {d.bookings.length ? (
        d.bookings.map((b) => (
          <section className="history" key={b.id}>
            <b>
              {displayDate(b.lesson.date)} · {b.lesson.time} WIB
            </b>
            <small>
              {b.pass.name} · {statuses[b.status]}
            </small>
            {b.changes.map((c) => (
              <p key={c.id}>
                {statuses[c.before]} → {statuses[c.after]} ·{" "}
                {c.delta > 0 ? "+" : ""}
                {c.delta} sesi · saldo {c.balance}
                <small>
                  {new Intl.DateTimeFormat("id-ID", {
                    dateStyle: "short",
                    timeStyle: "short",
                    timeZone: "Asia/Jakarta",
                  }).format(new Date(c.at))}{" "}
                  WIB
                </small>
              </p>
            ))}
          </section>
        ))
      ) : (
        <p className="subtle">Belum ada pertemuan terjadwal.</p>
      )}
    </>
  );
}
const initials = (name: string) =>
  name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase();
function Empty({
  icon: Icon,
  text,
}: {
  icon: typeof CalendarDays;
  text: string;
}) {
  return (
    <div className="empty">
      <Icon size={27} strokeWidth={1.6} />
      <p>{text}</p>
    </div>
  );
}
function Lessons({
  items,
  open,
}: {
  items: Lesson[];
  open: (id: number) => void;
}) {
  return items.length ? (
    <div>
      {items.map((l) => (
        <button key={l.id} className="lesson-row" onClick={() => open(l.id)}>
          <span className="date-tile">
            <b>{l.date.slice(8)}</b>
            <small>
              {new Intl.DateTimeFormat("id-ID", {
                month: "short",
                timeZone: "UTC",
              }).format(new Date(l.date))}
            </small>
          </span>
          <span className="row-main">
            <strong>{l.groupName || l.program}</strong>
            <small>
              {l.time} WIB · {l.coach} · {l.location}
            </small>
          </span>
          <span className="badge">
            {
              l.bookings.filter(
                (b) => !["moved", "cancelled"].includes(b.status),
              ).length
            }
            /{l.capacity} peserta
          </span>
        </button>
      ))}
    </div>
  ) : (
    <Empty icon={CalendarDays} text="Belum ada pertemuan untuk periode ini." />
  );
}
function pageFromUrl(): Page {
  const key = location.hash.slice(1);
  const sessionTab = sessionTabs.find((tab) => tab.route === key);
  if (sessionTab) return sessionTab.route;
  return Object.hasOwn(pages, key) ? (key as Page) : "dashboard";
}
function App() {
  const [auth, setAuth] = useState<"loading" | "in" | "out">("loading"),
    [desk, setDesk] = useState<Desk | null>(null),
    [page, setPage] = useState<Page>(pageFromUrl),
    [modal, setModal] = useState<Modal | null>(null);
  const [notice, setNotice] = useState(""),
    [error, setError] = useState(""),
    [query, setQuery] = useState(""),
    [dateFilter, setFilter] = useState(""),
    [mobile, setMobile] = useState(false);
  const [removal, setRemoval] = useState<Removal | null>(null);
  const menuToggle = useRef<HTMLButtonElement>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [catalogView, setCatalogView] = useState("Layanan");
  const [accountViewVersion, resetAccountView] = useState(0);
  const [loginMessage, setLoginMessage] = useState("");
  const generation = useRef(0);
  const accessChannel = useRef<BroadcastChannel | null>(null);
  const [compact] = useState(
    () => localStorage.getItem("fsc:compact") === "yes",
  );
  const [program, setProgram] = useState("");
  const [coachFilter, setCoachFilter] = useState(""),
    [groupFilter, setGroupFilter] = useState("");
  const load = async (onLoaded?: (d: Desk) => void) => {
    const revision = generation.current;
    const d = await api<Desk>("desk");
    if (revision !== generation.current) return;
    setDesk(d);
    setAuth("in");
    setError("");
    onLoaded?.(d);
  };
  const clearAccess = (message: string) => {
    generation.current++;
    setSession(null);
    setRemoval(null);
    setDesk(null);
    setAuth("out");
    setModal(null);
    setMobile(false);
    setNotice("");
    setError("");
    setQuery("");
    setLoginMessage(message);
  };
  const signOut = (message: string) => {
    clearAccess(message);
    accessChannel.current?.postMessage("logout");
  };
  const enter = async () => {
    const revision = generation.current;
    const { admin } = await api<{
      admin: Session | null;
    }>("auth/session");
    if (generation.current !== revision) return;
    if (!admin) {
      clearAccess("");
      return;
    }
    setSession(admin);
    setLoginMessage("");
    setPage(pageFromUrl());
    if (admin.role === "admin") {
      const view = window.history.state?.fscReport;
      await load((data) => {
        if (view?.accountId === admin.id && view.page === pageFromUrl() && data.lessons.some((l) => l.id === view.lessonId))
          setModal({ type: "report", id: view.lessonId, bookingId: view.bookingId });
      });
    } else {
      setDesk(null);
      setAuth("in");
      setError("");
    }
  };
  useEffect(() => {
    const expired = () =>
      clearAccess("Sesi Anda telah berakhir. Silakan masuk kembali.");
    const channel = new BroadcastChannel("fsc-access");
    accessChannel.current = channel;
    channel.onmessage = (e) => {
      if (e.data === "logout")
        clearAccess("Sesi Anda telah ditutup. Silakan masuk kembali.");
    };
    window.addEventListener("fsc:signed-out", expired);
    void enter().catch((e) => setError(e.message));
    return () => {
      accessChannel.current = null;
      channel.close();
      window.removeEventListener("fsc:signed-out", expired);
    };
  }, []);
  useEffect(() => {
    if (!session) return;
    const expired = () =>
      clearAccess("Sesi Anda telah berakhir. Silakan masuk kembali.");
    const expires = new Date(session.expiresAt).getTime();
    const timer = setTimeout(expired, Math.max(0, expires - Date.now()));
    let active = true;
    const check = async () => {
      if (document.visibilityState !== "visible") return;
      if (expires <= Date.now()) {
        expired();
        return;
      }
      try {
        const result = await api<{
          admin: Session | null;
        }>("auth/session");
        if (!active) return;
        if (!result.admin) expired();
        else if (result.admin.id !== session.id) {
          clearAccess("");
          await enter();
        } else if (
          result.admin.name !== session.name ||
          result.admin.expiresAt !== session.expiresAt
        )
          setSession(result.admin);
      } catch {
        /* Temporary network failures leave this tab usable until its session expires. */
      }
    };
    document.addEventListener("visibilitychange", check);
    return () => {
      active = false;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, [session]);
  useEffect(() => {
    if (auth === "loading") return;
    const state = { ...window.history.state };
    if (modal?.type === "report" && session?.role === "admin") {
      state.fscReport = { accountId: session.id, lessonId: modal.id, bookingId: modal.bookingId, page };
    } else if (state.fscReport) {
      delete state.fscReport;
    } else return;
    window.history.replaceState(state, "");
  }, [auth, session?.id, modal, page]);
  useEffect(() => {
    if (notice) {
      const timer = setTimeout(() => setNotice(""), 4000);
      return () => clearTimeout(timer);
    }
  }, [notice]);
  useEffect(() => {
    const change = () => {
      setPage(pageFromUrl());
      setModal(null);
      setRemoval(null);
      setMobile(false);
      setQuery("");
      setProgram("");
      setFilter("");
      window.scrollTo(0, 0);
    };
    window.addEventListener("hashchange", change);
    return () => window.removeEventListener("hashchange", change);
  }, []);
  const nav = (p: Page) => {
    location.hash = p;
    setPage(p);
    setProgram("");
    setCoachFilter("");
    setGroupFilter("");
    window.scrollTo({ top: 0 });
    setMobile(false);
    setQuery("");
    setFilter("");
  };
  const done = async (msg: string, modal: Modal | null) => {
    await load();
    setNotice(msg);
    setModal(modal);
  };
  if (auth === "out")
    return (
      <Login
        onLogin={async () => {
          location.hash = "dashboard";
          await enter();
        }}
        message={loginMessage}
      />
    );
  if (auth === "in" && session && session.role !== "admin")
    return (
      <RolePortal
        key={session.id}
        session={session}
        signOut={signOut}
        onProfile={(name) => setSession({ ...session, name })}
      />
    );
  if (!desk)
    return (
      <main className="loading">
        <Brand />
        <p>{error || "Memuat ruang admin…"}</p>
        {error && shortButton("Coba lagi", () => location.reload(), "primary")}
      </main>
    );
  const today = dayInJakarta();
  const coachCount = desk.coaches.length;
  const needsCatalog =
    ["newLesson", "anyPass", "issue"].includes(modal?.type ?? "") &&
    !desk.plans.some((p) => p.enabled);
  const expiring = desk.passes.filter(
    (p) =>
      passStatus(p, today, desk.settings.reminderDays) === "Segera berakhir",
  );
  const students = desk.students.filter((s) =>
    [
      s.name,
      s.guardian ?? "",
      s.contact?.phone ?? "",
      s.contact ? "0" + s.contact.phone.replace(/^62/, "") : "",
    ]
      .join(" ")
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  );
  const filteredStudents = students.filter(
    (s) =>
      (!program ||
        s.importInfo?.program === program ||
        desk.swimGroups.some(g => g.program === program && g.members.some(m => m.studentId === s.id)) ||
        desk.passes.some(
          (p) => p.studentId === s.id && p.program === program,
        )) &&
      (!groupFilter ||
        desk.swimGroups.some(g => g.name === groupFilter && (!program || g.program === program) && g.members.some(m => m.studentId === s.id)) ||
        (s.importInfo?.groupName === groupFilter &&
          (!program || s.importInfo.program === program) &&
          !desk.swimGroups.some(g => g.members.some(m => m.studentId === s.id)))),
  );
  const schedule = desk.lessons.filter(
    (l) =>
      (!dateFilter || l.date === dateFilter) &&
      (!coachFilter || l.coach === coachFilter) &&
      [l.program, l.groupName, l.location, l.coach]
        .join(" ")
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  const importLabels = desk.students.flatMap((s) => s.importInfo ? [s.importInfo] : []);
  const classPrograms = [
    ...new Set([
      ...[...desk.plans, ...desk.passes, ...desk.lessons, ...desk.swimGroups].map((p) => p.program),
      ...importLabels.flatMap((info) => info.program ? [info.program] : []),
    ]),
  ].sort();
  const studentGroups = [...importLabels, ...desk.swimGroups.map(g => ({program: g.program, groupName: g.name}))];
  const groupNames = [
    ...new Set(
      studentGroups
        .filter((l) => !program || l.program === program)
        .flatMap((l) => l.groupName ? [l.groupName] : []),
    ),
  ].sort();
  const openStudent = (id: number) => setModal({ type: "detail", id });
  const openLesson = (id: number) => setModal({ type: "attendance", id });
  const returnProfile: Modal | null =
    modal && "returnStudentId" in modal && modal.returnStudentId
      ? {
          type: "detail",
          id: modal.returnStudentId,
          returnLessonId: modal.returnLessonId,
        }
      : null;
  const schedulingPass =
    modal?.type === "schedulePass"
      ? desk.passes.find((p) => p.id === modal.id)
      : null;
  const lesson =
    modal?.type === "attendance" || modal?.type === "report"
      ? desk.lessons.find((l) => l.id === modal.id)
      : null;
  const sessionTab = sessionTabs.find((tab) => tab.route === page);
  const roster = page === "members" ? "passes" : page === "students" || page === "coaches" ? page : null;
  const menuPage = Object.hasOwn(pages, page)
    ? (page as keyof typeof pages)
    : "lessons";
  const sessionTitle = lesson?.groupName || lesson?.program || "Sesi latihan";
  const plan =
    modal?.type === "editPlan"
      ? desk.plans.find((p) => p.id === modal.id)
      : null;
  const titles = {
    alerts: "Notifikasi keanggotaan",
    register: "Pendaftaran murid",
    newLesson: "Pertemuan baru",
    detail: "Profil murid",
    issue: "Aktifkan paket murid",
    schedulePass: "Jadwalkan sesi",
    attendance: sessionTitle,
    editPlan: "Edit paket",
    newPlan: "Tambah layanan & paket",
    newCoach: "Tambah pelatih",
    editCoach: "Edit profil pelatih",
    report: sessionTitle,
    editLesson: "Edit jadwal pertemuan",
    serviceBooking: "Booking layanan",
    invoice: "Detail invoice",
    newInvoice: "Buat invoice",
    selectAttendance: "Input Kehadiran",
    newPayment: "Tambah transaksi",
    anyPass: "Aktifkan paket murid",
  };
  return (
    <div
      className={"shell admin-shell" + (compact ? " compact" : "")}
      style={{ "--club-color": desk.settings.color } as React.CSSProperties}
    >
      <NavigationSidebar open={mobile} setOpen={setMobile} toggle={menuToggle}>
        <Brand />
        <nav>
          {groups.map((g) => (
            <div className="nav-group" key={g.label}>
              <h2>{g.label}</h2>
              {g.pages.map((p) => {
                const Icon = pages[p].icon;
                const count =
                  p === "students"
                    ? desk.students.length
                    : p === "coaches"
                      ? coachCount
                      : undefined;
                return (
                  <button
                    key={p}
                    aria-current={menuPage === p ? "page" : undefined}
                    onClick={() => nav(p)}
                  >
                    <Icon size={16} />
                    {pages[p].name}
                    {count !== undefined && <span>{count}</span>}
                  </button>
                );
              })}
            </div>
          ))}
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
            {desk.settings.name} <i>›</i> <b>{pages[menuPage].name}</b>
          </span>
          <div className="top-actions">
            <ReminderCenter
              revision={desk}
              membership={{ count: expiring.length, open: () => setModal({ type: "alerts" }) }}
              go={async r => {
                await load();
                setModal({ type: r.kind === "schedule" ? "attendance" : "report", id: r.lessonId, bookingId: r.bookingId });
              }}
            />
            <ThemeSwitch />
            {session && (
              <ProfileMenu
                session={session}
                settings={() => {
                  resetAccountView((n) => n + 1);
                  nav("settings");
                }}
                signOut={signOut}
              />
            )}
          </div>
        </div>
        <div className="content">
          <header className="heading">
            <div>
              <h1>{pages[menuPage].name}</h1>
              {page === "dashboard" && (
                <p>
                  {new Intl.DateTimeFormat("id-ID", {
                    dateStyle: "full",
                    timeZone: "Asia/Jakarta",
                  }).format(new Date())}
                </p>
              )}
            </div>
            <div className="head-actions">
              {roster && (
                <RemovedButton desk={desk} kind={roster} open={() => setRemoval({kind: roster})} />
              )}
              {page === "attendance" && (
                <button
                  className="primary"
                  onClick={() => setModal({ type: "selectAttendance" })}
                >
                  Input Kehadiran
                </button>
              )}
              {page === "plans" && (
                <button
                  className="primary"
                  onClick={() => setModal({ type: "newPlan" })}
                >
                  <Plus size={16} />
                  Tambah paket
                </button>
              )}
              {page === "members" && (
                <button
                  className="primary"
                  data-tone="success"
                  onClick={() => setModal({ type: "anyPass" })}
                >
                  <Plus size={16} />
                  Aktifkan paket murid
                </button>
              )}
              {page === "coaches" && (
                <button
                  className="primary"
                  onClick={() => setModal({ type: "newCoach" })}
                >
                  <Plus size={16} />
                  Tambah pelatih
                </button>
              )}

              {page === "students" && <StudentImport reload={load} />}
              {(page === "students" ||
                page === "lessons" ||
                page === "lessons/list") && (
                <button
                  className="primary"
                  onClick={() =>
                    setModal({
                      type: page === "students" ? "register" : "newLesson",
                    })
                  }
                >
                  <Plus size={15} />
                  {page === "students" ? "Daftarkan murid" : "Buat pertemuan"}
                </button>
              )}
            </div>
          </header>
          {page === "dashboard" && (
            <Dashboard
              desk={desk}
              openLesson={openLesson}
              nav={nav}
              openStudent={openStudent}
              createLesson={() => setModal({ type: "newLesson" })}
            />
          )}
          {page === "students" && (
            <Panel title="Daftar murid">
              <TableFilters
                hint="Cari nama, wali, atau WhatsApp"
                search={query}
                changeSearch={setQuery}
                fields={[
                  {
                    label: "Kelas",
                    all: "Semua kelas",
                    value: program,
                    options: options(classPrograms),
                    change: (v) => {
                      setProgram(v);
                      if (
                        v &&
                        !studentGroups.some(
                          (l) => l.program === v && l.groupName === groupFilter,
                        )
                      )
                        setGroupFilter("");
                    },
                  },
                  {
                    label: "Kelompok",
                    all: "Semua kelompok",
                    value: groupFilter,
                    options: options(groupNames),
                    change: setGroupFilter,
                  },
                ]}
                count={filteredStudents.length}
                unit="murid"
                onExport={() =>
                  exportCsv(
                    "murid",
                    ["Nomor", "Murid", "Kategori", "Wali", "WhatsApp"],
                    filteredStudents.map((s) => [
                      s.id,
                      s.name,
                      s.kind === "child" ? "Anak" : s.kind === "adult" ? "Dewasa / Lansia" : "",
                      s.guardian ?? "",
                      s.contact?.phone ?? "",
                    ]),
                  )
                }
              />
              <StudentsTable
                filters={[query, program, groupFilter]}
                desk={desk}
                items={filteredStudents}
                open={openStudent}
                remove={(id) => setRemoval({kind: "students", id})}
              />
            </Panel>
          )}
          {sessionTab && (
            <div
              className="filter-views"
              role="group"
              aria-label="Tampilan sesi"
            >
              {sessionTabs.map((tab) => (
                <button
                  key={tab.route}
                  type="button"
                  aria-pressed={tab.route === page}
                  onClick={() => nav(tab.route)}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          )}
          {page === "lessons" && (
            <LessonCalendar lessons={desk.lessons} open={openLesson} />
          )}
          {page === "lessons/groups" && <SwimGroups desk={desk} reload={load} />}
          {page === "lessons/list" && (
            <Panel
              title="Jadwal latihan"
              sub="Pilih pertemuan untuk mengatur peserta, mencatat absensi, atau mengubah jadwal."
            >
              <TableFilters
                hint="Cari kelas, pelatih, atau lokasi"
                search={query}
                changeSearch={setQuery}
                fields={[
                  {
                    label: "Tanggal latihan",
                    type: "date",
                    value: dateFilter,
                    change: setFilter,
                  },
                  {
                    label: "Pelatih",
                    all: "Semua pelatih",
                    value: coachFilter,
                    options: options(
                      [...new Set(desk.lessons.map((l) => l.coach))].sort(),
                    ),
                    change: setCoachFilter,
                  },
                ]}
                count={schedule.length}
                unit="pertemuan"
              />
              <PaginatedList
                rows={schedule}
                filters={[query, dateFilter, coachFilter]}
              >
                {(visible) => <Lessons items={visible} open={openLesson} />}
              </PaginatedList>
            </Panel>
          )}
          {page === "attendance" && (
            <AttendancePage desk={desk} open={openLesson} />
          )}
          {page === "plans" && (
            <>
              <FilterViews
                label="Tampilan katalog"
                views={["Layanan", "Booking terbaru"]}
                value={catalogView}
                change={setCatalogView}
              />
              {catalogView === "Layanan" ? (
                <Catalog
                  desk={desk}
                  edit={(id) => setModal({ type: "editPlan", id })}
                  issue={(id) => setModal({ type: "serviceBooking", id })}
                />
              ) : (
                <RecentBookings
                  desk={desk}
                  open={(id) => setModal({ type: "invoice", id })}
                />
              )}
            </>
          )}
          {page === "members" && (
            <Membership
              remove={(id) => setRemoval({kind: "passes", id})}
              refresh={async (msg) => {
                await load();
                setNotice(msg);
              }}
              desk={desk}
              open={openStudent}
              renew={(id, passId) => setModal({ type: "issue", id, passId })}
            />
          )}
          {page === "coaches" && (
            <Coaches
              desk={desk}
              remove={(id) => setRemoval({kind: "coaches", id})}
              edit={(id) =>
                setModal(id ? { type: "editCoach", id } : { type: "newCoach" })
              }
            />
          )}
          {page === "reports" && (
            <Reports
              desk={desk}
              edit={(id, bookingId) =>
                setModal({ type: "report", id, bookingId })
              }
              openStudent={openStudent}
            />
          )}
          {page === "finance" && (
            <Finance
              desk={desk}
              reload={load}
              receive={() => setModal({ type: "newPayment" })}
              open={(id) => setModal({ type: "invoice", id })}
              create={() => setModal({ type: "newInvoice" })}
            />
          )}
          {page === "settings" && session && (
            <UserSettings
              key={session.id + "-" + accountViewVersion}
              desk={desk}
              session={session}
              signOut={signOut}
              onProfile={(name) => setSession((s) => s && { ...s, name })}
              notify={setNotice}
            />
          )}
        </div>
      </main>
      {removal && (
        <RemovalDialog
          desk={desk}
          target={removal}
          close={() => setRemoval(null)}
          saved={async (message) => {
            await load();
            setRemoval(null);
            setNotice(message);
          }}
        />
      )}
      {notice && !lesson && (
        <div className="toast" role="status">
          <ListChecks size={18} />
          {notice}
        </div>
      )}
      {modal && (
        <Dialog
          title={titles[modal.type]}
          confirmDiscard={modal.type === "register" || modal.type === "detail" ? "Buang isian yang belum disimpan?" : undefined}
          close={() => {
            if (modal.type === "editLesson") openLesson(modal.id);
            else if (modal.type === "detail" && modal.returnLessonId)
              openLesson(modal.returnLessonId);
            else setModal(returnProfile);
          }}
          key={
            lesson
              ? "session-" + lesson.id
              : modal.type + ("id" in modal ? modal.id : "")
          }
        >
          {modal.type === "alerts" && (
            <>
              <p>
                {expiring.length} paket mendekati akhir masa aktif atau tersisa
                satu sesi.
              </p>
              {expiring.map((p) => (
                <div className="pass" key={p.id}>
                  <div>
                    <b>
                      {desk.students.find((s) => s.id === p.studentId)?.name}
                    </b>
                    <small>
                      {p.name} · {p.remaining} sesi
                      {p.end ? " · " + displayDate(p.end) : ""}
                    </small>
                  </div>
                  {shortButton(
                    "Perpanjang",
                    () =>
                      setModal({
                        type: "issue",
                        id: p.studentId,
                        passId: p.id,
                      }),
                    "accent",
                  )}
                </div>
              ))}
              {shortButton("Buka keanggotaan", () => {
                setModal(null);
                nav("members");
              })}
            </>
          )}
          {modal.type === "register" && (
            <Register
              saved={(m, id) =>
                done(
                  m,
                  modal.planId
                    ? { type: "issue", id: id!, planId: modal.planId }
                    : { type: "detail", id: id! },
                )
              }
            />
          )}
          {modal.type === "detail" && (
            <Profile
              id={modal.id}
              desk={desk}
              schedule={(id) =>
                setModal({
                  type: "schedulePass",
                  id,
                  returnStudentId: modal.id,
                  returnLessonId: modal.returnLessonId,
                })
              }
              createInvoice={(passId) =>
                setModal({
                  type: "newInvoice",
                  passId,
                  returnStudentId: modal.id,
                  returnLessonId: modal.returnLessonId,
                })
              }
              invoice={(id, pay) =>
                setModal({
                  type: "invoice",
                  id,
                  pay,
                  returnStudentId: modal.id,
                  returnLessonId: modal.returnLessonId,
                })
              }
              updated={async () => {
                await load();
                setNotice("Profil diperbarui.");
              }}
              issue={() =>
                setModal({
                  type: "issue",
                  id: modal.id,
                  returnStudentId: modal.id,
                  returnLessonId: modal.returnLessonId,
                })
              }
            />
          )}
          {schedulingPass && (
            <ScheduleStudent
              desk={desk}
              pass={schedulingPass}
              booked={(id) =>
                done("Murid ditambahkan ke sesi.", { type: "attendance", id })
              }
            />
          )}
          {needsCatalog && (
            <div>
              <p>
                Tambahkan paket atau aktifkan kembali paket yang diarsipkan
                untuk melanjutkan.
              </p>
              {shortButton("Buka katalog paket", () => {
                setModal(null);
                nav("plans");
              })}
            </div>
          )}
          {modal.type === "issue" && !needsCatalog && (
            <Issue
              desk={desk}
              studentId={modal.id}
              initialPlanId={modal.planId}
              previous={desk.passes.find((p) => p.id === modal.passId)}
              saved={(m) =>
                done(m, {
                  type: "detail",
                  id: modal.id,
                  returnLessonId: modal.returnLessonId,
                })
              }
            />
          )}
          {modal.type === "newLesson" && !needsCatalog && (
            <NewLesson
              desk={desk}
              saved={(m, id) => done(m, { type: "attendance", id: id! })}
            />
          )}
          {modal.type === "newPlan" && (
            <EditPlan saved={(m) => done(m, null)} />
          )}
          {(modal.type === "newCoach" || modal.type === "editCoach") && (
            <CoachForm
              coach={
                modal.type === "editCoach"
                  ? desk.coaches.find((c) => c.id === modal.id)
                  : undefined
              }
              saved={() => done("Profil pelatih tersimpan.", null)}
            />
          )}
          {modal.type === "anyPass" &&
            !needsCatalog &&
            (desk.students.length ? (
              <Issue
                initialPlanId={modal.planId}
                desk={desk}
                saved={(m, id) => done(m, { type: "detail", id: id! })}
              />
            ) : (
              <>
                {shortButton(
                  "Daftarkan murid terlebih dahulu",
                  () => setModal({ type: "register" }),
                  "primary",
                )}
              </>
            ))}
          {modal.type === "selectAttendance" && (
            <SelectAttendance lessons={desk.lessons} open={openLesson} />
          )}
          {modal.type === "newPayment" && (
            <SelectPayment
              desk={desk}
              open={(id) => setModal({ type: "invoice", id, pay: true })}
              create={() => setModal({ type: "newInvoice" })}
            />
          )}
          {(modal.type === "newInvoice" || modal.type === "invoice") &&
            returnProfile && (
              <div className="toolbar no-print">
                {shortButton("Kembali ke profil murid", () =>
                  setModal(returnProfile),
                )}
              </div>
            )}
          {modal.type === "newInvoice" && (
            <NewInvoice
              desk={desk}
              initialPassId={modal.passId}
              open={(id) =>
                done("Invoice tersimpan.", {
                  type: "invoice",
                  id,
                  returnStudentId: modal.returnStudentId,
                  returnLessonId: modal.returnLessonId,
                })
              }
              issue={() =>
                setModal(
                  modal.returnStudentId
                    ? {
                        type: "issue",
                        id: modal.returnStudentId,
                        returnStudentId: modal.returnStudentId,
                        returnLessonId: modal.returnLessonId,
                      }
                    : { type: "anyPass" },
                )
              }
            />
          )}
          {modal.type === "invoice" && (
            <InvoiceDetail
              desk={desk}
              schedule={(id) =>
                setModal({
                  type: "schedulePass",
                  id,
                  returnStudentId: modal.returnStudentId,
                  returnLessonId: modal.returnLessonId,
                })
              }
              pay={modal.pay}
              invoice={desk.invoices.find((i) => i.id === modal.id)!}
              refresh={load}
            />
          )}
          {modal.type === "editLesson" && (
            <NewLesson
              desk={desk}
              lesson={desk.lessons.find((l) => l.id === modal.id)!}
              saved={(m, id) => done(m, { type: "attendance", id: id! })}
            />
          )}
          {lesson && (
            <>
              <FilterViews
                label="Detail sesi"
                views={["Peserta & absensi", "Laporan latihan"]}
                value={
                  modal.type === "attendance"
                    ? "Peserta & absensi"
                    : "Laporan latihan"
                }
                change={(view) =>
                  setModal({
                    type:
                      view === "Peserta & absensi" ? "attendance" : "report",
                    id: lesson.id,
                    bookingId: "bookingId" in modal ? modal.bookingId : undefined,
                  })
                }
              />
              {notice && (
                <p className="inset" role="status">
                  {notice}
                </p>
              )}
              <div hidden={modal.type !== "attendance"}>
                {!lesson.reportVersion &&
                  lesson.coachAttendance === "scheduled" &&
                  lesson.bookings.every((b) => b.status === "scheduled" && !b._count.changes) && (
                    <div className="toolbar">
                      {shortButton(
                        "Edit jadwal",
                        () => setModal({ type: "editLesson", id: lesson.id }),
                        "accent",
                      )}
                    </div>
                  )}
                <Attendance
                  key={lesson.id}
                  desk={desk}
                  lesson={lesson}
                  refresh={(m, id) =>
                    done(m, { type: "attendance", id: id ?? lesson.id, bookingId: (!id || id === lesson.id) && "bookingId" in modal ? modal.bookingId : undefined })
                  }
                  openStudent={(id) =>
                    setModal({ type: "detail", id, returnLessonId: lesson.id })
                  }
                />
              </div>
              <div hidden={modal.type !== "report"}>
                <ReportForm
                  active={modal.type === "report"}
                  lesson={lesson}
                  bookingId={"bookingId" in modal ? modal.bookingId : undefined}
                  selectBooking={(bookingId) => setModal({ type: "report", id: lesson.id, bookingId })}
                  saved={async () => { await load(); setNotice(""); }}
                />
              </div>
            </>
          )}
          {modal.type === "serviceBooking" && (
            <ServiceBooking
              plan={desk.plans.find((p) => p.id === modal.id)!}
              desk={desk}
              saved={(id) =>
                done("Booking dan invoice tersimpan.", { type: "invoice", id })
              }
            />
          )}
          {plan && <EditPlan plan={plan} saved={(m) => done(m, null)} />}
        </Dialog>
      )}
    </div>
  );
}
createRoot(document.getElementById("root")!).render(
  <ThemeProvider
    attribute="class"
    defaultTheme="system"
    storageKey="fsc:theme"
    enableSystem
  >
    <App />
  </ThemeProvider>,
);
