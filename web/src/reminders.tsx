import { useEffect, useRef, useState } from "react";
import { Bell } from "lucide-react";
import { api, displayDate } from "./model";
import { Dialog } from "./dialog";
import { Table, StatusBadge } from "./club-view";
import { FilterViews } from "./table-filters";
import { PaginatedList } from "./pagination";

type Reminder = {
  id: number;
  lessonId: number;
  bookingId: number;
  studentId: number;
  kind: "schedule" | "published" | "incomplete";
  recipient: string;
  message: string;
  groupName: string;
  date: string;
  time: string;
  sentAt: string;
  readAt: string | null;
};
const sent = new Intl.DateTimeFormat("id-ID", {
  timeZone: "Asia/Jakarta",
  dateStyle: "medium",
  timeStyle: "short",
});
const status = (r: Reminder) =>
  r.kind === "incomplete"
    ? "Menunggu laporan"
    : r.readAt
      ? "Dibaca"
      : "Terkirim";

export function ReminderCenter({
  go,
  membership,
  revision,
}: {
  go: (r: Reminder) => Promise<void>;
  membership?: { count: number; open: () => void };
  revision: unknown;
}) {
  const [open, show] = useState(false);
  const [items, setItems] = useState<Reminder[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState("Semua");
  const generation = useRef(0);
  const admin = !!membership;
  useEffect(() => {
    const load = async () => {
      const turn = ++generation.current;
      try {
        const data = await api<Reminder[]>("reminders");
        if (turn !== generation.current) return;
        setItems(data);
        setError("");
      } catch (e) {
        if (turn === generation.current) setError((e as Error).message);
      } finally {
        if (turn === generation.current) setLoading(false);
      }
    };
    void load();
    const timer = window.setInterval(load, 60000);
    window.addEventListener("focus", load);
    return () => {
      generation.current++;
      window.clearInterval(timer);
      window.removeEventListener("focus", load);
    };
  }, [open, revision]);
  async function follow(item: Reminder) {
    try {
      if (!admin && !item.readAt)
        await api("reminders/" + item.id + "/read", "PUT");
      await go(item);
      show(false);
    } catch (e) {
      setError((e as Error).message);
    }
  }
  const count = admin
    ? items.filter((r) => r.kind === "incomplete").length + membership.count
    : items.filter((r) => !r.readAt).length;
  const filtered = items.filter(
    (item) =>
      filter === "Semua" ||
      (filter === "Pelatih") === (item.kind === "incomplete"),
  );
  return (
    <>
      <button
        type="button"
        className="notice-button"
        aria-label="Pusat pengingat"
        title="Pusat pengingat"
        onClick={() => show(true)}
      >
        <Bell size={17} />
        {count > 0 && <span>{count > 99 ? "99+" : count}</span>}
      </button>
      {open && (
        <Dialog title="Pusat pengingat" close={() => show(false)}>
          <section className="reminder-center">
            {membership && (
              <>
                {membership.count > 0 && (
                  <button
                    className="link"
                    onClick={() => {
                      show(false);
                      membership.open();
                    }}
                  >
                    {membership.count} paket perlu diperpanjang
                  </button>
                )}
                <FilterViews
                  label="Penerima"
                  views={["Semua", "Pelatih", "Siswa"]}
                  value={filter}
                  change={setFilter}
                />
              </>
            )}
            {error && <p role="alert">{error}</p>}
            {loading ? (
              <p>Memuat pengingat…</p>
            ) : admin ? (
              <Table
                rows={filtered}
                filters={[filter]}
                heads={[
                  "Penerima",
                  "Pengingat / sesi",
                  "Dikirim (WIB)",
                  "Status",
                ]}
                empty="Belum ada pengingat."
              >
                {(r) => (
                  <tr key={r.id}>
                    <td>
                      {r.recipient}
                      <small>
                        {r.kind === "incomplete" ? "Pelatih" : "Siswa"}
                      </small>
                    </td>
                    <td>
                      <button className="link" onClick={() => void follow(r)}>
                        {r.message}
                      </button>
                      <small>
                        {r.groupName} · {displayDate(r.date)} · {r.time}
                      </small>
                    </td>
                    <td>{sent.format(new Date(r.sentAt))}</td>
                    <td>
                      <StatusBadge label={status(r)} />
                    </td>
                  </tr>
                )}
              </Table>
            ) : (
              <PaginatedList rows={items} filters={[]}>
                {(rows) =>
                  rows.length ? (
                    rows.map((r) => (
                      <button
                        key={r.id}
                        className="reminder-entry"
                        onClick={() => void follow(r)}
                      >
                        <strong>{r.message}</strong>
                        <span>
                          {r.groupName} · {displayDate(r.date)} · {r.time} WIB
                        </span>
                        <small>
                          {r.readAt ? "Dibaca" : "Baru"} ·{" "}
                          {sent.format(new Date(r.sentAt))} WIB
                        </small>
                      </button>
                    ))
                  ) : (
                    <p>Belum ada pengingat.</p>
                  )
                }
              </PaginatedList>
            )}
          </section>
        </Dialog>
      )}
    </>
  );
}
