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
  Radar,
  RotateCcw,
  Shield,
  Trophy,
  Users,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
} from "lucide-react";
import { chooseBotShot } from "@/lib/ai";
import {
  FLEET_SPECS,
  buildPracticeEnemyFleet,
  canPlaceShip,
  countSonarContacts,
  evaluateShot,
  formatCoord,
  generateRandomFleet,
  getShipSpec,
  getSunkShipIds,
  getSunkShips,
  hasShotAt,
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
  SonarPingRecord,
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
  p1Incoming: ShotRecord[]; // shots by p2 on p1
  p2Incoming: ShotRecord[]; // shots by p1 on p2
  p1SonarPings: SonarPingRecord[];
  p2SonarPings: SonarPingRecord[];
  p1SonarCharges: number;
  p2SonarCharges: number;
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
  playerIncoming: ShotRecord[]; // shots by bot
  botIncoming: ShotRecord[]; // shots by player
  sonarPings: SonarPingRecord[];
  sonarCharges: number;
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
  sonarPings: SonarPingRecord[];
  sonarCharges: number;
  revealEnemy: boolean;
  banner: string;
}

const DEFAULT_OPTIONS: RoomOptions = {
  bonusTurnOnHit: true,
  sonarEnabled: true,
  noTouch: false,
  turnSeconds: 0,
};

function nextUnplacedShip(fleet: PlacedShip[]): ShipId | null {
  const placed = new Set(fleet.map((s) => s.id));
  const next = FLEET_SPECS.find((s) => !placed.has(s.id));
  return next ? next.id : null;
}

