import {
  createContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { X } from "lucide-react";
export const DialogExit = createContext((leave: () => void) => leave());
export function Dialog({
  title,
  close,
  children,
  dismissible = true,
  confirmDiscard,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
  dismissible?: boolean;
  confirmDiscard?: string;
}) {
  const titleId = useId();
  const ref = useRef<HTMLDialogElement>(null);
  const changedForm = useRef<HTMLFormElement | null>(null);
  const [discardAction, setDiscardAction] = useState<(() => void) | null>(null);
  function requestExit(leave: () => void) {
    if (confirmDiscard && changedForm.current?.isConnected) {
      if (changedForm.current.matches('[aria-busy="true"]')) return;
      setDiscardAction(() => leave);
    } else {
      leave();
    }
  }
  useEffect(() => {
    const d = ref.current!;
    const opener = document.activeElement;
    d.showModal();
    return () => {
      d.close();
      if (
        document.activeElement === document.body &&
        opener instanceof HTMLElement &&
        opener.isConnected
      )
        opener.focus({ preventScroll: true });
    };
  }, []);
  return (
    <DialogExit.Provider value={requestExit}>
      <dialog
        ref={ref}
        aria-labelledby={titleId}
        onCancel={(e) => {
          e.preventDefault();
          if (dismissible) requestExit(close);
        }}
        onChangeCapture={(e) => {
          if (confirmDiscard && e.target instanceof HTMLElement)
            changedForm.current = e.target.closest("form");
        }}
        onClickCapture={(e) => {
          if (
            confirmDiscard &&
            e.target instanceof Element &&
            e.target.closest("[data-changes-form]")
          )
            changedForm.current = e.target.closest("form");
        }}
      >
        <header className="dialog-head">
          <h2 id={titleId}>{title}</h2>
          <button
            className="icon"
            onClick={() => requestExit(close)}
            disabled={!dismissible}
            aria-label="Tutup"
          >
            <X size={17} />
          </button>
        </header>
        <div className="dialog-body">{children}</div>
      </dialog>
      {discardAction && confirmDiscard && (
        <Dialog title={confirmDiscard} close={() => setDiscardAction(null)}>
          <p>Perubahan yang belum disimpan akan hilang.</p>
          <div className="logout-actions">
            <button
              type="button"
              autoFocus
              className="secondary"
              onClick={() => setDiscardAction(null)}
            >
              Lanjut mengisi
            </button>
            <button
              type="button"
              className="primary"
            data-tone="danger"
              onClick={() => {
                changedForm.current = null;
                setDiscardAction(null);
                discardAction();
              }}
            >
              Buang isian
            </button>
          </div>
        </Dialog>
      )}
    </DialogExit.Provider>
  );
}
