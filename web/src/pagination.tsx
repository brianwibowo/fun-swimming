import { useEffect, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

export function PaginatedList<T>({
  rows,
  filters,
  children,
}: {
  rows: T[];
  filters: string[];
  children: (visible: T[]) => ReactNode;
}) {
  const [size, setSize] = useState(15);
  const [page, setPage] = useState(1);
  const filterKey = JSON.stringify(filters);
  const pages = Math.max(1, Math.ceil(rows.length / size));
  const current = Math.min(page, pages);
  const start = (current - 1) * size;

  useEffect(() => setPage(1), [filterKey]);
  useEffect(() => setPage((previous) => Math.min(previous, pages)), [pages]);

  return (
    <>
      {children(rows.slice(start, start + size))}
      <nav className="table-pagination" aria-label="Navigasi halaman data">
        <span role="status">
          {rows.length
            ? `${start + 1}–${Math.min(start + size, rows.length)} dari ${rows.length}`
            : "0 baris"}
        </span>
        <label>
          Baris per halaman
          <select
            value={size}
            onChange={(event) => {
              setPage(1);
              setSize(Number(event.target.value));
            }}
          >
            {[15, 30, 50].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
        <div className="page-navigation">
          <button
            type="button"
            aria-label="Halaman sebelumnya"
            disabled={current === 1}
            onClick={() => setPage(current - 1)}
          >
            <ChevronLeft size={16} />
          </button>
          <span>
            {current} / {pages}
          </span>
          <button
            type="button"
            aria-label="Halaman berikutnya"
            disabled={current === pages}
            onClick={() => setPage(current + 1)}
          >
            <ChevronRight size={16} />
          </button>
        </div>
      </nav>
    </>
  );
}
