// Things that open over the phone page: a full-screen editor that slides in
// from the right (a section's fields), and a short menu that rises from the
// bottom (save, open, start over). Both close with the phone's own Back
// button or swipe, not just their on-screen button.

import {
  createContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import { createPortal } from "react-dom";

/**
 * An open/closed switch that also puts a step in the browser's history while
 * open, so Back closes the overlay instead of leaving the page.
 */
export function useOverlay(key: string): [open: boolean, show: () => void, hide: () => void] {
  const [open, setOpen] = useState(false);
  // True between asking the browser to go back and it happening, so a
  // double-tap on Done can't go back twice (and leave the page).
  const closing = useRef(false);

  useEffect(() => {
    if (!open) return;
    const onPop = () => {
      closing.current = false;
      setOpen(false);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [open]);

  const show = () => {
    closing.current = false;
    try {
      window.history.pushState({ overlay: key }, "");
    } catch {
      // No history to push to (some embedded browsers): Back just won't close it.
    }
    setOpen(true);
  };
  const hide = () => {
    if (closing.current) return;
    if (window.history.state?.overlay === key) {
      closing.current = true;
      window.history.back();
    } else {
      setOpen(false);
    }
  };
  return [open, show, hide];
}

/**
 * While an overlay is open: the page behind it can't be scrolled, tabbed into
 * or read by a screen reader, and focus comes back to where it was on close.
 */
function useModal(open: boolean, ref: RefObject<HTMLElement | null>) {
  useEffect(() => {
    if (!open) return;
    const before = document.activeElement as HTMLElement | null;
    const page = document.getElementById("root");
    page?.setAttribute("inert", "");
    document.documentElement.classList.add("overlay-open");
    ref.current?.focus({ preventScroll: true });
    return () => {
      page?.removeAttribute("inert");
      document.documentElement.classList.remove("overlay-open");
      before?.focus?.({ preventScroll: true });
    };
  }, [open, ref]);
}

/** False while a sheet first appears, true after: cards added later start open. */
export const SheetSettled = createContext<RefObject<boolean>>({ current: false });

interface SheetProps {
  title: string;
  onClose: () => void;
  /** Pinned under the title: the live result, so every change shows its effect. */
  peek?: ReactNode;
  children: ReactNode;
}

/** A full-screen editor. Mounted only while open. */
export function Sheet({ title, onClose, peek, children }: SheetProps) {
  const ref = useRef<HTMLDivElement>(null);
  const settled = useRef(false);
  const titleId = useId();
  useModal(true, ref);
  useEffect(() => {
    settled.current = true;
  }, []);

  return createPortal(
    <div
      ref={ref}
      className="sheet"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      tabIndex={-1}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.stopPropagation();
          onClose();
        }
        // "Done" on the phone's keyboard puts the keyboard away.
        const el = e.target;
        if (e.key === "Enter" && el instanceof HTMLInputElement && el.type !== "checkbox") el.blur();
      }}
    >
      <div className="sheet-top">
        <div className="sheet-bar">
          <button type="button" className="sheet-back" onClick={onClose}>
            <span aria-hidden>‹</span> Back
          </button>
          <h2 id={titleId}>{title}</h2>
          <button type="button" className="sheet-done" onClick={onClose}>
            Done
          </button>
        </div>
        {peek}
      </div>
      <div className="sheet-body">
        <SheetSettled.Provider value={settled}>{children}</SheetSettled.Provider>
      </div>
    </div>,
    document.body,
  );
}

interface MenuSheetProps {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
}

/**
 * A short menu that rises from the bottom. It stays in the page while closed
 * (hidden), because the "Open file" picker inside it must outlive the menu.
 */
export function MenuSheet({ open, title, onClose, children }: MenuSheetProps) {
  const ref = useRef<HTMLDivElement>(null);
  const titleId = useId();
  useModal(open, ref);

  return createPortal(
    <div className="menu-layer" hidden={!open}>
      <div className="menu-shade" onClick={onClose} />
      <div
        ref={ref}
        className="menu-sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.stopPropagation();
            onClose();
          }
        }}
      >
        <div className="menu-head">
          <h2 id={titleId}>{title}</h2>
          <button type="button" className="sheet-done" onClick={onClose}>
            Close
          </button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
}
