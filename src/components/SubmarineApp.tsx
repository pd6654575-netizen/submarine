"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  Check,
  Copy,
  Crosshair,
  Eye,
  EyeOff,
  Flag,
  GraduationCap,
  HelpCircle,
  MessageSquare,
  Plane,
  Radar,
  RotateCcw,
  Shield,
  Trophy,
  Users,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
  X,
} from "lucide-react";
import { chooseBotShot } from "@/lib/ai";
import {
  FLEET_SPECS,
  UAV_MAX_CHARGES,
  buildPracticeEnemyFleet,
  canPlaceShip,
  evaluateShot,
  formatCoord,
  formatUavRange,
  generateRandomFleet,
  getShipSpec,
  getSunkShipIds,
  getSunkShips,
  hasShotAt,
  scanUavArea,
} from "@/lib/engine";
import { sfx } from "@/lib/sound";
import type {
  Coord,
  Difficulty,
  GameMode,
  Orientation,
  PlacedShip,
  RoomOptions,
  RoomVisibility,
  SanitizedRoomState,
  ShipId,
  ShotRecord,
  UavScanRecord,
} from "@/lib/types";
import FleetStatus from "./FleetStatus";
import MainMenu from "./MainMenu";
import OceanGrid from "./OceanGrid";
import PlacementDock from "./PlacementDock";
import RoomChat from "./RoomChat";
import RulesModal from "./RulesModal";

const SESSION_KEY = "submarine_online_session_v1";

interface OnlineSession {
  code: string;
  playerId: string;
  playerToken: string;
}

interface LocalGameState {
  phase: "place_p1" | "handoff_p2_place" | "place_p2" | "handoff_battle" | "battle" | "finished";
  p1Name: string;
  p2Name: string;
  options: RoomOptions;
  p1Fleet: PlacedShip[];
  p2Fleet: PlacedShip[];
  p1Incoming: ShotRecord[];
  p2Incoming: ShotRecord[];
  p1UavScans: UavScanRecord[];
  p2UavScans: UavScanRecord[];
  p1UavCharges: number;
  p2UavCharges: number;
  activePlayer: 1 | 2;
  pendingNextPlayer: 1 | 2 | null;
  turnNumber: number;
  winner: 1 | 2 | null;
  lastBanner: string;
}

interface BotGameState {
  phase: "placement" | "battle" | "finished";
  playerName: string;
  difficulty: Difficulty;
  options: RoomOptions;
  playerFleet: PlacedShip[];
  botFleet: PlacedShip[];
  playerIncoming: ShotRecord[];
  botIncoming: ShotRecord[];
  uavScans: UavScanRecord[];
  uavCharges: number;
  turn: "player" | "bot";
  turnNumber: number;
  winner: "player" | "bot" | null;
  lastBanner: string;
}

interface PracticeState {
  phase: "placement" | "battle" | "finished";
  step: 1 | 2 | 3 | 4 | 5;
  playerFleet: PlacedShip[];
  enemyFleet: PlacedShip[];
  shots: ShotRecord[];
  uavScans: UavScanRecord[];
  uavCharges: number;
  revealEnemy: boolean;
  banner: string;
}

function nextUnplacedShip(fleet: PlacedShip[]): ShipId | null {
  const placed = new Set(fleet.map((s) => s.id));
  const next = FLEET_SPECS.find((s) => !placed.has(s.id));
  return next ? next.id : null;
}

function clearRoomUrlParam() {
  if (typeof window === "undefined") return;
  const url = new URL(window.location.href);
  if (url.searchParams.has("room")) {
    url.searchParams.delete("room");
    window.history.replaceState({}, "", url.pathname + url.search + url.hash);
  }
}

