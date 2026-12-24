import { useEffect, useRef, useState } from "react";
import { ImagePlus, Trash2, Waves } from "lucide-react";
import { imageTypes, maxImageBytes } from "../../shared/service-images";
import { Dialog } from "./dialog";
import { api, type Plan } from "./model";
import "./service-thumbnail.css";

type Thumbnail = { image: string | null };

export function ServiceThumbnail({
  plan,
  editable = false,
}: {
  plan: Plan;
  editable?: boolean;
}) {
  const path = "plans/" + plan.id + "/thumbnail";
  const input = useRef<HTMLInputElement>(null);
  const [image, setImage] = useState<string | null>(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [confirm, setConfirm] = useState(false);

  useEffect(() => {
    let active = true;
    setBusy(true);
    setError("");
    api<Thumbnail>(path)
      .then((data) => {
        if (active) setImage(data.image);
      })
      .catch(() => {
        if (active) setError("Gambar gagal dimuat.");
      })
      .finally(() => {
        if (active) setBusy(false);
      });
    return () => {
      active = false;
    };
  }, [path]);

  async function change(file?: File) {
    if (file && (!imageTypes.includes(file.type) || file.size > maxImageBytes)) {
      setError("Pilih JPG, PNG, atau WEBP berukuran maksimal 5 MB.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const data = new FormData();
      if (file) data.append("image", file);
      const result = file
        ? await api<Thumbnail>(path, "PUT", data)
        : await api<Thumbnail>(path, "DELETE");
      setImage(result.image);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gambar gagal diperbarui.");
    } finally {
      setBusy(false);
      setConfirm(false);
    }
  }

  return (
    <div className="service-thumbnail" aria-busy={busy}>
      <div className="service-cover">
        {image ? (
          <img src={image} alt={plan.program} />
        ) : (
          <Waves size={36} strokeWidth={1.5} aria-hidden />
        )}
      </div>
      {editable && (
        <div className="service-image-actions">
          <input
            ref={input}
            type="file"
            hidden
            accept={imageTypes.join(",")}
            aria-label={"Gambar " + plan.program}
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) void change(file);
            }}
          />
          <button
            type="button"
            className="secondary"
            data-tone="accent"
            disabled={busy}
            title="JPG, PNG, atau WEBP hingga 5 MB"
            onClick={() => input.current?.click()}
          >
            <ImagePlus size={15} />
            {image ? "Ganti gambar" : "Unggah gambar"}
          </button>
          {image && (
            <button
              type="button"
              className="icon"
              data-tone="danger"
              aria-label={"Hapus gambar " + plan.program}
              title="Hapus gambar"
              disabled={busy}
              onClick={() => setConfirm(true)}
            >
              <Trash2 size={15} />
            </button>
          )}
        </div>
      )}
      {error && <p role="alert">{error}</p>}
      {confirm && (
        <Dialog
          title={"Hapus gambar " + plan.program + "?"}
          close={() => setConfirm(false)}
          dismissible={!busy}
        >
          <p>Semua paket layanan ini akan menggunakan gambar pengganti.</p>
          <div className="logout-actions">
            <button className="secondary" disabled={busy} onClick={() => setConfirm(false)}>
              Batal
            </button>
            <button
              className="primary"
              data-tone="danger"
              disabled={busy}
              onClick={() => void change()}
            >
              Hapus gambar
            </button>
          </div>
        </Dialog>
      )}
    </div>
  );
}
