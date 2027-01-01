"use client";

import { FLEET_SPECS } from "@/lib/engine";
import type { ShipId } from "@/lib/types";

interface FleetStatusProps {
  title: string;
  sunkShipIds: ShipId[];
  compact?: boolean;
  /** Shows single compact row on mobile (<lg) and full list on desktop (lg+) */
  mobileStrip?: boolean;
}

export default function FleetStatus({
  title,
  sunkShipIds,
  compact = false,
  mobileStrip = false,
}: FleetStatusProps) {
  const sunkSet = new Set(sunkShipIds);
  const aliveCount = FLEET_SPECS.length - sunkSet.size;

  return (
    <div
      className={`glass-panel rounded-xl ${
        mobileStrip ? "p-2 lg:p-3" : "p-3"
      }`}
    >
      <div
        className={`flex items-center justify-between gap-2 ${
          mobileStrip ? "mb-1.5 lg:mb-2" : "mb-2"
        }`}
      >
        <span className="text-[10px] font-semibold tracking-wider text-slate-300 uppercase lg:text-[11px]">
          {title}
        </span>
        <span className="font-mono-tech text-[10px] text-emerald-300 lg:text-[11px]">
          {aliveCount}/{FLEET_SPECS.length} Aktif
        </span>
      </div>

      {/* Mobile compact strip */}
      {mobileStrip && (
        <div className="grid grid-cols-5 gap-1 lg:hidden">
          {FLEET_SPECS.map((ship) => {
            const isSunk = sunkSet.has(ship.id);
            return (
              <div
                key={ship.id}
                title={`${ship.name} (${ship.size})`}
                className={`flex flex-col items-center justify-center gap-0.5 rounded-lg border px-1 py-1 ${
                  isSunk
                    ? "border-rose-500/35 bg-rose-950/35 opacity-55"
                    : "border-slate-700/70 bg-slate-900/60"
                }`}
              >
                <span
                  className={`max-w-full truncate text-[9px] font-medium ${
                    isSunk ? "text-rose-300 line-through" : "text-slate-200"
                  }`}
                >
                  {ship.name.slice(0, 4)}
                </span>
                <div className="flex items-center gap-[2px]">
                  {Array.from({ length: ship.size }, (_, i) => (
                    <span
                      key={i}
                      className={`h-1.5 w-1.5 rounded-[2px] ${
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
      )}

      {/* Full list (always on desktop, or when mobileStrip is false) */}
      <div
        className={`${
          mobileStrip ? "hidden lg:grid" : "grid"
        } gap-1.5 ${
          compact ? "grid-cols-1" : "grid-cols-1 sm:grid-cols-5 lg:grid-cols-1"
        }`}
      >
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
