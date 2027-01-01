export type GameMode = "menu" | "classic" | "bot" | "local" | "practice";

export type Difficulty = "easy" | "medium" | "hard";

export type Orientation = "H" | "V";

export type ShipId =
  | "leviathan"
  | "nautilus"
  | "kraken"
  | "barracuda"
  | "viper";

export interface ShipSpec {
  id: ShipId;
  name: string;
  code: string;
  size: number;
  description: string;
  accent: string;
}

export interface PlacedShip {
  id: ShipId;
  row: number;
  col: number;
  size: number;
  orientation: Orientation;
}

export interface Coord {
  row: number;
  col: number;
}

export type ShotResultKind = "miss" | "hit" | "sunk";

export interface ShotRecord {
  row: number;
  col: number;
  result: ShotResultKind;
  shipId?: ShipId;
  turn: number;
  by: string;
}

export interface UavScanRecord {
  row: number;
  col: number;
  /** Jumlah sel kapal selam yang belum terkena di area 3×3 */
  contacts: number;
  /** Apakah terdeteksi kapal selam di area 3×3 */
  detected: boolean;
  turn: number;
}

export interface RoomOptions {
  /** Jika true, menembak kena (HIT/SUNK) memberi 1 tembakan tambahan */
  bonusTurnOnHit: boolean;
  /** Jika true, tiap pemain mendapat 3x UAV Recon 3x3 per pertandingan */
  uavEnabled: boolean;
  /** Jika true, kapal selam tidak boleh bersentuhan bahkan diagonal */
  noTouch: boolean;
  /** Batas detik per giliran (0 = tanpa batas) */
  turnSeconds: 0 | 30 | 60;
}

export type RoomVisibility = "public" | "private";

export type RoomPhase = "lobby" | "placement" | "battle" | "finished";

export interface ChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  text: string;
  ts: number;
  system?: boolean;
}

export interface PlayerPublicState {
  id: string;
  name: string;
  ready: boolean;
  placementDone: boolean;
  connected: boolean;
  uavCharges: number;
  shotsFired: number;
  hits: number;
  sunkCount: number;
}

export interface SanitizedRoomState {
  code: string;
  visibility: RoomVisibility;
  phase: RoomPhase;
  version: number;
  options: RoomOptions;
  hostId: string;
  players: [PlayerPublicState, PlayerPublicState | null];
  turnPlayerId: string | null;
  turnNumber: number;
  turnDeadline: number | null;
  winnerId: string | null;
  winReason: "sunk_all" | "forfeit" | null;
  /** Daftar ID pemain yang sudah menyetujui tanding ulang */
  rematchRequests: string[];
  youId: string;
  /** Armada milik pemain ini */
  myFleet: PlacedShip[];
  /** Tembakan lawan ke papan saya */
  incomingShots: ShotRecord[];
  /** Tembakan saya ke papan lawan */
  outgoingShots: ShotRecord[];
  /** Hasil pemindaian UAV 3x3 saya ke papan lawan */
  myUavScans: UavScanRecord[];
  /** Posisi kapal lawan yang SUDAH tenggelam (atau semua saat game selesai) */
  revealedEnemyShips: PlacedShip[];
  /** Daftar ID kapal lawan yang sudah tenggelam */
  enemySunkShipIds: ShipId[];
  /** Last event for animations/SFX */
  lastEvent: BattleEvent | null;
  chat: ChatMessage[];
  updatedAt: number;
}

export interface BattleEvent {
  seq: number;
  kind: "shot" | "uav" | "start" | "ready" | "rematch" | "forfeit" | "timeout";
  actorId: string;
  actorName: string;
  row?: number;
  col?: number;
  result?: ShotResultKind;
  shipId?: ShipId;
  shipName?: string;
  contacts?: number;
  detected?: boolean;
  bonusTurn?: boolean;
  ts: number;
}

export interface PublicRoomSummary {
  code: string;
  hostName: string;
  options: RoomOptions;
  playerCount: number;
  createdAt: number;
  updatedAt: number;
}
