import {
  useLayoutEffect,
  useRef,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
} from "react";
import { X } from "lucide-react";

export function NavigationSidebar({
  open,
  setOpen,
  toggle,
  children,
}: {
  open: boolean;
  setOpen: (value: boolean) => void;
  toggle: RefObject<HTMLButtonElement | null>;
  children: ReactNode;
}) {
  const drawer = useRef<HTMLElement>(null);
  const wasOpen = useRef(false);

  useLayoutEffect(() => {
    if (!open) {
      if (wasOpen.current && toggle.current?.getClientRects().length)
        toggle.current.focus();
      wasOpen.current = false;
      return;
    }
    wasOpen.current = true;
    drawer.current?.querySelector<HTMLElement>("nav button")?.focus();
    const desktop = window.matchMedia("(min-width: 851px)");
    const closeOnDesktop = () => {
      if (desktop.matches) setOpen(false);
    };
    desktop.addEventListener("change", closeOnDesktop);
    return () => desktop.removeEventListener("change", closeOnDesktop);
  }, [open, setOpen, toggle]);

  function handleKey(event: KeyboardEvent<HTMLElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      setOpen(false);
    }
    if (event.key !== "Tab") return;
    const controls = event.currentTarget.querySelectorAll<HTMLButtonElement>(
      "button:not(:disabled)",
    );
    const first = controls[0];
    const last = controls[controls.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  return (
    <>
      {open && (
        <div
          className="menu-scrim"
          aria-hidden="true"
          onClick={() => setOpen(false)}
        />
      )}
      <aside
        id="app-navigation"
        ref={drawer}
        className={open ? "open" : undefined}
        aria-label="Navigasi utama"
        role={open ? "dialog" : undefined}
        aria-modal={open || undefined}
        onKeyDown={open ? handleKey : undefined}
      >
        {open && (
          <button
            type="button"
            className="icon drawer-close"
            aria-label="Tutup navigasi"
            onClick={() => setOpen(false)}
          >
            <X size={16} />
          </button>
        )}
        {children}
      </aside>
    </>
  );
}
