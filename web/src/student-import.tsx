import { useState } from "react";
import { Download, Upload } from "lucide-react";
import {
  importColumns,
  maxImportRows,
  type ImportPreview,
} from "../../shared/student-import";
import { Table } from "./club-view";
import { Dialog } from "./dialog";
import { exportCsv } from "./export";
import { api } from "./model";
import "./student-import.css";

async function readFile(file: File) {
  if (file.size > 8 * 1024 * 1024) throw Error("Ukuran file maksimal 8 MB.");
  let sheet: string[][];
  if (/\.xlsx$/i.test(file.name)) {
    const { readSheet } = await import("read-excel-file/browser");
    const data = await readSheet(file, 1).catch(() => {
      throw Error(
        "File Excel tidak terbaca. Simpan ulang sebagai XLSX atau CSV.",
      );
    });
    sheet = data.map((row) =>
      row.map((cell) =>
        cell instanceof Date
          ? cell.toISOString().slice(0, 10)
          : String(cell ?? ""),
      ),
    );
  } else if (/\.csv$/i.test(file.name)) {
    const { default: csv } = await import("papaparse");
    const parsed = csv.parse<string[]>(await file.text(), {
      delimitersToGuess: [",", ";", "\t"],
      preview: maxImportRows + 2,
    });
    if (parsed.errors.some((e) => e.type !== "Delimiter"))
      throw Error("Periksa tanda kutip dan pemisah kolom pada CSV.");
    if (parsed.meta.truncated)
      throw Error(
        "Bagi file menjadi beberapa bagian berisi maksimal " +
          maxImportRows +
          " murid.",
      );
    sheet = parsed.data;
  } else {
    throw Error("Pilih file CSV atau XLSX.");
  }
  while (sheet.length && !sheet.at(-1)!.some((cell) => cell.trim()))
    sheet.pop();
  if (sheet.length < 2)
    throw Error("Isi judul kolom dan minimal satu baris data.");
  if (sheet.length > maxImportRows + 1 || sheet.some((row) => row.length > 50))
    throw Error(
      "Gunakan maksimal " + maxImportRows + " baris data dan 50 kolom.",
    );
  if (new Blob([JSON.stringify(sheet)]).size > 1_900_000)
    throw Error(
      "Data terlalu besar. Bagi ke beberapa file atau hapus kolom yang tidak dipakai.",
    );
  return sheet;
}

type ImportProps = { reload: () => Promise<void> };

export function StudentImport({ reload }: ImportProps) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className="secondary"
        data-tone="accent"
        onClick={() => setOpen(true)}
      >
        <Upload size={16} /> Import Data
      </button>
      {open && <ImportDialog reload={reload} close={() => setOpen(false)} />}
    </>
  );
}

