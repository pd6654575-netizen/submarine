import crypto from "crypto";
import { ensureSchema, getPgPool, isDatabaseConfigured } from "./db";
import {
  UAV_MAX_CHARGES,
  evaluateShot,
  formatCoord,
  getShipSpec,
  getSunkShipIds,
  getSunkShips,
  hasShotAt,
  inBounds,
  isValidFleet,
  scanUavArea,
} from "./engine";
import type {
  BattleEvent,
  ChatMessage,
  PlacedShip,
  PlayerPublicState,
  PublicRoomSummary,
  RoomOptions,
  RoomPhase,
  RoomVisibility,
  SanitizedRoomState,
  ShotRecord,
  UavScanRecord,
} from "./types";

interface InternalPlayer {
  id: string;
  token: string;
  name: string;
  ready: boolean;
  placementDone: boolean;
  fleet: PlacedShip[];
  /** Tembakan yang diterima papan pemain ini (dari lawan) */
  incomingShots: ShotRecord[];
  /** Pemindaian UAV 3x3 yang dilakukan pemain ini ke papan lawan */
  uavScans?: UavScanRecord[];
  sonarPings?: Array<{ row: number; col: number; contacts: number; turn: number }>;
  uavCharges?: number;
  sonarCharges?: number;
  connected: boolean;
  lastSeenAt: number;
  lastChatAt?: number;
}

interface InternalRoom {
  code: string;
  visibility: RoomVisibility;
  phase: RoomPhase;
  version: number;
  options: RoomOptions & { sonarEnabled?: boolean };
  hostId: string;
  players: [InternalPlayer, InternalPlayer | null];
  turnPlayerId: string | null;
  turnNumber: number;
  turnDeadline: number | null;
  winnerId: string | null;
  winReason: "sunk_all" | "forfeit" | null;
  rematchRequests?: string[];
  eventSeq: number;
  lastEvent: BattleEvent | null;
  chat: ChatMessage[];
  createdAt: number;
  updatedAt: number;
}

type RoomListener = (version: number) => void;

declare global {
  // eslint-disable-next-line no-var
  var __submarineRooms: Map<string, InternalRoom> | undefined;
  // eslint-disable-next-line no-var
  var __submarineListeners: Map<string, Set<RoomListener>> | undefined;
}

const memRooms = (globalThis.__submarineRooms ??= new Map<string, InternalRoom>());
const listeners = (globalThis.__submarineListeners ??= new Map<string, Set<RoomListener>>());

const ROOM_CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const ROOM_TTL_MS = 1000 * 60 * 60 * 4; // 4 jam
const CHAT_COOLDOWN_MS = 600;

export class RoomError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

function normalizeCode(code: string): string {
  return code.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
}

function cleanName(raw: unknown, fallback = "Kapten"): string {
  if (typeof raw !== "string") return fallback;
  const trimmed = raw.trim().replace(/\s+/g, " ").slice(0, 20);
  return trimmed || fallback;
}

function normalizeRoomOptions(raw: Partial<RoomOptions & { sonarEnabled?: boolean }> | undefined): RoomOptions {
  const turnSeconds =
    raw?.turnSeconds === 30 || raw?.turnSeconds === 60 ? raw.turnSeconds : 0;
  const uavFlag =
    raw?.uavEnabled !== undefined
      ? raw.uavEnabled
      : raw?.sonarEnabled !== undefined
      ? raw.sonarEnabled
      : true;
  return {
    bonusTurnOnHit: raw?.bonusTurnOnHit !== undefined ? Boolean(raw.bonusTurnOnHit) : true,
    uavEnabled: Boolean(uavFlag),
    noTouch: Boolean(raw?.noTouch),
    turnSeconds,
  };
}

function getPlayerUavCharges(p: InternalPlayer, options: RoomOptions): number {
  if (typeof p.uavCharges === "number") return p.uavCharges;
  if (typeof p.sonarCharges === "number") return p.sonarCharges;
  return options.uavEnabled ? UAV_MAX_CHARGES : 0;
}

