import { useEffect, useId, useRef, useState } from "react";
import { Check, ChevronDown, Search, X } from "lucide-react";
import { rupiah } from "./model";
import "./billing-picker.css";

export type BillingChoice = {
  id: number;
  name: string;
  reference: string;
  plan: string;
  date: string;
  amount?: number;
  keywords: string[];
};

function normalize(text: string) {
  return text.toLowerCase().replace(/[\s()+.-]/g, "");
}

function Choice({ item, payment }: { item: BillingChoice; payment: boolean }) {
  return (
    <span className="billing-choice">
      <b>{item.name}</b>
      <strong>
        {item.amount === undefined
          ? "Isi manual"
          : (payment ? "Sisa " : "") + rupiah(item.amount)}
      </strong>
      <small>
        {item.reference} · {item.plan}
      </small>
      <small>{item.date}</small>
    </span>
  );
}

export function BillingPicker({
  options,
  selected,
  onSelect,
  payment = false,
  locked = false,
}: {
  options: BillingChoice[];
  selected?: BillingChoice;
  onSelect: (id?: number) => void;
  payment?: boolean;
  locked?: boolean;
}) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const [expanded, setExpanded] = useState(!selected);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(-1);
  const label = payment ? "Invoice yang dibayar" : "Paket tanpa invoice";
  const term = normalize(query);
  const matches = term
    ? options.filter((o) =>
        [o.name, o.reference, o.plan, ...o.keywords].some((text) =>
          normalize(text).includes(term),
        ),
      )
    : options;

  useEffect(() => {
    // The enclosing native dialog opens after the input mounts.
    if (locked || !window.matchMedia("(pointer: fine)").matches) return;
    const frame = requestAnimationFrame(() => input.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [locked]);

  useEffect(() => {
    if (!expanded || !list.current) return;
    if (active < 0) list.current.scrollTop = 0;
    else list.current.children[active]?.scrollIntoView({ block: "nearest" });
  }, [active, query, expanded]);

  function change(text: string) {
    if (selected) onSelect(undefined);
    setQuery(text);
    setExpanded(true);
    setActive(-1);
  }
  function choose(option: BillingChoice) {
    onSelect(option.id);
    setQuery("");
    setActive(-1);
    setExpanded(false);
  }
  function close() {
    setActive(-1);
    setExpanded(false);
  }
  if (locked && selected)
    return (
      <div className="billing-summary">
        <Choice item={selected} payment={payment} />
      </div>
    );
  if (selected && !expanded)
    return (
      <div className="field billing-picker">
        <span>{label}</span>
        <button
          type="button"
          className="billing-summary"
          aria-haspopup="listbox"
          autoFocus
          onClick={() => setExpanded(true)}
        >
          <Choice item={selected} payment={payment} />
          <span>Ganti</span>
        </button>
      </div>
    );

  return (
    <div
      className="field billing-picker"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) close();
      }}
    >
      <div className="billing-label">
        <label htmlFor={id}>{label}</label>
        <small role="status">
          {expanded && `${matches.length} ${payment ? "invoice" : "paket"}`}
        </small>
      </div>
      <div className="billing-search">
        <Search size={16} aria-hidden />
        <input
          ref={input}
          id={id}
          role="combobox"
          aria-controls={id + "-list"}
          aria-expanded={expanded}
          aria-autocomplete="list"
          autoFocus={!!selected}
          aria-activedescendant={
            expanded && matches[active]
              ? id + "-" + matches[active].id
              : undefined
          }
          autoComplete="off"
          spellCheck={false}
          placeholder={
            payment ? "Cari nama atau invoice" : "Cari nama, ID, atau WA"
          }
          value={query}
          onChange={(e) => change(e.target.value)}
          onFocus={() => setExpanded(true)}
          onClick={() => setExpanded(true)}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return;
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              setExpanded(true);
              const last = matches.length - 1;
              setActive(
                e.key === "ArrowDown"
                  ? Math.min(active + 1, last)
                  : active < 0
                    ? last
                    : Math.max(active - 1, 0),
              );
            } else if (e.key === "Enter") {
              e.preventDefault();
              const option =
                matches[active] ??
                (term && matches.length === 1 ? matches[0] : null);
              if (expanded && option) choose(option);
              else setExpanded(true);
            } else if (e.key === "Escape" && expanded) {
              e.preventDefault();
              close();
            }
          }}
        />
        {query && (
          <button
            type="button"
            aria-label="Hapus pencarian"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              change("");
              input.current?.focus();
            }}
          >
            <X size={16} />
          </button>
        )}
        <button
          type="button"
          tabIndex={-1}
          aria-label={expanded ? "Tutup daftar" : "Buka daftar"}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            input.current?.focus();
            if (expanded) close();
            else setExpanded(true);
          }}
        >
          <ChevronDown size={17} />
        </button>
      </div>
      <ul
        id={id + "-list"}
        role="listbox"
        aria-label={label}
        hidden={!expanded}
        ref={list}
        onMouseDown={(e) => e.preventDefault()}
      >
        {expanded &&
          matches.map((item, index) => (
            <li
              key={item.id}
              id={id + "-" + item.id}
              role="option"
              aria-selected={item.id === selected?.id}
              data-active={active === index}
              onClick={() => choose(item)}
            >
              <Choice item={item} payment={payment} />
              {item.id === selected?.id && <Check size={16} aria-hidden />}
            </li>
          ))}
        {!matches.length && (
          <li role="presentation" className="billing-empty">
            {payment ? "Invoice belum lunas" : "Paket tanpa invoice"} tidak
            ditemukan.
          </li>
        )}
      </ul>
    </div>
  );
}