function ImportDialog({ reload, close }: ImportProps & { close: () => void }) {
  const [sheet, setSheet] = useState<string[][]>([]);
  const [preview, setPreview] = useState<ImportPreview>();
  const [approved, setApproved] = useState<string[]>([]);
  const [requestKey, setRequestKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [complete, setComplete] = useState(false);
  const [error, setError] = useState("");

  async function openFile(file: File) {
    setBusy(true);
    setPreview(undefined);
    setError("");
    try {
      const data = await readFile(file);
      const result = await api<ImportPreview>("student-import", "POST", {
        sheet: data,
      });
      setRequestKey(crypto.randomUUID());
      setSheet(data);
      setApproved([]);
      setPreview(result);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const rows = preview?.rows ?? [];
  const selected = rows.filter(
    (row) =>
      !row.errors.length &&
      (!row.matchingNames.length || approved.includes(row.token)),
  );
  const count = complete
    ? rows.filter((row) => row.imported).length
    : selected.length;
  const invalid = rows.filter((row) => row.errors.length).length;
  const review = rows.length - count - invalid;

  async function save() {
    if (busy || complete || !count) return;
    setBusy(true);
    setError("");
    try {
      const result = await api<ImportPreview>("student-import", "POST", {
        sheet,
        confirm: { requestKey, tokens: selected.map((row) => row.token) },
      });
      setPreview(result);
      setComplete(true);
      await reload().catch(() =>
        setError("Muat ulang Data Murid untuk melihat hasil impor."),
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      title={complete ? "Hasil impor murid" : "Import Data Murid"}
      close={close}
      dismissible={!busy}
    >
      <div className="student-import">
        {!complete && (
          <>
            <div className="import-files">
              <label className="field">
                <span>Pilih CSV atau XLSX</span>
                <input
                  type="file"
                  accept=".csv,.xlsx"
                  disabled={busy}
                  onChange={(e) => {
                    const file = e.currentTarget.files?.[0];
                    if (file) void openFile(file);
                  }}
                />
                <small>
                  Maksimal 8 MB dan {maxImportRows} murid. Excel menggunakan
                  lembar pertama.
                </small>
              </label>
              <button
                className="secondary"
                data-tone="success"
                onClick={() =>
                  exportCsv("template-murid", Object.values(importColumns), [])
                }
              >
                <Download size={15} /> Unduh template CSV
              </button>
            </div>
            <p>
              Hanya kolom <b>Nama Murid</b> yang wajib diisi. Data kelas dan
              keanggotaan disimpan sebagai referensi di profil. Atur paket dan
              jadwal setelah impor.
            </p>
          </>
        )}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        {busy && !preview && <p role="status">Memeriksa isi file…</p>}
        {preview && (
          <>
            {preview.ignored.length > 0 && (
              <small>Kolom yang diabaikan · {preview.ignored.join(", ")}</small>
            )}
            <strong role="status">
              {count} {complete ? "berhasil" : "siap diimpor"} · {invalid}{" "}
              {complete ? "gagal" : "tidak valid"} · {review} perlu ditinjau
            </strong>
            {!complete && rows.some((r) => r.matchingNames.length) && (
              <p>
                Nama yang sama dilewati kecuali kamu menandainya sebagai murid
                berbeda. Data lama tetap tersimpan.
              </p>
            )}
            <Table
              heads={[
                "Nama Murid",
                "Pemeriksaan",
                ...preview.columns.slice(1).map((key) => importColumns[key]),
              ]}
              filters={[requestKey]}
              rows={rows}
            >
              {(row) => (
                <tr key={row.number}>
                  <td>
                    <b>{row.values.name || "—"}</b>
                    <small>Baris {row.number}</small>
                  </td>
                  <td className="import-check">
                    {row.imported ? (
                      "Berhasil"
                    ) : row.errors.length ? (
                      <span className="error">{row.errors.join(" ")}</span>
                    ) : row.matchingNames.length ? (
                      <>
                        <b>Nama sama</b>
                        <small>{row.matchingNames.join(", ")}</small>
                        {!complete && (
                          <label>
                            <input
                              type="checkbox"
                              checked={approved.includes(row.token)}
                              disabled={busy}
                              aria-label={
                                "Murid berbeda di baris " + row.number
                              }
                              onChange={(e) =>
                                setApproved(
                                  e.target.checked
                                    ? [...approved, row.token]
                                    : approved.filter(
                                        (token) => token !== row.token,
                                      ),
                                )
                              }
                            />
                            Murid berbeda
                          </label>
                        )}
                      </>
                    ) : complete ? (
                      "Perlu ditinjau"
                    ) : (
                      "Valid"
                    )}
                  </td>
                  {preview.columns.slice(1).map((key) => (
                    <td key={key}>{row.values[key] || "—"}</td>
                  ))}
                </tr>
              )}
            </Table>
          </>
        )}
        <div className="import-actions">
          <button
            className={complete ? "primary" : "secondary"}
            onClick={close}
            disabled={busy}
          >
            {complete ? "Selesai" : "Batal"}
          </button>
          {preview && !complete && (
            <button
              className="primary"
              onClick={save}
              disabled={!count || busy}
            >
              {busy ? "Mengimpor…" : "Impor " + count + " murid"}
            </button>
          )}
        </div>
      </div>
    </Dialog>
  );
}
