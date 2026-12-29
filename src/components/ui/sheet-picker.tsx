"use client";
import { useEffect, useRef, type ReactNode } from "react";
import { cx } from "./cx";

/**
 * A view-switcher that matches the bottom-sheet picker pattern:
 * a button showing the current selection opens a modal sheet with a
 * vertical list of options. The active option gets a checkmark; a
 * dividing line sits between items. On narrow screens the sheet slides
 * up from the bottom; on wider screens it centres like a dialog.
 */
export function SheetPicker<T extends string>({
  options,
  value,
  onChange,
  label,
  className,
}: {
  options: readonly { value: T; label: ReactNode }[];
  value: T;
  onChange: (value: T) => void;
  /** Accessible label; also shown as the sheet's title. */
  label: string;
  className?: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);

  const open = () => dialog.current?.showModal();
  const close = () => dialog.current?.close();

  // Close when clicking the backdrop.
  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    const onBackdrop = (e: MouseEvent) => {
      if (e.target === d) d.close();
    };
    d.addEventListener("click", onBackdrop);
    return () => d.removeEventListener("click", onBackdrop);
  }, []);

  const selected = options.find((o) => o.value === value);

  return (
    <>
      {/* Trigger button — shows the current label and a chevron */}
      <button
        type="button"
        onClick={open}
        className={cx(
          "inline-flex items-center gap-1.5 rounded-full border border-edge bg-paper px-4 font-medium transition-[background-color,border-color] duration-150 hover:border-ink hover:bg-subtle min-h-11 text-base",
          className,
        )}
      >
        <span>{selected?.label ?? label}</span>
        <svg
          aria-hidden
          width="12"
          height="12"
          viewBox="0 0 12 12"
          className="shrink-0 text-muted"
        >
          <path d="M2 4l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="square" />
        </svg>
      </button>

      {/* Bottom sheet */}
      <dialog
        ref={dialog}
        aria-label={label}
        className={cx(
          // Layout: slides up from the bottom on phones, centred on wider screens.
          "fixed m-0 mt-auto w-full max-w-none rounded-t-3xl border-t border-line bg-paper p-0 text-ink",
          "sheet-up backdrop:bg-black/60 sm:m-auto sm:max-w-sm sm:rounded-3xl sm:border",
        )}
      >
        <div className="pb-[max(1.5rem,var(--safe-area-inset-bottom,0px),env(safe-area-inset-bottom,0px))]">
          {/* Drag handle */}
          <div className="flex justify-center pt-3 pb-1" aria-hidden>
            <span className="h-1 w-10 rounded-full bg-edge" />
          </div>

          {/* Sheet title */}
          <p className="px-6 py-4 text-center text-base font-semibold">{label}</p>

          {/* Option list */}
          <ul>
            {options.map((o, i) => {
              const on = o.value === value;
              return (
                <li key={o.value} className={cx(i > 0 && "border-t border-line")}>
                  <button
                    type="button"
                    onClick={() => {
                      onChange(o.value);
                      close();
                    }}
                    className="flex w-full items-center justify-between px-6 py-4 text-left text-base transition-colors duration-150 hover:bg-subtle"
                  >
                    <span className={on ? "font-medium" : undefined}>{o.label}</span>
                    {on && (
                      <svg
                        aria-hidden
                        viewBox="0 0 16 16"
                        className="h-5 w-5 shrink-0 text-accent"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.25"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <path d="M3.5 8.5l3 3 6-6.5" />
                      </svg>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      </dialog>
    </>
  );
}
