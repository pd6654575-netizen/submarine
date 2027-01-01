"use client";

import { useMemo, useState } from "react";
import {
  COL_LABELS,
  GRID_SIZE,
  ROW_LABELS,
  canPlaceShip,
  coordKey,
  formatUavRange,
  inBounds,
} from "@/lib/engine";
import type {
  Coord,
  Orientation,
  PlacedShip,
  ShipId,
  ShotRecord,
  UavScanRecord,
} from "@/lib/types";
import SubmarineHull from "./SubmarineHull";

interface OceanGridProps {
  title: string;
  subtitle?: string;
  ships: PlacedShip[];
  sunkShipIds?: ShipId[];
  shots: ShotRecord[];
  uavScans?: UavScanRecord[];
  interactive?: boolean;
  mode?: "view" | "place" | "fire" | "uav";
  /** Ship being placed during placement phase */
  placingShip?: { id: ShipId; size: number; orientation: Orientation } | null;
  noTouch?: boolean;
  selectedShipId?: ShipId | null;
  highlightCells?: Coord[];
  shake?: boolean;
  onCellClick?: (row: number, col: number) => void;
  onShipClick?: (ship: PlacedShip) => void;
  onContextRotate?: () => void;
  accent?: "emerald" | "sky" | "amber";
  badgeText?: string;
  /** Compact max board size on short mobile screens so whole game fits in 100dvh */
  maxBoardClass?: string;
}

