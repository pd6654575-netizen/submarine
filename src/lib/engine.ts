import type {
  Coord,
  Orientation,
  PlacedShip,
  ShipId,
  ShipSpec,
  ShotRecord,
  ShotResultKind,
} from "./types";

export const GRID_SIZE = 10;

export const COL_LABELS = ["A", "B", "C", "D", "E", "F", "G", "H", "I", "J"] as const;
export const ROW_LABELS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "10"] as const;

export const FLEET_SPECS: readonly ShipSpec[] = [
  {
    id: "leviathan",
    name: "Leviathan",
    code: "SSBN-5",
    size: 5,
    description: "Induk selam raksasa penjelajah samudra dalam.",
    accent: "#22f3c4",
  },
  {
    id: "nautilus",
    name: "Nautilus",
    code: "SSN-4",
    size: 4,
    description: "Kapal selam nuklir berkecepatan tinggi.",
    accent: "#38bdf8",
  },
  {
    id: "kraken",
    name: "Kraken",
    code: "SSG-3",
    size: 3,
    description: "Kapal jelajah bersenjata torpedo ganda.",
    accent: "#818cf8",
  },
  {
    id: "barracuda",
    name: "Barracuda",
    code: "SSK-3",
    size: 3,
    description: "Kapal pemburu senyap anti-sonar.",
    accent: "#f59e0b",
  },
  {
    id: "viper",
    name: "Viper",
    code: "SSP-2",
    size: 2,
    description: "Kapal pengintai taktis super lincah.",
    accent: "#fb7185",
  },
] as const;

export const TOTAL_SHIP_CELLS = FLEET_SPECS.reduce((acc, s) => acc + s.size, 0);

export function getShipSpec(id: ShipId): ShipSpec {
  const found = FLEET_SPECS.find((s) => s.id === id);
  if (!found) {
    throw new Error(`Unknown ship id: ${id}`);
  }
  return found;
}

export function coordKey(row: number, col: number): string {
  return `${row},${col}`;
}

export function formatCoord(row: number, col: number): string {
  if (row < 0 || row >= GRID_SIZE || col < 0 || col >= GRID_SIZE) return "--";
  return `${COL_LABELS[col]}${row + 1}`;
}

export function inBounds(row: number, col: number): boolean {
  return row >= 0 && row < GRID_SIZE && col >= 0 && col < GRID_SIZE;
}

export function getShipCells(ship: Pick<PlacedShip, "row" | "col" | "size" | "orientation">): Coord[] {
  const cells: Coord[] = [];
  for (let i = 0; i < ship.size; i++) {
    cells.push({
      row: ship.orientation === "V" ? ship.row + i : ship.row,
      col: ship.orientation === "H" ? ship.col + i : ship.col,
    });
  }
  return cells;
}

export function canPlaceShip(
  candidate: PlacedShip,
  existingFleet: PlacedShip[],
  noTouch = false
): boolean {
  const candidateCells = getShipCells(candidate);
  for (const c of candidateCells) {
    if (!inBounds(c.row, c.col)) return false;
  }

  const others = existingFleet.filter((s) => s.id !== candidate.id);
  const occupied = new Set<string>();
  for (const ship of others) {
    for (const c of getShipCells(ship)) {
      if (noTouch) {
        for (let dr = -1; dr <= 1; dr++) {
          for (let dc = -1; dc <= 1; dc++) {
            const nr = c.row + dr;
            const nc = c.col + dc;
            if (inBounds(nr, nc)) occupied.add(coordKey(nr, nc));
          }
        }
      } else {
        occupied.add(coordKey(c.row, c.col));
      }
    }
  }

  return candidateCells.every((c) => !occupied.has(coordKey(c.row, c.col)));
}

export function isValidFleet(fleet: unknown, noTouch = false): fleet is PlacedShip[] {
  if (!Array.isArray(fleet) || fleet.length !== FLEET_SPECS.length) return false;
  const seenIds = new Set<string>();
  const placed: PlacedShip[] = [];

  for (const raw of fleet) {
    if (!raw || typeof raw !== "object") return false;
    const item = raw as Record<string, unknown>;
    const id = item.id;
    const row = item.row;
    const col = item.col;
    const size = item.size;
    const orientation = item.orientation;

    if (typeof id !== "string" || seenIds.has(id)) return false;
    const spec = FLEET_SPECS.find((s) => s.id === id);
    if (!spec) return false;
    if (typeof row !== "number" || !Number.isInteger(row)) return false;
    if (typeof col !== "number" || !Number.isInteger(col)) return false;
    if (size !== spec.size) return false;
    if (orientation !== "H" && orientation !== "V") return false;

    const ship: PlacedShip = { id: spec.id, row, col, size: spec.size, orientation };
    if (!canPlaceShip(ship, placed, noTouch)) return false;

    seenIds.add(id);
    placed.push(ship);
  }

  return seenIds.size === FLEET_SPECS.length;
}

