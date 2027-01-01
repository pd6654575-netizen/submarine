"use client";

import { FLEET_SPECS } from "@/lib/engine";
import type { ShipId } from "@/lib/types";

interface FleetStatusProps {
  title: string;
  sunkShipIds: ShipId[];
  compact?: boolean;
}

export default function FleetStatus({
  title,
  sunkShipIds,
  compact = false,
}: FleetStatusProps) {
  const sunkSet = new Set(sunkShipIds);
  const aliveCount = FLEET_SPECS.length - sunkSet.size;

  return (
    <div className="glass-panel rounded-xl p-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="text-[11px] font-semibold tracking-wider text-slate-300 uppercase">
          {title}
        </span>
        <span className="font-mono-tech text-[11px] text-emerald-300">
          {aliveCount}/{FLEET_SPECS.length} Aktif
        </span>
      </div>
      <div className={`grid gap-1.5 ${compact ? "grid-cols-1" : "grid-cols-1 sm:grid-cols-5 lg:grid-cols-1"}`}>
        {FLEET_SPECS.map((ship) => {
          const isSunk = sunkSet.has(ship.id);
          return (
            <div
              key={ship.id}
              className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 transition-all ${
                isSunk
                  ? "border-rose-500/30 bg-rose-950/30 opacity-60"
                  : "border-slate-700/60 bg-slate-900/50"
              }`}
            >
              <div className="min-w-0">
                <div
                  className={`truncate text-xs font-medium ${
                    isSunk ? "text-rose-300 line-through" : "text-slate-100"
                  }`}
                >
                  {ship.name}
                </div>
                <div className="font-mono-tech text-[10px] text-slate-400">
                  {ship.code}
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                {Array.from({ length: ship.size }, (_, i) => (
                  <span
                    key={i}
                    className={`h-2 w-2 rounded-sm ${
                      isSunk ? "bg-rose-500/70" : ""
                    }`}
                    style={isSunk ? undefined : { backgroundColor: ship.accent }}
                  />
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
