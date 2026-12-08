"use client";

import "leaflet/dist/leaflet.css";
import type { LatLngExpression } from "leaflet";
import { CircleMarker, MapContainer, Polyline, TileLayer, Tooltip, useMap } from "react-leaflet";
import { useEffect } from "react";
import type { Stop } from "@/lib/types";

function FitBounds({ points }: { points: [number, number][] }) {
  const map = useMap();
  useEffect(() => {
    if (points.length) map.fitBounds(points, { padding: [30, 30], maxZoom: 10 });
  }, [map, points]);
  return null;
}

/** Route map using free OpenStreetMap tiles (no API key). Legs are coloured/dashed by travel mode. */
export default function RouteMap({ stops }: { stops: Stop[] }) {
  const located = stops.filter((s) => s.lat != null && s.lng != null);
  const points = located.map((s) => [s.lat!, s.lng!] as [number, number]);
  const legs: { from: Stop; to: Stop }[] = [];
  for (let i = 0; i < located.length - 1; i++) legs.push({ from: located[i], to: located[i + 1] });
  const dash: Record<string, string | undefined> = { flight: "2 8", train: "10 6", walk: "1 6", ferry: "6 6" };
  const color: Record<string, string> = {
    flight: "#0ea5e9",
    train: "#8b5cf6",
    bus: "#f97316",
    car: "#4f46e5",
    bike: "#10b981",
    walk: "#64748b",
    ferry: "#06b6d4",
    other: "#64748b",
  };

  return (
    <MapContainer center={points[0] as LatLngExpression} zoom={6} scrollWheelZoom={false} className="z-0 h-72 w-full lg:h-[28rem]">
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      <FitBounds points={points} />
      {legs.map(({ from, to }) => {
        const mode = from.modeToNext ?? "car";
        return (
          <Polyline
            key={`${from.id}-${to.id}`}
            positions={[
              [from.lat!, from.lng!],
              [to.lat!, to.lng!],
            ]}
            pathOptions={{ color: color[mode], weight: 4, dashArray: dash[mode], opacity: 0.85 }}
          >
            <Tooltip sticky>
              {from.name} → {to.name}: {mode}
            </Tooltip>
          </Polyline>
        );
      })}
      {located.map((s, i) => (
        <CircleMarker
          key={s.id}
          center={[s.lat!, s.lng!]}
          radius={i === 0 || i === located.length - 1 ? 9 : 7}
          pathOptions={{ color: "#fff", weight: 3, fillColor: i === 0 || i === located.length - 1 ? "#4f46e5" : "#f97316", fillOpacity: 1 }}
        >
          <Tooltip direction="top" offset={[0, -8]} permanent={located.length <= 6}>
            {s.name}
          </Tooltip>
        </CircleMarker>
      ))}
    </MapContainer>
  );
}
