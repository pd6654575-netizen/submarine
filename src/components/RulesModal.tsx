"use client";

import { Crosshair, Radar, ShieldAlert, Trophy, X } from "lucide-react";
import { FLEET_SPECS } from "@/lib/engine";

interface RulesModalProps {
  open: boolean;
  onClose: () => void;
}

export default function RulesModal({ open, onClose }: RulesModalProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="glass-panel max-h-[88vh] w-full max-w-xl overflow-y-auto rounded-2xl border-emerald-400/30 p-5 sm:p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold text-emerald-300">
              Panduan Operasi Submarine
            </h2>
            <p className="text-xs text-slate-400">
              Aturan tempur 10×10, armada, sonar, & pintasan
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup panduan"
            className="rounded-lg border border-slate-700/80 p-1.5 text-slate-400 transition hover:border-slate-500 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 text-sm text-slate-300">
          <div className="rounded-xl border border-slate-800 bg-slate-950/50 p-3.5">
            <h3 className="mb-1.5 flex items-center gap-2 font-semibold text-white">
              <Trophy className="h-4 w-4 text-amber-300" />
              Tujuan Utama
            </h3>
            <p className="text-xs leading-relaxed text-slate-300">
              Sembunyikan 5 kapal selammu di grid 10×10 (<span className="font-mono-tech">A1–J10</span>).
              Pemain pertama yang menenggelamkan seluruh <strong>17 petak</strong> armada lawan
              memenangkan pertempuran!
            </p>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-950/50 p-3.5">
            <h3 className="mb-2 flex items-center gap-2 font-semibold text-white">
              <Crosshair className="h-4 w-4 text-emerald-300" />
              Susunan Armada (5 Kapal Selam)
            </h3>
            <div className="space-y-1.5">
              {FLEET_SPECS.map((s) => (
                <div
                  key={s.id}
                  className="flex items-center justify-between text-xs"
                >
                  <span className="text-slate-200">
                    <strong>{s.name}</strong>{" "}
                    <span className="font-mono-tech text-[10px] text-slate-400">
                      ({s.code})
                    </span>
                  </span>
                  <span className="flex items-center gap-1">
                    {Array.from({ length: s.size }, (_, i) => (
                      <span
                        key={i}
                        className="h-2.5 w-2.5 rounded-sm"
                        style={{ backgroundColor: s.accent }}
                      />
                    ))}
                    <span className="font-mono-tech ml-1.5 w-8 text-right text-[11px] text-slate-400">
                      {s.size} sel
                    </span>
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-slate-800 bg-slate-950/50 p-3">
              <h4 className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-amber-300">
                <Radar className="h-3.5 w-3.5" />
                UAV Recon 3×3 (3×)
              </h4>
              <p className="text-[11px] leading-relaxed text-slate-400">
                Bila aktif, tiap pemain punya <strong>3× UAV Recon</strong> untuk memindai
                area 3×3. UAV memberi tahu apakah ada kapal selam di jangkauan tersebut
                beserta jumlah selnya tanpa menghabiskan giliran tembak!
              </p>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-950/50 p-3">
              <h4 className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-sky-300">
                <ShieldAlert className="h-3.5 w-3.5" />
                Anti-Curang (Fog of War)
              </h4>
              <p className="text-[11px] leading-relaxed text-slate-400">
                Pada mode <strong>Classic Online</strong>, posisi kapal lawan disembunyikan
                sepenuhnya di server dan hanya dikirim ke layar setelah kapal tersebut tenggelam.
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-950/50 p-3">
            <h4 className="mb-1.5 text-xs font-semibold text-white">Pintasan Keyboard</h4>
            <div className="grid grid-cols-2 gap-1.5 text-[11px] text-slate-400">
              <div><kbd className="font-mono-tech rounded bg-slate-800 px-1.5 py-0.5 text-emerald-300">R</kbd> Putar kapal (H/V)</div>
              <div><kbd className="font-mono-tech rounded bg-slate-800 px-1.5 py-0.5 text-emerald-300">A</kbd> Acak armada</div>
              <div><kbd className="font-mono-tech rounded bg-slate-800 px-1.5 py-0.5 text-emerald-300">S</kbd> Mode UAV 3×3</div>
              <div><kbd className="font-mono-tech rounded bg-slate-800 px-1.5 py-0.5 text-emerald-300">M</kbd> Mute / Unmute SFX</div>
              <div><kbd className="font-mono-tech rounded bg-slate-800 px-1.5 py-0.5 text-emerald-300">Esc</kbd> Batal bidik UAV</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
