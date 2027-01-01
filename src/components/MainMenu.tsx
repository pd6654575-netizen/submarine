"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Bot,
  Compass,
  Globe,
  GraduationCap,
  HelpCircle,
  Lock,
  Plus,
  Radar,
  RefreshCw,
  Users,
  Volume2,
  VolumeX,
  ArrowRight,
  LogIn,
} from "lucide-react";
import type {
  Difficulty,
  PublicRoomSummary,
  RoomOptions,
  RoomVisibility,
} from "@/lib/types";

interface MainMenuProps {
  muted: boolean;
  onToggleMute: () => void;
  onOpenRules: () => void;
  onCreateOnline: (params: {
    hostName: string;
    visibility: RoomVisibility;
    options: RoomOptions;
  }) => Promise<void>;
  onJoinOnline: (code: string, playerName: string) => Promise<void>;
  onStartBot: (params: {
    playerName: string;
    difficulty: Difficulty;
    options: RoomOptions;
  }) => void;
  onStartLocal: (params: {
    p1Name: string;
    p2Name: string;
    options: RoomOptions;
  }) => void;
  onStartPractice: () => void;
  initialJoinCode?: string;
  busy?: boolean;
  errorMsg?: string | null;
}

type SelectedTab = "classic" | "bot" | "local" | "practice";

