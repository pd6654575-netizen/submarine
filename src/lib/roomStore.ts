import crypto from "crypto";
import { ensureSchema, getPgPool, isDatabaseConfigured } from "./db";
import {
  countSonarContacts,
  evaluateShot,
  formatCoord,
  getShipSpec,
  getSunkShipIds,
  getSunkShips,
  hasShotAt,
  inBounds,
  isValidFleet,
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
  SonarPingRecord,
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
  /** Ping sonar yang dilakukan pemain ini ke papan lawan */
  sonarPings: SonarPingRecord[];
  sonarCharges: number;
  connected: boolean;
  lastSeenAt: number;
}

interface InternalRoom {
  code: string;
  visibility: RoomVisibility;
  phase: RoomPhase;
  version: number;
  options: RoomOptions;
  hostId: string;
  players: [InternalPlayer, InternalPlayer | null];
  turnPlayerId: string | null;
  turnNumber: number;
  turnDeadline: number | null;
  winnerId: string | null;
  winReason: "sunk_all" | "forfeit" | null;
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

function sanitizeOptions(raw: Partial<RoomOptions> | undefined): RoomOptions {
  const turnSeconds =
    raw?.turnSeconds === 30 || raw?.turnSeconds === 60 ? raw.turnSeconds : 0;
  return {
    bonusTurnOnHit: raw?.bonusTurnOnHit !== undefined ? Boolean(raw.bonusTurnOnHit) : true,
    sonarEnabled: raw?.sonarEnabled !== undefined ? Boolean(raw.sonarEnabled) : true,
    noTouch: Boolean(raw?.noTouch),
    turnSeconds,
  };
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

function pushChat(room: InternalRoom, senderId: string, senderName: string, text: string, system = false): void {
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
        options: r.options,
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
      options: r.options,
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
  const options = sanitizeOptions(params.options);
  const visibility: RoomVisibility = params.visibility === "private" ? "private" : "public";
  const hostId = genId("p");
  const hostToken = genToken();
  const hostName = cleanName(params.hostName, "Kapten 1");
  const now = Date.now();

  let code = genCode();
  for (let i = 0; i < 8; i++) {
    const existing = await readRoom(code);
    if (!existing) break;
    code = genCode();
  }

  const host: InternalPlayer = {
    id: hostId,
    token: hostToken,
    name: hostName,
    ready: true,
    placementDone: false,
    fleet: [],
    incomingShots: [],
    sonarPings: [],
    sonarCharges: options.sonarEnabled ? 1 : 0,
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
      sonarPings: [],
      sonarCharges: r.options.sonarEnabled ? 1 : 0,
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
    player.connected = true;
    player.lastSeenAt = Date.now();

    switch (action) {
      case "ready": {
        if (r.phase !== "lobby") throw new RoomError("Aksi hanya valid di lobi.");
        player.ready = Boolean(payload.ready);
        if (r.players[0].ready && r.players[1]?.ready) {
          r.phase = "placement";
          r.eventSeq += 1;
          r.lastEvent = {
            seq: r.eventSeq,
            kind: "ready",
            actorId: player.id,
            actorName: player.name,
            ts: Date.now(),
          };
          pushChat(r, "system", "SISTEM", "Kedua pemain siap! Sembunyikan armada 10×10 kalian.", true);
        }
        break;
      }

      case "place": {
        if (r.phase !== "placement") {
          throw new RoomError("Fase penempatan armada sudah selesai.");
        }
        if (!isValidFleet(payload.fleet, r.options.noTouch)) {
          throw new RoomError(
            r.options.noTouch
              ? "Formasi tidak valid atau kapal saling bersentuhan."
              : "Formasi armada tidak valid."
          );
        }
        player.fleet = payload.fleet;
        player.placementDone = true;

        if (r.players[0].placementDone && r.players[1]?.placementDone) {
          r.phase = "battle";
          r.turnNumber = 1;
          // Pilih pemain pertama secara adil (acak)
          const starter = Math.random() < 0.5 ? r.players[0] : r.players[1];
          r.turnPlayerId = starter.id;
          r.turnDeadline =
            r.options.turnSeconds > 0 ? Date.now() + r.options.turnSeconds * 1000 : null;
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
          pushChat(r, "system", "SISTEM", `${player.name} telah mengunci formasi armada.`, true);
        }
        break;
      }

      case "unplace": {
        if (r.phase !== "placement") throw new RoomError("Tidak bisa mengubah formasi saat bertempur.");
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
          r.options.bonusTurnOnHit &&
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
            r.options.turnSeconds > 0 ? Date.now() + r.options.turnSeconds * 1000 : null;
        }
        break;
      }

      case "sonar": {
        if (r.phase !== "battle" || !opponent) {
          throw new RoomError("Pertempuran belum aktif.");
        }
        if (!r.options.sonarEnabled || player.sonarCharges <= 0) {
          throw new RoomError("Ping Sonar tidak tersedia.");
        }
        if (r.turnPlayerId !== player.id) {
          throw new RoomError("Ping Sonar hanya bisa dipakai saat giliran kamu.");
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
          throw new RoomError("Koordinat sonar tidak valid.");
        }

        const contacts = countSonarContacts(opponent.fleet, opponent.incomingShots, row, col);
        player.sonarCharges -= 1;
        player.sonarPings.push({ row, col, contacts, turn: r.turnNumber });

        r.eventSeq += 1;
        r.lastEvent = {
          seq: r.eventSeq,
          kind: "sonar",
          actorId: player.id,
          actorName: player.name,
          row,
          col,
          contacts,
          ts: Date.now(),
        };
        pushChat(
          r,
          "system",
          "SISTEM",
          `${player.name} memindai sonar 3×3 di sekitar ${formatCoord(row, col)}.`,
          true
        );
        break;
      }

      case "chat": {
        const text = typeof payload.text === "string" ? payload.text.trim().slice(0, 120) : "";
        if (!text) break;
        pushChat(r, player.id, player.name, text, false);
        break;
      }

      case "rematch": {
        if (r.phase !== "finished" || !opponent) {
          throw new RoomError("Tanding ulang hanya tersedia setelah pertandingan selesai.");
        }
        for (const p of r.players) {
          if (!p) continue;
          p.fleet = [];
          p.placementDone = false;
          p.incomingShots = [];
          p.sonarPings = [];
          p.sonarCharges = r.options.sonarEnabled ? 1 : 0;
        }
        r.phase = "placement";
        r.winnerId = null;
        r.winReason = null;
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
          `${player.name} memulai tanding ulang! Atur ulang posisi armada.`,
          true
        );
        break;
      }

      case "forfeit": {
        if (r.phase === "battle" && opponent) {
          r.phase = "finished";
          r.winnerId = opponent.id;
          r.winReason = "forfeit";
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
          pushChat(r, "system", "SISTEM", `${player.name} menyerah. ${opponent.name} menang!`, true);
        }
        break;
      }

      case "leave": {
        if (r.players[0].id === player.id) {
          if (r.players[1]) {
            // Promosikan pemain 2 menjadi host jika masih di lobi
            const promoted = r.players[1];
            promoted.ready = true;
            r.players = [promoted, null];
            r.hostId = promoted.id;
            r.phase = "lobby";
            r.turnPlayerId = null;
            r.winnerId = null;
            r.winReason = null;
            pushChat(r, "system", "SISTEM", `${player.name} keluar. ${promoted.name} kini host.`, true);
          } else {
            r.phase = "finished";
          }
        } else if (r.players[1]?.id === player.id) {
          if (r.phase === "battle") {
            r.phase = "finished";
            r.winnerId = r.players[0].id;
            r.winReason = "forfeit";
          } else {
            r.players[1] = null;
            r.phase = "lobby";
          }
          pushChat(r, "system", "SISTEM", `${player.name} meninggalkan room.`, true);
        }
        break;
      }

      default:
        throw new RoomError(`Aksi tidak dikenali: ${action}`);
    }
  });

  return sanitizeRoomForPlayer(room, playerId);
}