function getPlayerUavScans(p: InternalPlayer): UavScanRecord[] {
  if (Array.isArray(p.uavScans)) return p.uavScans;
  if (Array.isArray(p.sonarPings)) {
    return p.sonarPings.map((sp) => ({
      row: sp.row,
      col: sp.col,
      contacts: sp.contacts,
      detected: sp.contacts > 0,
      turn: sp.turn,
    }));
  }
  return [];
}

function resetPlayerMatchState(p: InternalPlayer, options: RoomOptions): void {
  p.fleet = [];
  p.placementDone = false;
  p.incomingShots = [];
  p.uavScans = [];
  p.sonarPings = undefined;
  p.uavCharges = options.uavEnabled ? UAV_MAX_CHARGES : 0;
  p.sonarCharges = undefined;
}

function genCode(): string {
  let code = "";
  for (let i = 0; i < 5; i++) {
    code += ROOM_CODE_CHARS[crypto.randomInt(ROOM_CODE_CHARS.length)];
  }
  return code;
}

function genId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(6).toString("hex")}`;
}

function genToken(): string {
  return crypto.randomBytes(18).toString("hex");
}

function pushChat(
  room: InternalRoom,
  senderId: string,
  senderName: string,
  text: string,
  system = false
): void {
  const msg: ChatMessage = {
    id: genId("m"),
    senderId,
    senderName,
    text: text.slice(0, 140),
    ts: Date.now(),
    system,
  };
  room.chat.push(msg);
  if (room.chat.length > 40) {
    room.chat = room.chat.slice(room.chat.length - 40);
  }
}

function emitRoomChange(code: string, version: number): void {
  const set = listeners.get(code);
  if (!set) return;
  for (const fn of set) {
    try {
      fn(version);
    } catch {
      // ignore listener error
    }
  }
}

export function subscribeToRoom(code: string, fn: RoomListener): () => void {
  const norm = normalizeCode(code);
  let set = listeners.get(norm);
  if (!set) {
    set = new Set();
    listeners.set(norm, set);
  }
  set.add(fn);
  return () => {
    set?.delete(fn);
    if (set && set.size === 0) {
      listeners.delete(norm);
    }
  };
}

function cleanupMemoryRooms(): void {
  const now = Date.now();
  for (const [code, room] of memRooms.entries()) {
    if (now - room.updatedAt > ROOM_TTL_MS) {
      memRooms.delete(code);
    }
  }
}

/** Pindahkan giliran otomatis jika timer sudah habis */
function applyTurnTimeoutIfExpired(room: InternalRoom): boolean {
  if (
    room.phase !== "battle" ||
    !room.turnDeadline ||
    !room.turnPlayerId ||
    !room.players[1]
  ) {
    return false;
  }
  if (Date.now() < room.turnDeadline) {
    return false;
  }

  const opts = normalizeRoomOptions(room.options);
  const current =
    room.players[0].id === room.turnPlayerId ? room.players[0] : room.players[1];
  const next =
    room.players[0].id === room.turnPlayerId ? room.players[1] : room.players[0];

  room.turnPlayerId = next.id;
  room.turnNumber += 1;
  room.turnDeadline =
    opts.turnSeconds > 0 ? Date.now() + opts.turnSeconds * 1000 : null;
  room.eventSeq += 1;
  room.lastEvent = {
    seq: room.eventSeq,
    kind: "timeout",
    actorId: current.id,
    actorName: current.name,
    ts: Date.now(),
  };
  pushChat(
    room,
    "system",
    "SISTEM",
    `Waktu ${current.name} habis! Giliran berpindah ke ${next.name}.`,
    true
  );
  return true;
}

async function readRoom(code: string): Promise<InternalRoom | null> {
  const norm = normalizeCode(code);
  if (!isDatabaseConfigured()) {
    cleanupMemoryRooms();
    return memRooms.get(norm) ?? null;
  }
  await ensureSchema();
  const pool = getPgPool();
  const res = await pool.query<{ state: InternalRoom }>(
    `SELECT state FROM submarine_rooms WHERE code = $1`,
    [norm]
  );
  return res.rows[0]?.state ?? null;
}

async function mutateRoom<T>(
  code: string,
  mutator: (room: InternalRoom) => T
): Promise<{ room: InternalRoom; result: T }> {
  const norm = normalizeCode(code);

  if (!isDatabaseConfigured()) {
    cleanupMemoryRooms();
    const room = memRooms.get(norm);
    if (!room) throw new RoomError("Room tidak ditemukan atau sudah berakhir.", 404);
    const result = mutator(room);
    room.version += 1;
    room.updatedAt = Date.now();
    emitRoomChange(norm, room.version);
    return { room, result };
  }

  await ensureSchema();
  const client = await getPgPool().connect();
  try {
    await client.query("BEGIN");
    const res = await client.query<{ state: InternalRoom }>(
      `SELECT state FROM submarine_rooms WHERE code = $1 FOR UPDATE`,
      [norm]
    );
    const room = res.rows[0]?.state;
    if (!room) {
      await client.query("ROLLBACK");
      throw new RoomError("Room tidak ditemukan atau sudah berakhir.", 404);
    }
    const result = mutator(room);
    room.version += 1;
    room.updatedAt = Date.now();
    await client.query(
      `UPDATE submarine_rooms
       SET visibility = $2, status = $3, version = $4, state = $5::jsonb, updated_at = NOW()
       WHERE code = $1`,
      [norm, room.visibility, room.phase, room.version, JSON.stringify(room)]
    );
    await client.query("COMMIT");
    emitRoomChange(norm, room.version);
    return { room, result };
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

export async function getRoomVersion(code: string): Promise<number | null> {
  const norm = normalizeCode(code);
  if (!isDatabaseConfigured()) {
    return memRooms.get(norm)?.version ?? null;
  }
  await ensureSchema();
  const res = await getPgPool().query<{ version: number }>(
    `SELECT version FROM submarine_rooms WHERE code = $1`,
    [norm]
  );
  return res.rows[0]?.version ?? null;
}

export async function listPublicRooms(): Promise<PublicRoomSummary[]> {
  if (!isDatabaseConfigured()) {
    cleanupMemoryRooms();
    return Array.from(memRooms.values())
      .filter((r) => r.visibility === "public" && r.phase === "lobby" && r.players[1] === null)
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .slice(0, 20)
      .map((r) => ({
        code: r.code,
        hostName: r.players[0].name,
        options: normalizeRoomOptions(r.options),
        playerCount: r.players[1] ? 2 : 1,
        createdAt: r.createdAt,
        updatedAt: r.updatedAt,
      }));
  }

  await ensureSchema();
  const res = await getPgPool().query<{ state: InternalRoom }>(
    `SELECT state FROM submarine_rooms
     WHERE visibility = 'public' AND status = 'lobby'
       AND updated_at > NOW() - INTERVAL '2 hours'
     ORDER BY updated_at DESC
     LIMIT 20`
  );
  return res.rows
    .map((row) => row.state)
    .filter((r) => r.players[1] === null)
    .map((r) => ({
      code: r.code,
      hostName: r.players[0].name,
      options: normalizeRoomOptions(r.options),
      playerCount: r.players[1] ? 2 : 1,
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
    }));
}

export async function createRoom(params: {
  hostName?: string;
  visibility?: RoomVisibility;
  options?: Partial<RoomOptions>;
}): Promise<{ state: SanitizedRoomState; playerId: string; playerToken: string }> {
  const options = normalizeRoomOptions(params.options);
  const visibility: RoomVisibility = params.visibility === "private" ? "private" : "public";
  const hostId = genId("p");
  const hostToken = genToken();
  const hostName = cleanName(params.hostName, "Kapten 1");
  const now = Date.now();

  let code = "";
  for (let i = 0; i < 12; i++) {
    const candidate = genCode();
    const existing = await readRoom(candidate);
    if (!existing) {
      code = candidate;
      break;
    }
  }
  if (!code) {
    throw new RoomError("Gagal membuat kode room unik. Coba lagi.", 503);
  }

  const host: InternalPlayer = {
    id: hostId,
    token: hostToken,
    name: hostName,
    ready: true,
    placementDone: false,
    fleet: [],
    incomingShots: [],
    uavScans: [],
    uavCharges: options.uavEnabled ? UAV_MAX_CHARGES : 0,
    connected: true,
    lastSeenAt: now,
  };

  const room: InternalRoom = {
    code,
    visibility,
    phase: "lobby",
    version: 1,
    options,
    hostId,
    players: [host, null],
    turnPlayerId: null,
    turnNumber: 1,
    turnDeadline: null,
    winnerId: null,
    winReason: null,
    rematchRequests: [],
    eventSeq: 0,
    lastEvent: null,
    chat: [],
    createdAt: now,
    updatedAt: now,
  };

  pushChat(
    room,
    "system",
    "SISTEM",
    `Room ${code} dibuka oleh ${hostName}. Menunggu pemain kedua (non-NPC)...`,
    true
  );

  if (!isDatabaseConfigured()) {
    memRooms.set(code, room);
  } else {
    await ensureSchema();
    await getPgPool().query(
      `INSERT INTO submarine_rooms (code, visibility, status, version, state)
       VALUES ($1, $2, $3, $4, $5::jsonb)`,
      [code, room.visibility, room.phase, room.version, JSON.stringify(room)]
    );
  }

  return {
    state: sanitizeRoomForPlayer(room, hostId),
    playerId: hostId,
    playerToken: hostToken,
  };
}

export async function joinRoom(params: {
  code: string;
  playerName?: string;
}): Promise<{ state: SanitizedRoomState; playerId: string; playerToken: string }> {
  const playerId = genId("p");
  const playerToken = genToken();
  const name = cleanName(params.playerName, "Kapten 2");

  const { room } = await mutateRoom(params.code, (r) => {
    const opts = normalizeRoomOptions(r.options);
    if (r.players[1] !== null) {
      throw new RoomError("Room sudah penuh (2/2 pemain).", 409);
    }
    if (r.phase !== "lobby") {
      throw new RoomError("Pertandingan sudah dimulai.", 409);
    }
    r.players[1] = {
      id: playerId,
      token: playerToken,
      name,
      ready: false,
      placementDone: false,
      fleet: [],
      incomingShots: [],
      uavScans: [],
      uavCharges: opts.uavEnabled ? UAV_MAX_CHARGES : 0,
      connected: true,
      lastSeenAt: Date.now(),
    };
    pushChat(r, "system", "SISTEM", `${name} bergabung ke armada!`, true);
  });

  return {
    state: sanitizeRoomForPlayer(room, playerId),
    playerId,
    playerToken,
  };
}

function getAuthenticatedPlayer(
  room: InternalRoom,
  playerId: string,
  playerToken: string
): { player: InternalPlayer; opponent: InternalPlayer | null; index: 0 | 1 } {
  if (!playerId || !playerToken) {
    throw new RoomError("Kredensial pemain tidak lengkap.", 401);
  }
  if (room.players[0].id === playerId && room.players[0].token === playerToken) {
    return { player: room.players[0], opponent: room.players[1], index: 0 };
  }
  if (room.players[1] && room.players[1].id === playerId && room.players[1].token === playerToken) {
    return { player: room.players[1], opponent: room.players[0], index: 1 };
  }
  throw new RoomError("Akses ditolak: token pemain tidak valid.", 403);
}

export async function getSanitizedRoom(
  code: string,
  playerId: string,
  playerToken: string
): Promise<SanitizedRoomState> {
  const room = await readRoom(code);
  if (!room) throw new RoomError("Room tidak ditemukan atau sudah berakhir.", 404);
  getAuthenticatedPlayer(room, playerId, playerToken);

  if (
    room.phase === "battle" &&
    room.turnDeadline &&
    Date.now() >= room.turnDeadline
  ) {
    const { room: updated } = await mutateRoom(code, (r) => {
      applyTurnTimeoutIfExpired(r);
    });
    return sanitizeRoomForPlayer(updated, playerId);
  }

  return sanitizeRoomForPlayer(room, playerId);
}

export async function handleRoomAction(
  code: string,
  playerId: string,
  playerToken: string,
  payload: Record<string, unknown>
): Promise<SanitizedRoomState> {
  const action = typeof payload.action === "string" ? payload.action : "";

  const { room } = await mutateRoom(code, (r) => {
    const { player, opponent } = getAuthenticatedPlayer(r, playerId, playerToken);
    const opts = normalizeRoomOptions(r.options);
    r.options = opts;
    player.connected = true;
    player.lastSeenAt = Date.now();

    // Selalu cek timer habis sebelum aksi tempur
    if (action === "fire" || action === "uav" || action === "sonar" || action === "timeout") {
      const timedOut = applyTurnTimeoutIfExpired(r);
      if (action === "timeout") {
        if (!timedOut) return;
        return;
      }
      if (timedOut && (action === "fire" || action === "uav" || action === "sonar")) {
        throw new RoomError("Waktu habis! Giliran berpindah ke lawan.", 409);
      }
    }

    switch (action) {
      case "ready": {
        if (r.phase !== "lobby") throw new RoomError("Aksi hanya valid di lobi.");
        player.ready = Boolean(payload.ready);
        if (r.players[0].ready && r.players[1]?.ready) {
          r.phase = "placement";
          r.rematchRequests = [];
          resetPlayerMatchState(r.players[0], opts);
          resetPlayerMatchState(r.players[1], opts);
          r.eventSeq += 1;
          r.lastEvent = {
            seq: r.eventSeq,
            kind: "ready",
            actorId: player.id,
            actorName: player.name,
            ts: Date.now(),
          };
          pushChat(
            r,
            "system",
            "SISTEM",
            "Kedua pemain siap! Sembunyikan armada 10×10 kalian.",
            true
          );
        }
        break;
      }

      case "place": {
        if (r.phase !== "placement") {
          throw new RoomError("Fase penempatan armada sudah selesai.");
        }
        if (!isValidFleet(payload.fleet, opts.noTouch)) {
          throw new RoomError(
            opts.noTouch
              ? "Formasi tidak valid atau kapal saling bersentuhan."
              : "Formasi armada tidak valid."
          );
        }
        player.fleet = payload.fleet;
        player.placementDone = true;

        if (r.players[0].placementDone && r.players[1]?.placementDone) {
          r.phase = "battle";
          r.turnNumber = 1;
          const starter = Math.random() < 0.5 ? r.players[0] : r.players[1];
          r.turnPlayerId = starter.id;
          r.turnDeadline =
            opts.turnSeconds > 0 ? Date.now() + opts.turnSeconds * 1000 : null;
          r.eventSeq += 1;
          r.lastEvent = {
            seq: r.eventSeq,
            kind: "start",
            actorId: starter.id,
            actorName: starter.name,
            ts: Date.now(),
          };
          pushChat(
            r,
            "system",
            "SISTEM",
            `Pertempuran dimulai! Giliran pertama: ${starter.name}.`,
            true
          );
        } else {
          pushChat(
            r,
            "system",
            "SISTEM",
            `${player.name} telah mengunci formasi armada.`,
            true
          );
        }
        break;
      }

      case "unplace": {
        if (r.phase !== "placement") {
          throw new RoomError("Tidak bisa mengubah formasi saat bertempur.");
        }
        player.placementDone = false;
        break;
      }

      case "fire": {
        if (r.phase !== "battle" || !opponent) {
          throw new RoomError("Pertempuran belum aktif.");
        }
        if (r.turnPlayerId !== player.id) {
          throw new RoomError("Bukan giliran kamu.");
        }
        const row = payload.row;
        const col = payload.col;
        if (
          typeof row !== "number" ||
          typeof col !== "number" ||
          !Number.isInteger(row) ||
          !Number.isInteger(col) ||
          !inBounds(row, col)
        ) {
          throw new RoomError("Koordinat tembakan tidak valid.");
        }
        if (hasShotAt(opponent.incomingShots, row, col)) {
          throw new RoomError("Koordinat ini sudah pernah ditembak.");
        }

        const evalRes = evaluateShot(opponent.fleet, opponent.incomingShots, row, col);
        const shot: ShotRecord = {
          row,
          col,
          result: evalRes.result,
          shipId: evalRes.ship?.id,
          turn: r.turnNumber,
          by: player.id,
        };
        opponent.incomingShots.push(shot);

        const shipName = evalRes.ship ? getShipSpec(evalRes.ship.id).name : undefined;
        const getsBonus =
          !evalRes.allSunk &&
          opts.bonusTurnOnHit &&
          (evalRes.result === "hit" || evalRes.result === "sunk");

        r.eventSeq += 1;
        r.lastEvent = {
          seq: r.eventSeq,
          kind: "shot",
          actorId: player.id,
          actorName: player.name,
          row,
          col,
          result: evalRes.result,
          shipId: evalRes.ship?.id,
          shipName,
          bonusTurn: getsBonus,
          ts: Date.now(),
        };

        if (evalRes.allSunk) {
          r.phase = "finished";
          r.winnerId = player.id;
          r.winReason = "sunk_all";
          r.rematchRequests = [];
          r.turnPlayerId = null;
          r.turnDeadline = null;
          pushChat(
            r,
            "system",
            "SISTEM",
            `${player.name} menenggelamkan ${shipName} dan memenangkan pertempuran!`,
            true
          );
        } else {
          if (evalRes.result === "sunk") {
            pushChat(
              r,
              "system",
              "SISTEM",
              `${player.name} menenggelamkan ${shipName} di ${formatCoord(row, col)}!`,
              true
            );
          }
          if (!getsBonus) {
            r.turnPlayerId = opponent.id;
          }
          r.turnNumber += 1;
          r.turnDeadline =
            opts.turnSeconds > 0 ? Date.now() + opts.turnSeconds * 1000 : null;
        }
        break;
      }

      case "uav":
      case "sonar": {
        if (r.phase !== "battle" || !opponent) {
          throw new RoomError("Pertempuran belum aktif.");
        }
        const currentCharges = getPlayerUavCharges(player, opts);
        if (!opts.uavEnabled || currentCharges <= 0) {
          throw new RoomError("UAV Recon sudah habis atau dinonaktifkan.");
        }
        if (r.turnPlayerId !== player.id) {
          throw new RoomError("UAV hanya bisa dipakai saat giliran kamu.");
        }
        const row = payload.row;
        const col = payload.col;
        if (
          typeof row !== "number" ||
          typeof col !== "number" ||
          !Number.isInteger(row) ||
          !Number.isInteger(col) ||
          !inBounds(row, col)
        ) {
          throw new RoomError("Koordinat UAV tidak valid.");
        }

        const scan = scanUavArea(opponent.fleet, opponent.incomingShots, row, col);
        const existingScans = getPlayerUavScans(player);
        player.uavCharges = currentCharges - 1;
        player.sonarCharges = undefined;
        player.uavScans = [
          ...existingScans,
          { row, col, contacts: scan.contacts, detected: scan.detected, turn: r.turnNumber },
        ];
        player.sonarPings = undefined;

        r.eventSeq += 1;
        r.lastEvent = {
          seq: r.eventSeq,
          kind: "uav",
          actorId: player.id,
          actorName: player.name,
          row,
          col,
          contacts: scan.contacts,
          detected: scan.detected,
          ts: Date.now(),
        };
        pushChat(
          r,
          "system",
          "SISTEM",
          `${player.name} mengirim UAV 3×3 memindai area ${scan.rangeLabel}.`,
          true
        );
        break;
      }

      case "chat": {
        const now = Date.now();
        if (player.lastChatAt && now - player.lastChatAt < CHAT_COOLDOWN_MS) {
          throw new RoomError("Terlalu cepat mengirim pesan.", 429);
        }
        const text = typeof payload.text === "string" ? payload.text.trim().slice(0, 120) : "";
        if (!text) break;
        player.lastChatAt = now;
        pushChat(r, player.id, player.name, text, false);
        break;
      }

      case "rematch": {
        if (r.phase !== "finished" || !opponent) {
          throw new RoomError("Tanding ulang hanya tersedia jika kedua pemain masih ada.");
        }
        const requests = new Set(r.rematchRequests ?? []);
        requests.add(player.id);
        r.rematchRequests = Array.from(requests);

        if (requests.has(r.players[0].id) && r.players[1] && requests.has(r.players[1].id)) {
          resetPlayerMatchState(r.players[0], opts);
          resetPlayerMatchState(r.players[1], opts);
          r.phase = "placement";
          r.winnerId = null;
          r.winReason = null;
          r.rematchRequests = [];
          r.turnPlayerId = null;
          r.turnNumber = 1;
          r.turnDeadline = null;
          r.eventSeq += 1;
          r.lastEvent = {
            seq: r.eventSeq,
            kind: "rematch",
            actorId: player.id,
            actorName: player.name,
            ts: Date.now(),
          };
          pushChat(
            r,
            "system",
            "SISTEM",
            "Kedua pemain setuju tanding ulang! Atur ulang posisi armada.",
            true
          );
        } else {
          pushChat(
            r,
            "system",
            "SISTEM",
            `${player.name} mengajak tanding ulang. Menunggu persetujuan lawan...`,
            true
          );
        }
        break;
      }

      case "forfeit": {
        if (r.phase === "battle" && opponent) {
          r.phase = "finished";
          r.winnerId = opponent.id;
          r.winReason = "forfeit";
          r.rematchRequests = [];
          r.turnPlayerId = null;
          r.turnDeadline = null;
          r.eventSeq += 1;
          r.lastEvent = {
            seq: r.eventSeq,
            kind: "forfeit",
            actorId: player.id,
            actorName: player.name,
            ts: Date.now(),
          };
          pushChat(
            r,
            "system",
            "SISTEM",
            `${player.name} menyerah. ${opponent.name} menang!`,
            true
          );
        }
        break;
      }

      case "leave": {
        const isHost = r.players[0].id === player.id;
        const remaining = isHost ? r.players[1] : r.players[0];

        if (!remaining) {
          r.phase = "finished";
          r.turnPlayerId = null;
          r.turnDeadline = null;
          break;
        }

        if (r.phase === "battle") {
          r.phase = "finished";
          r.winnerId = remaining.id;
          r.winReason = "forfeit";
          r.rematchRequests = [];
          r.turnPlayerId = null;
          r.turnDeadline = null;
          r.eventSeq += 1;
          r.lastEvent = {
            seq: r.eventSeq,
            kind: "forfeit",
            actorId: player.id,
            actorName: player.name,
            ts: Date.now(),
          };
          if (isHost) {
            r.hostId = remaining.id;
          }
          remaining.connected = true;
          pushChat(
            r,
            "system",
            "SISTEM",
            `${player.name} meninggalkan pertempuran. ${remaining.name} menang!`,
            true
          );
          break;
        }

        if (r.phase === "finished") {
          // Biarkan pemain yang tersisa tetap melihat hasil akhir
          r.rematchRequests = [];
          if (isHost) {
            r.players = [remaining, null];
            r.hostId = remaining.id;
          } else {
            r.players[1] = null;
          }
          pushChat(r, "system", "SISTEM", `${player.name} keluar dari room.`, true);
          break;
        }

        // Di fase lobby atau placement: kembalikan ke lobby dengan state bersih
        resetPlayerMatchState(remaining, opts);
        remaining.ready = true;
        r.players = [remaining, null];
        r.hostId = remaining.id;
        r.phase = "lobby";
        r.turnPlayerId = null;
        r.turnDeadline = null;
        r.winnerId = null;
        r.winReason = null;
        r.rematchRequests = [];
        pushChat(
          r,
          "system",
          "SISTEM",
          `${player.name} keluar. ${remaining.name} kini host di lobi.`,
          true
        );
        break;
      }

      default:
        throw new RoomError(`Aksi tidak dikenali: ${action}`);
    }
  });

  return sanitizeRoomForPlayer(room, playerId);
}

function toPublicPlayer(
  p: InternalPlayer,
  opponent: InternalPlayer | null,
  options: RoomOptions
): PlayerPublicState {
  const outgoing = opponent?.incomingShots ?? [];
  const sunkCount = opponent ? getSunkShips(opponent.fleet, outgoing).length : 0;
  return {
    id: p.id,
    name: p.name,
    ready: p.ready,
    placementDone: p.placementDone,
    connected: p.connected,
    uavCharges: getPlayerUavCharges(p, options),
    shotsFired: outgoing.length,
    hits: outgoing.filter((s) => s.result !== "miss").length,
    sunkCount,
  };
}

export function sanitizeRoomForPlayer(
  room: InternalRoom,
  playerId: string
): SanitizedRoomState {
  const opts = normalizeRoomOptions(room.options);
  const isP0 = room.players[0].id === playerId;
  const me = isP0 ? room.players[0] : room.players[1] ?? room.players[0];
  const opp = isP0 ? room.players[1] : room.players[0];

  const outgoingShots = opp ? opp.incomingShots : [];
  const enemySunkShips = opp ? getSunkShips(opp.fleet, outgoingShots) : [];
  const revealedEnemyShips = opp
    ? room.phase === "finished"
      ? opp.fleet
      : enemySunkShips
    : [];

  // Mask UAV contact details from opponent event if actor isn't viewer
  let safeEvent = room.lastEvent;
  if (safeEvent && safeEvent.kind === "uav" && safeEvent.actorId !== me.id) {
    safeEvent = { ...safeEvent, contacts: undefined, detected: undefined };
  }

  return {
    code: room.code,
    visibility: room.visibility,
    phase: room.phase,
    version: room.version,
    options: opts,
    hostId: room.hostId,
    players: [
      toPublicPlayer(room.players[0], room.players[1], opts),
      room.players[1] ? toPublicPlayer(room.players[1], room.players[0], opts) : null,
    ],
    turnPlayerId: room.turnPlayerId,
    turnNumber: room.turnNumber,
    turnDeadline: room.turnDeadline,
    winnerId: room.winnerId,
    winReason: room.winReason,
    rematchRequests: room.rematchRequests ?? [],
    youId: me.id,
    myFleet: me.fleet,
    incomingShots: me.incomingShots,
    outgoingShots,
    myUavScans: getPlayerUavScans(me),
    revealedEnemyShips,
    enemySunkShipIds: opp ? getSunkShipIds(opp.fleet, outgoingShots) : [],
    lastEvent: safeEvent,
    chat: room.chat,
    updatedAt: room.updatedAt,
  };
}