export default function MainMenu({
  muted,
  onToggleMute,
  onOpenRules,
  onCreateOnline,
  onJoinOnline,
  onStartBot,
  onStartLocal,
  onStartPractice,
  initialJoinCode = "",
  busy = false,
  errorMsg = null,
}: MainMenuProps) {
  const [tab, setTab] = useState<SelectedTab>("classic");
  const [playerName, setPlayerName] = useState("Kapten");
  const [p2Name, setP2Name] = useState("Komandan 2");
  const [joinCode, setJoinCode] = useState(initialJoinCode);
  const [visibility, setVisibility] = useState<RoomVisibility>("public");
  const [difficulty, setDifficulty] = useState<Difficulty>("medium");
  const [options, setOptions] = useState<RoomOptions>({
    bonusTurnOnHit: true,
    uavEnabled: true,
    noTouch: false,
    turnSeconds: 0,
  });

  const [publicRooms, setPublicRooms] = useState<PublicRoomSummary[]>([]);
  const [loadingRooms, setLoadingRooms] = useState(false);

  const loadRooms = useCallback(async () => {
    setLoadingRooms(true);
    try {
      const res = await fetch("/api/rooms", { cache: "no-store" });
      if (res.ok) {
        const data = (await res.json()) as { rooms?: PublicRoomSummary[] };
        setPublicRooms(data.rooms ?? []);
      }
    } catch {
      // ignore transient error
    } finally {
      setLoadingRooms(false);
    }
  }, []);

  useEffect(() => {
    if (tab === "classic") {
      void loadRooms();
      const id = setInterval(() => void loadRooms(), 6000);
      return () => clearInterval(id);
    }
  }, [tab, loadRooms]);

  useEffect(() => {
    if (initialJoinCode) {
      setTab("classic");
      setJoinCode(initialJoinCode);
    }
  }, [initialJoinCode]);

  return (
    <div className="ocean-backdrop radar-grid-bg relative min-h-screen overflow-hidden px-4 py-6 sm:px-6 sm:py-10">
      {/* Ambient sweeping radar disc */}
      <div className="pointer-events-none fixed left-1/2 top-1/2 -z-0 h-[760px] w-[760px] -translate-x-1/2 -translate-y-1/2 opacity-20">
        <div className="absolute inset-0 rounded-full border border-emerald-400/30" />
        <div className="absolute inset-[16%] rounded-full border border-emerald-400/20" />
        <div className="absolute inset-[33%] rounded-full border border-emerald-400/20" />
        <div className="animate-radar-sweep absolute inset-0 rounded-full bg-[conic-gradient(from_0deg,rgba(34,243,196,0.22)_0deg,transparent_58deg,transparent_360deg)]" />
      </div>

      <div className="relative z-10 mx-auto max-w-6xl">
        {/* Top bar */}
        <header className="mb-8 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="relative flex h-11 w-11 items-center justify-center rounded-xl border border-emerald-400/40 bg-emerald-500/15 shadow-[0_0_24px_rgba(34,243,196,0.25)]">
              <Radar className="h-6 w-6 text-emerald-300" />
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight text-white sm:text-2xl">
                SUBMARINE{" "}
                <span className="font-mono-tech text-sm font-normal text-emerald-300">
                  10×10
                </span>
              </h1>
              <p className="text-xs text-slate-400">
                Pertempuran Kapal Selam • 2 Pemain Non-NPC
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onOpenRules}
              className="flex items-center gap-1.5 rounded-xl border border-slate-700/80 bg-slate-900/70 px-3 py-2 text-xs font-medium text-slate-200 transition hover:border-cyan-400/50 hover:text-white"
            >
              <HelpCircle className="h-4 w-4 text-cyan-300" />
              Panduan
            </button>
            <button
              type="button"
              onClick={onToggleMute}
              aria-label={muted ? "Nyalakan suara" : "Matikan suara"}
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-700/80 bg-slate-900/70 text-slate-200 transition hover:border-emerald-400/50 hover:text-emerald-300"
            >
              {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
            </button>
          </div>
        </header>

        {/* Hero tagline */}
        <div className="mb-7 max-w-2xl">
          <span className="font-mono-tech inline-flex items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-500/10 px-3 py-1 text-[11px] font-semibold tracking-wider text-emerald-300 uppercase">
            <Compass className="h-3.5 w-3.5" />
            Radar Taktis Laut Dalam
          </span>
          <h2 className="mt-3 text-3xl font-bold leading-tight text-white sm:text-4xl">
            Sembunyikan 5 kapal selam, kirim UAV pengintai, & tenggelamkan armada lawan.
          </h2>
          <p className="mt-2 text-sm text-slate-400 sm:text-base">
            Mainkan duel 10×10 secara online bersama teman (tanpa NPC), uji strategi
            melawan AI, adu cepat di 1 layar lokal, atau kuasai dasar tempur di mode latihan.
          </p>
        </div>

        {/* Mode selector cards */}
        <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[
            {
              id: "classic" as const,
              title: "Classic Online",
              desc: "2 Pemain Non-NPC • Room & Link",
              icon: Globe,
              accent: "emerald",
              tag: "MULTIPLAYER",
            },
            {
              id: "bot" as const,
              title: "Vs Bot",
              desc: "Mudah, Sedang, & Laksamana",
              icon: Bot,
              accent: "sky",
              tag: "SOLO AI",
            },
            {
              id: "local" as const,
              title: "Lokal (1 Layar)",
              desc: "Pass & Play dengan tirai privasi",
              icon: Users,
              accent: "amber",
              tag: "2 PEMAIN",
            },
            {
              id: "practice" as const,
              title: "Latihan",
              desc: "Panduan interaktif 5 langkah",
              icon: GraduationCap,
              accent: "violet",
              tag: "TUTORIAL",
            },
          ].map((m) => {
            const Icon = m.icon;
            const active = tab === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => setTab(m.id)}
                className={`glass-panel group relative flex flex-col items-start rounded-2xl p-4 text-left transition-all ${
                  active
                    ? m.accent === "emerald"
                      ? "border-emerald-400/70 bg-emerald-500/10 shadow-[0_0_28px_rgba(34,243,196,0.18)]"
                      : m.accent === "sky"
                      ? "border-sky-400/70 bg-sky-500/10 shadow-[0_0_28px_rgba(56,189,248,0.18)]"
                      : m.accent === "amber"
                      ? "border-amber-400/70 bg-amber-500/10 shadow-[0_0_28px_rgba(245,158,11,0.18)]"
                      : "border-violet-400/70 bg-violet-500/10 shadow-[0_0_28px_rgba(139,92,246,0.18)]"
                    : "hover:border-slate-500/60 hover:bg-slate-800/40"
                }`}
              >
                <div className="mb-3 flex w-full items-center justify-between">
                  <div
                    className={`flex h-9 w-9 items-center justify-center rounded-xl border ${
                      m.accent === "emerald"
                        ? "border-emerald-400/35 bg-emerald-500/15 text-emerald-300"
                        : m.accent === "sky"
                        ? "border-sky-400/35 bg-sky-500/15 text-sky-300"
                        : m.accent === "amber"
                        ? "border-amber-400/35 bg-amber-500/15 text-amber-300"
                        : "border-violet-400/35 bg-violet-500/15 text-violet-300"
                    }`}
                  >
                    <Icon className="h-5 w-5" />
                  </div>
                  <span className="font-mono-tech rounded-full border border-white/10 bg-white/5 px-2 py-0.5 text-[9px] font-semibold tracking-wider text-slate-300">
                    {m.tag}
                  </span>
                </div>
                <div className="text-sm font-bold text-white sm:text-base">
                  {m.title}
                </div>
                <div className="mt-0.5 text-[11px] leading-snug text-slate-400 sm:text-xs">
                  {m.desc}
                </div>
              </button>
            );
          })}
        </div>

        {/* Active configuration panel */}
        <div className="grid gap-5 lg:grid-cols-[1.2fr_0.8fr]">
          {/* Left: Mode controls */}
          <div className="glass-panel rounded-2xl p-5 sm:p-6">
            {errorMsg && (
              <div className="mb-4 rounded-xl border border-rose-500/40 bg-rose-950/50 px-3.5 py-2.5 text-xs font-medium text-rose-200">
                {errorMsg}
              </div>
            )}

            {tab === "classic" && (
              <div className="space-y-5">
                <div>
                  <h3 className="text-lg font-bold text-white">
                    Classic Online (2 Pemain Non-NPC)
                  </h3>
                  <p className="text-xs text-slate-400">
                    Buat room baru atau gabung memakai kode 5 karakter / link undangan.
                  </p>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="block">
                    <span className="mb-1 block text-xs font-medium text-slate-300">
                      Nama Kapten Kamu
                    </span>
                    <input
                      value={playerName}
                      onChange={(e) => setPlayerName(e.target.value)}
                      maxLength={20}
                      placeholder="Kapten"
                      className="w-full rounded-xl border border-slate-700/80 bg-slate-950/70 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-emerald-400/60 focus:outline-none"
                    />
                  </label>

                  <label className="block">
                    <span className="mb-1 block text-xs font-medium text-slate-300">
                      Visibilitas Room
                    </span>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setVisibility("public")}
                        className={`flex items-center justify-center gap-1.5 rounded-xl border py-2.5 text-xs font-semibold transition ${
                          visibility === "public"
                            ? "border-emerald-400/60 bg-emerald-500/15 text-emerald-200"
                            : "border-slate-700/80 bg-slate-950/50 text-slate-400 hover:text-white"
                        }`}
                      >
                        <Globe className="h-3.5 w-3.5" />
                        Publik
                      </button>
                      <button
                        type="button"
                        onClick={() => setVisibility("private")}
                        className={`flex items-center justify-center gap-1.5 rounded-xl border py-2.5 text-xs font-semibold transition ${
                          visibility === "private"
                            ? "border-amber-400/60 bg-amber-500/15 text-amber-200"
                            : "border-slate-700/80 bg-slate-950/50 text-slate-400 hover:text-white"
                        }`}
                      >
                        <Lock className="h-3.5 w-3.5" />
                        Privat
                      </button>
                    </div>
                  </label>
                </div>

                <RuleToggles options={options} onChange={setOptions} showTimer />

                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void onCreateOnline({
                      hostName: playerName.trim() || "Kapten 1",
                      visibility,
                      options,
                    })
                  }
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-500 to-cyan-500 px-5 py-3 text-sm font-bold text-slate-950 shadow-[0_0_24px_rgba(34,243,196,0.3)] transition hover:brightness-110 disabled:opacity-60"
                >
                  <Plus className="h-4 w-4" />
                  {busy ? "Membuat Room..." : "Buat Room Online"}
                </button>

                <div className="border-t border-slate-800 pt-4">
                  <div className="mb-2 text-xs font-medium text-slate-300">
                    Gabung Pakai Kode Room
                  </div>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!joinCode.trim()) return;
                      void onJoinOnline(joinCode, playerName.trim() || "Kapten 2");
                    }}
                    className="flex gap-2"
                  >
                    <input
                      value={joinCode}
                      onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                      maxLength={6}
                      placeholder="Misal: AB12C"
                      className="font-mono-tech min-w-0 flex-1 rounded-xl border border-slate-700/80 bg-slate-950/70 px-3.5 py-2.5 text-sm tracking-widest text-emerald-200 uppercase placeholder-slate-500 focus:border-emerald-400/60 focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={busy || joinCode.trim().length < 4}
                      className="flex shrink-0 items-center gap-1.5 rounded-xl border border-cyan-400/50 bg-cyan-500/15 px-4 py-2.5 text-sm font-semibold text-cyan-200 transition hover:bg-cyan-500/25 disabled:opacity-45"
                    >
                      <LogIn className="h-4 w-4" />
                      Gabung
                    </button>
                  </form>
                </div>
              </div>
            )}

            {tab === "bot" && (
              <div className="space-y-5">
                <div>
                  <h3 className="text-lg font-bold text-white">
                    Duel Vs Bot (AI Kapal Selam)
                  </h3>
                  <p className="text-xs text-slate-400">
                    Pilih tingkat kecerdasan AI dari acak murni hingga peta probabilitas.
                  </p>
                </div>

                <label className="block">
                  <span className="mb-1 block text-xs font-medium text-slate-300">
                    Nama Kapten
                  </span>
                  <input
                    value={playerName}
                    onChange={(e) => setPlayerName(e.target.value)}
                    maxLength={20}
                    placeholder="Kapten"
                    className="w-full rounded-xl border border-slate-700/80 bg-slate-950/70 px-3.5 py-2.5 text-sm text-white focus:border-sky-400/60 focus:outline-none"
                  />
                </label>

                <div>
                  <span className="mb-1.5 block text-xs font-medium text-slate-300">
                    Tingkat Kesulitan Bot
                  </span>
                  <div className="grid grid-cols-3 gap-2">
                    {[
                      { id: "easy" as const, label: "Mudah", sub: "Kadet • Acak" },
                      { id: "medium" as const, label: "Sedang", sub: "Kapten • Lacak" },
                      { id: "hard" as const, label: "Sulit", sub: "Laksamana • Peta" },
                    ].map((d) => (
                      <button
                        key={d.id}
                        type="button"
                        onClick={() => setDifficulty(d.id)}
                        className={`rounded-xl border px-2 py-2.5 text-center transition ${
                          difficulty === d.id
                            ? "border-sky-400/70 bg-sky-500/15 text-sky-200 shadow-[0_0_16px_rgba(56,189,248,0.16)]"
                            : "border-slate-700/80 bg-slate-950/50 text-slate-400 hover:text-white"
                        }`}
                      >
                        <div className="text-xs font-bold">{d.label}</div>
                        <div className="text-[10px] opacity-80">{d.sub}</div>
                      </button>
                    ))}
                  </div>
                </div>

                <RuleToggles options={options} onChange={setOptions} />

                <button
                  type="button"
                  onClick={() =>
                    onStartBot({
                      playerName: playerName.trim() || "Kapten",
                      difficulty,
                      options,
                    })
                  }
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-sky-500 to-emerald-500 px-5 py-3 text-sm font-bold text-slate-950 shadow-[0_0_24px_rgba(56,189,248,0.3)] transition hover:brightness-110"
                >
                  Mulai Duel Vs Bot
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            )}

            {tab === "local" && (
              <div className="space-y-5">
                <div>
                  <h3 className="text-lg font-bold text-white">
                    Lokal 2 Pemain (Pass & Play)
                  </h3>
                  <p className="text-xs text-slate-400">
                    Bermain bergantian di 1 perangkat. Layar tirai privasi muncul di
                    setiap pergantian agar posisi armada tidak terintip.
                  </p>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="block">
                    <span className="mb-1 block text-xs font-medium text-emerald-300">
                      Nama Pemain 1
                    </span>
                    <input
                      value={playerName}
                      onChange={(e) => setPlayerName(e.target.value)}
                      maxLength={20}
                      placeholder="Kapten 1"
                      className="w-full rounded-xl border border-slate-700/80 bg-slate-950/70 px-3.5 py-2.5 text-sm text-white focus:border-emerald-400/60 focus:outline-none"
                    />
                  </label>

                  <label className="block">
                    <span className="mb-1 block text-xs font-medium text-amber-300">
                      Nama Pemain 2
                    </span>
                    <input
                      value={p2Name}
                      onChange={(e) => setP2Name(e.target.value)}
                      maxLength={20}
                      placeholder="Kapten 2"
                      className="w-full rounded-xl border border-slate-700/80 bg-slate-950/70 px-3.5 py-2.5 text-sm text-white focus:border-amber-400/60 focus:outline-none"
                    />
                  </label>
                </div>

                <RuleToggles options={options} onChange={setOptions} />

                <button
                  type="button"
                  onClick={() =>
                    onStartLocal({
                      p1Name: playerName.trim() || "Kapten 1",
                      p2Name: p2Name.trim() || "Kapten 2",
                      options,
                    })
                  }
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-400 to-orange-500 px-5 py-3 text-sm font-bold text-slate-950 shadow-[0_0_24px_rgba(245,158,11,0.28)] transition hover:brightness-110"
                >
                  Mulai Duel Lokal
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            )}

            {tab === "practice" && (
              <div className="space-y-5">
                <div>
                  <h3 className="text-lg font-bold text-white">
                    Mode Latihan Interaktif
                  </h3>
                  <p className="text-xs text-slate-400">
                    Belajar menyembunyikan armada, mengirim UAV Recon 3×3 (3× pakai), dan
                    melacak kapal selam musuh lewat 5 langkah terpandu.
                  </p>
                </div>

                <ol className="space-y-2 text-xs text-slate-300">
                  {[
                    "Susun 5 kapal selam di papan 10×10 (manual atau acak).",
                    "Luncurkan torpedo pertama ke koordinat yang disorot.",
                    "Kirim UAV Recon 3×3 (3× pakai) untuk mendeteksi kapal selam.",
                    "Lacak petak di sekitar tanda HIT hingga kapal tenggelam.",
                    "Bebas tembak hingga seluruh armada latihan habis!",
                  ].map((step, i) => (
                    <li
                      key={i}
                      className="flex items-center gap-3 rounded-xl border border-slate-800 bg-slate-950/50 px-3 py-2"
                    >
                      <span className="font-mono-tech flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-violet-400/40 bg-violet-500/15 text-[11px] font-bold text-violet-300">
                        {i + 1}
                      </span>
                      <span>{step}</span>
                    </li>
                  ))}
                </ol>

                <button
                  type="button"
                  onClick={onStartPractice}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-violet-500 to-cyan-500 px-5 py-3 text-sm font-bold text-white shadow-[0_0_24px_rgba(139,92,246,0.3)] transition hover:brightness-110"
                >
                  Mulai Latihan Sekarang
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            )}
          </div>

          {/* Right: Live public lobby or fleet preview */}
          <div className="glass-panel flex flex-col rounded-2xl p-5">
            {tab === "classic" ? (
              <>
                <div className="mb-3 flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-emerald-300 uppercase tracking-wide">
                      Lobi Room Terbuka
                    </h3>
                    <p className="text-[11px] text-slate-400">
                      Room publik menunggu pemain ke-2
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void loadRooms()}
                    aria-label="Muat ulang daftar room"
                    className="rounded-lg border border-slate-700/80 p-1.5 text-slate-300 transition hover:border-emerald-400/50 hover:text-emerald-300"
                  >
                    <RefreshCw
                      className={`h-4 w-4 ${loadingRooms ? "animate-spin" : ""}`}
                    />
                  </button>
                </div>

                <div className="flex-1 space-y-2 overflow-y-auto">
                  {publicRooms.length === 0 ? (
                    <div className="flex h-48 flex-col items-center justify-center rounded-xl border border-dashed border-slate-700/80 bg-slate-950/40 p-4 text-center">
                      <Radar className="mb-2 h-8 w-8 text-slate-600" />
                      <p className="text-xs font-medium text-slate-400">
                        Belum ada room publik yang menunggu.
                      </p>
                      <p className="mt-1 text-[11px] text-slate-500">
                        Buat room di sebelah kiri & bagikan kode ke temanmu!
                      </p>
                    </div>
                  ) : (
                    publicRooms.map((r) => (
                      <div
                        key={r.code}
                        className="flex items-center justify-between gap-2 rounded-xl border border-slate-700/80 bg-slate-950/60 p-3 transition hover:border-emerald-400/40"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-mono-tech text-sm font-bold text-emerald-300">
                              {r.code}
                            </span>
                            <span className="truncate text-xs text-slate-200">
                              {r.hostName}
                            </span>
                          </div>
                          <div className="mt-0.5 flex flex-wrap gap-1.5 text-[10px] text-slate-400">
                            <span>{r.options.bonusTurnOnHit ? "Bonus Hit" : "Bergantian"}</span>
                            {r.options.uavEnabled && <span>• UAV 3×</span>}
                            {r.options.noTouch && <span>• Jarak 1</span>}
                            {r.options.turnSeconds > 0 && (
                              <span>• {r.options.turnSeconds}s</span>
                            )}
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            void onJoinOnline(r.code, playerName.trim() || "Kapten 2")
                          }
                          className="shrink-0 rounded-lg bg-emerald-500/90 px-3 py-1.5 text-xs font-bold text-slate-950 transition hover:bg-emerald-400"
                        >
                          Masuk
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </>
            ) : (
              <div className="flex h-full flex-col justify-between gap-4">
                <div>
                  <h3 className="text-sm font-bold text-cyan-300 uppercase tracking-wide">
                    Armada 5 Kapal Selam
                  </h3>
                  <p className="mt-0.5 text-[11px] text-slate-400">
                    Total 17 sel harus disembunyikan di grid 10×10.
                  </p>
                  <div className="mt-3 space-y-2">
                    {[
                      { name: "Leviathan", code: "SSBN-5", size: 5, color: "#22f3c4" },
                      { name: "Nautilus", code: "SSN-4", size: 4, color: "#38bdf8" },
                      { name: "Kraken", code: "SSG-3", size: 3, color: "#818cf8" },
                      { name: "Barracuda", code: "SSK-3", size: 3, color: "#f59e0b" },
                      { name: "Viper", code: "SSP-2", size: 2, color: "#fb7185" },
                    ].map((s) => (
                      <div
                        key={s.code}
                        className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/50 px-3 py-2"
                      >
                        <div>
                          <div className="text-xs font-semibold text-white">{s.name}</div>
                          <div className="font-mono-tech text-[10px] text-slate-400">
                            {s.code}
                          </div>
                        </div>
                        <div className="flex items-center gap-1">
                          {Array.from({ length: s.size }, (_, i) => (
                            <span
                              key={i}
                              className="h-3 w-3 rounded-sm"
                              style={{ backgroundColor: s.color }}
                            />
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
                <div className="rounded-xl border border-emerald-400/20 bg-emerald-500/5 p-3 text-[11px] leading-relaxed text-slate-300">
                  <strong className="text-emerald-300">Tips Taktis:</strong> Sebar kapalmu
                  secara mendatar & tegak. Gunakan <strong>UAV Recon 3×3 (3× pakai)</strong> untuk
                  mendeteksi lokasi kapal selam di area kosong!
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function RuleToggles({
  options,
  onChange,
  showTimer = false,
}: {
  options: RoomOptions;
  onChange: (next: RoomOptions) => void;
  showTimer?: boolean;
}) {
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      <button
        type="button"
        onClick={() => onChange({ ...options, bonusTurnOnHit: !options.bonusTurnOnHit })}
        className={`flex items-center justify-between rounded-xl border px-3 py-2 text-left text-xs transition ${
          options.bonusTurnOnHit
            ? "border-emerald-400/45 bg-emerald-500/10 text-emerald-100"
            : "border-slate-700/80 bg-slate-950/50 text-slate-400"
        }`}
      >
        <span>Hit = Tembak Lagi</span>
        <span className="font-mono-tech text-[10px] font-bold">
          {options.bonusTurnOnHit ? "ON" : "OFF"}
        </span>
      </button>

      <button
        type="button"
        onClick={() => onChange({ ...options, uavEnabled: !options.uavEnabled })}
        className={`flex items-center justify-between rounded-xl border px-3 py-2 text-left text-xs transition ${
          options.uavEnabled
            ? "border-amber-400/45 bg-amber-500/10 text-amber-100"
            : "border-slate-700/80 bg-slate-950/50 text-slate-400"
        }`}
      >
        <span>3× UAV Recon 3×3</span>
        <span className="font-mono-tech text-[10px] font-bold">
          {options.uavEnabled ? "ON" : "OFF"}
        </span>
      </button>

      <button
        type="button"
        onClick={() => onChange({ ...options, noTouch: !options.noTouch })}
        className={`flex items-center justify-between rounded-xl border px-3 py-2 text-left text-xs transition ${
          options.noTouch
            ? "border-sky-400/45 bg-sky-500/10 text-sky-100"
            : "border-slate-700/80 bg-slate-950/50 text-slate-400"
        }`}
      >
        <span>Kapal Tanpa Bersentuhan</span>
        <span className="font-mono-tech text-[10px] font-bold">
          {options.noTouch ? "ON" : "OFF"}
        </span>
      </button>

      {showTimer && (
        <button
          type="button"
          onClick={() =>
            onChange({
              ...options,
              turnSeconds:
                options.turnSeconds === 0 ? 30 : options.turnSeconds === 30 ? 60 : 0,
            })
          }
          className="flex items-center justify-between rounded-xl border border-slate-700/80 bg-slate-950/50 px-3 py-2 text-left text-xs text-slate-200 transition hover:border-cyan-400/45"
        >
          <span>Timer Giliran</span>
          <span className="font-mono-tech text-[10px] font-bold text-cyan-300">
            {options.turnSeconds === 0 ? "Bebas" : `${options.turnSeconds} dtk`}
          </span>
        </button>
      )}
    </div>
  );
}
