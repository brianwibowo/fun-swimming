import { useId, useRef, useState, type ReactNode } from "react";
import {
  ChevronDown,
  Download,
  Search,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { dayInJakarta } from "../../shared/workflow";
import { displayDate } from "./model";

type FilterField = {
  label: string;
  value: string;
  change: (value: string) => void;
} & (
  | { type: "date" }
  | {
      type?: "select";
      all: string;
      options: { value: string; label: string }[];
    }
);

export function options(values: string[]) {
  return values.map((value) => ({ value, label: value }));
}

export function FilterViews({
  label,
  views,
  value,
  change,
}: {
  label: string;
  views: string[];
  value: string;
  change: (view: string) => void;
}) {
  return (
    <div className="filter-views" role="group" aria-label={label}>
      {views.map((view) => (
        <button
          key={view}
          type="button"
          aria-pressed={value === view}
          onClick={() => change(view)}
        >
          {view}
        </button>
      ))}
    </div>
  );
}

export function TableFilters({
  search,
  changeSearch,
  hint,
  fields = [],
  count,
  unit,
  onExport,
  views,
}: {
  search: string;
  changeSearch: (q: string) => void;
  hint: string;
  fields?: FilterField[];
  count: number;
  unit: string;
  onExport?: () => void;
  views?: ReactNode;
}) {
  const [expanded, setExpanded] = useState(false);
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const active = fields.filter((field) => field.value);
  return (
    <div className="table-tools">
      {views}
      <div className="table-tools-row">
        <div className="table-search">
          <Search size={17} aria-hidden="true" />
          <input
            ref={input}
            aria-label={hint}
            placeholder={hint}
            value={search}
            onChange={(e) => changeSearch(e.target.value)}
          />
          {search && (
            <button
              type="button"
              aria-label="Hapus pencarian"
              onClick={() => {
                changeSearch("");
                input.current?.focus();
              }}
            >
              <X size={15} />
            </button>
          )}
        </div>
        {fields.length > 0 && (
          <button
            type="button"
            className="table-filter-toggle"
            aria-expanded={expanded}
            aria-controls={id}
            onClick={() => setExpanded(!expanded)}
          >
            <SlidersHorizontal size={16} /> Filter{" "}
            {active.length > 0 && <b>{active.length}</b>}
            <ChevronDown size={14} className="filter-chevron" />
          </button>
        )}
        {onExport && (
          <button
            type="button"
            className="table-export"
            data-tone="success"
            onClick={onExport}
          >
            <Download size={16} /> Ekspor CSV
          </button>
        )}
      </div>
      {fields.length > 0 && (
        <div id={id} className="table-filter-panel" hidden={!expanded}>
          {fields.map((field) => (
            <div className="table-filter-field" key={field.label}>
              <label>
                <span>{field.label}</span>
                {field.type === "date" ? (
                  <input
                    type="date"
                    aria-label={field.label}
                    value={field.value}
                    onChange={(e) => field.change(e.target.value)}
                  />
                ) : (
                  <select
                    aria-label={field.label}
                    value={field.value}
                    onChange={(e) => field.change(e.target.value)}
                  >
                    <option value="">{field.all}</option>
                    {field.options.map((item) => (
                      <option key={item.value} value={item.value}>
                        {item.label}
                      </option>
                    ))}
                  </select>
                )}
              </label>
              {field.type === "date" && (
                <button
                  type="button"
                  className="filter-today"
                  onClick={() => field.change(dayInJakarta())}
                >
                  Hari ini
                </button>
              )}
            </div>
          ))}
        </div>
      )}
      <div className="table-filter-summary">
        <span role="status">
          {count} {unit}
        </span>
        {active.map((field) => {
          const value =
            field.type === "date"
              ? displayDate(field.value)
              : (field.options.find((o) => o.value === field.value)?.label ??
                field.value);
          return (
            <button
              type="button"
              className="filter-chip"
              key={field.label}
              aria-label={`Hapus filter ${field.label}: ${value}`}
              onClick={() => field.change("")}
            >
              {field.label} · {value}
              <X size={12} />
            </button>
          );
        })}
        {(active.length > 0 || search) && (
          <button
            type="button"
            className="filter-clear"
            onClick={() => {
              changeSearch("");
              active.forEach((field) => field.change(""));
            }}
          >
            Bersihkan semua
          </button>
        )}
      </div>
    </div>
  );
}
