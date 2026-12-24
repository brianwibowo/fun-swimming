import { useState } from "react";
import { dayInJakarta } from "../../shared/workflow";
import { api, displayDate, rupiah, type Desk, type Payroll } from "./model";
import { Field, Form } from "./forms";
import { Panel, Table, StatusBadge, shortButton } from "./club-view";
import { Dialog } from "./dialog";
import { TableFilters, options } from "./table-filters";

const period = (p: Payroll) =>
  displayDate(p.start) + " – " + displayDate(p.end);

function NewPayroll({
  desk,
  saved,
}: {
  desk: Desk;
  saved: () => Promise<void>;
}) {
  const today = dayInJakarta();
  const [start, setStart] = useState(today.slice(0, 7) + "-01");
  const [end, setEnd] = useState(today);
  const [coachId, setCoach] = useState(0);
  const [requestKey] = useState(() => crypto.randomUUID());
  const sessions = desk.lessons.filter(
    (l) =>
      l.coachId === coachId &&
      l.coachAttendance === "present" &&
      l.date >= start &&
      l.date <= end,
  );
  return (
    <Form
      label="Simpan rekap"
      submit={async (v) => {
        await api("payrolls", "POST", {
          coachId,
          start,
          end,
          amount: Number(v.amount),
          requestKey,
        });
        await saved();
      }}
    >
      <Field label="Pelatih terdaftar">
        <select
          required
          value={coachId || ""}
          onChange={(e) => setCoach(Number(e.target.value))}
        >
          <option value="">Pilih pelatih</option>
          {desk.coaches.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
              {!c.active && " (nonaktif)"}
            </option>
          ))}
        </select>
      </Field>
      <div className="pair">
        <Field label="Awal periode">
          <input
            type="date"
            required
            value={start}
            onChange={(e) => setStart(e.target.value)}
          />
        </Field>
        <Field label="Akhir periode">
          <input
            type="date"
            required
            min={start}
            value={end}
            onChange={(e) => setEnd(e.target.value)}
          />
        </Field>
      </div>
      {!!coachId && (
        <p className="inset">
          Kehadiran pelatih tercatat untuk {sessions.length} sesi ·{" "}
          {sessions.reduce((sum, l) => sum + l.duration, 0)} menit.
        </p>
      )}
      <Field label="Nominal honor (Rp)">
        <input type="number" name="amount" min={1} max={2000000000} required />
      </Field>
      <small>Pengeluaran tercatat saat honor ditandai dibayar.</small>
    </Form>
  );
}

export function PayrollSummary({
  desk,
  reload,
}: {
  desk: Desk;
  reload: () => Promise<void>;
}) {
  const [query, search] = useState("");
  const [status, setStatus] = useState("");
  const [dialog, open] = useState<Payroll | "new" | null>(null);
  const saved = async () => {
    await reload();
    open(null);
  };
  const rows = desk.payrolls.filter(
    (p) =>
      p.coachName.toLowerCase().includes(query.trim().toLowerCase()) &&
      (!status || (p.expense ? "Dibayar" : "Belum dibayar") === status),
  );
  return (
    <Panel
      title="Rekap penggajian"
      action={shortButton("Tambah honor", () => open("new"), "primary")}
    >
      <TableFilters
        hint="Cari pelatih"
        search={query}
        changeSearch={search}
        fields={[
          {
            label: "Status honor",
            value: status,
            all: "Semua status",
            options: options(["Belum dibayar", "Dibayar"]),
            change: setStatus,
          },
        ]}
        count={rows.length}
        unit="rekap"
      />
      <Table
        rows={rows}
        filters={[query, status]}
        heads={["Pelatih", "Periode", "Honor", "Status", "Pembayaran"]}
        empty="Belum ada rekap honor yang sesuai."
      >
        {(p) => (
          <tr key={p.id}>
            <td>{p.coachName}</td>
            <td>{period(p)}</td>
            <td>{rupiah(p.amount)}</td>
            <td>
              <StatusBadge label={p.expense ? "Dibayar" : "Belum dibayar"} />
            </td>
            <td>
              {p.expense
                ? displayDate(p.expense.date)
                : shortButton("Tandai dibayar", () => open(p), "success")}
            </td>
          </tr>
        )}
      </Table>
      {dialog && (
        <Dialog
          title={
            dialog === "new" ? "Tambah honor" : "Konfirmasi pembayaran honor"
          }
          close={() => open(null)}
        >
          {dialog === "new" ? (
            <NewPayroll desk={desk} saved={saved} />
          ) : (
            <Form
              label="Catat pembayaran honor"
              tone="success"
              submit={async (v) => {
                await api("payrolls/" + dialog.id + "/pay", "PUT", {
                  date: v.date,
                });
                await saved();
              }}
            >
              <p>
                {dialog.coachName} · {period(dialog)}
              </p>
              <h3>{rupiah(dialog.amount)}</h3>
              <Field label="Tanggal pembayaran">
                <input
                  type="date"
                  name="date"
                  required
                  defaultValue={dayInJakarta()}
                  max={dayInJakarta()}
                />
              </Field>
            </Form>
          )}
        </Dialog>
      )}
    </Panel>
  );
}

export function Expenses({ desk }: { desk: Desk }) {
  const [query, search] = useState("");
  const rows = desk.payrolls
    .flatMap((p) =>
      p.expense &&
      p.coachName.toLowerCase().includes(query.toLowerCase().trim())
        ? [{ payroll: p, expense: p.expense }]
        : [],
    )
    .sort(
      (a, b) =>
        b.expense.date.localeCompare(a.expense.date) ||
        b.expense.id - a.expense.id,
    );
  return (
    <Panel title="Pengeluaran" sub="Pembayaran honor dari rekap penggajian.">
      <TableFilters
        hint="Cari pelatih"
        count={rows.length}
        unit="pengeluaran"
        search={query}
        changeSearch={search}
      />
      <Table
        rows={rows}
        filters={[query]}
        heads={["Tanggal", "Kategori", "Keterangan", "Nominal", "Status"]}
        empty="Belum ada pengeluaran yang sesuai."
      >
        {({ expense, payroll }) => (
          <tr key={expense.id}>
            <td>{displayDate(expense.date)}</td>
            <td>Honor pelatih</td>
            <td>
              {payroll.coachName}
              <small>
                Rekap #{payroll.id} · {period(payroll)}
              </small>
            </td>
            <td>{rupiah(payroll.amount)}</td>
            <td>
              <StatusBadge label="Dibayar" />
            </td>
          </tr>
        )}
      </Table>
    </Panel>
  );
}