export default function OceanGrid({
  title,
  subtitle,
  ships,
  sunkShipIds = [],
  shots,
  uavScans = [],
  interactive = false,
  mode = "view",
  placingShip = null,
  noTouch = false,
  selectedShipId = null,
  highlightCells = [],
  shake = false,
  onCellClick,
  onShipClick,
  onContextRotate,
  accent = "emerald",
  badgeText,
  maxBoardClass = "max-w-[min(100%,440px,calc(100dvh-235px))] lg:max-w-[440px]",
}: OceanGridProps) {
  const [hover, setHover] = useState<Coord | null>(null);

  const shotMap = useMemo(() => {
    const map = new Map<string, ShotRecord>();
    for (const s of shots) {
      map.set(coordKey(s.row, s.col), s);
    }
    return map;
  }, [shots]);

  const highlightSet = useMemo(() => {
    return new Set(highlightCells.map((c) => coordKey(c.row, c.col)));
  }, [highlightCells]);

  const lastShot = shots.length > 0 ? shots[shots.length - 1] : null;

  const previewShip = useMemo<{ ship: PlacedShip; valid: boolean } | null>(() => {
    if (mode !== "place" || !placingShip || !hover) return null;
    const candidate: PlacedShip = {
      id: placingShip.id,
      row: hover.row,
      col: hover.col,
      size: placingShip.size,
      orientation: placingShip.orientation,
    };
    const valid = canPlaceShip(candidate, ships, noTouch);
    return { ship: candidate, valid };
  }, [mode, placingShip, hover, ships, noTouch]);

  const uavCoverage = useMemo(() => {
    const map = new Map<string, boolean>();
    for (const scan of uavScans) {
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          const r = scan.row + dr;
          const c = scan.col + dc;
          if (inBounds(r, c)) {
            const key = coordKey(r, c);
            map.set(key, Boolean(map.get(key) || scan.detected));
          }
        }
      }
    }
    return map;
  }, [uavScans]);

  const borderGlow =
    accent === "sky"
      ? "border-sky-400/25 shadow-[0_0_40px_rgba(56,189,248,0.08)]"
      : accent === "amber"
      ? "border-amber-400/35 shadow-[0_0_40px_rgba(245,158,11,0.12)]"
      : "border-emerald-400/25 shadow-[0_0_40px_rgba(34,243,196,0.08)]";

  const titleColor =
    accent === "sky"
      ? "text-sky-300"
      : accent === "amber"
      ? "text-amber-300"
      : "text-emerald-300";

  const sunkSet = useMemo(() => new Set(sunkShipIds), [sunkShipIds]);

  return (
    <div
      className={`glass-panel rounded-2xl p-2 sm:p-3.5 lg:p-4 ${borderGlow} ${
        shake ? "animate-board-shake" : ""
      }`}
      onContextMenu={(e) => {
        if (mode === "place" && onContextRotate) {
          e.preventDefault();
          onContextRotate();
        }
      }}
      onMouseLeave={() => setHover(null)}
    >
      {/* Header */}
      <div className="mb-1.5 flex items-center justify-between gap-2 sm:mb-2.5">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 sm:gap-2">
            <span
              className={`h-2 w-2 shrink-0 rounded-full ${
                accent === "sky"
                  ? "bg-sky-400 shadow-[0_0_8px_#38bdf8]"
                  : accent === "amber"
                  ? "bg-amber-400 shadow-[0_0_8px_#f59e0b]"
                  : "bg-emerald-400 shadow-[0_0_8px_#22f3c4]"
              }`}
            />
            <h3 className={`truncate text-xs font-semibold tracking-wide uppercase sm:text-sm ${titleColor}`}>
              {title}
            </h3>
          </div>
          {subtitle && (
            <p className="mt-0.5 hidden truncate text-[11px] text-slate-400 sm:block">
              {subtitle}
            </p>
          )}
        </div>
        {badgeText && (
          <span className="font-mono-tech shrink-0 rounded-full border border-slate-700/80 bg-slate-900/80 px-2 py-0.5 text-[10px] text-slate-200 sm:px-2.5 sm:text-[11px]">
            {badgeText}
          </span>
        )}
      </div>

      {/* Board wrapper */}
      <div className={`relative mx-auto w-full select-none ${maxBoardClass}`}>
        <div className="grid grid-cols-[18px_1fr] gap-0.5 sm:grid-cols-[22px_1fr] sm:gap-1 lg:grid-cols-[24px_1fr]">
          {/* Empty top-left corner */}
          <div className="font-mono-tech flex items-center justify-center text-[10px] text-slate-500">
            {hover ? `${COL_LABELS[hover.col]}${hover.row + 1}` : ""}
          </div>

          {/* Column labels A-J */}
          <div className="grid grid-cols-10">
            {COL_LABELS.map((colLabel, ci) => (
              <div
                key={colLabel}
                className={`font-mono-tech flex h-5 items-center justify-center text-[10px] font-semibold transition-colors sm:text-[11px] ${
                  hover?.col === ci ? "text-emerald-300" : "text-slate-400/85"
                }`}
              >
                {colLabel}
              </div>
            ))}
          </div>

          {/* Row labels 1-10 */}
          <div className="grid grid-rows-10">
            {ROW_LABELS.map((rowLabel, ri) => (
              <div
                key={rowLabel}
                className={`font-mono-tech flex items-center justify-center text-[10px] font-semibold transition-colors sm:text-[11px] ${
                  hover?.row === ri ? "text-emerald-300" : "text-slate-400/85"
                }`}
              >
                {rowLabel}
              </div>
            ))}
          </div>

          {/* 10x10 Grid */}
          <div className="relative aspect-square w-full overflow-hidden rounded-lg border border-cyan-400/25 bg-[#03101a] shadow-inner">
            {/* Subtle radar crosshair ring decor */}
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center opacity-25">
              <div className="h-[72%] w-[72%] rounded-full border border-emerald-400/25" />
              <div className="absolute h-[42%] w-[42%] rounded-full border border-emerald-400/25" />
            </div>

            {/* Interactive cells layer */}
            <div className="grid h-full w-full grid-cols-10 grid-rows-10">
              {Array.from({ length: GRID_SIZE * GRID_SIZE }, (_, idx) => {
                const row = Math.floor(idx / GRID_SIZE);
                const col = idx % GRID_SIZE;
                const key = coordKey(row, col);
                const isHovered = hover?.row === row && hover?.col === col;
                const isCrosshair =
                  interactive && hover !== null && (hover.row === row || hover.col === col);
                const isUavHover =
                  mode === "uav" &&
                  interactive &&
                  hover !== null &&
                  Math.abs(hover.row - row) <= 1 &&
                  Math.abs(hover.col - col) <= 1;
                const uavDetected = uavCoverage.get(key);
                const isHighlighted = highlightSet.has(key);
                const shot = shotMap.get(key);

                return (
                  <button
                    key={key}
                    type="button"
                    aria-label={`${title} ${COL_LABELS[col]}${row + 1}`}
                    onMouseEnter={() => setHover({ row, col })}
                    onClick={() => {
                      if (!interactive) return;
                      if (mode === "place" && onShipClick) {
                        const hitShip = ships.find((s) => {
                          if (s.orientation === "H") {
                            return s.row === row && col >= s.col && col < s.col + s.size;
                          }
                          return s.col === col && row >= s.row && row < s.row + s.size;
                        });
                        if (hitShip) {
                          onShipClick(hitShip);
                          return;
                        }
                      }
                      onCellClick?.(row, col);
                    }}
                    className={`cell-water relative border-[0.5px] border-cyan-400/15 transition-colors focus:outline-none ${
                      interactive && (mode === "fire" || mode === "uav" || mode === "place")
                        ? mode === "uav"
                          ? "cursor-crosshair"
                          : shot && mode === "fire"
                          ? "cursor-default"
                          : "cursor-crosshair"
                        : "cursor-default"
                    } ${isCrosshair ? "!bg-cyan-400/[0.06]" : ""} ${
                      isUavHover
                        ? "!bg-amber-400/20 ring-1 ring-inset ring-amber-300/70"
                        : ""
                    } ${
                      uavDetected !== undefined && !shot
                        ? uavDetected
                          ? "!bg-amber-400/14"
                          : "!bg-slate-600/15"
                        : ""
                    } ${isHighlighted ? "animate-tutor-glow z-10" : ""}`}
                  >
                    {/* Hover reticle */}
                    {interactive && isHovered && mode === "fire" && !shot && (
                      <span className="pointer-events-none absolute inset-0.5 rounded-sm border border-emerald-300/80 shadow-[inset_0_0_8px_rgba(34,243,196,0.35)]" />
                    )}
                  </button>
                );
              })}
            </div>

            {/* Submarine hulls layer */}
            <div className="pointer-events-none absolute inset-0">
              {ships.map((ship) => {
                const isVertical = ship.orientation === "V";
                const leftPct = (ship.col / GRID_SIZE) * 100;
                const topPct = (ship.row / GRID_SIZE) * 100;
                const widthPct = ((isVertical ? 1 : ship.size) / GRID_SIZE) * 100;
                const heightPct = ((isVertical ? ship.size : 1) / GRID_SIZE) * 100;

                return (
                  <div
                    key={ship.id}
                    className="absolute transition-all duration-200"
                    style={{
                      left: `${leftPct}%`,
                      top: `${topPct}%`,
                      width: `${widthPct}%`,
                      height: `${heightPct}%`,
                    }}
                  >
                    <SubmarineHull
                      ship={ship}
                      sunk={sunkSet.has(ship.id)}
                      selected={selectedShipId === ship.id}
                    />
                  </div>
                );
              })}

              {/* Placement ghost preview */}
              {previewShip && (() => {
                const s = previewShip.ship;
                const isVertical = s.orientation === "V";
                const leftPct = (s.col / GRID_SIZE) * 100;
                const topPct = (s.row / GRID_SIZE) * 100;
                const widthPct = ((isVertical ? 1 : s.size) / GRID_SIZE) * 100;
                const heightPct = ((isVertical ? s.size : 1) / GRID_SIZE) * 100;

                return (
                  <div
                    className="absolute z-20"
                    style={{
                      left: `${leftPct}%`,
                      top: `${topPct}%`,
                      width: `${widthPct}%`,
                      height: `${heightPct}%`,
                    }}
                  >
                    <SubmarineHull
                      ship={s}
                      preview={previewShip.valid ? "valid" : "invalid"}
                    />
                  </div>
                );
              })()}
            </div>

            {/* UAV 3x3 scan overlays & badges (badge z-30 so shot markers don't obscure it) */}
            <div className="pointer-events-none absolute inset-0 z-10">
              {uavScans.map((scan, i) => {
                const left = ((scan.col - 1) / GRID_SIZE) * 100;
                const top = ((scan.row - 1) / GRID_SIZE) * 100;
                const width =
                  ((Math.min(GRID_SIZE - 1, scan.col + 1) - Math.max(0, scan.col - 1) + 1) /
                    GRID_SIZE) *
                  100;
                const height =
                  ((Math.min(GRID_SIZE - 1, scan.row + 1) - Math.max(0, scan.row - 1) + 1) /
                    GRID_SIZE) *
                  100;
                return (
                  <div
                    key={`uav-${i}-${scan.row}-${scan.col}`}
                    className={`absolute rounded-md border ${
                      scan.detected
                        ? "border-amber-400/80 bg-amber-400/10 shadow-[0_0_20px_rgba(245,158,11,0.28)]"
                        : "border-slate-400/40 bg-slate-400/5"
                    }`}
                    style={{
                      left: `${Math.max(0, left)}%`,
                      top: `${Math.max(0, top)}%`,
                      width: `${width}%`,
                      height: `${height}%`,
                    }}
                    title={`UAV ${formatUavRange(scan.row, scan.col)}: ${scan.detected ? `${scan.contacts} sel terdeteksi` : "Bersih"}`}
                  />
                );
              })}
            </div>

            <div className="pointer-events-none absolute inset-0 z-30">
              {uavScans.map((scan, i) => {
                const leftPct = (Math.max(0, scan.col - 1) / GRID_SIZE) * 100;
                const topPct = (Math.max(0, scan.row - 1) / GRID_SIZE) * 100;
                const widthPct =
                  ((Math.min(GRID_SIZE - 1, scan.col + 1) - Math.max(0, scan.col - 1) + 1) /
                    GRID_SIZE) *
                  100;
                return (
                  <div
                    key={`uav-badge-${i}-${scan.row}-${scan.col}`}
                    className="absolute flex justify-end p-0.5"
                    style={{
                      left: `${leftPct}%`,
                      top: `${topPct}%`,
                      width: `${widthPct}%`,
                    }}
                  >
                    <span
                      className={`font-mono-tech rounded px-1 py-[1px] text-[9px] font-bold shadow-md sm:text-[10px] ${
                        scan.detected
                          ? "bg-amber-400 text-slate-950"
                          : "bg-slate-800/95 text-slate-200 border border-slate-500/40"
                      }`}
                    >
                      {scan.detected ? `UAV:${scan.contacts}` : "0"}
                    </span>
                  </div>
                );
              })}
            </div>

            {/* Shot markers layer */}
            <div className="pointer-events-none absolute inset-0 z-20">
              {shots.map((shot) => {
                const leftPct = (shot.col / GRID_SIZE) * 100;
                const topPct = (shot.row / GRID_SIZE) * 100;
                const isLast =
                  lastShot &&
                  lastShot.row === shot.row &&
                  lastShot.col === shot.col &&
                  lastShot.turn === shot.turn;

                return (
                  <div
                    key={`shot-${shot.row}-${shot.col}`}
                    className="absolute flex items-center justify-center"
                    style={{
                      left: `${leftPct}%`,
                      top: `${topPct}%`,
                      width: `${100 / GRID_SIZE}%`,
                      height: `${100 / GRID_SIZE}%`,
                    }}
                  >
                    {shot.result === "miss" ? (
                      <div className="relative flex h-full w-full items-center justify-center">
                        {isLast && (
                          <span className="animate-water-splash absolute h-5 w-5 rounded-full border-2 border-sky-300/80" />
                        )}
                        <span className="h-2.5 w-2.5 rounded-full border border-sky-200/70 bg-sky-300/40 shadow-[0_0_6px_rgba(125,211,252,0.5)] sm:h-3 sm:w-3" />
                      </div>
                    ) : (
                      <div className="animate-hit-burst relative flex h-full w-full items-center justify-center">
                        <span
                          className={`absolute inset-1 rounded-full blur-[3px] ${
                            shot.result === "sunk"
                              ? "bg-rose-500/55"
                              : "bg-orange-500/45"
                          }`}
                        />
                        <span
                          className={`relative flex h-5 w-5 items-center justify-center rounded-full border-2 sm:h-6 sm:w-6 ${
                            shot.result === "sunk"
                              ? "border-rose-300 bg-rose-600/90 shadow-[0_0_12px_rgba(251,78,88,0.85)]"
                              : "border-amber-200 bg-orange-500/90 shadow-[0_0_10px_rgba(249,115,22,0.8)]"
                          } ${isLast ? "ring-2 ring-white/80" : ""}`}
                        >
                          <span className="h-1.5 w-1.5 rounded-full bg-white" />
                        </span>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
