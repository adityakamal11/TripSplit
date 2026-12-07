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
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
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
  stay: { label: "Stay", icon: BedDouble, color: "#2d55b4", bg: "bg-[#e6edfa] text-[#23449a]" },
  food: { label: "Food", icon: UtensilsCrossed, color: "#f4a51c", bg: "bg-[#fff1d1] text-[#8a5400]" },
  transport: { label: "Transport", icon: Car, color: "#1a8a93", bg: "bg-[#dff3f3] text-[#11666d]" },
  activities: { label: "Activities", icon: Ticket, color: "#3e9b5f", bg: "bg-[#e3f3e8] text-[#1f6b3c]" },
  shopping: { label: "Shopping", icon: ShoppingBag, color: "#c2306f", bg: "bg-[#fbe4ee] text-[#9c1f56]" },
  other: { label: "Other", icon: CircleEllipsis, color: "#9aa6b8", bg: "bg-slate-100 text-slate-600" },
};

export function cx(...xs: (string | false | null | undefined)[]) {
  return xs.filter(Boolean).join(" ");
}

/** Member colours were stored with the old palette; show them in the new one. */
const LEGACY_TONES: Record<string, string> = {
  "#6366f1": "#2d55b4",
  "#f97316": "#c9671a",
  "#10b981": "#1c7c54",
  "#ec4899": "#c2306f",
  "#0ea5e9": "#1a8a93",
  "#eab308": "#8a6a00",
  "#8b5cf6": "#6a4bb0",
  "#14b8a6": "#2f7f6e",
  "#ef4444": "#b3402f",
  "#84cc16": "#4e7a1e",
};
export const tone = (c: string) => LEGACY_TONES[c.toLowerCase()] ?? c;

export function Avatar({ name, color, size = 32, dim }: { name: string; color: string; size?: number; dim?: boolean }) {
  return (
    <span
      className={cx("inline-flex shrink-0 items-center justify-center rounded-full font-semibold text-white ring-2 ring-white", dim && "opacity-40 grayscale")}
      style={{ width: size, height: size, background: tone(color), fontSize: Math.max(10, size * 0.38) }}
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
      <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-accent-50 text-accent-700">
        <Icon className="h-7 w-7" />
      </div>
      <h3 className="display text-lg font-semibold">{title}</h3>
      <p className="mt-1 max-w-xs text-sm text-slate-500">{text}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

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
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    ref.current?.querySelector<HTMLElement>("input,select,textarea,button")?.focus({ preventScroll: true });
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4" role="dialog" aria-modal aria-label={title}>
      <div className="animate-fade absolute inset-0 bg-ink/45" onClick={onClose} />
      <div
        ref={ref}
        className={cx(
          "animate-sheet relative flex max-h-[92dvh] w-full flex-col rounded-t-3xl bg-white shadow-pop sm:rounded-3xl",
          wide ? "sm:max-w-2xl" : "sm:max-w-lg",
        )}
      >
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <h2 className="display text-lg font-semibold">{title}</h2>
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
      <div className="pointer-events-none fixed inset-x-0 top-3 z-[60] flex flex-col items-center gap-2 px-3" aria-live="polite">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={cx(
              "animate-sheet pointer-events-auto max-w-md rounded-xl px-4 py-2.5 text-sm font-medium shadow-pop",
              t.tone === "error" ? "bg-neg text-white" : t.tone === "info" ? "bg-ink text-white" : "bg-pos text-white",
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
  return <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-sm text-rose-700">{message}</div>;
}