export function generateRandomFleet(noTouch = false): PlacedShip[] {
  for (let attempt = 0; attempt < 150; attempt++) {
    const fleet: PlacedShip[] = [];
    let ok = true;

    for (const spec of FLEET_SPECS) {
      let placed = false;
      for (let tries = 0; tries < 200; tries++) {
        const orientation: Orientation = Math.random() < 0.5 ? "H" : "V";
        const maxRow = orientation === "V" ? GRID_SIZE - spec.size : GRID_SIZE - 1;
        const maxCol = orientation === "H" ? GRID_SIZE - spec.size : GRID_SIZE - 1;
        const row = Math.floor(Math.random() * (maxRow + 1));
        const col = Math.floor(Math.random() * (maxCol + 1));
        const candidate: PlacedShip = {
          id: spec.id,
          row,
          col,
          size: spec.size,
          orientation,
        };
        if (canPlaceShip(candidate, fleet, noTouch)) {
          fleet.push(candidate);
          placed = true;
          break;
        }
      }
      if (!placed) {
        ok = false;
        break;
      }
    }

    if (ok && fleet.length === FLEET_SPECS.length) return fleet;
  }

  // Fallback tanpa noTouch jika layout sangat padat (seharusnya tidak pernah terjadi di 10x10)
  return generateFallbackFleet();
}

function generateFallbackFleet(): PlacedShip[] {
  return [
    { id: "leviathan", row: 1, col: 1, size: 5, orientation: "H" },
    { id: "nautilus", row: 3, col: 2, size: 4, orientation: "V" },
    { id: "kraken", row: 3, col: 6, size: 3, orientation: "H" },
    { id: "barracuda", row: 6, col: 5, size: 3, orientation: "V" },
    { id: "viper", row: 8, col: 1, size: 2, orientation: "H" },
  ];
}

export function buildCellToShipMap(fleet: PlacedShip[]): Map<string, PlacedShip> {
  const map = new Map<string, PlacedShip>();
  for (const ship of fleet) {
    for (const c of getShipCells(ship)) {
      map.set(coordKey(c.row, c.col), ship);
    }
  }
  return map;
}

export function evaluateShot(
  targetFleet: PlacedShip[],
  existingShots: ShotRecord[],
  row: number,
  col: number
): { result: ShotResultKind; ship?: PlacedShip; allSunk: boolean } {
  const cellMap = buildCellToShipMap(targetFleet);
  const ship = cellMap.get(coordKey(row, col));
  if (!ship) {
    return { result: "miss", allSunk: false };
  }

  const hitKeys = new Set<string>();
  for (const s of existingShots) {
    if (s.result === "hit" || s.result === "sunk") {
      hitKeys.add(coordKey(s.row, s.col));
    }
  }
  hitKeys.add(coordKey(row, col));

  const shipSunk = getShipCells(ship).every((c) => hitKeys.has(coordKey(c.row, c.col)));
  const totalHits = targetFleet.reduce(
    (sum, s) =>
      sum + getShipCells(s).filter((c) => hitKeys.has(coordKey(c.row, c.col))).length,
    0
  );

  return {
    result: shipSunk ? "sunk" : "hit",
    ship,
    allSunk: totalHits >= TOTAL_SHIP_CELLS,
  };
}

export function getSunkShips(targetFleet: PlacedShip[], shots: ShotRecord[]): PlacedShip[] {
  const hitKeys = new Set<string>();
  for (const s of shots) {
    if (s.result === "hit" || s.result === "sunk") {
      hitKeys.add(coordKey(s.row, s.col));
    }
  }
  return targetFleet.filter((ship) =>
    getShipCells(ship).every((c) => hitKeys.has(coordKey(c.row, c.col)))
  );
}

export function getSunkShipIds(targetFleet: PlacedShip[], shots: ShotRecord[]): ShipId[] {
  return getSunkShips(targetFleet, shots).map((s) => s.id);
}

export function hasShotAt(shots: ShotRecord[], row: number, col: number): boolean {
  return shots.some((s) => s.row === row && s.col === col);
}

export const UAV_MAX_CHARGES = 3;

export function formatUavRange(centerRow: number, centerCol: number): string {
  const minR = Math.max(0, centerRow - 1);
  const maxR = Math.min(GRID_SIZE - 1, centerRow + 1);
  const minC = Math.max(0, centerCol - 1);
  const maxC = Math.min(GRID_SIZE - 1, centerCol + 1);
  return `${formatCoord(minR, minC)}–${formatCoord(maxR, maxC)}`;
}

export function scanUavArea(
  targetFleet: PlacedShip[],
  shots: ShotRecord[],
  centerRow: number,
  centerCol: number
): { contacts: number; detected: boolean; rangeLabel: string } {
  const cellMap = buildCellToShipMap(targetFleet);
  const hitKeys = new Set(
    shots.filter((s) => s.result !== "miss").map((s) => coordKey(s.row, s.col))
  );
  let contacts = 0;
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      const r = centerRow + dr;
      const c = centerCol + dc;
      if (!inBounds(r, c)) continue;
      const key = coordKey(r, c);
      if (cellMap.has(key) && !hitKeys.has(key)) {
        contacts++;
      }
    }
  }
  return {
    contacts,
    detected: contacts > 0,
    rangeLabel: formatUavRange(centerRow, centerCol),
  };
}

export function buildPracticeEnemyFleet(): PlacedShip[] {
  // Tata letak tetap & ramah belajar untuk mode latihan
  return [
    { id: "leviathan", row: 1, col: 2, size: 5, orientation: "H" },
    { id: "nautilus", row: 3, col: 7, size: 4, orientation: "V" },
    { id: "kraken", row: 5, col: 1, size: 3, orientation: "H" },
    { id: "barracuda", row: 7, col: 4, size: 3, orientation: "H" },
    { id: "viper", row: 2, col: 0, size: 2, orientation: "V" },
  ];
}