export default function SubmarineApp() {
  const [mode, setMode] = useState<GameMode>("menu");
  const [muted, setMuted] = useState(false);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [initialJoinCode, setInitialJoinCode] = useState("");
  const [copiedKey, setCopiedKey] = useState<"code" | "link" | null>(null);

  // Mobile battle board tab
  const [mobileBoard, setMobileBoard] = useState<"enemy" | "mine">("enemy");

  // Placement workbench state (shared across modes when placing)
  const [draftFleet, setDraftFleet] = useState<PlacedShip[]>([]);
  const [selectedShipId, setSelectedShipId] = useState<ShipId | null>(FLEET_SPECS[0].id);
  const [orientation, setOrientation] = useState<Orientation>("H");

  // Active sonar targeting mode
  const [sonarAim, setSonarAim] = useState(false);

  // Visual micro-shake triggers
  const [shakeEnemy, setShakeEnemy] = useState(false);
  const [shakeMine, setShakeMine] = useState(false);

  // Classic Online state
  const [onlineSession, setOnlineSession] = useState<OnlineSession | null>(null);
  const [roomState, setRoomState] = useState<SanitizedRoomState | null>(null);
  const [sseConnected, setSseConnected] = useState(false);
  const lastEventSeqRef = useRef<number>(0);

  // Timer display for online
  const [timeLeft, setTimeLeft] = useState<number | null>(null);

  // Bot mode state
  const [botGame, setBotGame] = useState<BotGameState | null>(null);
  const botTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Local mode state
  const [localGame, setLocalGame] = useState<LocalGameState | null>(null);

  // Practice mode state
  const [practice, setPractice] = useState<PracticeState | null>(null);

  // Toast banner
  const [toast, setToast] = useState<{ text: string; tone: "emerald" | "amber" | "rose" | "sky" } | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback(
    (text: string, tone: "emerald" | "amber" | "rose" | "sky" = "emerald") => {
      setToast({ text, tone });
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      toastTimerRef.current = setTimeout(() => setToast(null), 2600);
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
    setSonarAim(false);
  }, []);

  // Clear pending bot timer on unmount
  useEffect(() => {
    return () => {
      if (botTimerRef.current) clearTimeout(botTimerRef.current);
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  // Online SSE subscription + fallback polling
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
          } else if (ev.kind === "sonar") {
            sfx.sonarPing();
            if (ev.actorId === next.youId) {
              showToast(
                `Sonar mendeteksi ${ev.contacts ?? 0} sel kapal di sekitar ${formatCoord(ev.row ?? 0, ev.col ?? 0)}.`,
                "amber"
              );
            } else {
              showToast(`${ev.actorName} memancarkan Ping Sonar!`, "sky");
            }
          } else if (ev.kind === "start") {
            sfx.sonarPing();
            showToast(`Pertempuran dimulai! Giliran ${ev.actorName}.`, "emerald");
          } else if (ev.kind === "rematch") {
            resetWorkbench([]);
            showToast("Tanding ulang! Atur ulang posisi armadamu.", "sky");
          }
        }
      }

      if (next.phase === "finished" && next.winnerId && next.lastEvent && next.lastEvent.seq === lastEventSeqRef.current) {
        if (next.winnerId === next.youId) {
          sfx.victory();
        } else {
          sfx.defeat();
        }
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

    // Polling fallback in case SSE is interrupted
    const poll = setInterval(async () => {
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
    };
  }, [mode, onlineSession, resetWorkbench, showToast, triggerShake]);

  // Countdown timer display for online turn limit
  useEffect(() => {
    if (mode !== "classic" || !roomState?.turnDeadline || roomState.phase !== "battle") {
      setTimeLeft(null);
      return;
    }
    const update = () => {
      const diff = Math.max(0, Math.ceil((roomState.turnDeadline! - Date.now()) / 1000));
      setTimeLeft(diff);
    };
    update();
    const id = setInterval(update, 500);
    return () => clearInterval(id);
  }, [mode, roomState?.turnDeadline, roomState?.phase]);

  // --- Online API Actions ---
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

  const leaveToMenu = useCallback(async () => {
    if (botTimerRef.current) clearTimeout(botTimerRef.current);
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
    }
    setBotGame(null);
    setLocalGame(null);
    setPractice(null);
    setErrorMsg(null);
    setSonarAim(false);
    setMode("menu");
    sfx.click();
  }, [mode, onlineSession, sendRoomAction]);

  // --- Mode Starters ---
  const startBotMode = (params: {
    playerName: string;
    difficulty: Difficulty;
    options: RoomOptions;
  }) => {
    sfx.click();
    resetWorkbench([]);
    setBotGame({
      phase: "placement",
      playerName: params.playerName,
      difficulty: params.difficulty,
      options: params.options,
      playerFleet: [],
      botFleet: generateRandomFleet(params.options.noTouch),
      playerIncoming: [],
      botIncoming: [],
      sonarPings: [],
      sonarCharges: params.options.sonarEnabled ? 1 : 0,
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
    setLocalGame({
      phase: "place_p1",
      p1Name: params.p1Name,
      p2Name: params.p2Name,
      options: params.options,
      p1Fleet: [],
      p2Fleet: [],
      p1Incoming: [],
      p2Incoming: [],
      p1SonarPings: [],
      p2SonarPings: [],
      p1SonarCharges: params.options.sonarEnabled ? 1 : 0,
      p2SonarCharges: params.options.sonarEnabled ? 1 : 0,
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
    setPractice({
      phase: "placement",
      step: 1,
      playerFleet: [],
      enemyFleet: buildPracticeEnemyFleet(),
      shots: [],
      sonarPings: [],
      sonarCharges: 2,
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
    (mode === "classic" && roomState?.phase === "placement" && !roomState.players.find((p) => p?.id === roomState.youId)?.placementDone) ||
    (mode === "bot" && botGame?.phase === "placement") ||
    (mode === "local" && (localGame?.phase === "place_p1" || localGame?.phase === "place_p2")) ||
    (mode === "practice" && practice?.phase === "placement");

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
    setOrientation((o) => (o === "H" ? "V" : "H"));
    sfx.rotate();
  }, []);

  // Keyboard shortcuts: R rotate, A randomize, S toggle sonar, M mute
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA")) {
        return;
      }
      const key = e.key.toLowerCase();
      if (key === "m") {
        toggleMute();
      } else if (key === "r" && isPlacingPhase) {
        e.preventDefault();
        handleRotate();
      } else if (key === "a" && isPlacingPhase) {
        e.preventDefault();
        handleRandomize();
      } else if (key === "s" && !isPlacingPhase && mode !== "menu") {
        setSonarAim((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleRandomize, handleRotate, isPlacingPhase, mode, toggleMute]);

  // --- Bot AI turn execution ---
  const runBotTurn = useCallback(
    (state: BotGameState) => {
      if (state.phase !== "battle" || state.turn !== "bot") return;
      botTimerRef.current = setTimeout(() => {
        setBotGame((prev) => {
          if (!prev || prev.phase !== "battle" || prev.turn !== "bot") return prev;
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
            return {
              ...prev,
              playerIncoming: nextIncoming,
              phase: "finished",
              winner: "bot",
              lastBanner: `Bot menenggelamkan ${shipName} dan memenangkan duel!`,
            };
          }

          const getsBonus =
            prev.options.bonusTurnOnHit &&
            (evalRes.result === "hit" || evalRes.result === "sunk");

          const updated: BotGameState = {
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
          };

          if (getsBonus) {
            runBotTurn(updated);
          }
          return updated;
        });
      }, 680);
    },
    [triggerShake]
  );

  // --- Bot Mode Actions ---
  const handleBotFire = (row: number, col: number) => {
    if (!botGame || botGame.phase !== "battle" || botGame.turn !== "player") return;
    if (sonarAim) {
      if (botGame.sonarCharges <= 0) return;
      const contacts = countSonarContacts(botGame.botFleet, botGame.botIncoming, row, col);
      sfx.sonarPing();
      setSonarAim(false);
      setBotGame({
        ...botGame,
        sonarCharges: botGame.sonarCharges - 1,
        sonarPings: [...botGame.sonarPings, { row, col, contacts, turn: botGame.turnNumber }],
        lastBanner: `Sonar mendeteksi ${contacts} sel kapal di sekitar ${formatCoord(row, col)}.`,
      });
      showToast(`Ping Sonar: ${contacts} kontak di area 3×3!`, "amber");
      return;
    }

    if (hasShotAt(botGame.botIncoming, row, col)) return;
    const evalRes = evaluateShot(botGame.botFleet, botGame.botIncoming, row, col);
    const shot: ShotRecord = {
      row,
      col,
      result: evalRes.result,
      shipId: evalRes.ship?.id,
      turn: botGame.turnNumber,
      by: "player",
    };
    const nextShots = [...botGame.botIncoming, shot];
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
      setBotGame({
        ...botGame,
        botIncoming: nextShots,
        phase: "finished",
        winner: "player",
        lastBanner: `Selamat! Seluruh armada Bot telah ditenggelamkan!`,
      });
      return;
    }

    const getsBonus =
      botGame.options.bonusTurnOnHit &&
      (evalRes.result === "hit" || evalRes.result === "sunk");

    const updated: BotGameState = {
      ...botGame,
      botIncoming: nextShots,
      turn: getsBonus ? "player" : "bot",
      turnNumber: botGame.turnNumber + 1,
      lastBanner:
        evalRes.result === "sunk"
          ? `Tenggelam! ${shipName} hancur di ${formatCoord(row, col)}!${getsBonus ? " Tembak lagi!" : ""}`
          : evalRes.result === "hit"
          ? `KENA di ${formatCoord(row, col)}!${getsBonus ? " Bonus tembakan!" : ""}`
          : `Meleset di ${formatCoord(row, col)}. Bot sedang membidik...`,
    };
    setBotGame(updated);
    if (!getsBonus) {
      runBotTurn(updated);
    }
  };

  // --- Local Pass & Play Actions ---
  const handleLocalFire = (row: number, col: number) => {
    if (!localGame || localGame.phase !== "battle") return;
    const isP1 = localGame.activePlayer === 1;
    const targetFleet = isP1 ? localGame.p2Fleet : localGame.p1Fleet;
    const targetIncoming = isP1 ? localGame.p2Incoming : localGame.p1Incoming;
    const myCharges = isP1 ? localGame.p1SonarCharges : localGame.p2SonarCharges;

    if (sonarAim) {
      if (myCharges <= 0) return;
      const contacts = countSonarContacts(targetFleet, targetIncoming, row, col);
      sfx.sonarPing();
      setSonarAim(false);
      setLocalGame({
        ...localGame,
        p1SonarCharges: isP1 ? myCharges - 1 : localGame.p1SonarCharges,
        p2SonarCharges: isP1 ? localGame.p2SonarCharges : myCharges - 1,
        p1SonarPings: isP1
          ? [...localGame.p1SonarPings, { row, col, contacts, turn: localGame.turnNumber }]
          : localGame.p1SonarPings,
        p2SonarPings: isP1
          ? localGame.p2SonarPings
          : [...localGame.p2SonarPings, { row, col, contacts, turn: localGame.turnNumber }],
        lastBanner: `Sonar mendeteksi ${contacts} sel kapal di sekitar ${formatCoord(row, col)}!`,
      });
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
      activePlayer: getsBonus ? localGame.activePlayer : localGame.activePlayer,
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

    if (sonarAim) {
      if (practice.sonarCharges <= 0) return;
      const contacts = countSonarContacts(practice.enemyFleet, practice.shots, row, col);
      sfx.sonarPing();
      setSonarAim(false);
      const nextStep = practice.step === 3 ? 4 : practice.step;
      setPractice({
        ...practice,
        step: nextStep,
        sonarCharges: practice.sonarCharges - 1,
        sonarPings: [...practice.sonarPings, { row, col, contacts, turn: practice.shots.length + 1 }],
        banner:
          nextStep === 4
            ? `Bagus! Sonar mendeteksi ${contacts} sel kapal di sekitar ${formatCoord(row, col)}. Langkah 4/5: Tembak area tersebut sampai kapal tenggelam!`
            : `Sonar mendeteksi ${contacts} sel kapal di sekitar ${formatCoord(row, col)}.`,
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
      nextBanner = `Tepat sasaran di ${formatCoord(row, col)}! Langkah 3/5: Aktifkan tombol Ping Sonar lalu klik area sekitar E6 untuk memindai.`;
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

  // --- Practice tutorial highlighted cells (must run before any early return) ---
  const practiceHighlights: Coord[] = useMemo(() => {
    if (mode !== "practice" || !practice || practice.phase !== "battle") return [];
    if (practice.step === 2) return [{ row: 1, col: 2 }]; // C2 on Leviathan
    if (practice.step === 3 && sonarAim) return [{ row: 5, col: 4 }]; // E6
    return [];
  }, [mode, practice, sonarAim]);

  // --- Computed helpers for Menu ---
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

  // --- Header bar shared across all active modes ---
  const headerBadge =
    mode === "classic"
      ? `ROOM ${roomState?.code ?? onlineSession?.code ?? ""}`
      : mode === "bot"
      ? `VS BOT (${botGame?.difficulty === "easy" ? "MUDAH" : botGame?.difficulty === "medium" ? "SEDANG" : "SULIT"})`
      : mode === "local"
      ? "LOKAL 2P"
      : "MODE LATIHAN";

  return (
    <div className="ocean-backdrop radar-grid-bg min-h-screen px-3 py-4 sm:px-6 sm:py-6">
      <div className="mx-auto max-w-7xl">
        {/* Top HUD Bar */}
        <header className="glass-panel mb-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl px-3.5 py-2.5 sm:px-5">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => void leaveToMenu()}
              className="flex items-center gap-1.5 rounded-xl border border-slate-700/80 bg-slate-900/70 px-2.5 py-1.5 text-xs font-medium text-slate-200 transition hover:border-emerald-400/50 hover:text-white"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Menu</span>
            </button>

            <div className="flex items-center gap-2">
              <Radar className="h-5 w-5 text-emerald-300" />
              <span className="font-bold tracking-tight text-white">SUBMARINE</span>
              <span className="font-mono-tech rounded-full border border-emerald-400/35 bg-emerald-500/10 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-300">
                {headerBadge}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {mode === "classic" && (
              <span
                className={`flex items-center gap-1 rounded-full border px-2.5 py-1 text-[10px] font-medium ${
                  sseConnected
                    ? "border-emerald-400/35 bg-emerald-500/10 text-emerald-300"
                    : "border-amber-400/35 bg-amber-500/10 text-amber-300"
                }`}
              >
                {sseConnected ? <Wifi className="h-3 w-3" /> : <WifiOff className="h-3 w-3" />}
                {sseConnected ? "Live" : "Sync"}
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
          <div className="pointer-events-none fixed left-1/2 top-5 z-50 -translate-x-1/2">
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

                  {/* Players */}
                  <div className="mb-5 grid gap-3 sm:grid-cols-2">
                    {[roomState.players[0], roomState.players[1]].map((p, idx) => (
                      <div
                        key={idx}
                        className={`rounded-xl border p-4 ${
                          p
                            ? "border-emerald-400/35 bg-emerald-500/5"
                            : "border-dashed border-slate-700 bg-slate-950/40"
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-mono-tech text-[10px] text-slate-400 uppercase">
                            Pemain {idx + 1} {p?.id === roomState.hostId ? "• HOST" : ""}
                          </span>
                          {p && (
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                p.ready
                                  ? "bg-emerald-500/20 text-emerald-300"
                                  : "bg-slate-800 text-slate-400"
                              }`}
                            >
                              {p.ready ? "SIAP" : "MENUNGGU"}
                            </span>
                          )}
                        </div>
                        <div className="mt-2 text-base font-bold text-white">
                          {p ? p.name : "Menunggu pemain bergabung..."}
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Rules summary */}
                  <div className="mb-5 flex flex-wrap gap-2 text-[11px]">
                    <span className="rounded-full border border-slate-700 bg-slate-900/70 px-3 py-1 text-slate-300">
                      {roomState.options.bonusTurnOnHit ? "Hit = Tembak Lagi" : "Giliran Bergantian"}
                    </span>
                    <span className="rounded-full border border-slate-700 bg-slate-900/70 px-3 py-1 text-slate-300">
                      {roomState.options.sonarEnabled ? "1× Ping Sonar 3×3" : "Tanpa Sonar"}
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
              <div className="grid gap-5 lg:grid-cols-[1.1fr_0.9fr]">
                <OceanGrid
                  title="Papan Armada Kamu"
                  subtitle="Susun 5 kapal selammu — lawan tidak bisa melihatnya"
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
                />

                <div className="space-y-4">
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

                  <div className="glass-panel rounded-xl px-4 py-3 text-xs text-slate-300">
                    Status Lawan ({opp?.name ?? "Lawan"}):{" "}
                    <span className={opp?.placementDone ? "font-bold text-emerald-300" : "text-amber-300"}>
                      {opp?.placementDone ? "Sudah mengunci formasi!" : "Sedang menyusun kapal selam..."}
                    </span>
                  </div>

                  <RoomChat
                    messages={roomState.chat}
                    youId={roomState.youId}
                    onSend={(text) => void sendRoomAction({ action: "chat", text })}
                  />
                </div>
              </div>
            );
          }

          // Battle or Finished
          const isWinner = roomState.winnerId === me.id;
          return (
            <div className="space-y-4">
              {/* Status banner */}
              <div
                className={`glass-panel flex flex-wrap items-center justify-between gap-3 rounded-2xl px-4 py-3 ${
                  roomState.phase === "finished"
                    ? isWinner
                      ? "border-emerald-400/50 bg-emerald-500/10"
                      : "border-rose-400/50 bg-rose-500/10"
                    : isMyTurn
                    ? "border-emerald-400/50 bg-emerald-500/10"
                    : "border-slate-700"
                }`}
              >
                <div className="flex items-center gap-3">
                  {roomState.phase === "finished" ? (
                    <Trophy className={`h-5 w-5 ${isWinner ? "text-amber-300" : "text-rose-300"}`} />
                  ) : (
                    <Crosshair className={`h-5 w-5 ${isMyTurn ? "text-emerald-300" : "text-slate-400"}`} />
                  )}
                  <div>
                    <div className="text-sm font-bold text-white">
                      {roomState.phase === "finished"
                        ? isWinner
                          ? "KEMENANGAN ARMADA!"
                          : "ARMADA GUGUR — KALAH"
                        : isMyTurn
                        ? sonarAim
                          ? "Mode Ping Sonar Aktif — Pilih pusat 3×3 di radar lawan"
                          : `Giliran Kamu (${me.name}) — Tembak radar lawan!`
                        : `Menunggu ${opp?.name ?? "Lawan"} menembak...`}
                    </div>
                    <div className="font-mono-tech text-[11px] text-slate-400">
                      Giliran #{roomState.turnNumber} • Tembakanmu: {me.shotsFired} ({me.hits} kena) • Tenggelam: {me.sunkCount}/5
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {timeLeft !== null && roomState.phase === "battle" && (
                    <span
                      className={`font-mono-tech rounded-lg border px-2.5 py-1 text-xs font-bold ${
                        timeLeft <= 10
                          ? "border-rose-400/60 bg-rose-500/20 text-rose-200"
                          : "border-cyan-400/40 bg-cyan-500/10 text-cyan-200"
                      }`}
                    >
                      {timeLeft}s
                    </span>
                  )}

                  {roomState.phase === "battle" &&
                    roomState.options.sonarEnabled &&
                    me.sonarCharges > 0 && (
                      <button
                        type="button"
                        disabled={!isMyTurn}
                        onClick={() => {
                          sfx.click();
                          setSonarAim((v) => !v);
                        }}
                        className={`flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition disabled:opacity-40 ${
                          sonarAim
                            ? "border-amber-300 bg-amber-400 text-slate-950 shadow-[0_0_16px_rgba(245,158,11,0.5)]"
                            : "border-amber-400/50 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25"
                        }`}
                      >
                        <Radar className="h-3.5 w-3.5" />
                        Sonar 3×3 ({me.sonarCharges})
                      </button>
                    )}

                  {roomState.phase === "battle" && (
                    <button
                      type="button"
                      onClick={() => void sendRoomAction({ action: "forfeit" })}
                      className="flex items-center gap-1 rounded-xl border border-rose-500/35 bg-rose-500/10 px-2.5 py-1.5 text-xs text-rose-200 hover:bg-rose-500/20"
                    >
                      <Flag className="h-3.5 w-3.5" />
                      Menyerah
                    </button>
                  )}

                  {roomState.phase === "finished" && (
                    <button
                      type="button"
                      onClick={() => void sendRoomAction({ action: "rematch" })}
                      className="flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-500 to-cyan-500 px-4 py-2 text-xs font-bold text-slate-950 transition hover:brightness-110"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Tanding Ulang
                    </button>
                  )}
                </div>
              </div>

              {/* Mobile switcher */}
              <div className="grid grid-cols-2 gap-2 lg:hidden">
                <button
                  type="button"
                  onClick={() => setMobileBoard("enemy")}
                  className={`rounded-xl border py-2 text-xs font-bold ${
                    mobileBoard === "enemy"
                      ? "border-emerald-400/60 bg-emerald-500/15 text-emerald-200"
                      : "border-slate-700 bg-slate-900/60 text-slate-400"
                  }`}
                >
                  Radar Lawan
                </button>
                <button
                  type="button"
                  onClick={() => setMobileBoard("mine")}
                  className={`rounded-xl border py-2 text-xs font-bold ${
                    mobileBoard === "mine"
                      ? "border-sky-400/60 bg-sky-500/15 text-sky-200"
                      : "border-slate-700 bg-slate-900/60 text-slate-400"
                  }`}
                >
                  Armada Kamu
                </button>
              </div>

              {/* Dual boards */}
              <div className="grid gap-4 lg:grid-cols-[1fr_1fr_280px]">
                <div className={mobileBoard === "enemy" ? "block" : "hidden lg:block"}>
                  <OceanGrid
                    title={`Radar ${opp?.name ?? "Lawan"}`}
                    subtitle={
                      roomState.phase === "finished"
                        ? "Seluruh posisi armada lawan terbuka"
                        : sonarAim
                        ? "Klik pusat area 3×3 untuk Ping Sonar"
                        : "Klik petak untuk meluncurkan torpedo"
                    }
                    ships={roomState.revealedEnemyShips}
                    sunkShipIds={roomState.enemySunkShipIds}
                    shots={roomState.outgoingShots}
                    sonarPings={roomState.mySonarPings}
                    interactive={roomState.phase === "battle" && isMyTurn}
                    mode={sonarAim ? "sonar" : "fire"}
                    accent={sonarAim ? "amber" : "emerald"}
                    shake={shakeEnemy}
                    badgeText={`${roomState.enemySunkShipIds.length}/5 Tenggelam`}
                    onCellClick={(r, c) => {
                      if (sonarAim) {
                        setSonarAim(false);
                        void sendRoomAction({ action: "sonar", row: r, col: c });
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
                  />
                </div>

                <div className="space-y-3">
                  <FleetStatus
                    title="Target Lawan"
                    sunkShipIds={roomState.enemySunkShipIds}
                    compact
                  />
                  <FleetStatus
                    title="Armada Kamu"
                    sunkShipIds={mySunkIds}
                    compact
                  />
                  <RoomChat
                    messages={roomState.chat}
                    youId={roomState.youId}
                    onSend={(text) => void sendRoomAction({ action: "chat", text })}
                  />
                </div>
              </div>
            </div>
          );
        })()}

        {/* Fallback while restoring session */}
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
              <div className="grid gap-5 lg:grid-cols-[1.1fr_0.9fr]">
                <OceanGrid
                  title={`Armada ${botGame.playerName}`}
                  subtitle="Atur 5 kapal selammu sebelum duel melawan Bot"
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
                    sfx.sonarPing();
                    setBotGame({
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
            <div className="space-y-4">
              <div
                className={`glass-panel flex flex-wrap items-center justify-between gap-3 rounded-2xl px-4 py-3 ${
                  botGame.phase === "finished"
                    ? botGame.winner === "player"
                      ? "border-emerald-400/50 bg-emerald-500/10"
                      : "border-rose-400/50 bg-rose-500/10"
                    : botGame.turn === "player"
                    ? "border-emerald-400/45 bg-emerald-500/10"
                    : "border-sky-400/40 bg-sky-500/5"
                }`}
              >
                <div className="flex items-center gap-3">
                  {botGame.phase === "finished" ? (
                    <Trophy
                      className={`h-5 w-5 ${
                        botGame.winner === "player" ? "text-amber-300" : "text-rose-300"
                      }`}
                    />
                  ) : (
                    <Crosshair className="h-5 w-5 text-emerald-300" />
                  )}
                  <div>
                    <div className="text-sm font-bold text-white">{botGame.lastBanner}</div>
                    <div className="font-mono-tech text-[11px] text-slate-400">
                      Tembakanmu: {botGame.botIncoming.length} • Bot Tenggelam: {botSunkIds.length}/5 • Armadamu: {5 - mySunkIds.length}/5
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  {botGame.phase === "battle" &&
                    botGame.options.sonarEnabled &&
                    botGame.sonarCharges > 0 && (
                      <button
                        type="button"
                        disabled={botGame.turn !== "player"}
                        onClick={() => {
                          sfx.click();
                          setSonarAim((v) => !v);
                        }}
                        className={`flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition disabled:opacity-40 ${
                          sonarAim
                            ? "border-amber-300 bg-amber-400 text-slate-950"
                            : "border-amber-400/50 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25"
                        }`}
                      >
                        <Radar className="h-3.5 w-3.5" />
                        Sonar 3×3 ({botGame.sonarCharges})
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
                      className="flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-sky-500 to-emerald-500 px-4 py-2 text-xs font-bold text-slate-950"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Main Lagi
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 lg:hidden">
                <button
                  type="button"
                  onClick={() => setMobileBoard("enemy")}
                  className={`rounded-xl border py-2 text-xs font-bold ${
                    mobileBoard === "enemy"
                      ? "border-emerald-400/60 bg-emerald-500/15 text-emerald-200"
                      : "border-slate-700 bg-slate-900/60 text-slate-400"
                  }`}
                >
                  Radar Bot
                </button>
                <button
                  type="button"
                  onClick={() => setMobileBoard("mine")}
                  className={`rounded-xl border py-2 text-xs font-bold ${
                    mobileBoard === "mine"
                      ? "border-sky-400/60 bg-sky-500/15 text-sky-200"
                      : "border-slate-700 bg-slate-900/60 text-slate-400"
                  }`}
                >
                  Armada Kamu
                </button>
              </div>

              <div className="grid gap-4 lg:grid-cols-[1fr_1fr_260px]">
                <div className={mobileBoard === "enemy" ? "block" : "hidden lg:block"}>
                  <OceanGrid
                    title="Radar Bot"
                    subtitle={
                      sonarAim ? "Klik pusat 3×3 untuk Ping Sonar" : "Klik petak untuk menembak"
                    }
                    ships={
                      botGame.phase === "finished"
                        ? botGame.botFleet
                        : getSunkShips(botGame.botFleet, botGame.botIncoming)
                    }
                    sunkShipIds={botSunkIds}
                    shots={botGame.botIncoming}
                    sonarPings={botGame.sonarPings}
                    interactive={botGame.phase === "battle" && botGame.turn === "player"}
                    mode={sonarAim ? "sonar" : "fire"}
                    accent={sonarAim ? "amber" : "emerald"}
                    shake={shakeEnemy}
                    badgeText={`${botSunkIds.length}/5 Tenggelam`}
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
                  />
                </div>
                <div className="space-y-3">
                  <FleetStatus title="Target Bot" sunkShipIds={botSunkIds} compact />
                  <FleetStatus title="Armada Kamu" sunkShipIds={mySunkIds} compact />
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
              <div className="grid gap-5 lg:grid-cols-[1.1fr_0.9fr]">
                <OceanGrid
                  title={`Armada ${placingP1 ? localGame.p1Name : localGame.p2Name}`}
                  subtitle="Sembunyikan 5 kapal selammu — lawan dilarang mengintip!"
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
                    sfx.sonarPing();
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
          const myPings = isP1 ? localGame.p1SonarPings : localGame.p2SonarPings;
          const myCharges = isP1 ? localGame.p1SonarCharges : localGame.p2SonarCharges;
          const mySunkIds = getSunkShipIds(myFleet, myIncoming);
          const oppSunkIds = getSunkShipIds(oppFleet, oppIncoming);

          return (
            <div className="space-y-4">
              <div className="glass-panel flex flex-wrap items-center justify-between gap-3 rounded-2xl px-4 py-3">
                <div className="flex items-center gap-3">
                  {localGame.phase === "finished" ? (
                    <Trophy className="h-5 w-5 text-amber-300" />
                  ) : (
                    <Users className="h-5 w-5 text-amber-300" />
                  )}
                  <div>
                    <div className="text-sm font-bold text-white">
                      {localGame.phase === "finished"
                        ? `${localGame.winner === 1 ? localGame.p1Name : localGame.p2Name} MENANG!`
                        : `Giliran ${activeName} — ${sonarAim ? "Pilih pusat Sonar 3×3" : "Tembak radar " + oppName}`}
                    </div>
                    <div className="font-mono-tech text-[11px] text-slate-400">
                      {localGame.lastBanner}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  {localGame.phase === "battle" &&
                    localGame.options.sonarEnabled &&
                    myCharges > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          sfx.click();
                          setSonarAim((v) => !v);
                        }}
                        className={`flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
                          sonarAim
                            ? "border-amber-300 bg-amber-400 text-slate-950"
                            : "border-amber-400/50 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25"
                        }`}
                      >
                        <Radar className="h-3.5 w-3.5" />
                        Sonar 3×3 ({myCharges})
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
                      className="flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-400 to-orange-500 px-4 py-2 text-xs font-bold text-slate-950"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Main Lagi
                    </button>
                  )}
                </div>
              </div>

              <div className="grid gap-4 lg:grid-cols-[1fr_1fr_260px]">
                <OceanGrid
                  title={`Radar ${oppName}`}
                  subtitle="Klik petak untuk menyerang"
                  ships={
                    localGame.phase === "finished"
                      ? oppFleet
                      : getSunkShips(oppFleet, oppIncoming)
                  }
                  sunkShipIds={oppSunkIds}
                  shots={oppIncoming}
                  sonarPings={myPings}
                  interactive={localGame.phase === "battle"}
                  mode={sonarAim ? "sonar" : "fire"}
                  accent={sonarAim ? "amber" : "emerald"}
                  shake={shakeEnemy}
                  badgeText={`${oppSunkIds.length}/5 Tenggelam`}
                  onCellClick={handleLocalFire}
                />
                <OceanGrid
                  title={`Armada ${activeName}`}
                  subtitle="Posisi rahasia milik pemain aktif"
                  ships={myFleet}
                  sunkShipIds={mySunkIds}
                  shots={myIncoming}
                  accent="sky"
                  shake={shakeMine}
                  badgeText={`${5 - mySunkIds.length}/5 Tersisa`}
                />
                <div className="space-y-3">
                  <FleetStatus title={`Target ${oppName}`} sunkShipIds={oppSunkIds} compact />
                  <FleetStatus title={`Armada ${activeName}`} sunkShipIds={mySunkIds} compact />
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
              <div className="space-y-4">
                <div className="glass-panel flex items-center gap-3 rounded-2xl border-violet-400/40 bg-violet-500/10 px-4 py-3">
                  <GraduationCap className="h-5 w-5 shrink-0 text-violet-300" />
                  <div className="text-xs font-medium text-violet-100 sm:text-sm">
                    {practice.banner}
                  </div>
                </div>

                <div className="grid gap-5 lg:grid-cols-[1.1fr_0.9fr]">
                  <OceanGrid
                    title="Papan Latihan Kamu"
                    subtitle="Pilih kapal di Galangan lalu klik petak, atau tekan Acak (A)"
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
                      sfx.sonarPing();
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
            <div className="space-y-4">
              <div className="glass-panel flex flex-wrap items-center justify-between gap-3 rounded-2xl border-violet-400/40 bg-violet-500/10 px-4 py-3">
                <div className="flex items-center gap-3">
                  <GraduationCap className="h-5 w-5 shrink-0 text-violet-300" />
                  <div>
                    <div className="text-xs font-bold text-white sm:text-sm">
                      {practice.banner}
                    </div>
                    <div className="font-mono-tech text-[11px] text-violet-200/80">
                      Langkah {practice.step}/5 • Tenggelam: {enemySunkIds.length}/5 • Tembakan: {practice.shots.length}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {practice.phase === "battle" && practice.sonarCharges > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        sfx.click();
                        setSonarAim((v) => !v);
                      }}
                      className={`flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
                        sonarAim
                          ? "border-amber-300 bg-amber-400 text-slate-950"
                          : practice.step === 3
                          ? "animate-pulse border-amber-300 bg-amber-500/25 text-amber-100"
                          : "border-amber-400/50 bg-amber-500/15 text-amber-200"
                      }`}
                    >
                      <Radar className="h-3.5 w-3.5" />
                      Ping Sonar ({practice.sonarCharges})
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() =>
                      setPractice((p) => (p ? { ...p, revealEnemy: !p.revealEnemy } : p))
                    }
                    className="flex items-center gap-1.5 rounded-xl border border-slate-600 bg-slate-900/70 px-3 py-1.5 text-xs text-slate-200 hover:border-cyan-400/50"
                  >
                    {practice.revealEnemy ? (
                      <>
                        <EyeOff className="h-3.5 w-3.5" />
                        Sembunyikan
                      </>
                    ) : (
                      <>
                        <Eye className="h-3.5 w-3.5" />
                        Lihat Jawaban
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={startPracticeMode}
                    className="flex items-center gap-1.5 rounded-xl border border-violet-400/45 bg-violet-500/20 px-3 py-1.5 text-xs font-semibold text-violet-100 hover:bg-violet-500/30"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Ulangi
                  </button>
                </div>
              </div>

              <div className="grid gap-4 lg:grid-cols-[1fr_1fr_260px]">
                <OceanGrid
                  title="Armada Sasaran Latihan"
                  subtitle={
                    sonarAim
                      ? "Klik area sekitar E6 untuk memindai sonar 3×3"
                      : "Klik petak untuk menembakkan torpedo"
                  }
                  ships={
                    practice.revealEnemy || practice.phase === "finished"
                      ? practice.enemyFleet
                      : getSunkShips(practice.enemyFleet, practice.shots)
                  }
                  sunkShipIds={enemySunkIds}
                  shots={practice.shots}
                  sonarPings={practice.sonarPings}
                  interactive={practice.phase === "battle"}
                  mode={sonarAim ? "sonar" : "fire"}
                  highlightCells={practiceHighlights}
                  accent={sonarAim ? "amber" : "emerald"}
                  shake={shakeEnemy}
                  badgeText={`${enemySunkIds.length}/5 Tenggelam`}
                  onCellClick={handlePracticeAction}
                />
                <OceanGrid
                  title="Armada Kamu"
                  subtitle="Aman selama mode latihan berlangsung"
                  ships={practice.playerFleet}
                  shots={[]}
                  accent="sky"
                  badgeText="AMAN"
                />
                <FleetStatus title="Target Latihan" sunkShipIds={enemySunkIds} compact />
              </div>
            </div>
          );
        })()}
      </div>

      <RulesModal open={rulesOpen} onClose={() => setRulesOpen(false)} />
    </div>
  );
}
