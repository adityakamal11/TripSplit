"use client";

// Lightweight SVG/CSS charts (no chart library): donut, day-wise bars, paid-vs-consumed bars.

import { useState } from "react";
import { formatDay, formatMoney } from "@/lib/format";
import { cx } from "./ui";

export function Donut({ data, currency, center }: { data: { label: string; value: number; color: string }[]; currency: string; center: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const total = data.reduce((s, d) => s + d.value, 0) || 1;
  const R = 70;
  const C = 2 * Math.PI * R;
  // Arc length of each slice and where it starts along the circle, computed up front (no mutation in render).
  const lengths = data.map((d) => (d.value / total) * C);
  const offsets = lengths.map((_, i) => lengths.slice(0, i).reduce((s, l) => s + l, 0));
  const active = hover != null ? data[hover] : null;
  return (
    <div className="flex flex-col items-center gap-5 sm:flex-row">
      <svg viewBox="0 0 200 200" className="h-48 w-48 shrink-0 -rotate-90" role="img" aria-label="Spending by category">
        <circle cx="100" cy="100" r={R} fill="none" stroke="#f1f5f9" strokeWidth="26" />
        {data.map((d, i) => {
          const len = lengths[i];
          const offset = offsets[i];
          return (
            <circle
              key={d.label}
              cx="100"
              cy="100"
              r={R}
              fill="none"
              stroke={d.color}
              strokeWidth={hover === i ? 32 : 26}
              strokeDasharray={`${Math.max(0, len - 2)} ${C}`}
              strokeDashoffset={-offset}
              className="cursor-pointer transition-all"
              onMouseEnter={() => setHover(i)}
              onMouseLeave={() => setHover(null)}
            />
          );
        })}
        <g className="rotate-90" style={{ transformOrigin: "100px 100px" }}>
          <text x="100" y="94" textAnchor="middle" className="fill-slate-500 text-[11px]">
            {active ? active.label : "Total"}
          </text>
          <text x="100" y="116" textAnchor="middle" className="fill-slate-900 text-[17px] font-bold">
            {active ? formatMoney(active.value, currency, { compact: true }) : center}
          </text>
        </g>
      </svg>
      <ul className="w-full space-y-2">
        {data.map((d, i) => (
          <li
            key={d.label}
            className={cx("flex items-center gap-2 rounded-lg px-2 py-1 text-sm", hover === i && "bg-slate-50")}
            onMouseEnter={() => setHover(i)}
            onMouseLeave={() => setHover(null)}
          >
            <span className="h-3 w-3 shrink-0 rounded-sm" style={{ background: d.color }} />
            <span className="flex-1 text-slate-700">{d.label}</span>
            <span className="text-slate-500 tabular-nums">{Math.round((d.value / total) * 100)}%</span>
            <span className="w-24 text-right font-semibold tabular-nums">{formatMoney(d.value, currency)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function DayBars({ data, currency, startDate }: { data: { day: string; amount: number }[]; currency: string; startDate: string }) {
  const max = Math.max(1, ...data.map((d) => d.amount));
  const avg = data.length ? data.reduce((s, d) => s + d.amount, 0) / data.length : 0;
  return (
    <div>
      <div className="relative flex h-48 items-end gap-1.5 sm:gap-2" role="img" aria-label="Spending per day">
        <div className="absolute inset-x-0 border-t border-dashed border-slate-300" style={{ bottom: `${(avg / max) * 100}%` }}>
          <span className="absolute -top-4 right-0 text-[10px] text-slate-500">avg {formatMoney(Math.round(avg), currency, { compact: true })}</span>
        </div>
        {data.map((d) => {
          const n = Math.round((Date.parse(d.day) - Date.parse(startDate)) / 86_400_000) + 1;
          return (
            <div key={d.day} className="group relative flex h-full flex-1 flex-col justify-end">
              <div
                className={cx("w-full rounded-t-md transition-all", d.amount ? "bg-brand-500 group-hover:bg-brand-600" : "bg-slate-200")}
                style={{ height: `${Math.max(d.amount ? 3 : 1, (d.amount / max) * 100)}%` }}
              />
              <span className="pointer-events-none absolute -top-7 left-1/2 z-10 hidden -translate-x-1/2 rounded-md bg-slate-900 px-2 py-1 text-[11px] whitespace-nowrap text-white group-hover:block">
                {formatMoney(d.amount, currency)}
              </span>
              <span className="mt-1 text-center text-[10px] leading-tight text-slate-500">
                {n >= 1 && data.length <= 14 ? `D${n}` : ""}
                <br />
                <span className="hidden sm:inline">{formatDay(d.day)}</span>
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function PaidVsConsumed({ rows, currency }: { rows: { name: string; color: string; paid: number; consumed: number }[]; currency: string }) {
  const max = Math.max(1, ...rows.flatMap((r) => [r.paid, r.consumed]));
  return (
    <div>
      <div className="mb-3 flex gap-4 text-xs text-slate-500">
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-brand-500" /> Paid
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-accent-500" /> Consumed (their share)
        </span>
      </div>
      <ul className="space-y-3">
        {rows.map((r) => (
          <li key={r.name} className="grid grid-cols-[5.5rem_1fr] items-center gap-3 sm:grid-cols-[7rem_1fr]">
            <span className="truncate text-sm font-medium">{r.name}</span>
            <div className="space-y-1">
              {[
                { v: r.paid, c: "bg-brand-500" },
                { v: r.consumed, c: "bg-accent-500" },
              ].map((b, i) => (
                <div key={i} className="flex items-center gap-2">
                  <div className="h-3 flex-1 rounded-full bg-slate-100">
                    <div className={cx("h-full rounded-full", b.c)} style={{ width: `${(b.v / max) * 100}%` }} />
                  </div>
                  <span className="w-20 text-right text-xs text-slate-600 tabular-nums">{formatMoney(b.v, currency, { compact: b.v >= 1_000_000_00 })}</span>
                </div>
              ))}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