function toPublicPlayer(p: InternalPlayer, opponent: InternalPlayer | null): PlayerPublicState {
  const outgoing = opponent?.incomingShots ?? [];
  const sunkCount = opponent ? getSunkShips(opponent.fleet, outgoing).length : 0;
  return {
    id: p.id,
    name: p.name,
    ready: p.ready,
    placementDone: p.placementDone,
    connected: p.connected,
    sonarCharges: p.sonarCharges,
    shotsFired: outgoing.length,
    hits: outgoing.filter((s) => s.result !== "miss").length,
    sunkCount,
  };
}

export function sanitizeRoomForPlayer(
  room: InternalRoom,
  playerId: string
): SanitizedRoomState {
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

  // Mask sonar contact count from opponent event if actor isn't viewer
  let safeEvent = room.lastEvent;
  if (safeEvent && safeEvent.kind === "sonar" && safeEvent.actorId !== me.id) {
    safeEvent = { ...safeEvent, contacts: undefined };
  }

  return {
    code: room.code,
    visibility: room.visibility,
    phase: room.phase,
    version: room.version,
    options: room.options,
    hostId: room.hostId,
    players: [
      toPublicPlayer(room.players[0], room.players[1]),
      room.players[1] ? toPublicPlayer(room.players[1], room.players[0]) : null,
    ],
    turnPlayerId: room.turnPlayerId,
    turnNumber: room.turnNumber,
    turnDeadline: room.turnDeadline,
    winnerId: room.winnerId,
    winReason: room.winReason,
    youId: me.id,
    myFleet: me.fleet,
    incomingShots: me.incomingShots,
    outgoingShots,
    mySonarPings: me.sonarPings,
    revealedEnemyShips,
    enemySunkShipIds: opp ? getSunkShipIds(opp.fleet, outgoingShots) : [],
    lastEvent: safeEvent,
    chat: room.chat,
    updatedAt: room.updatedAt,
  };
}
