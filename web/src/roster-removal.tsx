import { useState } from "react";
import { RotateCcw, Trash2 } from "lucide-react";
import { Dialog } from "./dialog";
import { PaginatedList } from "./pagination";
import { api, displayDate, memberNumber, type Desk } from "./model";
import "./roster-removal.css";

type Kind = keyof Desk["removed"];
export type Removal = { kind: Kind; id?: number };
const labels = { students: "Murid", coaches: "Pelatih", passes: "Keanggotaan" };
const effects = {
  students:
    "Profil dan paket murid akan keluar dari daftar. Riwayat latihan dan invoice tetap tersimpan.",
  coaches:
    "Pelatih tidak lagi tersedia untuk penugasan baru. Riwayat mengajar dan honor tetap tersimpan.",
  passes:
    "Paket ini tidak bisa digunakan untuk sesi baru. Sisa sesi dan riwayat pembayaran tetap tersimpan. Invoice yang ada tetap berlaku.",
};
export function RemoveButton({
  name,
  onClick,
}: {
  name: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className="secondary remove-row"
      data-tone="danger"
      aria-label={"Hapus " + name}
      onClick={onClick}
    >
      <Trash2 size={14} aria-hidden /> Hapus
    </button>
  );
}

export function RemovedButton({
  desk,
  kind,
  open,
}: {
  desk: Desk;
  kind: Kind;
  open: () => void;
}) {
  const count = desk.removed?.[kind].filter((row) => row.removedAt).length;
  if (!count) return null;
  return (
    <button className="secondary" type="button" onClick={open}>
      <RotateCcw size={15} aria-hidden /> Dihapus ({count})
    </button>
  );
}

function entries(desk: Desk, kind: Kind, removed: boolean) {
  const source = removed ? desk.removed : desk;
  if (kind === "students")
    return source.students.map((s) => ({
      id: s.id,
      name: s.name,
      description: memberNumber(s),
      blocked: false,
    }));
  if (kind === "coaches")
    return source.coaches.map((c) => ({
      id: c.id,
      name: c.name,
      description: c.license || c.specialties || "Pelatih #" + c.id,
      blocked: false,
    }));
  const students = new Map(
    [...desk.students, ...(desk.removed?.students ?? [])].map((s) => [s.id, s]),
  );
  return source.passes
    .filter((p) => !removed || p.removedAt)
    .map((p) => {
      const student = students.get(p.studentId);
      return {
        id: p.id,
        name: student?.name ?? "Murid #" + p.studentId,
        description:
          p.name +
          " · #" +
          p.id +
          " · Mulai " +
          displayDate(p.start) +
          " · Sisa " +
          p.remaining +
          " sesi",
        blocked: !!student?.removedAt,
      };
    });
}

export function RemovalDialog({
  desk,
  target: { kind, id },
  close,
  saved,
}: {
  desk: Desk;
  target: Removal;
  close: () => void;
  saved: (message: string) => Promise<void>;
}) {
  const [busy, setBusy] = useState<number>();
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const restore = id === undefined;
  const records = entries(desk, kind, restore);
  const selected = records.find((r) => r.id === id);
  const filtered = records.filter((r) =>
    (r.name + " " + r.description)
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  );
  const label = labels[kind];
  async function submit(rowId: number) {
    if (busy !== undefined) return;
    setBusy(rowId);
    setError("");
    try {
      await api(
        kind + "/" + rowId + (restore ? "/restore" : ""),
        restore ? "PUT" : "DELETE",
        {},
      );
      await saved(label + (restore ? " dipulihkan." : " dihapus dari daftar."));
    } catch (e) {
      setError((e as Error).message);
      setBusy(undefined);
    }
  }
  return (
    <Dialog
      title={
        restore ? label + " yang dihapus" : "Hapus " + label.toLowerCase() + "?"
      }
      close={close}
      dismissible={busy === undefined}
    >
      <div className="roster-removal">
        {restore ? (
          <>
            <input
              className="restore-search"
              type="search"
              value={query}
              aria-label="Cari data yang dihapus"
              placeholder="Cari data yang dihapus"
              onChange={(e) => setQuery(e.target.value)}
            />
            {error && (
              <p role="alert" className="error">
                {error}
              </p>
            )}
            <PaginatedList rows={filtered} filters={[query]}>
              {(rows) =>
                rows.length ? (
                  rows.map((row) => (
                    <div className="pass" key={row.id}>
                      <div>
                        <b>{row.name}</b>
                        <small>{row.description}</small>
                        {row.blocked && (
                          <small>
                            Pulihkan profilnya di Data Murid terlebih dahulu.
                          </small>
                        )}
                      </div>
                      <button
                        type="button"
                        className="secondary"
                        data-tone="success"
                        disabled={busy !== undefined || row.blocked}
                        onClick={() => submit(row.id)}
                      >
                        <RotateCcw size={15} aria-hidden />{" "}
                        {busy === row.id ? "Memulihkan…" : "Pulihkan"}
                      </button>
                    </div>
                  ))
                ) : (
                  <p className="inset">Tidak ada data yang cocok.</p>
                )
              }
            </PaginatedList>
          </>
        ) : selected ? (
          <>
            <div className="removal-target">
              <Trash2 size={18} aria-hidden />
              <div>
                <b>{selected.name}</b>
                <small>{selected.description}</small>
              </div>
            </div>
            <p>{effects[kind]}</p>
            <p className="subtle">
              Data bisa dipulihkan dari menu <b>Dihapus</b> di halaman ini.
            </p>
            {error && (
              <p role="alert" className="error">
                {error}
              </p>
            )}
            <div className="form-foot">
              <button
                type="button"
                className="secondary"
                disabled={busy !== undefined}
                onClick={close}
              >
                Batal
              </button>
              <button
                type="button"
                className="primary"
                data-tone="danger"
                disabled={busy !== undefined}
                onClick={() => submit(selected.id)}
              >
                <Trash2 size={15} aria-hidden />
                {busy ? "Menghapus…" : "Hapus " + label.toLowerCase()}
              </button>
            </div>
          </>
        ) : (
          <p>Data sudah tidak ada di daftar.</p>
        )}
      </div>
    </Dialog>
  );
}
