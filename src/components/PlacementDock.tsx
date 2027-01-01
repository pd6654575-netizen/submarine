"use client";

import {
  CheckCircle2,
  RotateCw,
  Shuffle,
  Trash2,
  Anchor,
} from "lucide-react";
import { FLEET_SPECS } from "@/lib/engine";
import type { Orientation, PlacedShip, ShipId } from "@/lib/types";

interface PlacementDockProps {
  fleet: PlacedShip[];
  selectedShipId: ShipId | null;
  orientation: Orientation;
  noTouch: boolean;
  locked?: boolean;
  lockLabel?: string;
  onSelectShip: (id: ShipId) => void;
  onRotate: () => void;
  onRandomize: () => void;
  onClear: () => void;
  onConfirm: () => void;
  onUnlock?: () => void;
}

export default function PlacementDock({
  fleet,
  selectedShipId,
  orientation,
  noTouch,
  locked = false,
  lockLabel = "Kunci Formasi Armada",
  onSelectShip,
  onRotate,
  onRandomize,
  onClear,
  onConfirm,
  onUnlock,
}: PlacementDockProps) {
  const placedIds = new Set(fleet.map((s) => s.id));
  const allPlaced = fleet.length === FLEET_SPECS.length;

  return (
    <div className="glass-panel flex flex-col gap-2 rounded-2xl p-2.5 lg:gap-3 lg:p-4">
      <div className="flex items-center justify-between gap-2 lg:items-start">
        <div className="min-w-0">
          <h3 className="flex items-center gap-1.5 text-xs font-semibold tracking-wide text-emerald-300 uppercase lg:gap-2 lg:text-sm">
            <Anchor className="h-3.5 w-3.5 lg:h-4 lg:w-4" />
            Galangan Armada
            {noTouch && (
              <span className="font-mono-tech rounded bg-amber-500/15 px-1.5 py-0.5 text-[9px] font-medium text-amber-300 normal-case lg:hidden">
                Jarak 1
              </span>
            )}
          </h3>
          <p className="mt-0.5 hidden text-xs text-slate-400 lg:block">
            Pilih kapal lalu klik petak di papan 10×10.{" "}
            {noTouch && (
              <span className="font-medium text-amber-300">
                (Aturan: Tanpa bersentuhan)
              </span>
            )}
          </p>
        </div>
        <span className="font-mono-tech shrink-0 rounded-full border border-emerald-400/30 bg-emerald-400/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-300 lg:px-2.5 lg:text-[11px]">
          {fleet.length}/{FLEET_SPECS.length}
        </span>
      </div>

      {/* Compact mobile chip selector (1 row, zero scrolling!) */}
      <div className="grid grid-cols-5 gap-1 lg:hidden">
        {FLEET_SPECS.map((spec) => {
          const isPlaced = placedIds.has(spec.id);
          const isSelected = selectedShipId === spec.id;
          return (
            <button
              key={spec.id}
              type="button"
              disabled={locked}
              onClick={() => onSelectShip(spec.id)}
              className={`flex flex-col items-center justify-center gap-0.5 rounded-lg border px-1 py-1.5 text-center transition-all ${
                locked
                  ? "cursor-not-allowed border-slate-700/60 bg-slate-900/40 opacity-65"
                  : isSelected
                  ? "border-amber-300/85 bg-amber-400/15 shadow-[0_0_12px_rgba(245,158,11,0.2)]"
                  : isPlaced
                  ? "border-emerald-400/40 bg-emerald-500/10"
                  : "border-slate-700/70 bg-slate-900/60"
              }`}
            >
              <span className="flex items-center gap-0.5 text-[9px] font-semibold text-slate-100">
                {spec.name.slice(0, 4)}
                {isPlaced && <CheckCircle2 className="h-2.5 w-2.5 text-emerald-400" />}
              </span>
              <div className="flex items-center gap-[2px]">
                {Array.from({ length: spec.size }, (_, i) => (
                  <span
                    key={i}
                    className="h-1.5 w-1.5 rounded-[2px]"
                    style={{
                      backgroundColor: isSelected
                        ? "#fbbf24"
                        : isPlaced
                        ? spec.accent
                        : "rgba(148,163,184,0.35)",
                    }}
                  />
                ))}
              </div>
            </button>
          );
        })}
      </div>

      {/* Full desktop ship list */}
      <div className="hidden gap-2 lg:grid lg:grid-cols-1">
        {FLEET_SPECS.map((spec) => {
          const isPlaced = placedIds.has(spec.id);
          const isSelected = selectedShipId === spec.id;
          return (
            <button
              key={spec.id}
              type="button"
              disabled={locked}
              onClick={() => onSelectShip(spec.id)}
              className={`flex items-center justify-between gap-3 rounded-xl border px-3 py-2.5 text-left transition-all ${
                locked
                  ? "cursor-not-allowed border-slate-700/60 bg-slate-900/40 opacity-65"
                  : isSelected
                  ? "border-amber-300/80 bg-amber-400/10 shadow-[0_0_18px_rgba(245,158,11,0.18)]"
                  : isPlaced
                  ? "border-emerald-400/35 bg-emerald-500/10 hover:border-emerald-400/60"
                  : "border-slate-700/70 bg-slate-900/60 hover:border-cyan-400/50 hover:bg-slate-800/70"
              }`}
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="truncate text-sm font-semibold text-slate-100">
                    {spec.name}
                  </span>
                  {isPlaced && (
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                  )}
                </div>
                <div className="font-mono-tech text-[10px] text-slate-400">
                  {spec.code} • {spec.size} petak
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                {Array.from({ length: spec.size }, (_, i) => (
                  <span
                    key={i}
                    className="h-3 w-3 rounded-[3px] border border-white/15"
                    style={{
                      backgroundColor: isSelected
                        ? "#fbbf24"
                        : isPlaced
                        ? spec.accent
                        : "rgba(148,163,184,0.3)",
                    }}
                  />
                ))}
              </div>
            </button>
          );
        })}
      </div>

      {/* Controls */}
      <div className="grid grid-cols-3 gap-1.5 lg:gap-2">
        <button
          type="button"
          disabled={locked}
          onClick={onRotate}
          className="flex flex-row items-center justify-center gap-1 rounded-xl border border-cyan-400/30 bg-cyan-500/10 px-2 py-2 text-[11px] font-medium text-cyan-200 transition hover:bg-cyan-500/20 disabled:cursor-not-allowed disabled:opacity-40 lg:flex-col"
        >
          <RotateCw className="h-3.5 w-3.5 lg:h-4 lg:w-4" />
          <span>{orientation === "H" ? "Datar" : "Tegak"}<span className="hidden lg:inline"> (R)</span></span>
        </button>

        <button
          type="button"
          disabled={locked}
          onClick={onRandomize}
          className="flex flex-row items-center justify-center gap-1 rounded-xl border border-emerald-400/30 bg-emerald-500/10 px-2 py-2 text-[11px] font-medium text-emerald-200 transition hover:bg-emerald-500/20 disabled:cursor-not-allowed disabled:opacity-40 lg:flex-col"
        >
          <Shuffle className="h-3.5 w-3.5 lg:h-4 lg:w-4" />
          <span>Acak<span className="hidden lg:inline"> (A)</span></span>
        </button>

        <button
          type="button"
          disabled={locked || fleet.length === 0}
          onClick={onClear}
          className="flex flex-row items-center justify-center gap-1 rounded-xl border border-rose-400/30 bg-rose-500/10 px-2 py-2 text-[11px] font-medium text-rose-200 transition hover:bg-rose-500/20 disabled:cursor-not-allowed disabled:opacity-40 lg:flex-col"
        >
          <Trash2 className="h-3.5 w-3.5 lg:h-4 lg:w-4" />
          <span>Reset</span>
        </button>
      </div>

      {/* Confirm or Unlock */}
      {locked && onUnlock ? (
        <button
          type="button"
          onClick={onUnlock}
          className="w-full rounded-xl border border-amber-400/40 bg-amber-500/15 px-4 py-2 text-xs font-semibold text-amber-200 transition hover:bg-amber-500/25 lg:py-2.5 lg:text-sm"
        >
          Ubah Posisi Formasi
        </button>
      ) : (
        <button
          type="button"
          disabled={!allPlaced}
          onClick={onConfirm}
          className="w-full rounded-xl bg-gradient-to-r from-emerald-500 to-cyan-500 px-4 py-2.5 text-xs font-bold text-slate-950 shadow-[0_0_24px_rgba(34,243,196,0.35)] transition hover:brightness-110 disabled:cursor-not-allowed disabled:from-slate-700 disabled:to-slate-700 disabled:text-slate-400 disabled:shadow-none lg:py-3 lg:text-sm"
        >
          {allPlaced ? lockLabel : `Taruh ${FLEET_SPECS.length - fleet.length} kapal lagi`}
        </button>
      )}
    </div>
  );
}
