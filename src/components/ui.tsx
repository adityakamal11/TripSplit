"use client";

import {
  BedDouble,
  Bike,
  Bus,
  Car,
  CircleEllipsis,
  Footprints,
  Loader2,
  Plane,
  Route,
  Ship,
  ShoppingBag,
  Ticket,
  TrainFront,
  UtensilsCrossed,
  X,
  type LucideIcon,
} from "lucide-react";
import { createContext, useCallback, useContext, useEffect, useId, useRef, useState } from "react";
import { initials } from "@/lib/format";
import type { Category, TravelMode } from "@/lib/types";

export const MODE_META: Record<TravelMode, { label: string; icon: LucideIcon }> = {
  car: { label: "Car / cab", icon: Car },
  bus: { label: "Bus", icon: Bus },
  train: { label: "Train", icon: TrainFront },
  flight: { label: "Flight", icon: Plane },
  bike: { label: "Bike / 2-wheeler", icon: Bike },
  walk: { label: "Walking", icon: Footprints },
  ferry: { label: "Ferry / boat", icon: Ship },
  other: { label: "Other", icon: Route },
};

export const CATEGORY_META: Record<Category, { label: string; icon: LucideIcon; color: string; bg: string }> = {
  stay: { label: "Stay", icon: BedDouble, color: "#6366f1", bg: "bg-indigo-50 text-indigo-600" },
  food: { label: "Food", icon: UtensilsCrossed, color: "#f97316", bg: "bg-orange-50 text-orange-600" },
  transport: { label: "Transport", icon: Car, color: "#0ea5e9", bg: "bg-sky-50 text-sky-600" },
  activities: { label: "Activities", icon: Ticket, color: "#10b981", bg: "bg-emerald-50 text-emerald-700" },
  shopping: { label: "Shopping", icon: ShoppingBag, color: "#ec4899", bg: "bg-pink-50 text-pink-600" },
  other: { label: "Other", icon: CircleEllipsis, color: "#94a3b8", bg: "bg-slate-100 text-slate-600" },
};

export function cx(...xs: (string | false | null | undefined)[]) {
  return xs.filter(Boolean).join(" ");
}

export function Avatar({ name, color, size = 32, dim }: { name: string; color: string; size?: number; dim?: boolean }) {
  return (
    <span
      className={cx("inline-flex shrink-0 items-center justify-center rounded-full font-semibold text-white ring-2 ring-white", dim && "opacity-40 grayscale")}
      style={{ width: size, height: size, background: color, fontSize: Math.max(10, size * 0.38) }}
      aria-hidden
    >
      {initials(name)}
    </span>
  );
}

export function Spinner({ className = "h-4 w-4" }: { className?: string }) {
  return <Loader2 className={cx("animate-spin", className)} aria-hidden />;
}

export function EmptyState({ icon: Icon, title, text, action }: { icon: LucideIcon; title: string; text: string; action?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center px-6 py-12 text-center">
      <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-50 text-brand-600">
        <Icon className="h-7 w-7" aria-hidden />
      </div>
      <h3 className="font-semibold text-slate-900">{title}</h3>
      <p className="mt-1 max-w-xs text-sm text-slate-500">{text}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

/** Bottom sheet on mobile, centred dialog on larger screens. */
export function Sheet({
  open,
  onClose,
  title,
  children,
  footer,
  wide,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const titleId = useId();
  // Keep the latest onClose without re-running the effects below (callers often pass an inline arrow).
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  // Remember what had focus before the dialog opened. Captured during render, because inputs inside
  // the dialog may autofocus before any effect here runs.
  const openerRef = useRef<HTMLElement | null>(null);
  if (!open) openerRef.current = null;
  else if (!openerRef.current && typeof document !== "undefined") openerRef.current = document.activeElement as HTMLElement | null;

  useEffect(() => {
    if (!open) return;
    const opener = openerRef.current;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") return onCloseRef.current();
      if (e.key !== "Tab" || !ref.current) return;
      // Keep keyboard focus inside the dialog while it is open.
      const items = ref.current.querySelectorAll<HTMLElement>(FOCUSABLE);
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    ref.current?.querySelector<HTMLElement>("input,select,textarea,button")?.focus({ preventScroll: true });
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
      if (opener?.isConnected) opener.focus({ preventScroll: true }); // return focus to whatever opened the dialog
    };
  }, [open]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-labelledby={titleId}>
      <div className="animate-fade absolute inset-0 bg-slate-900/40 backdrop-blur-[2px]" onClick={onClose} aria-hidden="true" />
      <div
        ref={ref}
        className={cx(
          "animate-sheet relative flex max-h-[92dvh] w-full flex-col rounded-t-3xl bg-white shadow-pop sm:rounded-3xl",
          wide ? "sm:max-w-2xl" : "sm:max-w-lg",
        )}
      >
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <h2 id={titleId} className="text-lg font-semibold">
            {title}
          </h2>
          <button className="btn-ghost -mr-2 h-9 w-9 !p-0" onClick={onClose} aria-label="Close">
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="overflow-y-auto px-5 py-4">{children}</div>
        {footer && <div className="pb-safe border-t border-slate-100 px-5 pt-3">{footer}</div>}
      </div>
    </div>
  );
}

// ---------- toasts ----------

type Toast = { id: number; text: string; tone: "ok" | "error" | "info" };
const ToastCtx = createContext<(text: string, tone?: Toast["tone"]) => void>(() => {});
export const useToast = () => useContext(ToastCtx);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const push = useCallback((text: string, tone: Toast["tone"] = "ok") => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t.slice(-2), { id, text, tone }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), tone === "error" ? 6000 : 3000);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 top-3 z-[60] flex flex-col items-center gap-2 px-3" role="status" aria-live="polite">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={cx(
              "animate-sheet pointer-events-auto max-w-md rounded-xl px-4 py-2.5 text-sm font-medium shadow-pop",
              t.tone === "error" ? "bg-rose-600 text-white" : t.tone === "info" ? "bg-slate-800 text-white" : "bg-emerald-600 text-white",
            )}
          >
            {t.text}
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

export function Field({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) {
  return (
    <label className="block">
      <span className="label">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-slate-500">{hint}</span>}
    </label>
  );
}

export function ErrorBox({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-sm text-rose-700">
      {message}
    </div>
  );
}
