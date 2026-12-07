"use client";

import { Check, Copy, Smartphone } from "lucide-react";
import { useMemo } from "react";
import { encode } from "uqr";
import { formatMoney } from "@/lib/format";
import type { Member } from "@/lib/types";
import { upiLink } from "@/lib/upi";
import { Avatar, Sheet, useToast } from "./ui";

/** A QR code drawn as one SVG path (no innerHTML). */
function QrCode({ text, size = 208 }: { text: string; size?: number }) {
  const { d, n } = useMemo(() => {
    const qr = encode(text, { ecc: "M", border: 2 });
    let path = "";
    qr.data.forEach((row, y) => row.forEach((on, x) => on && (path += `M${x} ${y}h1v1h-1z`)));
    return { d: path, n: qr.size };
  }, [text]);
  return (
    <svg width={size} height={size} viewBox={`0 0 ${n} ${n}`} shapeRendering="crispEdges" role="img" aria-label="UPI payment QR code">
      <rect width={n} height={n} fill="#fff" />
      <path d={d} fill="#0f172a" />
    </svg>
  );
}

/**
 * "Pay via UPI": opens the payer's UPI app with payee, amount and note filled in. On a laptop,
 * the QR code can be scanned with any UPI app instead. The payment itself happens in the UPI app,
 * so afterwards the user records it with "I've paid - mark as paid".
 */
export function UpiPaySheet({
  from,
  to,
  amount,
  tripName,
  isDemo,
  meId,
  onMarkPaid,
  onClose,
}: {
  from: Member;
  to: Member & { upiId: string };
  amount: number;
  tripName: string;
  isDemo: boolean;
  meId: string;
  onMarkPaid: () => void;
  onClose: () => void;
}) {
  const toast = useToast();
  const link = upiLink({ upiId: to.upiId, name: to.name, amount, note: `TripSplit ${tripName}` });
  const payer = from.id === meId ? "You" : from.name;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(to.upiId);
      toast("UPI ID copied");
    } catch {
      toast("Couldn't copy - select and copy it manually.", "error");
    }
  };

  return (
    <Sheet open onClose={onClose} title="Pay via UPI">
      <div className="grid gap-4">
        <div className="flex items-center gap-3 rounded-2xl bg-slate-50 p-3">
          <Avatar name={to.name} color={to.color} size={40} />
          <div className="min-w-0 flex-1">
            <p className="text-sm text-slate-500">
              {payer} pay{from.id === meId ? "" : "s"} <b className="text-slate-900">{to.id === meId ? "you" : to.name}</b>
            </p>
            <p className="truncate font-mono text-sm text-slate-700">{to.upiId}</p>
          </div>
          <p className="text-xl font-bold tabular-nums">{formatMoney(amount, "INR")}</p>
        </div>

        <a className="btn-primary py-3" href={link}>
          <Smartphone className="h-4 w-4" /> Open UPI app
        </a>

        <div className="flex flex-col items-center gap-2 rounded-2xl border border-slate-200 p-4">
          <QrCode text={link} />
          <p className="text-center text-xs text-slate-500">On a laptop? Scan this with GPay, PhonePe, Paytm or any UPI app. The amount is filled in.</p>
        </div>

        <button className="btn-outline" onClick={copy}>
          <Copy className="h-4 w-4" /> Copy UPI ID
        </button>

        {isDemo && (
          <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-800">
            Demo trip: {to.upiId} is not a real UPI ID, so your UPI app will refuse it and no money moves.
          </p>
        )}

        <div className="border-t border-slate-100 pt-4">
          <p className="mb-2 text-sm text-slate-500">
            TripSplit can&apos;t see your bank. Once the payment goes through, record it so everyone&apos;s balance updates.
          </p>
          <button
            className="btn-outline w-full"
            onClick={() => {
              onClose();
              onMarkPaid();
            }}
          >
            <Check className="h-4 w-4" /> I&apos;ve paid - mark as paid
          </button>
        </div>
      </div>
    </Sheet>
  );
}
