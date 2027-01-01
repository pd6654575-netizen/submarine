"use client";

import { useCallback, useEffect, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Bot,
  Compass,
  Globe,
  GraduationCap,
  HelpCircle,
  Lock,
  LogIn,
  Plane,
  Play,
  Plus,
  Radar,
  RefreshCw,
  Shield,
  Sparkles,
  Users,
  Volume2,
  VolumeX,
} from "lucide-react";
import { FLEET_SPECS } from "@/lib/engine";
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

type LobbyView = "home" | "classic" | "bot" | "local" | "practice";
type OnlineLobbyTab = "browse" | "create";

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
  const [view, setView] = useState<LobbyView>(initialJoinCode ? "classic" : "home");
  const [onlineTab, setOnlineTab] = useState<OnlineLobbyTab>("browse");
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

  // Poll open rooms on home (badge count) and classic lobby
  useEffect(() => {
    if (view === "home" || view === "classic") {
      void loadRooms();
      const id = setInterval(() => void loadRooms(), 7000);
      return () => clearInterval(id);
    }
  }, [view, loadRooms]);

  useEffect(() => {
    if (initialJoinCode) {
      setJoinCode(initialJoinCode);
      setView("classic");
      setOnlineTab("browse");
    }
  }, [initialJoinCode]);

  const lobbyTitle =
    view === "classic"
      ? "Lobi Classic Online"
      : view === "bot"
      ? "Lobi Duel Vs Bot"
      : view === "local"
      ? "Lobi Lokal 2 Pemain"
      : "Lobi Mode Latihan";

  return (
    <div className="ocean-backdrop radar-grid-bg relative min-h-[100dvh] overflow-x-hidden px-3 py-3 sm:px-6 sm:py-6">
      {/* Ambient sweeping radar disc */}
      <div className="pointer-events-none fixed left-1/2 top-1/2 -z-0 h-[620px] w-[620px] -translate-x-1/2 -translate-y-1/2 opacity-20 sm:h-[820px] sm:w-[820px]">
        <div className="absolute inset-0 rounded-full border border-emerald-400/30" />
        <div className="absolute inset-[16%] rounded-full border border-emerald-400/20" />
        <div className="absolute inset-[33%] rounded-full border border-emerald-400/20" />
        <div className="absolute inset-[50%] rounded-full border border-emerald-400/15" />
        <div className="animate-radar-sweep absolute inset-0 rounded-full bg-[conic-gradient(from_0deg,rgba(34,243,196,0.24)_0deg,transparent_58deg,transparent_360deg)]" />
      </div>

      <div className="relative z-10 mx-auto flex min-h-[calc(100dvh-24px)] max-w-5xl flex-col sm:min-h-[calc(100dvh-48px)]">
        {/* Minimal Top Header */}
        <header className="mb-4 flex items-center justify-between gap-3 sm:mb-6">
          <div className="flex min-w-0 items-center gap-2.5">
            {view !== "home" ? (
              <button
                type="button"
                onClick={() => setView("home")}
                className="flex shrink-0 items-center gap-1.5 rounded-xl border border-slate-700/80 bg-slate-900/75 px-3 py-2 text-xs font-medium text-slate-200 transition hover:border-emerald-400/50 hover:text-white"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>Menu</span>
              </button>
            ) : (
              <div className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-emerald-400/40 bg-emerald-500/15 shadow-[0_0_24px_rgba(34,243,196,0.25)]">
                <Radar className="h-5 w-5 text-emerald-300" />
              </div>
            )}
            <div className="min-w-0">
              <div className="truncate text-base font-bold tracking-tight text-white sm:text-xl">
                {view === "home" ? (
                  <>
                    SUBMARINE{" "}
                    <span className="font-mono-tech text-xs font-normal text-emerald-300 sm:text-sm">
                      10×10
                    </span>
                  </>
                ) : (
                  lobbyTitle
                )}
              </div>
              <p className="hidden truncate text-[11px] text-slate-400 sm:block">
                {view === "home"
                  ? "Pertempuran Kapal Selam • 2 Pemain Non-NPC"
                  : "Pilih pengaturan & mulai pertempuran"}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={onOpenRules}
              className="flex items-center gap-1.5 rounded-xl border border-slate-700/80 bg-slate-900/75 px-2.5 py-2 text-xs font-medium text-slate-200 transition hover:border-cyan-400/50 hover:text-white sm:px-3"
            >
              <HelpCircle className="h-4 w-4 text-cyan-300" />
              <span className="hidden sm:inline">Panduan</span>
            </button>
            <button
              type="button"
              onClick={onToggleMute}
              aria-label={muted ? "Nyalakan suara" : "Matikan suara"}
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-700/80 bg-slate-900/75 text-slate-200 transition hover:border-emerald-400/50 hover:text-emerald-300"
            >
              {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
            </button>
          </div>
        </header>

        {/* ==================== VIEW 1: MENU UTAMA ==================== */}
        {view === "home" && (
          <main className="flex flex-1 flex-col justify-center gap-4 pb-2 sm:gap-6">
            {/* Hero block */}
            <div className="mx-auto max-w-2xl text-center">
              <span className="font-mono-tech inline-flex items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-500/10 px-3 py-1 text-[10px] font-semibold tracking-wider text-emerald-300 uppercase sm:text-[11px]">
                <Compass className="h-3.5 w-3.5" />
                Radar Taktis Laut Dalam
              </span>
              <h1 className="mt-2.5 text-3xl font-bold leading-tight tracking-tight text-white sm:mt-3 sm:text-5xl">
                SUBMARINE{" "}
                <span className="bg-gradient-to-r from-emerald-300 via-cyan-300 to-sky-400 bg-clip-text text-transparent">
                  COMMAND
                </span>
              </h1>
              <p className="mx-auto mt-2 max-w-xl text-xs leading-relaxed text-slate-400 sm:text-sm">
                Sembunyikan 5 kapal selam, kirim{" "}
                <strong className="text-amber-300">UAV Recon 3×3</strong>, dan
                tenggelamkan armada lawan dalam duel 10×10.
              </p>

              {/* Quick telemetry pills */}
              <div className="mt-3 flex flex-wrap items-center justify-center gap-1.5 sm:gap-2">
                <span className="font-mono-tech rounded-full border border-slate-700/80 bg-slate-900/70 px-2.5 py-0.5 text-[10px] text-slate-300">
                  Grid 10×10
                </span>
                <span className="font-mono-tech rounded-full border border-slate-700/80 bg-slate-900/70 px-2.5 py-0.5 text-[10px] text-slate-300">
                  5 Kapal • 17 Sel
                </span>
                <span className="font-mono-tech flex items-center gap-1 rounded-full border border-amber-400/35 bg-amber-500/10 px-2.5 py-0.5 text-[10px] text-amber-200">
                  <Plane className="h-3 w-3" />3× UAV 3×3
                </span>
              </div>

              {/* Primary CTA */}
              <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5 sm:mt-5">
                <button
                  type="button"
                  onClick={() => {
                    setOnlineTab("browse");
                    setView("classic");
                  }}
                  className="flex items-center gap-2 rounded-2xl bg-gradient-to-r from-emerald-500 to-cyan-500 px-6 py-3 text-sm font-bold text-slate-950 shadow-[0_0_28px_rgba(34,243,196,0.35)] transition hover:scale-[1.02] hover:brightness-110 active:scale-[0.98]"
                >
                  <Play className="h-4 w-4 fill-current" />
                  Buka Lobi Online
                  {publicRooms.length > 0 && (
                    <span className="font-mono-tech ml-0.5 rounded-full bg-slate-950/25 px-2 py-0.5 text-[10px] font-bold">
                      {publicRooms.length}
                    </span>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => setView("bot")}
                  className="flex items-center gap-2 rounded-2xl border border-sky-400/40 bg-sky-500/10 px-5 py-3 text-sm font-semibold text-sky-200 transition hover:bg-sky-500/20"
                >
                  <Bot className="h-4 w-4" />
                  Main Cepat Vs Bot
                </button>
              </div>
            </div>

            {/* 4 Mode Cards Grid */}
            <div className="grid grid-cols-2 gap-2.5 sm:gap-3.5 lg:grid-cols-4">
              <ModeCard
                title="Classic Online"
                subtitle="2 Pemain Non-NPC • Room & Link"
                tag={publicRooms.length > 0 ? `${publicRooms.length} ROOM` : "LIVE"}
                icon={Globe}
                accent="emerald"
                onClick={() => {
                  setOnlineTab("browse");
                  setView("classic");
                }}
              />
              <ModeCard
                title="Vs Bot"
                subtitle="Kadet, Kapten & Laksamana AI"
                tag="SOLO"
                icon={Bot}
                accent="sky"
                onClick={() => setView("bot")}
              />
              <ModeCard
                title="Lokal (1 Layar)"
                subtitle="Pass & Play + Tirai Privasi"
                tag="2P LOKAL"
                icon={Users}
                accent="amber"
                onClick={() => setView("local")}
              />
              <ModeCard
                title="Latihan"
                subtitle="Panduan Interaktif 5 Langkah"
                tag="TUTORIAL"
                icon={GraduationCap}
                accent="violet"
                onClick={() => setView("practice")}
              />
            </div>

            {/* Quick Join by Code Bar */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (joinCode.trim().length < 4) return;
                void onJoinOnline(joinCode, playerName.trim() || "Kapten 2");
              }}
              className="glass-panel mx-auto flex w-full max-w-lg items-center gap-2 rounded-2xl p-2"
            >
              <input
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                maxLength={6}
                placeholder="Punya kode room? (mis. AB12C)"
                className="font-mono-tech min-w-0 flex-1 rounded-xl border border-transparent bg-slate-950/60 px-3 py-2 text-xs tracking-wider text-emerald-200 uppercase placeholder-slate-500 focus:border-emerald-400/50 focus:outline-none sm:text-sm"
              />
              <button
                type="submit"
                disabled={busy || joinCode.trim().length < 4}
                className="flex shrink-0 items-center gap-1.5 rounded-xl border border-cyan-400/45 bg-cyan-500/15 px-3.5 py-2 text-xs font-bold text-cyan-200 transition hover:bg-cyan-500/25 disabled:opacity-40"
              >
                <LogIn className="h-3.5 w-3.5" />
                Gabung
              </button>
            </form>

            {errorMsg && (
              <div className="mx-auto max-w-lg rounded-xl border border-rose-500/40 bg-rose-950/60 px-4 py-2 text-center text-xs font-medium text-rose-200">
                {errorMsg}
              </div>
            )}
          </main>
        )}

        {/* ==================== VIEW 2: LOBI CLASSIC ONLINE ==================== */}
        {view === "classic" && (
          <main className="flex flex-1 flex-col gap-3 pb-4 sm:gap-4">
            {/* Compact mode switcher pills inside Lobby */}
            <LobbyModeBar active={view} onSelect={setView} />

            {errorMsg && (
              <div className="rounded-xl border border-rose-500/40 bg-rose-950/50 px-3.5 py-2.5 text-xs font-medium text-rose-200">
                {errorMsg}
              </div>
            )}

            {/* Mobile browse/create tab switcher */}
            <div className="grid grid-cols-2 gap-1.5 lg:hidden">
              <button
                type="button"
                onClick={() => setOnlineTab("browse")}
                className={`rounded-xl border py-2 text-xs font-bold transition ${
                  onlineTab === "browse"
                    ? "border-emerald-400/60 bg-emerald-500/15 text-emerald-200"
                    : "border-slate-700 bg-slate-900/60 text-slate-400"
                }`}
              >
                Lobi Terbuka ({publicRooms.length})
              </button>
              <button
                type="button"
                onClick={() => setOnlineTab("create")}
                className={`rounded-xl border py-2 text-xs font-bold transition ${
                  onlineTab === "create"
                    ? "border-cyan-400/60 bg-cyan-500/15 text-cyan-200"
                    : "border-slate-700 bg-slate-900/60 text-slate-400"
                }`}
              >
                + Buat Room
              </button>
            </div>

            <div className="grid flex-1 gap-4 lg:grid-cols-[1.05fr_0.95fr]">
              {/* Create Room Panel */}
              <section
                className={`glass-panel flex-col gap-4 rounded-2xl p-4 sm:p-5 ${
                  onlineTab === "create" ? "flex" : "hidden lg:flex"
                }`}
              >
                <div>
                  <h2 className="flex items-center gap-2 text-base font-bold text-white sm:text-lg">
                    <Plus className="h-4 w-4 text-emerald-300" />
                    Buat Room Baru
                  </h2>
                  <p className="text-xs text-slate-400">
                    Main 2 pemain asli (non-NPC) dengan kode & link undangan.
                  </p>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="block">
                    <span className="mb-1 block text-xs font-medium text-slate-300">
                      Nama Kapten
                    </span>
                    <input
                      value={playerName}
                      onChange={(e) => setPlayerName(e.target.value)}
                      maxLength={20}
                      placeholder="Kapten"
                      className="w-full rounded-xl border border-slate-700/80 bg-slate-950/70 px-3 py-2.5 text-sm text-white placeholder-slate-500 focus:border-emerald-400/60 focus:outline-none"
                    />
                  </label>

                  <div>
                    <span className="mb-1 block text-xs font-medium text-slate-300">
                      Visibilitas
                    </span>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setVisibility("public")}
                        className={`flex items-center justify-center gap-1.5 rounded-xl border py-2.5 text-xs font-semibold transition ${
                          visibility === "public"
                            ? "border-emerald-400/60 bg-emerald-500/15 text-emerald-200"
                            : "border-slate-700/80 bg-slate-950/50 text-slate-400"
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
                            : "border-slate-700/80 bg-slate-950/50 text-slate-400"
                        }`}
                      >
                        <Lock className="h-3.5 w-3.5" />
                        Privat
                      </button>
                    </div>
                  </div>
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
                  className="mt-auto flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-500 to-cyan-500 px-5 py-3 text-sm font-bold text-slate-950 shadow-[0_0_24px_rgba(34,243,196,0.3)] transition hover:brightness-110 disabled:opacity-60"
                >
                  <Plus className="h-4 w-4" />
                  {busy ? "Membuat Room..." : "Buat Room & Masuk Lobi"}
                </button>
              </section>

              {/* Public Room Browser + Code Join */}
              <section
                className={`glass-panel flex-col gap-3 rounded-2xl p-4 sm:p-5 ${
                  onlineTab === "browse" ? "flex" : "hidden lg:flex"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-bold tracking-wide text-emerald-300 uppercase">
                      Lobi Room Terbuka
                    </h2>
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

                {/* Join by code */}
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
                    placeholder="Kode room (AB12C)"
                    className="font-mono-tech min-w-0 flex-1 rounded-xl border border-slate-700/80 bg-slate-950/70 px-3 py-2 text-xs tracking-widest text-emerald-200 uppercase placeholder-slate-500 focus:border-emerald-400/60 focus:outline-none sm:text-sm"
                  />
                  <button
                    type="submit"
                    disabled={busy || joinCode.trim().length < 4}
                    className="flex shrink-0 items-center gap-1.5 rounded-xl border border-cyan-400/50 bg-cyan-500/15 px-3.5 py-2 text-xs font-bold text-cyan-200 transition hover:bg-cyan-500/25 disabled:opacity-45"
                  >
                    <LogIn className="h-3.5 w-3.5" />
                    Gabung
                  </button>
                </form>

                {/* Name quick field on mobile browse */}
                <label className="block lg:hidden">
                  <span className="mb-1 block text-[11px] font-medium text-slate-400">
                    Nama Kapten saat bergabung
                  </span>
                  <input
                    value={playerName}
                    onChange={(e) => setPlayerName(e.target.value)}
                    maxLength={20}
                    placeholder="Kapten"
                    className="w-full rounded-xl border border-slate-700/80 bg-slate-950/70 px-3 py-2 text-xs text-white focus:border-emerald-400/60 focus:outline-none"
                  />
                </label>

                <div className="min-h-[180px] flex-1 space-y-2 overflow-y-auto">
                  {publicRooms.length === 0 ? (
                    <div className="flex h-44 flex-col items-center justify-center rounded-xl border border-dashed border-slate-700/80 bg-slate-950/40 p-4 text-center">
                      <Radar className="mb-2 h-8 w-8 text-slate-600" />
                      <p className="text-xs font-medium text-slate-400">
                        Belum ada room publik yang menunggu.
                      </p>
                      <button
                        type="button"
                        onClick={() => setOnlineTab("create")}
                        className="mt-2 rounded-lg border border-emerald-400/40 bg-emerald-500/10 px-3 py-1.5 text-[11px] font-semibold text-emerald-300 lg:hidden"
                      >
                        + Buat Room Pertama
                      </button>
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
              </section>
            </div>
          </main>
        )}

        {/* ==================== VIEW 3: LOBI VS BOT ==================== */}
        {view === "bot" && (
          <main className="flex flex-1 flex-col gap-3 pb-4 sm:gap-4">
            <LobbyModeBar active={view} onSelect={setView} />

            <div className="grid gap-4 lg:grid-cols-[1.2fr_0.8fr]">
              <section className="glass-panel flex flex-col gap-4 rounded-2xl p-4 sm:p-6">
                <div>
                  <h2 className="flex items-center gap-2 text-lg font-bold text-white">
                    <Bot className="h-5 w-5 text-sky-300" />
                    Briefing Duel Vs Bot
                  </h2>
                  <p className="text-xs text-slate-400">
                    Pilih level kecerdasan AI dari acak hingga peta probabilitas.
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
                    Tingkat Kesulitan AI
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
                        className={`rounded-xl border px-2 py-3 text-center transition ${
                          difficulty === d.id
                            ? "border-sky-400/70 bg-sky-500/15 text-sky-200 shadow-[0_0_16px_rgba(56,189,248,0.16)]"
                            : "border-slate-700/80 bg-slate-950/50 text-slate-400 hover:text-white"
                        }`}
                      >
                        <div className="text-xs font-bold sm:text-sm">{d.label}</div>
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
              </section>

              <FleetPreviewCard
                accent="sky"
                tip="AI Laksamana menghitung peta probabilitas dan memprioritaskan perpanjangan garis lurus setelah 2× HIT."
              />
            </div>
          </main>
        )}

        {/* ==================== VIEW 4: LOBI LOKAL PASS & PLAY ==================== */}
        {view === "local" && (
          <main className="flex flex-1 flex-col gap-3 pb-4 sm:gap-4">
            <LobbyModeBar active={view} onSelect={setView} />

            <div className="grid gap-4 lg:grid-cols-[1.2fr_0.8fr]">
              <section className="glass-panel flex flex-col gap-4 rounded-2xl p-4 sm:p-6">
                <div>
                  <h2 className="flex items-center gap-2 text-lg font-bold text-white">
                    <Users className="h-5 w-5 text-amber-300" />
                    Briefing Lokal 2 Pemain (Pass & Play)
                  </h2>
                  <p className="text-xs text-slate-400">
                    Main bergantian di 1 perangkat dengan Tirai Privasi Layar otomatis.
                  </p>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="block">
                    <span className="mb-1 block text-xs font-medium text-emerald-300">
                      Pemain 1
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
                      Pemain 2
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

                <div className="flex items-center gap-2.5 rounded-xl border border-amber-400/25 bg-amber-500/10 px-3.5 py-2.5 text-[11px] text-amber-200">
                  <Shield className="h-4 w-4 shrink-0" />
                  <span>
                    Layar tirai privasi muncul setiap perpindahan giliran agar armada lawan
                    tetap 100% rahasia.
                  </span>
                </div>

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
              </section>

              <FleetPreviewCard
                accent="amber"
                tip="Cocok untuk main berdua lewat 1 HP atau tablet saat nongkrong tanpa butuh internet."
              />
            </div>
          </main>
        )}

        {/* ==================== VIEW 5: LOBI LATIHAN ==================== */}
        {view === "practice" && (
          <main className="flex flex-1 flex-col gap-3 pb-4 sm:gap-4">
            <LobbyModeBar active={view} onSelect={setView} />

            <div className="grid gap-4 lg:grid-cols-[1.2fr_0.8fr]">
              <section className="glass-panel flex flex-col gap-4 rounded-2xl p-4 sm:p-6">
                <div>
                  <h2 className="flex items-center gap-2 text-lg font-bold text-white">
                    <GraduationCap className="h-5 w-5 text-violet-300" />
                    Briefing Mode Latihan Interaktif
                  </h2>
                  <p className="text-xs text-slate-400">
                    Kuasai formasi kapal, tembakan torpedo, & UAV Recon 3×3 (3× pakai).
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
              </section>

              <FleetPreviewCard
                accent="emerald"
                tip="Gunakan tombol Lihat Jawaban selama latihan jika ingin mempelajari pola sebaran kapal."
              />
            </div>
          </main>
        )}
      </div>
    </div>
  );
}

function ModeCard({
  title,
  subtitle,
  tag,
  icon: Icon,
  accent,
  onClick,
}: {
  title: string;
  subtitle: string;
  tag: string;
  icon: typeof Globe;
  accent: "emerald" | "sky" | "amber" | "violet";
  onClick: () => void;
}) {
  const accentStyles = {
    emerald:
      "hover:border-emerald-400/70 hover:bg-emerald-500/10 hover:shadow-[0_0_28px_rgba(34,243,196,0.18)]",
    sky: "hover:border-sky-400/70 hover:bg-sky-500/10 hover:shadow-[0_0_28px_rgba(56,189,248,0.18)]",
    amber:
      "hover:border-amber-400/70 hover:bg-amber-500/10 hover:shadow-[0_0_28px_rgba(245,158,11,0.18)]",
    violet:
      "hover:border-violet-400/70 hover:bg-violet-500/10 hover:shadow-[0_0_28px_rgba(139,92,246,0.18)]",
  }[accent];

  const iconBox = {
    emerald: "border-emerald-400/35 bg-emerald-500/15 text-emerald-300",
    sky: "border-sky-400/35 bg-sky-500/15 text-sky-300",
    amber: "border-amber-400/35 bg-amber-500/15 text-amber-300",
    violet: "border-violet-400/35 bg-violet-500/15 text-violet-300",
  }[accent];

  return (
    <button
      type="button"
      onClick={onClick}
      className={`glass-panel group flex flex-col items-start rounded-2xl p-3.5 text-left transition-all active:scale-[0.98] sm:p-4 ${accentStyles}`}
    >
      <div className="mb-2.5 flex w-full items-center justify-between gap-2 sm:mb-3">
        <div
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border sm:h-10 sm:w-10 ${iconBox}`}
        >
          <Icon className="h-4 w-4 sm:h-5 sm:w-5" />
        </div>
        <span className="font-mono-tech rounded-full border border-white/10 bg-white/5 px-2 py-0.5 text-[9px] font-semibold tracking-wider text-slate-300">
          {tag}
        </span>
      </div>
      <div className="text-sm font-bold text-white sm:text-base">{title}</div>
      <div className="mt-0.5 text-[11px] leading-snug text-slate-400">
        {subtitle}
      </div>
      <span className="mt-2.5 inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-300/90 transition group-hover:translate-x-0.5">
        Masuk <ArrowRight className="h-3 w-3" />
      </span>
    </button>
  );
}

function LobbyModeBar({
  active,
  onSelect,
}: {
  active: Exclude<LobbyView, "home">;
  onSelect: (next: Exclude<LobbyView, "home">) => void;
}) {
  const items: Array<{
    id: Exclude<LobbyView, "home">;
    label: string;
    icon: typeof Globe;
  }> = [
    { id: "classic", label: "Online", icon: Globe },
    { id: "bot", label: "Vs Bot", icon: Bot },
    { id: "local", label: "Lokal", icon: Users },
    { id: "practice", label: "Latihan", icon: GraduationCap },
  ];
  return (
    <nav className="grid grid-cols-4 gap-1.5 sm:gap-2">
      {items.map((item) => {
        const Icon = item.icon;
        const isActive = active === item.id;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => onSelect(item.id)}
            className={`flex items-center justify-center gap-1.5 rounded-xl border px-2 py-2 text-[11px] font-bold transition sm:text-xs ${
              isActive
                ? "border-emerald-400/65 bg-emerald-500/15 text-emerald-200 shadow-[0_0_16px_rgba(34,243,196,0.12)]"
                : "border-slate-700/80 bg-slate-900/60 text-slate-400 hover:border-slate-500 hover:text-white"
            }`}
          >
            <Icon className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">{item.label}</span>
          </button>
        );
      })}
    </nav>
  );
}

function FleetPreviewCard({
  accent,
  tip,
}: {
  accent: "emerald" | "sky" | "amber";
  tip: string;
}) {
  return (
    <aside className="glass-panel flex flex-col justify-between gap-4 rounded-2xl p-4 sm:p-5">
      <div>
        <h3
          className={`text-sm font-bold tracking-wide uppercase ${
            accent === "sky"
              ? "text-sky-300"
              : accent === "amber"
              ? "text-amber-300"
              : "text-emerald-300"
          }`}
        >
          Armada 5 Kapal Selam
        </h3>
        <p className="mt-0.5 text-[11px] text-slate-400">
          Total 17 sel disembunyikan di grid 10×10.
        </p>
        <div className="mt-3 space-y-2">
          {FLEET_SPECS.map((s) => (
            <div
              key={s.id}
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
                    style={{ backgroundColor: s.accent }}
                  />
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="flex items-start gap-2 rounded-xl border border-emerald-400/20 bg-emerald-500/5 p-3 text-[11px] leading-relaxed text-slate-300">
        <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-300" />
        <span>{tip}</span>
      </div>
    </aside>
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
