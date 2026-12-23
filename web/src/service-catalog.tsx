import { useState } from "react";
import { Search } from "lucide-react";
import { rupiah, type Plan } from "./model";
import { Field } from "./forms";
import { ServiceThumbnail } from "./service-thumbnail";

export function ServiceCatalog({
  plans,
  edit,
  issue,
}: {
  plans: Plan[];
  edit?: (id: number) => void;
  issue?: (id: number) => void;
}) {
  const [term, search] = useState(""),
    [filter, choose] = useState(""),
    [status, setStatus] = useState("active");
  const category = (program: string) => program.split(" ")[0];
  const available = plans.filter(
    (p) => !edit || !status || p.enabled === (status === "active"),
  );
  const groups = new Map<string, Plan[]>();
  for (const plan of available) {
    if (filter && category(plan.program) !== filter) continue;
    if (
      ![programName(plan.program), plan.program, plan.name, plan.description]
        .join(" ")
        .toLowerCase()
        .includes(term.trim().toLowerCase())
    )
      continue;
    groups.set(plan.program, [...(groups.get(plan.program) ?? []), plan]);
  }
  function programName(program: string) {
    if (program.startsWith("Privat ")) return "Kelas " + program;
    if (program === "Hydrotherapy ABK")
      return "Hydrotherapy Anak Berkebutuhan Khusus";
    if (program === "Ekstrakurikuler") return "Ekstrakurikuler Renang";
    return program;
  }
  return (
    <section className="service-catalog">
      {!edit && (
        <header className="catalog-intro">
          <h2>
            {issue
              ? "Katalog layanan & booking"
              : "Temukan layanan renang yang sesuai"}
          </h2>
          <p>
            Pilih program untuk melihat paket, biaya, dan ketentuan latihan.
          </p>
        </header>
      )}
      <div className="catalog-tools">
        <label className="catalog-search">
          <Search size={16} />
          <input
            aria-label="Cari layanan"
            placeholder="Cari layanan atau paket"
            value={term}
            onChange={(e) => search(e.target.value)}
          />
        </label>
        <Field label="Kategori">
          <select value={filter} onChange={(e) => choose(e.target.value)}>
            <option value="">Semua kategori</option>
            {[...new Set(plans.map((p) => category(p.program)))].map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </Field>
        {edit && (
          <Field label="Ketersediaan">
            <select value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="active">Tersedia</option>
              <option value="archived">Diarsipkan</option>
              <option value="">Semua paket</option>
            </select>
          </Field>
        )}
      </div>
      <div className="service-grid">
        {[...groups].map(([name, variants]) => (
          <article key={name} className="panel service-card">
            <ServiceThumbnail plan={variants[0]} editable={!!edit} />
            <small>{category(name)}</small>
            <h3>{programName(name)}</h3>
            <b>
              {variants.length > 1 ? "Mulai " : ""}
              {rupiah(Math.min(...variants.map((p) => p.price)))}
            </b>
            <p>
              {variants.find((p) => p.description)?.description ||
                variants.map((p) => p.name).join(" · ")}
            </p>
            <details>
              <summary>Lihat detail layanan</summary>
              {variants.map((p) => (
                <div key={p.id} className="package-option">
                  <strong>{p.name}</strong>
                  <span>
                    {rupiah(p.price)} · {p.credits} sesi · kapasitas{" "}
                    {p.capacity} peserta
                  </span>
                  <small>
                    {p.duration ? p.duration + " menit · " : ""}
                    {p.days ? p.days + " hari" : "Tanpa batas tanggal"}
                    {p.enabled ? "" : " · Diarsipkan"}
                  </small>
                  {p.description && <p>{p.description}</p>}
                  <div className="toolbar">
                    {issue && p.enabled && (
                      <button className="secondary" onClick={() => issue(p.id)}>
                        Booking layanan
                      </button>
                    )}
                    {edit && (
                      <button className="link" onClick={() => edit(p.id)}>
                        Edit paket
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </details>
          </article>
        ))}
      </div>
      {!groups.size && <p className="inset">Tidak ada layanan yang sesuai.</p>}
    </section>
  );
}
