"use client";

import { useId } from "react";
import { getShipSpec } from "@/lib/engine";
import type { PlacedShip } from "@/lib/types";

interface SubmarineHullProps {
  ship: PlacedShip;
  sunk?: boolean;
  preview?: "valid" | "invalid";
  selected?: boolean;
}

export default function SubmarineHull({
  ship,
  sunk = false,
  preview,
  selected = false,
}: SubmarineHullProps) {
  const reactId = useId();
  const gradId = `hull-grad-${reactId.replace(/[:]/g, "")}`;
  const spec = getShipSpec(ship.id);
  const isVertical = ship.orientation === "V";

  // SVG viewBox oriented horizontally (length = ship.size * 100, height = 100)
  const w = ship.size * 100;
  const h = 100;

  const hullFill = preview
    ? preview === "valid"
      ? "rgba(34, 243, 196, 0.34)"
      : "rgba(251, 78, 88, 0.34)"
    : sunk
    ? "#2a1216"
    : "#102838";

  const hullStroke = preview
    ? preview === "valid"
      ? "#22f3c4"
      : "#fb4e58"
    : sunk
    ? "#fb4e58"
    : selected
    ? "#fde047"
    : spec.accent;

  const sailFill = preview
    ? hullStroke
    : sunk
    ? "#591c22"
    : "#1b3f54";

  const bowX = w - 16;
  const sternX = 20;
  const sailX = w * 0.56;
  const sailW = Math.min(72, Math.max(46, w * 0.16));

  return (
    <div
      className="pointer-events-none absolute inset-0 flex items-center justify-center"
      style={{
        opacity: preview ? 0.85 : 1,
      }}
    >
      <svg
        viewBox={`0 0 ${w} ${h}`}
        className={`h-full w-full drop-shadow-[0_2px_8px_rgba(0,0,0,0.65)] ${
          sunk ? "drop-shadow-[0_0_10px_rgba(251,78,88,0.5)]" : ""
        }`}
        style={{
          transform: isVertical ? "rotate(90deg)" : undefined,
          // Adjust dimensions when rotated 90deg inside a vertical rectangle container
          width: isVertical ? `${ship.size * 100}%` : "100%",
          height: isVertical ? `${100 / ship.size}%` : "100%",
          maxWidth: "none",
          maxHeight: "none",
          flexShrink: 0,
        }}
        preserveAspectRatio="none"
      >
        <defs>
          <linearGradient id={gradId} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor={preview ? hullStroke : sunk ? "#45151b" : "#22485f"} stopOpacity={preview ? 0.45 : 1} />
            <stop offset="50%" stopColor={hullFill} stopOpacity={preview ? 0.3 : 1} />
            <stop offset="100%" stopColor={preview ? hullStroke : sunk ? "#1a090c" : "#0b1e2b"} stopOpacity={preview ? 0.4 : 1} />
          </linearGradient>
        </defs>

        {/* Baling-baling / tail fins */}
        <path
          d={`M ${sternX - 10} 26 L ${sternX + 18} 36 L ${sternX + 18} 64 L ${sternX - 10} 74 Z`}
          fill={sailFill}
          stroke={hullStroke}
          strokeWidth="2.5"
          opacity="0.88"
        />

        {/* Sirip haluan (bow dive planes) */}
        <path
          d={`M ${bowX - 36} 18 L ${bowX - 18} 20 L ${bowX - 12} 80 L ${bowX - 36} 82 L ${bowX - 42} 50 Z`}
          fill={sailFill}
          stroke={hullStroke}
          strokeWidth="2"
          opacity="0.72"
        />

        {/* Lambung utama kapal selam */}
        <path
          d={`M ${sternX} 34 Q ${sternX - 4} 50 ${sternX} 66 L ${bowX - 42} 76 Q ${bowX} 74 ${w - 8} 50 Q ${bowX} 26 ${bowX - 42} 24 Z`}
          fill={`url(#${gradId})`}
          stroke={hullStroke}
          strokeWidth={selected ? "4" : "2.8"}
        />

        {/* Garis dek atas */}
        <line
          x1={sternX + 18}
          y1="50"
          x2={bowX - 24}
          y2="50"
          stroke={hullStroke}
          strokeOpacity="0.32"
          strokeWidth="2"
          strokeDasharray="12 10"
        />

        {/* Palka torpedo */}
        <circle cx={sternX + 36} cy="50" r="6" fill="#07131c" stroke={hullStroke} strokeWidth="2" opacity="0.8" />
        {ship.size >= 4 && (
          <circle cx={sternX + 70} cy="50" r="5" fill="#07131c" stroke={hullStroke} strokeWidth="2" opacity="0.7" />
        )}

        {/* Menara pengawas / Conning Tower (Sail) */}
        <rect
          x={sailX - sailW / 2}
          y="33"
          width={sailW}
          height="34"
          rx="14"
          fill={sailFill}
          stroke={hullStroke}
          strokeWidth="2.5"
        />

        {/* Periskop & indikator */}
        <circle cx={sailX + 6} cy="50" r="6" fill={sunk ? "#fb4e58" : spec.accent} opacity={preview ? 0.6 : 0.9} />
        <line
          x1={sailX - sailW / 2 + 12}
          y1="42"
          x2={sailX - sailW / 2 + 12}
          y2="58"
          stroke={hullStroke}
          strokeWidth="2.5"
          opacity="0.7"
        />

        {/* Tanda retak bila tenggelam */}
        {sunk && (
          <path
            d={`M ${w * 0.36} 24 L ${w * 0.44} 52 L ${w * 0.39} 76 M ${w * 0.68} 26 L ${w * 0.62} 54 L ${w * 0.67} 74`}
            stroke="#fb4e58"
            strokeWidth="4"
            strokeLinecap="round"
            opacity="0.95"
          />
        )}
      </svg>
    </div>
  );
}