export default function SubmarineApp() {
  const [mode, setMode] = useState<GameMode>("menu");
  const [muted, setMuted] = useState(false);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [initialJoinCode, setInitialJoinCode] = useState("");
  const [copiedKey, setCopiedKey] = useState<"code" | "link" | null>(null);

  // Mobile battle board tab (shared across ALL modes)
  const [mobileBoard, setMobileBoard] = useState<"enemy" | "mine">("enemy");
  const [mobileChatOpen, setMobileChatOpen] = useState(false);
  const [seenChatCount, setSeenChatCount] = useState(0);

  // Placement workbench state
  const [draftFleet, setDraftFleet] = useState<PlacedShip[]>([]);
  const [selectedShipId, setSelectedShipId] = useState<ShipId | null>(FLEET_SPECS[0].id);
  const [orientation, setOrientation] = useState<Orientation>("H");

  // Active UAV 3x3 targeting mode
  const [uavAim, setUavAim] = useState(false);

  // Visual micro-shake triggers
  const [shakeEnemy, setShakeEnemy] = useState(false);
  const [shakeMine, setShakeMine] = useState(false);

  // Classic Online state
  const [onlineSession, setOnlineSession] = useState<OnlineSession | null>(null);
  const [roomState, setRoomState] = useState<SanitizedRoomState | null>(null);
  const [sseConnected, setSseConnected] = useState(false);
  const sseConnectedRef = useRef(false);
  const lastEventSeqRef = useRef<number>(0);
  const lastOutcomeKeyRef = useRef<string | null>(null);
  const timeoutSentTurnRef = useRef<number | null>(null);

  // Timer display for online
  const [timeLeft, setTimeLeft] = useState<number | null>(null);

  // Bot mode state + ref (prevents StrictMode double-turn bug)
  const [botGame, setBotGame] = useState<BotGameState | null>(null);
  const botGameRef = useRef<BotGameState | null>(null);
  const botTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Local mode state
  const [localGame, setLocalGame] = useState<LocalGameState | null>(null);

  // Practice mode state
  const [practice, setPractice] = useState<PracticeState | null>(null);

  // Toast banner
  const [toast, setToast] = useState<{
    text: string;
    tone: "emerald" | "amber" | "rose" | "sky";
  } | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const commitBotGame = useCallback((next: BotGameState | null) => {
    botGameRef.current = next;
    setBotGame(next);
  }, []);

  const showToast = useCallback(
    (text: string, tone: "emerald" | "amber" | "rose" | "sky" = "emerald") => {
      setToast({ text, tone });
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      toastTimerRef.current = setTimeout(() => setToast(null), 2800);
    },
    []
  );

  const triggerShake = useCallback((target: "enemy" | "mine") => {
    if (target === "enemy") {
      setShakeEnemy(false);
      requestAnimationFrame(() => setShakeEnemy(true));
      setTimeout(() => setShakeEnemy(false), 420);
    } else {
      setShakeMine(false);
      requestAnimationFrame(() => setShakeMine(true));
      setTimeout(() => setShakeMine(false), 420);
    }
  }, []);

  useEffect(() => {
    sseConnectedRef.current = sseConnected;
  }, [sseConnected]);

  // Init mute state & URL ?room= code & session restore
  useEffect(() => {
    setMuted(sfx.isMuted());

    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      const roomParam = params.get("room");
      if (roomParam) {
        setInitialJoinCode(roomParam.toUpperCase().slice(0, 6));
      }

      try {
        const saved = window.sessionStorage.getItem(SESSION_KEY);
        if (saved) {
          const parsed = JSON.parse(saved) as OnlineSession;
          if (parsed?.code && parsed?.playerId && parsed?.playerToken) {
            if (!roomParam || roomParam.toUpperCase() === parsed.code) {
              setOnlineSession(parsed);
              setMode("classic");
            }
          }
        }
      } catch {
        // ignore invalid storage
      }
    }
  }, []);

  const toggleMute = useCallback(() => {
    const next = sfx.toggleMute();
    setMuted(next);
  }, []);

  const resetWorkbench = useCallback((fleet: PlacedShip[] = []) => {
    setDraftFleet(fleet);
    setSelectedShipId(nextUnplacedShip(fleet));
    setOrientation("H");
    setUavAim(false);
  }, []);

  // Clear timers on unmount
  useEffect(() => {
    return () => {
      if (botTimerRef.current) clearTimeout(botTimerRef.current);
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  // Auto-reset UAV targeting whenever turn/phase changes
  useEffect(() => {
    setUavAim(false);
  }, [
    mode,
    roomState?.phase,
    roomState?.turnPlayerId,
    botGame?.phase,
    botGame?.turn,
    localGame?.phase,
    localGame?.activePlayer,
    practice?.phase,
  ]);

  // Online SSE subscription + fallback polling (ONLY when SSE is disconnected!)
  useEffect(() => {
    if (mode !== "classic" || !onlineSession) return;
    let active = true;

    const handleState = (next: SanitizedRoomState) => {
      if (!active) return;
      setRoomState(next);

      if (next.lastEvent && next.lastEvent.seq !== lastEventSeqRef.current) {
        const isInitial = lastEventSeqRef.current === 0;
        lastEventSeqRef.current = next.lastEvent.seq;
        if (!isInitial) {
          const ev = next.lastEvent;
          if (ev.kind === "shot") {
            const byMe = ev.actorId === next.youId;
            if (ev.result === "sunk") {
              sfx.shipSunk();
              triggerShake(byMe ? "enemy" : "mine");
              showToast(
                `${ev.actorName} menenggelamkan ${ev.shipName ?? "kapal"} di ${formatCoord(ev.row ?? 0, ev.col ?? 0)}!`,
                byMe ? "emerald" : "rose"
              );
            } else if (ev.result === "hit") {
              sfx.torpedoHit();
              triggerShake(byMe ? "enemy" : "mine");
              showToast(
                `${ev.actorName} mengenai sasaran di ${formatCoord(ev.row ?? 0, ev.col ?? 0)}!${ev.bonusTurn ? " (+1 Tembak)" : ""}`,
                byMe ? "amber" : "rose"
              );
            } else {
              sfx.torpedoMiss();
              showToast(
                `${ev.actorName} meleset di ${formatCoord(ev.row ?? 0, ev.col ?? 0)}.`,
                "sky"
              );
            }
          } else if (ev.kind === "uav") {
            sfx.uavScan();
            const rangeLabel = formatUavRange(ev.row ?? 0, ev.col ?? 0);
            if (ev.actorId === next.youId) {
              showToast(
                ev.detected
                  ? `UAV mendeteksi ${ev.contacts ?? 0} sel kapal selam di area ${rangeLabel}!`
                  : `UAV: area ${rangeLabel} bersih (0 kontak).`,
                ev.detected ? "amber" : "sky"
              );
            } else {
              showToast(`${ev.actorName} mengirim UAV 3×3 di area ${rangeLabel}!`, "sky");
            }
          } else if (ev.kind === "start") {
            sfx.uavScan();
            showToast(`Pertempuran dimulai! Giliran ${ev.actorName}.`, "emerald");
          } else if (ev.kind === "timeout") {
            showToast(`Waktu ${ev.actorName} habis! Giliran berpindah.`, "amber");
          } else if (ev.kind === "rematch") {
            lastOutcomeKeyRef.current = null;
            resetWorkbench([]);
            showToast("Tanding ulang disetujui! Atur ulang armadamu.", "sky");
          }
        }
      }

      // Play victory/defeat SFX EXACTLY ONCE per finished match
      if (next.phase === "finished" && next.winnerId) {
        const outcomeKey = `${next.code}:${next.winnerId}:${next.lastEvent?.seq ?? 0}`;
        if (lastOutcomeKeyRef.current !== outcomeKey) {
          lastOutcomeKeyRef.current = outcomeKey;
          if (next.winnerId === next.youId) {
            sfx.victory();
          } else {
            sfx.defeat();
          }
        }
      } else if (next.phase === "placement" || next.phase === "lobby") {
        lastOutcomeKeyRef.current = null;
      }
    };

    const url = `/api/rooms/${encodeURIComponent(onlineSession.code)}/stream?playerId=${encodeURIComponent(
      onlineSession.playerId
    )}&token=${encodeURIComponent(onlineSession.playerToken)}`;

    const es = new EventSource(url);
    es.onopen = () => setSseConnected(true);
    es.onerror = () => setSseConnected(false);
    es.addEventListener("state", (e) => {
      try {
        handleState(JSON.parse((e as MessageEvent).data) as SanitizedRoomState);
      } catch {
        // ignore parse error
      }
    });
    es.addEventListener("closed", () => {
      setErrorMsg("Room sudah kedaluwarsa.");
      setOnlineSession(null);
      setRoomState(null);
      setMode("menu");
      try {
        window.sessionStorage.removeItem(SESSION_KEY);
      } catch {
        // ignore
      }
    });

    // Polling fallback ONLY when SSE is down (prevents double polling on Neon)
    const poll = setInterval(async () => {
      if (sseConnectedRef.current) return;
      try {
        const res = await fetch(
          `/api/rooms/${encodeURIComponent(onlineSession.code)}?playerId=${encodeURIComponent(
            onlineSession.playerId
          )}&token=${encodeURIComponent(onlineSession.playerToken)}`,
          { cache: "no-store" }
        );
        if (res.status === 404 || res.status === 403) {
          setOnlineSession(null);
          setRoomState(null);
          setMode("menu");
          window.sessionStorage.removeItem(SESSION_KEY);
          return;
        }
        if (res.ok) {
          const data = (await res.json()) as { state: SanitizedRoomState };
          handleState(data.state);
        }
      } catch {
        // ignore
      }
    }, 4000);

    return () => {
      active = false;
      es.close();
      clearInterval(poll);
      setSseConnected(false);
      sseConnectedRef.current = false;
    };
  }, [mode, onlineSession, resetWorkbench, showToast, triggerShake]);

  // --- Online API Actions ---
  const sendRoomAction = useCallback(
    async (payload: Record<string, unknown>) => {
      if (!onlineSession) return;
      try {
        const res = await fetch(
          `/api/rooms/${encodeURIComponent(onlineSession.code)}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              ...payload,
              playerId: onlineSession.playerId,
              playerToken: onlineSession.playerToken,
            }),
          }
        );
        const data = await res.json();
        if (!res.ok) {
          showToast(data.error || "Aksi gagal.", "rose");
          return;
        }
        if (data.state) {
          setRoomState(data.state);
        }
      } catch {
        showToast("Koneksi terputus sementara.", "rose");
      }
    },
    [onlineSession, showToast]
  );

  // Real countdown timer + server-verified timeout trigger for online mode
  useEffect(() => {
    if (mode !== "classic" || !roomState?.turnDeadline || roomState.phase !== "battle") {
      setTimeLeft(null);
      return;
    }
    const turnNo = roomState.turnNumber;
    const deadline = roomState.turnDeadline;
    const update = () => {
      const diff = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      setTimeLeft(diff);
      if (diff <= 0 && timeoutSentTurnRef.current !== turnNo) {
        timeoutSentTurnRef.current = turnNo;
        void sendRoomAction({ action: "timeout" });
      }
    };
    update();
    const id = setInterval(update, 500);
    return () => clearInterval(id);
  }, [mode, roomState?.turnDeadline, roomState?.phase, roomState?.turnNumber, sendRoomAction]);

  const createOnlineRoom = async (params: {
    hostName: string;
    visibility: RoomVisibility;
    options: RoomOptions;
  }) => {
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/rooms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(params),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gagal membuat room.");
      const sess: OnlineSession = {
        code: data.state.code,
        playerId: data.playerId,
        playerToken: data.playerToken,
      };
      window.sessionStorage.setItem(SESSION_KEY, JSON.stringify(sess));
      lastEventSeqRef.current = 0;
      lastOutcomeKeyRef.current = null;
      timeoutSentTurnRef.current = null;
      clearRoomUrlParam();
      setOnlineSession(sess);
      setRoomState(data.state);
      resetWorkbench([]);
      setMode("classic");
      sfx.click();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Gagal membuat room.");
    } finally {
      setBusy(false);
    }
  };

  const joinOnlineRoom = async (code: string, playerName: string) => {
    const clean = code.trim().toUpperCase();
    if (!clean) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/rooms/${encodeURIComponent(clean)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "join", playerName }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gagal masuk room.");
      const sess: OnlineSession = {
        code: data.state.code,
        playerId: data.playerId,
        playerToken: data.playerToken,
      };
      window.sessionStorage.setItem(SESSION_KEY, JSON.stringify(sess));
      lastEventSeqRef.current = 0;
      lastOutcomeKeyRef.current = null;
      timeoutSentTurnRef.current = null;
      clearRoomUrlParam();
      setOnlineSession(sess);
      setRoomState(data.state);
      resetWorkbench([]);
      setMode("classic");
      sfx.click();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Gagal masuk room.");
    } finally {
      setBusy(false);
    }
  };

  const leaveToMenu = useCallback(async () => {
    if (botTimerRef.current) {
      clearTimeout(botTimerRef.current);
      botTimerRef.current = null;
    }
    if (mode === "classic" && onlineSession) {
      await sendRoomAction({ action: "leave" });
      try {
        window.sessionStorage.removeItem(SESSION_KEY);
      } catch {
        // ignore
      }
      setOnlineSession(null);
      setRoomState(null);
      lastEventSeqRef.current = 0;
      lastOutcomeKeyRef.current = null;
      timeoutSentTurnRef.current = null;
    }
    clearRoomUrlParam();
    setInitialJoinCode("");
    commitBotGame(null);
    setLocalGame(null);
    setPractice(null);
    setErrorMsg(null);
    setUavAim(false);
    setMobileChatOpen(false);
    setSeenChatCount(0);
    setMode("menu");
    sfx.click();
  }, [commitBotGame, mode, onlineSession, sendRoomAction]);

  // --- Mode Starters ---
  const startBotMode = (params: {
    playerName: string;
    difficulty: Difficulty;
    options: RoomOptions;
  }) => {
    if (botTimerRef.current) {
      clearTimeout(botTimerRef.current);
      botTimerRef.current = null;
    }
    sfx.click();
    resetWorkbench([]);
    setMobileBoard("enemy");
    commitBotGame({
      phase: "placement",
      playerName: params.playerName,
      difficulty: params.difficulty,
      options: params.options,
      playerFleet: [],
      botFleet: generateRandomFleet(params.options.noTouch),
      playerIncoming: [],
      botIncoming: [],
      uavScans: [],
      uavCharges: params.options.uavEnabled ? UAV_MAX_CHARGES : 0,
      turn: "player",
      turnNumber: 1,
      winner: null,
      lastBanner: "Atur 5 kapal selammu sebelum pertempuran dimulai.",
    });
    setMode("bot");
  };

  const startLocalMode = (params: {
    p1Name: string;
    p2Name: string;
    options: RoomOptions;
  }) => {
    sfx.click();
    resetWorkbench([]);
    setMobileBoard("enemy");
    setLocalGame({
      phase: "place_p1",
      p1Name: params.p1Name,
      p2Name: params.p2Name,
      options: params.options,
      p1Fleet: [],
      p2Fleet: [],
      p1Incoming: [],
      p2Incoming: [],
      p1UavScans: [],
      p2UavScans: [],
      p1UavCharges: params.options.uavEnabled ? UAV_MAX_CHARGES : 0,
      p2UavCharges: params.options.uavEnabled ? UAV_MAX_CHARGES : 0,
      activePlayer: 1,
      pendingNextPlayer: null,
      turnNumber: 1,
      winner: null,
      lastBanner: `${params.p1Name}, sembunyikan armadamu!`,
    });
    setMode("local");
  };

  const startPracticeMode = () => {
    sfx.click();
    resetWorkbench([]);
    setMobileBoard("enemy");
    setPractice({
      phase: "placement",
      step: 1,
      playerFleet: [],
      enemyFleet: buildPracticeEnemyFleet(),
      shots: [],
      uavScans: [],
      uavCharges: UAV_MAX_CHARGES,
      revealEnemy: false,
      banner: "Langkah 1/5: Susun 5 kapal selam di papan (klik manual atau tekan Acak).",
    });
    setMode("practice");
  };

  // --- Shared Placement Helpers ---
  const currentNoTouch =
    mode === "classic"
      ? roomState?.options.noTouch ?? false
      : mode === "bot"
      ? botGame?.options.noTouch ?? false
      : mode === "local"
      ? localGame?.options.noTouch ?? false
      : false;

  const isPlacingPhase =
    (mode === "classic" &&
      roomState?.phase === "placement" &&
      !roomState.players.find((p) => p?.id === roomState.youId)?.placementDone) ||
    (mode === "bot" && botGame?.phase === "placement") ||
    (mode === "local" && (localGame?.phase === "place_p1" || localGame?.phase === "place_p2")) ||
    (mode === "practice" && practice?.phase === "placement");

  // Compute whether current player can legally activate UAV targeting right now
  const canUseUavNow = useMemo(() => {
    if (mode === "classic" && roomState) {
      const me = roomState.players.find((p) => p?.id === roomState.youId);
      return Boolean(
        roomState.phase === "battle" &&
          roomState.options.uavEnabled &&
          me &&
          me.uavCharges > 0 &&
          roomState.turnPlayerId === me.id
      );
    }
    if (mode === "bot" && botGame) {
      return (
        botGame.phase === "battle" &&
        botGame.options.uavEnabled &&
        botGame.uavCharges > 0 &&
        botGame.turn === "player"
      );
    }
    if (mode === "local" && localGame) {
      const charges =
        localGame.activePlayer === 1 ? localGame.p1UavCharges : localGame.p2UavCharges;
      return (
        localGame.phase === "battle" &&
        localGame.options.uavEnabled &&
        charges > 0
      );
    }
    if (mode === "practice" && practice) {
      return practice.phase === "battle" && practice.uavCharges > 0;
    }
    return false;
  }, [mode, roomState, botGame, localGame, practice]);

  const handlePlaceCell = (row: number, col: number) => {
    if (!selectedShipId) return;
    const spec = getShipSpec(selectedShipId);
    const candidate: PlacedShip = {
      id: spec.id,
      row,
      col,
      size: spec.size,
      orientation,
    };
    if (!canPlaceShip(candidate, draftFleet, currentNoTouch)) {
      showToast(
        currentNoTouch
          ? "Tidak bisa di sini: keluar batas atau terlalu dekat kapal lain."
          : "Tidak bisa di sini: keluar batas atau bertumpuk.",
        "rose"
      );
      return;
    }
    const next = [...draftFleet.filter((s) => s.id !== spec.id), candidate];
    setDraftFleet(next);
    setSelectedShipId(nextUnplacedShip(next));
    sfx.place();
  };

  const handlePickUpShip = (ship: PlacedShip) => {
    setDraftFleet((prev) => prev.filter((s) => s.id !== ship.id));
    setSelectedShipId(ship.id);
    setOrientation(ship.orientation);
    sfx.click();
  };

  const handleRandomize = useCallback(() => {
    const rand = generateRandomFleet(currentNoTouch);
    setDraftFleet(rand);
    setSelectedShipId(null);
    sfx.place();
  }, [currentNoTouch]);

  const handleRotate = useCallback(() => {
    if (!selectedShipId) return;
    setOrientation((o) => (o === "H" ? "V" : "H"));
    sfx.rotate();
  }, [selectedShipId]);

  // Keyboard shortcuts: R rotate, A randomize, S toggle UAV (only when legal!), Esc cancel UAV, M mute
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA")) {
        return;
      }
      const key = e.key.toLowerCase();
      if (key === "m") {
        toggleMute();
      } else if (key === "escape" && uavAim) {
        setUavAim(false);
        sfx.click();
      } else if (key === "r" && isPlacingPhase) {
        e.preventDefault();
        handleRotate();
      } else if (key === "a" && isPlacingPhase) {
        e.preventDefault();
        handleRandomize();
      } else if (key === "s" && canUseUavNow) {
        e.preventDefault();
        sfx.click();
        setUavAim((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [canUseUavNow, handleRandomize, handleRotate, isPlacingPhase, toggleMute, uavAim]);

  // --- Bot AI turn execution (side-effect FREE updater — StrictMode safe!) ---
  const runBotTurn = useCallback(() => {
    if (botTimerRef.current) {
      clearTimeout(botTimerRef.current);
      botTimerRef.current = null;
    }
    botTimerRef.current = setTimeout(() => {
      botTimerRef.current = null;
      const prev = botGameRef.current;
      if (!prev || prev.phase !== "battle" || prev.turn !== "bot") return;

      const sunkIds = getSunkShipIds(prev.playerFleet, prev.playerIncoming);
      const coord = chooseBotShot(
        prev.difficulty,
        prev.playerIncoming,
        sunkIds,
        prev.options.noTouch
      );
      const evalRes = evaluateShot(
        prev.playerFleet,
        prev.playerIncoming,
        coord.row,
        coord.col
      );
      const shot: ShotRecord = {
        row: coord.row,
        col: coord.col,
        result: evalRes.result,
        shipId: evalRes.ship?.id,
        turn: prev.turnNumber,
        by: "bot",
      };
      const nextIncoming = [...prev.playerIncoming, shot];
      const shipName = evalRes.ship ? getShipSpec(evalRes.ship.id).name : "";

      if (evalRes.result === "sunk") {
        sfx.shipSunk();
        triggerShake("mine");
      } else if (evalRes.result === "hit") {
        sfx.torpedoHit();
        triggerShake("mine");
      } else {
        sfx.torpedoMiss();
      }

      if (evalRes.allSunk) {
        sfx.defeat();
        commitBotGame({
          ...prev,
          playerIncoming: nextIncoming,
          phase: "finished",
          winner: "bot",
          lastBanner: `Bot menenggelamkan ${shipName} dan memenangkan duel!`,
        });
        return;
      }

      const getsBonus =
        prev.options.bonusTurnOnHit &&
        (evalRes.result === "hit" || evalRes.result === "sunk");

      commitBotGame({
        ...prev,
        playerIncoming: nextIncoming,
        turn: getsBonus ? "bot" : "player",
        turnNumber: prev.turnNumber + 1,
        lastBanner:
          evalRes.result === "sunk"
            ? `Bot menenggelamkan ${shipName} di ${formatCoord(coord.row, coord.col)}!`
            : evalRes.result === "hit"
            ? `Bot mengenai kapalmu di ${formatCoord(coord.row, coord.col)}!${getsBonus ? " Bot tembak lagi." : ""}`
            : `Tembakan bot meleset di ${formatCoord(coord.row, coord.col)}. Giliran kamu!`,
      });

      if (getsBonus) {
        runBotTurn();
      }
    }, 680);
  }, [commitBotGame, triggerShake]);

  // --- Bot Mode Actions ---
  const handleBotFire = (row: number, col: number) => {
    const current = botGameRef.current;
    if (!current || current.phase !== "battle" || current.turn !== "player") return;

    if (uavAim) {
      if (!current.options.uavEnabled || current.uavCharges <= 0) {
        setUavAim(false);
        return;
      }
      const scan = scanUavArea(current.botFleet, current.botIncoming, row, col);
      sfx.uavScan();
      setUavAim(false);
      commitBotGame({
        ...current,
        uavCharges: current.uavCharges - 1,
        uavScans: [
          ...current.uavScans,
          { row, col, contacts: scan.contacts, detected: scan.detected, turn: current.turnNumber },
        ],
        lastBanner: scan.detected
          ? `UAV mendeteksi ${scan.contacts} sel kapal selam di area ${scan.rangeLabel}!`
          : `UAV: area ${scan.rangeLabel} bersih (0 kontak).`,
      });
      showToast(
        scan.detected
          ? `UAV: TERDETEKSI ${scan.contacts} sel di ${scan.rangeLabel}!`
          : `UAV: Area ${scan.rangeLabel} bersih.`,
        scan.detected ? "amber" : "sky"
      );
      return;
    }

    if (hasShotAt(current.botIncoming, row, col)) return;
    const evalRes = evaluateShot(current.botFleet, current.botIncoming, row, col);
    const shot: ShotRecord = {
      row,
      col,
      result: evalRes.result,
      shipId: evalRes.ship?.id,
      turn: current.turnNumber,
      by: "player",
    };
    const nextShots = [...current.botIncoming, shot];
    const shipName = evalRes.ship ? getShipSpec(evalRes.ship.id).name : "";

    if (evalRes.result === "sunk") {
      sfx.shipSunk();
      triggerShake("enemy");
    } else if (evalRes.result === "hit") {
      sfx.torpedoHit();
      triggerShake("enemy");
    } else {
      sfx.torpedoMiss();
    }

    if (evalRes.allSunk) {
      sfx.victory();
      commitBotGame({
        ...current,
        botIncoming: nextShots,
        phase: "finished",
        winner: "player",
        lastBanner: "Selamat! Seluruh armada Bot telah ditenggelamkan!",
      });
      return;
    }

    const getsBonus =
      current.options.bonusTurnOnHit &&
      (evalRes.result === "hit" || evalRes.result === "sunk");

    commitBotGame({
      ...current,
      botIncoming: nextShots,
      turn: getsBonus ? "player" : "bot",
      turnNumber: current.turnNumber + 1,
      lastBanner:
        evalRes.result === "sunk"
          ? `Tenggelam! ${shipName} hancur di ${formatCoord(row, col)}!${getsBonus ? " Tembak lagi!" : ""}`
          : evalRes.result === "hit"
          ? `KENA di ${formatCoord(row, col)}!${getsBonus ? " Bonus tembakan!" : ""}`
          : `Meleset di ${formatCoord(row, col)}. Bot sedang membidik...`,
    });

    if (!getsBonus) {
      runBotTurn();
    }
  };

  // --- Local Pass & Play Actions ---
  const handleLocalFire = (row: number, col: number) => {
    if (!localGame || localGame.phase !== "battle") return;
    const isP1 = localGame.activePlayer === 1;
    const targetFleet = isP1 ? localGame.p2Fleet : localGame.p1Fleet;
    const targetIncoming = isP1 ? localGame.p2Incoming : localGame.p1Incoming;
    const myCharges = isP1 ? localGame.p1UavCharges : localGame.p2UavCharges;

    if (uavAim) {
      if (!localGame.options.uavEnabled || myCharges <= 0) {
        setUavAim(false);
        return;
      }
      const scan = scanUavArea(targetFleet, targetIncoming, row, col);
      sfx.uavScan();
      setUavAim(false);
      setLocalGame({
        ...localGame,
        p1UavCharges: isP1 ? myCharges - 1 : localGame.p1UavCharges,
        p2UavCharges: isP1 ? localGame.p2UavCharges : myCharges - 1,
        p1UavScans: isP1
          ? [...localGame.p1UavScans, { row, col, contacts: scan.contacts, detected: scan.detected, turn: localGame.turnNumber }]
          : localGame.p1UavScans,
        p2UavScans: isP1
          ? localGame.p2UavScans
          : [...localGame.p2UavScans, { row, col, contacts: scan.contacts, detected: scan.detected, turn: localGame.turnNumber }],
        lastBanner: scan.detected
          ? `UAV mendeteksi ${scan.contacts} sel kapal selam di area ${scan.rangeLabel}!`
          : `UAV: area ${scan.rangeLabel} bersih (0 kontak).`,
      });
      showToast(
        scan.detected
          ? `UAV: TERDETEKSI ${scan.contacts} sel di ${scan.rangeLabel}!`
          : `UAV: Area ${scan.rangeLabel} bersih.`,
        scan.detected ? "amber" : "sky"
      );
      return;
    }

    if (hasShotAt(targetIncoming, row, col)) return;
    const evalRes = evaluateShot(targetFleet, targetIncoming, row, col);
    const shot: ShotRecord = {
      row,
      col,
      result: evalRes.result,
      shipId: evalRes.ship?.id,
      turn: localGame.turnNumber,
      by: isP1 ? "p1" : "p2",
    };
    const nextShots = [...targetIncoming, shot];
    const shipName = evalRes.ship ? getShipSpec(evalRes.ship.id).name : "";

    if (evalRes.result === "sunk") {
      sfx.shipSunk();
      triggerShake("enemy");
    } else if (evalRes.result === "hit") {
      sfx.torpedoHit();
      triggerShake("enemy");
    } else {
      sfx.torpedoMiss();
    }

    if (evalRes.allSunk) {
      sfx.victory();
      setLocalGame({
        ...localGame,
        p1Incoming: isP1 ? localGame.p1Incoming : nextShots,
        p2Incoming: isP1 ? nextShots : localGame.p2Incoming,
        phase: "finished",
        winner: localGame.activePlayer,
        lastBanner: `${isP1 ? localGame.p1Name : localGame.p2Name} memenangkan duel lokal!`,
      });
      return;
    }

    const getsBonus =
      localGame.options.bonusTurnOnHit &&
      (evalRes.result === "hit" || evalRes.result === "sunk");

    const nextPlayer: 1 | 2 = getsBonus ? localGame.activePlayer : isP1 ? 2 : 1;

    setLocalGame({
      ...localGame,
      p1Incoming: isP1 ? localGame.p1Incoming : nextShots,
      p2Incoming: isP1 ? nextShots : localGame.p2Incoming,
      phase: getsBonus ? "battle" : "handoff_battle",
      pendingNextPlayer: getsBonus ? null : nextPlayer,
      activePlayer: localGame.activePlayer,
      turnNumber: localGame.turnNumber + 1,
      lastBanner:
        evalRes.result === "sunk"
          ? `${shipName} tenggelam di ${formatCoord(row, col)}!${getsBonus ? " Tembak lagi!" : ""}`
          : evalRes.result === "hit"
          ? `KENA di ${formatCoord(row, col)}!${getsBonus ? " Bonus tembakan!" : ""}`
          : `Meleset di ${formatCoord(row, col)}. Serahkan perangkat ke lawan!`,
    });
  };

  // --- Practice Mode Actions ---
  const handlePracticeAction = (row: number, col: number) => {
    if (!practice || practice.phase !== "battle") return;

    if (uavAim) {
      if (practice.uavCharges <= 0) {
        setUavAim(false);
        return;
      }
      const scan = scanUavArea(practice.enemyFleet, practice.shots, row, col);
      sfx.uavScan();
      setUavAim(false);
      const nextStep = practice.step === 3 ? 4 : practice.step;
      setPractice({
        ...practice,
        step: nextStep,
        uavCharges: practice.uavCharges - 1,
        uavScans: [
          ...practice.uavScans,
          { row, col, contacts: scan.contacts, detected: scan.detected, turn: practice.shots.length + 1 },
        ],
        banner:
          nextStep === 4
            ? scan.detected
              ? `Bagus! UAV mendeteksi ${scan.contacts} sel kapal selam di area ${scan.rangeLabel}. Langkah 4/5: Tembak area tersebut sampai kapal tenggelam!`
              : `Area ${scan.rangeLabel} bersih (0 kontak). Kamu masih punya UAV — pindai sekitar E6!`
            : scan.detected
            ? `UAV mendeteksi ${scan.contacts} sel kapal selam di area ${scan.rangeLabel}.`
            : `UAV: area ${scan.rangeLabel} bersih (0 kontak).`,
      });
      return;
    }

    if (hasShotAt(practice.shots, row, col)) return;
    const evalRes = evaluateShot(practice.enemyFleet, practice.shots, row, col);
    const shot: ShotRecord = {
      row,
      col,
      result: evalRes.result,
      shipId: evalRes.ship?.id,
      turn: practice.shots.length + 1,
      by: "player",
    };
    const nextShots = [...practice.shots, shot];
    const shipName = evalRes.ship ? getShipSpec(evalRes.ship.id).name : "";

    if (evalRes.result === "sunk") {
      sfx.shipSunk();
      triggerShake("enemy");
    } else if (evalRes.result === "hit") {
      sfx.torpedoHit();
      triggerShake("enemy");
    } else {
      sfx.torpedoMiss();
    }

    if (evalRes.allSunk) {
      sfx.victory();
      setPractice({
        ...practice,
        shots: nextShots,
        phase: "finished",
        step: 5,
        banner: "Luar biasa! Kamu telah menenggelamkan seluruh armada latihan!",
      });
      return;
    }

    let nextStep = practice.step;
    let nextBanner =
      evalRes.result === "sunk"
        ? `Tenggelam! ${shipName} hancur di ${formatCoord(row, col)}!`
        : evalRes.result === "hit"
        ? `KENA di ${formatCoord(row, col)}! Cek sel tetangganya (atas/bawah/kiri/kanan).`
        : `Meleset di ${formatCoord(row, col)}. Coba petak lain.`;

    if (practice.step === 2) {
      nextStep = 3;
      nextBanner = `Tepat sasaran di ${formatCoord(row, col)}! Langkah 3/5: Aktifkan tombol UAV Recon lalu klik area sekitar E6 untuk memindai 3×3.`;
    } else if (practice.step === 4 && evalRes.result === "sunk") {
      nextStep = 5;
      nextBanner = `Mantap! ${shipName} tenggelam. Langkah 5/5: Bebas hancurkan sisa armada latihan!`;
    }

    setPractice({
      ...practice,
      shots: nextShots,
      step: nextStep,
      banner: nextBanner,
    });
  };

  // --- Copy helper ---
  const copyText = (text: string, key: "code" | "link") => {
    if (typeof navigator === "undefined" || !navigator.clipboard) return;
    navigator.clipboard.writeText(text).then(() => {
      setCopiedKey(key);
      showToast(key === "code" ? "Kode room disalin!" : "Link undangan disalin!", "emerald");
      setTimeout(() => setCopiedKey(null), 1600);
    });
  };

  // --- Practice tutorial highlighted cells (before early return) ---
  const practiceHighlights: Coord[] = useMemo(() => {
    if (mode !== "practice" || !practice || practice.phase !== "battle") return [];
    if (practice.step === 2) return [{ row: 1, col: 2 }]; // C2 on Leviathan
    if (practice.step === 3 && uavAim) return [{ row: 5, col: 4 }]; // E6
    return [];
  }, [mode, practice, uavAim]);

  // Unread chat count for mobile chat button (must run before any early return!)
  const totalChatMessages = roomState?.chat.length ?? 0;
  const unreadChatCount = mobileChatOpen ? 0 : Math.max(0, totalChatMessages - seenChatCount);

  useEffect(() => {
    if (mobileChatOpen) {
      setSeenChatCount(totalChatMessages);
    }
  }, [mobileChatOpen, totalChatMessages]);

  if (mode === "menu") {
    return (
      <>
        <MainMenu
          muted={muted}
          onToggleMute={toggleMute}
          onOpenRules={() => setRulesOpen(true)}
          onCreateOnline={createOnlineRoom}
          onJoinOnline={joinOnlineRoom}
          onStartBot={startBotMode}
          onStartLocal={startLocalMode}
          onStartPractice={startPracticeMode}
          initialJoinCode={initialJoinCode}
          busy={busy}
          errorMsg={errorMsg}
        />
        <RulesModal open={rulesOpen} onClose={() => setRulesOpen(false)} />
      </>
    );
  }

  const headerBadge =
    mode === "classic"
      ? `ROOM ${roomState?.code ?? onlineSession?.code ?? ""}`
      : mode === "bot"
      ? `VS BOT (${botGame?.difficulty === "easy" ? "MUDAH" : botGame?.difficulty === "medium" ? "SEDANG" : "SULIT"})`
      : mode === "local"
      ? "LOKAL 2P"
      : "MODE LATIHAN";

  return (
    <div className="ocean-backdrop radar-grid-bg min-h-[100dvh] px-2 py-1.5 sm:px-4 sm:py-3 lg:min-h-screen lg:px-6 lg:py-6">
      <div className="mx-auto max-w-7xl">
        {/* Top HUD Bar */}
        <header className="glass-panel mb-2 flex items-center justify-between gap-2 rounded-2xl px-2.5 py-1.5 sm:px-4 sm:py-2 lg:mb-4 lg:px-5 lg:py-2.5">
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            <button
              type="button"
              onClick={() => void leaveToMenu()}
              aria-label="Kembali ke menu"
              className="flex shrink-0 items-center gap-1.5 rounded-xl border border-slate-700/80 bg-slate-900/70 px-2 py-1.5 text-xs font-medium text-slate-200 transition hover:border-emerald-400/50 hover:text-white"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Menu</span>
            </button>

            <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
              <Radar className="h-4 w-4 shrink-0 text-emerald-300 sm:h-5 sm:w-5" />
              <span className="hidden text-sm font-bold tracking-tight text-white sm:inline sm:text-base">
                SUBMARINE
              </span>
              <span className="font-mono-tech truncate rounded-full border border-emerald-400/35 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-300 sm:px-2.5">
                {headerBadge}
              </span>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            {mode === "classic" && roomState && roomState.phase !== "lobby" && (
              <button
                type="button"
                onClick={() => setMobileChatOpen(true)}
                aria-label="Buka chat radio"
                className="relative flex h-8 items-center gap-1 rounded-xl border border-cyan-400/35 bg-cyan-500/10 px-2 text-xs font-medium text-cyan-200 lg:hidden"
              >
                <MessageSquare className="h-3.5 w-3.5" />
                {unreadChatCount > 0 && (
                  <span className="font-mono-tech flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-500 px-1 text-[9px] font-bold text-white">
                    {unreadChatCount > 9 ? "9+" : unreadChatCount}
                  </span>
                )}
              </button>
            )}

            {mode === "classic" && (
              <span
                className={`flex items-center gap-1 rounded-full border px-2 py-1 text-[10px] font-medium sm:px-2.5 ${
                  sseConnected
                    ? "border-emerald-400/35 bg-emerald-500/10 text-emerald-300"
                    : "border-amber-400/35 bg-amber-500/10 text-amber-300"
                }`}
              >
                {sseConnected ? <Wifi className="h-3 w-3" /> : <WifiOff className="h-3 w-3" />}
                <span className="hidden sm:inline">{sseConnected ? "Live" : "Sync"}</span>
              </span>
            )}

            <button
              type="button"
              onClick={() => setRulesOpen(true)}
              aria-label="Panduan"
              className="flex h-8 w-8 items-center justify-center rounded-xl border border-slate-700/80 bg-slate-900/70 text-slate-200 transition hover:border-cyan-400/50 hover:text-cyan-300"
            >
              <HelpCircle className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={toggleMute}
              aria-label="Suara"
              className="flex h-8 w-8 items-center justify-center rounded-xl border border-slate-700/80 bg-slate-900/70 text-slate-200 transition hover:border-emerald-400/50 hover:text-emerald-300"
            >
              {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
            </button>
          </div>
        </header>

        {/* Live toast notification */}
        {toast && (
          <div className="pointer-events-none fixed left-1/2 top-14 z-50 w-[max-content] max-w-[92vw] -translate-x-1/2 sm:top-5">
            <div
              className={`rounded-full border px-4 py-2 text-xs font-semibold shadow-2xl backdrop-blur-md ${
                toast.tone === "rose"
                  ? "border-rose-400/50 bg-rose-950/90 text-rose-100"
                  : toast.tone === "amber"
                  ? "border-amber-400/50 bg-amber-950/90 text-amber-100"
                  : toast.tone === "sky"
                  ? "border-sky-400/50 bg-sky-950/90 text-sky-100"
                  : "border-emerald-400/50 bg-emerald-950/90 text-emerald-100"
              }`}
            >
              {toast.text}
            </div>
          </div>
        )}

        {/* ==================== CLASSIC ONLINE MODE ==================== */}
        {mode === "classic" && roomState && (() => {
          const me = roomState.players.find((p) => p?.id === roomState.youId) ?? roomState.players[0];
          const opp = roomState.players.find((p) => p && p.id !== roomState.youId) ?? null;
          const isMyTurn = roomState.turnPlayerId === me.id;
          const mySunkIds = getSunkShipIds(roomState.myFleet, roomState.incomingShots);
          const myRematchAsked = roomState.rematchRequests.includes(me.id);
          const oppRematchAsked = opp ? roomState.rematchRequests.includes(opp.id) : false;
          const inviteLink =
            typeof window !== "undefined"
              ? `${window.location.origin}/?room=${roomState.code}`
              : `/?room=${roomState.code}`;

          if (roomState.phase === "lobby") {
            return (
              <div className="grid gap-5 lg:grid-cols-[1.2fr_0.8fr]">
                <div className="glass-panel rounded-2xl p-5 sm:p-6">
                  <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <span className="font-mono-tech text-[11px] text-emerald-300 uppercase">
                        {roomState.visibility === "public" ? "Room Publik" : "Room Privat"} • 2 Pemain Non-NPC
                      </span>
                      <h2 className="mt-1 text-2xl font-bold text-white">
                        Kode Room:{" "}
                        <span className="font-mono-tech tracking-widest text-emerald-300">
                          {roomState.code}
                        </span>
                      </h2>
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => copyText(roomState.code, "code")}
                        className="flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900/80 px-3 py-2 text-xs font-medium text-slate-200 transition hover:border-emerald-400/50"
                      >
                        {copiedKey === "code" ? <Check className="h-3.5 w-3.5 text-emerald-300" /> : <Copy className="h-3.5 w-3.5" />}
                        Kode
                      </button>
                      <button
                        type="button"
                        onClick={() => copyText(inviteLink, "link")}
                        className="flex items-center gap-1.5 rounded-xl border border-cyan-400/40 bg-cyan-500/15 px-3 py-2 text-xs font-semibold text-cyan-200 transition hover:bg-cyan-500/25"
                      >
                        {copiedKey === "link" ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                        Salin Link
                      </button>
                    </div>
                  </div>

                  <div className="mb-4 grid items-stretch gap-2.5 sm:grid-cols-[1fr_auto_1fr] sm:gap-3">
                    {[roomState.players[0], roomState.players[1]].map((p, idx) => (
                      <div key={idx} className="contents">
                        {idx === 1 && (
                          <div className="flex items-center justify-center">
                            <span className="font-mono-tech rounded-full border border-cyan-400/35 bg-cyan-500/10 px-2.5 py-1 text-[10px] font-bold tracking-widest text-cyan-200">
                              VS
                            </span>
                          </div>
                        )}
                        <div
                          className={`flex flex-col justify-between rounded-xl border p-3.5 sm:p-4 ${
                            p
                              ? "border-emerald-400/35 bg-emerald-500/5"
                              : "border-dashed border-slate-700 bg-slate-950/40"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono-tech text-[10px] text-slate-400 uppercase">
                              Pemain {idx + 1} {p?.id === roomState.hostId ? "• HOST" : ""}
                            </span>
                            {p ? (
                              <span
                                className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                  p.ready
                                    ? "bg-emerald-500/20 text-emerald-300"
                                    : "bg-slate-800 text-slate-400"
                                }`}
                              >
                                {p.ready ? "SIAP" : "MENUNGGU"}
                              </span>
                            ) : (
                              <span className="h-2 w-2 animate-ping rounded-full bg-amber-400/80" />
                            )}
                          </div>
                          <div className="mt-2 truncate text-base font-bold text-white">
                            {p ? p.name : "Menunggu lawan..."}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="mb-5 flex flex-wrap gap-2 text-[11px]">
                    <span className="rounded-full border border-slate-700 bg-slate-900/70 px-3 py-1 text-slate-300">
                      {roomState.options.bonusTurnOnHit ? "Hit = Tembak Lagi" : "Giliran Bergantian"}
                    </span>
                    <span className="rounded-full border border-slate-700 bg-slate-900/70 px-3 py-1 text-slate-300">
                      {roomState.options.uavEnabled ? "3× UAV Recon 3×3" : "Tanpa UAV"}
                    </span>
                    {roomState.options.noTouch && (
                      <span className="rounded-full border border-amber-400/30 bg-amber-500/10 px-3 py-1 text-amber-200">
                        Kapal Tanpa Bersentuhan
                      </span>
                    )}
                    <span className="rounded-full border border-slate-700 bg-slate-900/70 px-3 py-1 text-slate-300">
                      Timer: {roomState.options.turnSeconds === 0 ? "Bebas" : `${roomState.options.turnSeconds}s`}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => void sendRoomAction({ action: "ready", ready: !me.ready })}
                    className={`w-full rounded-xl px-5 py-3 text-sm font-bold transition ${
                      me.ready
                        ? "border border-amber-400/50 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25"
                        : "bg-gradient-to-r from-emerald-500 to-cyan-500 text-slate-950 shadow-[0_0_20px_rgba(34,243,196,0.3)] hover:brightness-110"
                    }`}
                  >
                    {me.ready ? "Batalkan Status Siap" : "Saya Siap Bertempur!"}
                  </button>
                  {!opp && (
                    <p className="mt-2.5 text-center text-xs text-slate-400">
                      Bagikan kode <span className="font-mono-tech text-emerald-300">{roomState.code}</span> atau link undangan ke temanmu untuk mulai.
                    </p>
                  )}
                </div>

                <RoomChat
                  messages={roomState.chat}
                  youId={roomState.youId}
                  onSend={(text) => void sendRoomAction({ action: "chat", text })}
                />
              </div>
            );
          }

          if (roomState.phase === "placement") {
            return (
              <div className="grid gap-2 lg:grid-cols-[1.1fr_0.9fr] lg:gap-5">
                <OceanGrid
                  title="Papan Armada Kamu"
                  subtitle="Susun 5 kapal selammu — klik kapal di papan untuk memindahkannya"
                  ships={me.placementDone ? roomState.myFleet : draftFleet}
                  shots={[]}
                  interactive={!me.placementDone}
                  mode="place"
                  placingShip={
                    !me.placementDone && selectedShipId
                      ? {
                          id: selectedShipId,
                          size: getShipSpec(selectedShipId).size,
                          orientation,
                        }
                      : null
                  }
                  noTouch={roomState.options.noTouch}
                  selectedShipId={selectedShipId}
                  onCellClick={handlePlaceCell}
                  onShipClick={handlePickUpShip}
                  onContextRotate={handleRotate}
                  badgeText={me.placementDone ? "TERKUNCI" : "SUSUN"}
                  maxBoardClass="max-w-[min(100%,440px,calc(100dvh-295px))] lg:max-w-[440px]"
                />

                <div className="space-y-2 lg:space-y-4">
                  <PlacementDock
                    fleet={me.placementDone ? roomState.myFleet : draftFleet}
                    selectedShipId={selectedShipId}
                    orientation={orientation}
                    noTouch={roomState.options.noTouch}
                    locked={me.placementDone}
                    lockLabel="Kunci Formasi & Siap!"
                    onSelectShip={setSelectedShipId}
                    onRotate={handleRotate}
                    onRandomize={handleRandomize}
                    onClear={() => resetWorkbench([])}
                    onConfirm={() => void sendRoomAction({ action: "place", fleet: draftFleet })}
                    onUnlock={() => {
                      resetWorkbench(roomState.myFleet);
                      void sendRoomAction({ action: "unplace" });
                    }}
                  />

                  <div className="glass-panel rounded-xl px-3 py-2 text-[11px] text-slate-300 lg:px-4 lg:py-3 lg:text-xs">
                    Lawan ({opp?.name ?? "Lawan"}):{" "}
                    <span className={opp?.placementDone ? "font-bold text-emerald-300" : "text-amber-300"}>
                      {opp?.placementDone ? "Sudah mengunci formasi!" : "Sedang menyusun..."}
                    </span>
                  </div>

                  <div className="hidden lg:block">
                    <RoomChat
                      messages={roomState.chat}
                      youId={roomState.youId}
                      onSend={(text) => void sendRoomAction({ action: "chat", text })}
                    />
                  </div>
                </div>
              </div>
            );
          }

          const isWinner = roomState.winnerId === me.id;
          return (
            <div className="space-y-2 lg:space-y-4">
              <div
                className={`glass-panel flex items-center justify-between gap-2 rounded-2xl px-3 py-1.5 lg:gap-3 lg:px-4 lg:py-3 ${
                  roomState.phase === "finished"
                    ? isWinner
                      ? "border-emerald-400/50 bg-emerald-500/10"
                      : "border-rose-400/50 bg-rose-500/10"
                    : isMyTurn
                    ? "border-emerald-400/50 bg-emerald-500/10"
                    : "border-slate-700"
                }`}
              >
                <div className="flex min-w-0 flex-1 items-center gap-2 lg:gap-3">
                  {roomState.phase === "finished" ? (
                    <Trophy className={`h-4 w-4 shrink-0 lg:h-5 lg:w-5 ${isWinner ? "text-amber-300" : "text-rose-300"}`} />
                  ) : (
                    <Crosshair className={`h-4 w-4 shrink-0 lg:h-5 lg:w-5 ${isMyTurn ? "text-emerald-300" : "text-slate-400"}`} />
                  )}
                  <div className="min-w-0">
                    <div className="truncate text-xs font-bold text-white lg:text-sm">
                      {roomState.phase === "finished"
                        ? isWinner
                          ? "KEMENANGAN ARMADA!"
                          : "ARMADA GUGUR — KALAH"
                        : isMyTurn
                        ? uavAim
                          ? "UAV Aktif — Pilih area 3×3"
                          : `Giliran Kamu (${me.name})`
                        : `Giliran ${opp?.name ?? "Lawan"}...`}
                    </div>
                    <div className="font-mono-tech truncate text-[10px] text-slate-400 lg:text-[11px]">
                      #{roomState.turnNumber} • {me.hits}/{me.shotsFired} kena • {me.sunkCount}/5 tenggelam
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 lg:gap-2">
                  {timeLeft !== null && roomState.phase === "battle" && (
                    <span
                      className={`font-mono-tech rounded-lg border px-2 py-1 text-[11px] font-bold lg:px-2.5 lg:text-xs ${
                        timeLeft <= 10
                          ? "border-rose-400/60 bg-rose-500/20 text-rose-200"
                          : "border-cyan-400/40 bg-cyan-500/10 text-cyan-200"
                      }`}
                    >
                      {timeLeft}s
                    </span>
                  )}

                  {roomState.phase === "battle" &&
                    roomState.options.uavEnabled &&
                    me.uavCharges > 0 && (
                      <button
                        type="button"
                        disabled={!isMyTurn}
                        onClick={() => {
                          sfx.click();
                          setUavAim((v) => !v);
                        }}
                        className={`flex items-center gap-1 rounded-xl border px-2.5 py-1 text-[11px] font-bold transition disabled:opacity-40 lg:gap-1.5 lg:px-3 lg:py-1.5 lg:text-xs ${
                          uavAim
                            ? "border-amber-300 bg-amber-400 text-slate-950 shadow-[0_0_16px_rgba(245,158,11,0.5)]"
                            : "border-amber-400/50 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25"
                        }`}
                      >
                        <Plane className="h-3.5 w-3.5" />
                        UAV ({me.uavCharges})
                      </button>
                    )}

                  {roomState.phase === "battle" && (
                    <button
                      type="button"
                      onClick={() => void sendRoomAction({ action: "forfeit" })}
                      aria-label="Menyerah"
                      className="flex items-center gap-1 rounded-xl border border-rose-500/35 bg-rose-500/10 px-2 py-1 text-[11px] text-rose-200 hover:bg-rose-500/20 lg:px-2.5 lg:py-1.5 lg:text-xs"
                    >
                      <Flag className="h-3.5 w-3.5" />
                      <span className="hidden sm:inline">Menyerah</span>
                    </button>
                  )}

                  {roomState.phase === "finished" && opp && (
                    <button
                      type="button"
                      disabled={myRematchAsked}
                      onClick={() => void sendRoomAction({ action: "rematch" })}
                      className={`flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-[11px] font-bold transition lg:px-4 lg:py-2 lg:text-xs ${
                        myRematchAsked
                          ? "cursor-default border border-amber-400/40 bg-amber-500/15 text-amber-200"
                          : oppRematchAsked
                          ? "animate-pulse bg-gradient-to-r from-amber-400 to-emerald-400 text-slate-950"
                          : "bg-gradient-to-r from-emerald-500 to-cyan-500 text-slate-950 hover:brightness-110"
                      }`}
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      {myRematchAsked
                        ? "Menunggu..."
                        : oppRematchAsked
                        ? `Setujui (${opp.name})`
                        : "Tanding Ulang"}
                    </button>
                  )}

                  {roomState.phase === "finished" && !opp && (
                    <span className="rounded-xl border border-slate-700 bg-slate-900/80 px-2.5 py-1 text-[11px] text-slate-400 lg:px-3 lg:py-1.5 lg:text-xs">
                      Lawan keluar
                    </span>
                  )}
                </div>
              </div>

              <MobileBoardSwitcher
                active={mobileBoard}
                enemyLabel={`Radar ${opp?.name ?? "Lawan"}`}
                mineLabel="Armada Kamu"
                onChange={setMobileBoard}
              />

              <div className="grid gap-2 lg:grid-cols-[1fr_1fr_280px] lg:gap-4">
                <div className={mobileBoard === "enemy" ? "block" : "hidden lg:block"}>
                  <OceanGrid
                    title={`Radar ${opp?.name ?? "Lawan"}`}
                    subtitle={
                      roomState.phase === "finished"
                        ? "Seluruh posisi armada lawan terbuka"
                        : uavAim
                        ? "Klik pusat area 3×3 untuk UAV Recon"
                        : "Klik petak untuk meluncurkan torpedo"
                    }
                    ships={roomState.revealedEnemyShips}
                    sunkShipIds={roomState.enemySunkShipIds}
                    shots={roomState.outgoingShots}
                    uavScans={roomState.myUavScans}
                    interactive={roomState.phase === "battle" && isMyTurn}
                    mode={uavAim ? "uav" : "fire"}
                    accent={uavAim ? "amber" : "emerald"}
                    shake={shakeEnemy}
                    badgeText={`${roomState.enemySunkShipIds.length}/5 Tenggelam`}
                    maxBoardClass="max-w-[min(100%,440px,calc(100dvh-250px))] lg:max-w-[440px]"
                    onCellClick={(r, c) => {
                      if (uavAim) {
                        if (me.uavCharges <= 0) {
                          setUavAim(false);
                          return;
                        }
                        setUavAim(false);
                        void sendRoomAction({ action: "uav", row: r, col: c });
                      } else if (!hasShotAt(roomState.outgoingShots, r, c)) {
                        void sendRoomAction({ action: "fire", row: r, col: c });
                      }
                    }}
                  />
                </div>

                <div className={mobileBoard === "mine" ? "block" : "hidden lg:block"}>
                  <OceanGrid
                    title={`Armada ${me.name}`}
                    subtitle="Posisi kapal selam kamu & serangan masuk"
                    ships={roomState.myFleet}
                    sunkShipIds={mySunkIds}
                    shots={roomState.incomingShots}
                    accent="sky"
                    shake={shakeMine}
                    badgeText={`${5 - mySunkIds.length}/5 Tersisa`}
                    maxBoardClass="max-w-[min(100%,440px,calc(100dvh-250px))] lg:max-w-[440px]"
                  />
                </div>

                <div className="space-y-2 lg:space-y-3">
                  <div className={mobileBoard === "enemy" ? "block" : "hidden lg:block"}>
                    <FleetStatus
                      title="Target Lawan"
                      sunkShipIds={roomState.enemySunkShipIds}
                      compact
                      mobileStrip
                    />
                  </div>
                  <div className={mobileBoard === "mine" ? "block" : "hidden lg:block"}>
                    <FleetStatus
                      title="Armada Kamu"
                      sunkShipIds={mySunkIds}
                      compact
                      mobileStrip
                    />
                  </div>
                  <div className="hidden lg:block">
                    <RoomChat
                      messages={roomState.chat}
                      youId={roomState.youId}
                      onSend={(text) => void sendRoomAction({ action: "chat", text })}
                    />
                  </div>
                </div>
              </div>
            </div>
          );
        })()}

        {mode === "classic" && !roomState && (
          <div className="glass-panel mx-auto max-w-md rounded-2xl p-8 text-center">
            <Radar className="mx-auto mb-3 h-10 w-10 animate-pulse text-emerald-300" />
            <p className="text-sm font-medium text-white">Menghubungkan ke room...</p>
            <button
              type="button"
              onClick={() => void leaveToMenu()}
              className="mt-4 rounded-xl border border-slate-700 px-4 py-2 text-xs text-slate-300 hover:text-white"
            >
              Kembali ke Menu
            </button>
          </div>
        )}

        {/* ==================== VS BOT MODE ==================== */}
        {mode === "bot" && botGame && (() => {
          const mySunkIds = getSunkShipIds(botGame.playerFleet, botGame.playerIncoming);
          const botSunkIds = getSunkShipIds(botGame.botFleet, botGame.botIncoming);

          if (botGame.phase === "placement") {
            return (
              <div className="grid gap-2 lg:grid-cols-[1.1fr_0.9fr] lg:gap-5">
                <OceanGrid
                  title={`Armada ${botGame.playerName}`}
                  subtitle="Atur 5 kapal selammu — klik kapal di papan untuk memindahkannya"
                  ships={draftFleet}
                  shots={[]}
                  interactive
                  mode="place"
                  placingShip={
                    selectedShipId
                      ? { id: selectedShipId, size: getShipSpec(selectedShipId).size, orientation }
                      : null
                  }
                  noTouch={botGame.options.noTouch}
                  selectedShipId={selectedShipId}
                  onCellClick={handlePlaceCell}
                  onShipClick={handlePickUpShip}
                  onContextRotate={handleRotate}
                  badgeText="SUSUN"
                  maxBoardClass="max-w-[min(100%,440px,calc(100dvh-265px))] lg:max-w-[440px]"
                />
                <PlacementDock
                  fleet={draftFleet}
                  selectedShipId={selectedShipId}
                  orientation={orientation}
                  noTouch={botGame.options.noTouch}
                  lockLabel="Mulai Pertempuran!"
                  onSelectShip={setSelectedShipId}
                  onRotate={handleRotate}
                  onRandomize={handleRandomize}
                  onClear={() => resetWorkbench([])}
                  onConfirm={() => {
                    sfx.uavScan();
                    commitBotGame({
                      ...botGame,
                      playerFleet: draftFleet,
                      phase: "battle",
                      lastBanner: "Pertempuran dimulai! Luncurkan torpedo pertamamu ke radar Bot.",
                    });
                  }}
                />
              </div>
            );
          }

          return (
            <div className="space-y-2 lg:space-y-4">
              <div
                className={`glass-panel flex items-center justify-between gap-2 rounded-2xl px-3 py-1.5 lg:gap-3 lg:px-4 lg:py-3 ${
                  botGame.phase === "finished"
                    ? botGame.winner === "player"
                      ? "border-emerald-400/50 bg-emerald-500/10"
                      : "border-rose-400/50 bg-rose-500/10"
                    : botGame.turn === "player"
                    ? "border-emerald-400/45 bg-emerald-500/10"
                    : "border-sky-400/40 bg-sky-500/5"
                }`}
              >
                <div className="flex min-w-0 flex-1 items-center gap-2 lg:gap-3">
                  {botGame.phase === "finished" ? (
                    <Trophy
                      className={`h-4 w-4 shrink-0 lg:h-5 lg:w-5 ${
                        botGame.winner === "player" ? "text-amber-300" : "text-rose-300"
                      }`}
                    />
                  ) : (
                    <Crosshair className="h-4 w-4 shrink-0 text-emerald-300 lg:h-5 lg:w-5" />
                  )}
                  <div className="min-w-0">
                    <div className="line-clamp-2 text-xs font-bold leading-snug text-white lg:text-sm">
                      {botGame.lastBanner}
                    </div>
                    <div className="font-mono-tech truncate text-[10px] text-slate-400 lg:text-[11px]">
                      Tembak: {botGame.botIncoming.length} • Bot: {botSunkIds.length}/5 • Kamu: {5 - mySunkIds.length}/5
                    </div>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-1.5 lg:gap-2">
                  {botGame.phase === "battle" &&
                    botGame.options.uavEnabled &&
                    botGame.uavCharges > 0 && (
                      <button
                        type="button"
                        disabled={botGame.turn !== "player"}
                        onClick={() => {
                          sfx.click();
                          setUavAim((v) => !v);
                        }}
                        className={`flex items-center gap-1 rounded-xl border px-2.5 py-1 text-[11px] font-bold transition disabled:opacity-40 lg:gap-1.5 lg:px-3 lg:py-1.5 lg:text-xs ${
                          uavAim
                            ? "border-amber-300 bg-amber-400 text-slate-950"
                            : "border-amber-400/50 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25"
                        }`}
                      >
                        <Plane className="h-3.5 w-3.5" />
                        UAV ({botGame.uavCharges})
                      </button>
                    )}

                  {botGame.phase === "finished" && (
                    <button
                      type="button"
                      onClick={() =>
                        startBotMode({
                          playerName: botGame.playerName,
                          difficulty: botGame.difficulty,
                          options: botGame.options,
                        })
                      }
                      className="flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-sky-500 to-emerald-500 px-3 py-1.5 text-[11px] font-bold text-slate-950 lg:px-4 lg:py-2 lg:text-xs"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Main Lagi
                    </button>
                  )}
                </div>
              </div>

              <MobileBoardSwitcher
                active={mobileBoard}
                enemyLabel="Radar Bot"
                mineLabel="Armada Kamu"
                onChange={setMobileBoard}
              />

              <div className="grid gap-2 lg:grid-cols-[1fr_1fr_260px] lg:gap-4">
                <div className={mobileBoard === "enemy" ? "block" : "hidden lg:block"}>
                  <OceanGrid
                    title="Radar Bot"
                    subtitle={
                      uavAim ? "Klik pusat 3×3 untuk UAV Recon" : "Klik petak untuk menembak"
                    }
                    ships={
                      botGame.phase === "finished"
                        ? botGame.botFleet
                        : getSunkShips(botGame.botFleet, botGame.botIncoming)
                    }
                    sunkShipIds={botSunkIds}
                    shots={botGame.botIncoming}
                    uavScans={botGame.uavScans}
                    interactive={botGame.phase === "battle" && botGame.turn === "player"}
                    mode={uavAim ? "uav" : "fire"}
                    accent={uavAim ? "amber" : "emerald"}
                    shake={shakeEnemy}
                    badgeText={`${botSunkIds.length}/5 Tenggelam`}
                    maxBoardClass="max-w-[min(100%,440px,calc(100dvh-250px))] lg:max-w-[440px]"
                    onCellClick={handleBotFire}
                  />
                </div>
                <div className={mobileBoard === "mine" ? "block" : "hidden lg:block"}>
                  <OceanGrid
                    title={`Armada ${botGame.playerName}`}
                    subtitle="Serangan masuk dari Bot"
                    ships={botGame.playerFleet}
                    sunkShipIds={mySunkIds}
                    shots={botGame.playerIncoming}
                    accent="sky"
                    shake={shakeMine}
                    badgeText={`${5 - mySunkIds.length}/5 Tersisa`}
                    maxBoardClass="max-w-[min(100%,440px,calc(100dvh-250px))] lg:max-w-[440px]"
                  />
                </div>
                <div className="space-y-2 lg:space-y-3">
                  <div className={mobileBoard === "enemy" ? "block" : "hidden lg:block"}>
                    <FleetStatus title="Target Bot" sunkShipIds={botSunkIds} compact mobileStrip />
                  </div>
                  <div className={mobileBoard === "mine" ? "block" : "hidden lg:block"}>
                    <FleetStatus title="Armada Kamu" sunkShipIds={mySunkIds} compact mobileStrip />
                  </div>
                </div>
              </div>
            </div>
          );
        })()}

        {/* ==================== LOCAL PASS & PLAY MODE ==================== */}
        {mode === "local" && localGame && (() => {
          const isP1 = localGame.activePlayer === 1;
          const activeName = isP1 ? localGame.p1Name : localGame.p2Name;
          const oppName = isP1 ? localGame.p2Name : localGame.p1Name;

          if (localGame.phase === "handoff_p2_place" || localGame.phase === "handoff_battle") {
            const nextName =
              localGame.phase === "handoff_p2_place"
                ? localGame.p2Name
                : localGame.pendingNextPlayer === 1
                ? localGame.p1Name
                : localGame.p2Name;
            return (
              <div className="glass-panel mx-auto mt-10 max-w-lg rounded-2xl border-amber-400/40 p-8 text-center">
                <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl border border-amber-400/40 bg-amber-500/15">
                  <Shield className="h-8 w-8 text-amber-300" />
                </div>
                <span className="font-mono-tech text-[11px] font-semibold tracking-wider text-amber-300 uppercase">
                  Tirai Privasi Layar
                </span>
                <h2 className="mt-2 text-2xl font-bold text-white">
                  Serahkan perangkat ke {nextName}
                </h2>
                <p className="mt-2 text-sm text-slate-400">
                  {localGame.lastBanner || "Pastikan lawan tidak melihat posisi kapal selam."}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    sfx.click();
                    setMobileBoard("enemy");
                    if (localGame.phase === "handoff_p2_place") {
                      resetWorkbench([]);
                      setLocalGame({ ...localGame, phase: "place_p2" });
                    } else {
                      setLocalGame({
                        ...localGame,
                        phase: "battle",
                        activePlayer: localGame.pendingNextPlayer ?? 1,
                        pendingNextPlayer: null,
                      });
                    }
                  }}
                  className="mt-6 w-full rounded-xl bg-gradient-to-r from-amber-400 to-orange-500 px-5 py-3 text-sm font-bold text-slate-950 transition hover:brightness-110"
                >
                  Saya {nextName}, Tampilkan Layar Saya
                </button>
              </div>
            );
          }

          if (localGame.phase === "place_p1" || localGame.phase === "place_p2") {
            const placingP1 = localGame.phase === "place_p1";
            return (
              <div className="grid gap-2 lg:grid-cols-[1.1fr_0.9fr] lg:gap-5">
                <OceanGrid
                  title={`Armada ${placingP1 ? localGame.p1Name : localGame.p2Name}`}
                  subtitle="Sembunyikan 5 kapal selammu — klik kapal di papan untuk memindahkan"
                  ships={draftFleet}
                  shots={[]}
                  interactive
                  mode="place"
                  placingShip={
                    selectedShipId
                      ? { id: selectedShipId, size: getShipSpec(selectedShipId).size, orientation }
                      : null
                  }
                  noTouch={localGame.options.noTouch}
                  selectedShipId={selectedShipId}
                  onCellClick={handlePlaceCell}
                  onShipClick={handlePickUpShip}
                  onContextRotate={handleRotate}
                  accent={placingP1 ? "emerald" : "amber"}
                  badgeText={placingP1 ? "PEMAIN 1" : "PEMAIN 2"}
                  maxBoardClass="max-w-[min(100%,440px,calc(100dvh-265px))] lg:max-w-[440px]"
                />
                <PlacementDock
                  fleet={draftFleet}
                  selectedShipId={selectedShipId}
                  orientation={orientation}
                  noTouch={localGame.options.noTouch}
                  lockLabel={placingP1 ? `Kunci & Giliran ${localGame.p2Name}` : "Kunci & Mulai Duel!"}
                  onSelectShip={setSelectedShipId}
                  onRotate={handleRotate}
                  onRandomize={handleRandomize}
                  onClear={() => resetWorkbench([])}
                  onConfirm={() => {
                    sfx.uavScan();
                    if (placingP1) {
                      setLocalGame({
                        ...localGame,
                        p1Fleet: draftFleet,
                        phase: "handoff_p2_place",
                        lastBanner: `${localGame.p1Name} sudah selesai menyusun armada.`,
                      });
                    } else {
                      setLocalGame({
                        ...localGame,
                        p2Fleet: draftFleet,
                        phase: "handoff_battle",
                        pendingNextPlayer: 1,
                        lastBanner: `Kedua armada siap! ${localGame.p1Name} mendapat tembakan pertama.`,
                      });
                    }
                  }}
                />
              </div>
            );
          }

          const myFleet = isP1 ? localGame.p1Fleet : localGame.p2Fleet;
          const myIncoming = isP1 ? localGame.p1Incoming : localGame.p2Incoming;
          const oppFleet = isP1 ? localGame.p2Fleet : localGame.p1Fleet;
          const oppIncoming = isP1 ? localGame.p2Incoming : localGame.p1Incoming;
          const myScans = isP1 ? localGame.p1UavScans : localGame.p2UavScans;
          const myCharges = isP1 ? localGame.p1UavCharges : localGame.p2UavCharges;
          const mySunkIds = getSunkShipIds(myFleet, myIncoming);
          const oppSunkIds = getSunkShipIds(oppFleet, oppIncoming);

          return (
            <div className="space-y-2 lg:space-y-4">
              <div className="glass-panel flex items-center justify-between gap-2 rounded-2xl px-3 py-1.5 lg:gap-3 lg:px-4 lg:py-3">
                <div className="flex min-w-0 flex-1 items-center gap-2 lg:gap-3">
                  {localGame.phase === "finished" ? (
                    <Trophy className="h-4 w-4 shrink-0 text-amber-300 lg:h-5 lg:w-5" />
                  ) : (
                    <Users className="h-4 w-4 shrink-0 text-amber-300 lg:h-5 lg:w-5" />
                  )}
                  <div className="min-w-0">
                    <div className="truncate text-xs font-bold text-white lg:text-sm">
                      {localGame.phase === "finished"
                        ? `${localGame.winner === 1 ? localGame.p1Name : localGame.p2Name} MENANG!`
                        : `Giliran ${activeName}${uavAim ? " • UAV 3×3" : ""}`}
                    </div>
                    <div className="font-mono-tech truncate text-[10px] text-slate-400 lg:text-[11px]">
                      {localGame.lastBanner}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 lg:gap-2">
                  {localGame.phase === "battle" &&
                    localGame.options.uavEnabled &&
                    myCharges > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          sfx.click();
                          setUavAim((v) => !v);
                        }}
                        className={`flex items-center gap-1 rounded-xl border px-2.5 py-1 text-[11px] font-bold transition lg:gap-1.5 lg:px-3 lg:py-1.5 lg:text-xs ${
                          uavAim
                            ? "border-amber-300 bg-amber-400 text-slate-950"
                            : "border-amber-400/50 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25"
                        }`}
                      >
                        <Plane className="h-3.5 w-3.5" />
                        UAV ({myCharges})
                      </button>
                    )}

                  {localGame.phase === "finished" && (
                    <button
                      type="button"
                      onClick={() =>
                        startLocalMode({
                          p1Name: localGame.p1Name,
                          p2Name: localGame.p2Name,
                          options: localGame.options,
                        })
                      }
                      className="flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-400 to-orange-500 px-3 py-1.5 text-[11px] font-bold text-slate-950 lg:px-4 lg:py-2 lg:text-xs"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Main Lagi
                    </button>
                  )}
                </div>
              </div>

              <MobileBoardSwitcher
                active={mobileBoard}
                enemyLabel={`Radar ${oppName}`}
                mineLabel={`Armada ${activeName}`}
                onChange={setMobileBoard}
              />

              <div className="grid gap-2 lg:grid-cols-[1fr_1fr_260px] lg:gap-4">
                <div className={mobileBoard === "enemy" ? "block" : "hidden lg:block"}>
                  <OceanGrid
                    title={`Radar ${oppName}`}
                    subtitle={uavAim ? "Klik pusat 3×3 untuk UAV Recon" : "Klik petak untuk menyerang"}
                    ships={
                      localGame.phase === "finished"
                        ? oppFleet
                        : getSunkShips(oppFleet, oppIncoming)
                    }
                    sunkShipIds={oppSunkIds}
                    shots={oppIncoming}
                    uavScans={myScans}
                    interactive={localGame.phase === "battle"}
                    mode={uavAim ? "uav" : "fire"}
                    accent={uavAim ? "amber" : "emerald"}
                    shake={shakeEnemy}
                    badgeText={`${oppSunkIds.length}/5 Tenggelam`}
                    maxBoardClass="max-w-[min(100%,440px,calc(100dvh-250px))] lg:max-w-[440px]"
                    onCellClick={handleLocalFire}
                  />
                </div>
                <div className={mobileBoard === "mine" ? "block" : "hidden lg:block"}>
                  <OceanGrid
                    title={`Armada ${activeName}`}
                    subtitle="Posisi rahasia milik pemain aktif"
                    ships={myFleet}
                    sunkShipIds={mySunkIds}
                    shots={myIncoming}
                    accent="sky"
                    shake={shakeMine}
                    badgeText={`${5 - mySunkIds.length}/5 Tersisa`}
                    maxBoardClass="max-w-[min(100%,440px,calc(100dvh-250px))] lg:max-w-[440px]"
                  />
                </div>
                <div className="space-y-2 lg:space-y-3">
                  <div className={mobileBoard === "enemy" ? "block" : "hidden lg:block"}>
                    <FleetStatus title={`Target ${oppName}`} sunkShipIds={oppSunkIds} compact mobileStrip />
                  </div>
                  <div className={mobileBoard === "mine" ? "block" : "hidden lg:block"}>
                    <FleetStatus title={`Armada ${activeName}`} sunkShipIds={mySunkIds} compact mobileStrip />
                  </div>
                </div>
              </div>
            </div>
          );
        })()}

        {/* ==================== PRACTICE MODE ==================== */}
        {mode === "practice" && practice && (() => {
          const enemySunkIds = getSunkShipIds(practice.enemyFleet, practice.shots);

          if (practice.phase === "placement") {
            return (
              <div className="space-y-2 lg:space-y-4">
                <div className="glass-panel flex items-center gap-2 rounded-2xl border-violet-400/40 bg-violet-500/10 px-3 py-2 lg:gap-3 lg:px-4 lg:py-3">
                  <GraduationCap className="h-4 w-4 shrink-0 text-violet-300 lg:h-5 lg:w-5" />
                  <div className="truncate text-[11px] font-medium text-violet-100 lg:text-sm">
                    {practice.banner}
                  </div>
                </div>

                <div className="grid gap-2 lg:grid-cols-[1.1fr_0.9fr] lg:gap-5">
                  <OceanGrid
                    title="Papan Latihan Kamu"
                    subtitle="Pilih kapal di Galangan lalu klik petak, atau klik kapal untuk memindahkan"
                    ships={draftFleet}
                    shots={[]}
                    interactive
                    mode="place"
                    placingShip={
                      selectedShipId
                        ? { id: selectedShipId, size: getShipSpec(selectedShipId).size, orientation }
                        : null
                    }
                    selectedShipId={selectedShipId}
                    onCellClick={handlePlaceCell}
                    onShipClick={handlePickUpShip}
                    onContextRotate={handleRotate}
                    accent="emerald"
                    badgeText="LANGKAH 1/5"
                    maxBoardClass="max-w-[min(100%,440px,calc(100dvh-300px))] lg:max-w-[440px]"
                  />
                  <PlacementDock
                    fleet={draftFleet}
                    selectedShipId={selectedShipId}
                    orientation={orientation}
                    noTouch={false}
                    lockLabel="Lanjut ke Langkah 2 →"
                    onSelectShip={setSelectedShipId}
                    onRotate={handleRotate}
                    onRandomize={handleRandomize}
                    onClear={() => resetWorkbench([])}
                    onConfirm={() => {
                      sfx.uavScan();
                      setPractice({
                        ...practice,
                        playerFleet: draftFleet,
                        phase: "battle",
                        step: 2,
                        banner:
                          "Langkah 2/5: Luncurkan torpedo pertamamu ke petak C2 yang berkedip kuning!",
                      });
                    }}
                  />
                </div>
              </div>
            );
          }

          return (
            <div className="space-y-2 lg:space-y-4">
              <div className="glass-panel flex items-center justify-between gap-2 rounded-2xl border-violet-400/40 bg-violet-500/10 px-3 py-1.5 lg:gap-3 lg:px-4 lg:py-3">
                <div className="flex min-w-0 flex-1 items-center gap-2 lg:gap-3">
                  <GraduationCap className="h-4 w-4 shrink-0 text-violet-300 lg:h-5 lg:w-5" />
                  <div className="min-w-0">
                    <div className="line-clamp-2 text-[11px] font-bold leading-snug text-white lg:text-sm">
                      {practice.banner}
                    </div>
                    <div className="font-mono-tech text-[10px] text-violet-200/80 lg:text-[11px]">
                      Langkah {practice.step}/5 • {enemySunkIds.length}/5 tenggelam • {practice.shots.length} tembak
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 lg:gap-2">
                  {practice.phase === "battle" && practice.uavCharges > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        sfx.click();
                        setUavAim((v) => !v);
                      }}
                      className={`flex items-center gap-1 rounded-xl border px-2.5 py-1 text-[11px] font-bold transition lg:gap-1.5 lg:px-3 lg:py-1.5 lg:text-xs ${
                        uavAim
                          ? "border-amber-300 bg-amber-400 text-slate-950"
                          : practice.step === 3
                          ? "animate-pulse border-amber-300 bg-amber-500/25 text-amber-100"
                          : "border-amber-400/50 bg-amber-500/15 text-amber-200"
                      }`}
                    >
                      <Plane className="h-3.5 w-3.5" />
                      UAV ({practice.uavCharges})
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() =>
                      setPractice((p) => (p ? { ...p, revealEnemy: !p.revealEnemy } : p))
                    }
                    aria-label={practice.revealEnemy ? "Sembunyikan jawaban" : "Lihat jawaban"}
                    className="flex items-center gap-1 rounded-xl border border-slate-600 bg-slate-900/70 px-2 py-1 text-[11px] text-slate-200 hover:border-cyan-400/50 lg:gap-1.5 lg:px-3 lg:py-1.5 lg:text-xs"
                  >
                    {practice.revealEnemy ? (
                      <>
                        <EyeOff className="h-3.5 w-3.5" />
                        <span className="hidden sm:inline">Sembunyikan</span>
                      </>
                    ) : (
                      <>
                        <Eye className="h-3.5 w-3.5" />
                        <span className="hidden sm:inline">Lihat Jawaban</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={startPracticeMode}
                    aria-label="Ulangi latihan"
                    className="flex items-center gap-1 rounded-xl border border-violet-400/45 bg-violet-500/20 px-2 py-1 text-[11px] font-semibold text-violet-100 hover:bg-violet-500/30 lg:gap-1.5 lg:px-3 lg:py-1.5 lg:text-xs"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">Ulangi</span>
                  </button>
                </div>
              </div>

              <MobileBoardSwitcher
                active={mobileBoard}
                enemyLabel="Sasaran Latihan"
                mineLabel="Armada Kamu"
                onChange={setMobileBoard}
              />

              <div className="grid gap-2 lg:grid-cols-[1fr_1fr_260px] lg:gap-4">
                <div className={mobileBoard === "enemy" ? "block" : "hidden lg:block"}>
                  <OceanGrid
                    title="Armada Sasaran Latihan"
                    subtitle={
                      uavAim
                        ? "Klik area sekitar E6 untuk memindai UAV 3×3"
                        : "Klik petak untuk menembakkan torpedo"
                    }
                    ships={
                      practice.revealEnemy || practice.phase === "finished"
                        ? practice.enemyFleet
                        : getSunkShips(practice.enemyFleet, practice.shots)
                    }
                    sunkShipIds={enemySunkIds}
                    shots={practice.shots}
                    uavScans={practice.uavScans}
                    interactive={practice.phase === "battle"}
                    mode={uavAim ? "uav" : "fire"}
                    highlightCells={practiceHighlights}
                    accent={uavAim ? "amber" : "emerald"}
                    shake={shakeEnemy}
                    badgeText={`${enemySunkIds.length}/5 Tenggelam`}
                    maxBoardClass="max-w-[min(100%,440px,calc(100dvh-250px))] lg:max-w-[440px]"
                    onCellClick={handlePracticeAction}
                  />
                </div>
                <div className={mobileBoard === "mine" ? "block" : "hidden lg:block"}>
                  <OceanGrid
                    title="Armada Kamu"
                    subtitle="Aman selama mode latihan berlangsung"
                    ships={practice.playerFleet}
                    shots={[]}
                    accent="sky"
                    badgeText="AMAN"
                    maxBoardClass="max-w-[min(100%,440px,calc(100dvh-250px))] lg:max-w-[440px]"
                  />
                </div>
                <FleetStatus title="Target Latihan" sunkShipIds={enemySunkIds} compact mobileStrip />
              </div>
            </div>
          );
        })()}
      </div>

      {/* Mobile Chat Bottom Sheet (Classic Online) */}
      {mobileChatOpen && mode === "classic" && roomState && (
        <div
          className="fixed inset-0 z-50 flex items-end bg-black/70 p-2 backdrop-blur-sm lg:hidden"
          onClick={() => setMobileChatOpen(false)}
        >
          <div
            className="glass-panel w-full rounded-2xl border-cyan-400/30 p-2"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-1 flex items-center justify-between px-2 pt-1">
              <span className="text-xs font-bold text-cyan-300 uppercase">
                Komunikasi Radio
              </span>
              <button
                type="button"
                onClick={() => setMobileChatOpen(false)}
                aria-label="Tutup chat"
                className="rounded-lg border border-slate-700 p-1 text-slate-300"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <RoomChat
              messages={roomState.chat}
              youId={roomState.youId}
              onSend={(text) => void sendRoomAction({ action: "chat", text })}
            />
          </div>
        </div>
      )}

      <RulesModal open={rulesOpen} onClose={() => setRulesOpen(false)} />
    </div>
  );
}

function MobileBoardSwitcher({
  active,
  enemyLabel,
  mineLabel,
  onChange,
}: {
  active: "enemy" | "mine";
  enemyLabel: string;
  mineLabel: string;
  onChange: (next: "enemy" | "mine") => void;
}) {
  return (
    <div className="grid grid-cols-2 gap-1.5 lg:hidden">
      <button
        type="button"
        onClick={() => onChange("enemy")}
        className={`truncate rounded-xl border px-2 py-1.5 text-[11px] font-bold transition ${
          active === "enemy"
            ? "border-emerald-400/60 bg-emerald-500/15 text-emerald-200"
            : "border-slate-700 bg-slate-900/60 text-slate-400"
        }`}
      >
        {enemyLabel}
      </button>
      <button
        type="button"
        onClick={() => onChange("mine")}
        className={`truncate rounded-xl border px-2 py-1.5 text-[11px] font-bold transition ${
          active === "mine"
            ? "border-sky-400/60 bg-sky-500/15 text-sky-200"
            : "border-slate-700 bg-slate-900/60 text-slate-400"
        }`}
      >
        {mineLabel}
      </button>
    </div>
  );
}
