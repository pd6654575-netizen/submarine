import {
  FLEET_SPECS,
  GRID_SIZE,
  coordKey,
  inBounds,
} from "./engine";
import type { Coord, Difficulty, ShipId, ShotRecord } from "./types";

const DIRS: readonly Coord[] = [
  { row: -1, col: 0 },
  { row: 1, col: 0 },
  { row: 0, col: -1 },
  { row: 0, col: 1 },
];

export function chooseBotShot(
  difficulty: Difficulty,
  shots: ShotRecord[],
  sunkShipIds: ShipId[],
  noTouch = false
): Coord {
  const shotMap = new Map<string, ShotRecord>();
  for (const s of shots) {
    shotMap.set(coordKey(s.row, s.col), s);
  }

  const available: Coord[] = [];
  for (let r = 0; r < GRID_SIZE; r++) {
    for (let c = 0; c < GRID_SIZE; c++) {
      if (!shotMap.has(coordKey(r, c))) {
        available.push({ row: r, col: c });
      }
    }
  }

  if (available.length === 0) return { row: 0, col: 0 };

  if (difficulty === "easy") {
    return available[Math.floor(Math.random() * available.length)];
  }

  // Temukan sel HIT yang belum menjadi bagian kapal tenggelam
  const activeHits = shots.filter(
    (s) => s.result === "hit" && (!s.shipId || !sunkShipIds.includes(s.shipId))
  );

  if (difficulty === "medium") {
    if (activeHits.length > 0) {
      // Utamakan garis lurus jika ada 2+ hit bersebelahan
      const lineTargets = findLineTargets(activeHits, shotMap);
      if (lineTargets.length > 0) {
        return lineTargets[Math.floor(Math.random() * lineTargets.length)];
      }
      const adj: Coord[] = [];
      for (const h of activeHits) {
        for (const d of DIRS) {
          const r = h.row + d.row;
          const c = h.col + d.col;
          if (inBounds(r, c) && !shotMap.has(coordKey(r, c))) {
            adj.push({ row: r, col: c });
          }
        }
      }
      if (adj.length > 0) {
        return adj[Math.floor(Math.random() * adj.length)];
      }
    }

    // Hunt mode parity ringan
    const checkerboard = available.filter((cell) => (cell.row + cell.col) % 2 === 0);
    const pool = checkerboard.length > 0 ? checkerboard : available;
    return pool[Math.floor(Math.random() * pool.length)];
  }

  // Difficulty: "hard" — Probability Density Map
  const remainingSizes = FLEET_SPECS.filter((s) => !sunkShipIds.includes(s.id)).map(
    (s) => s.size
  );

  const scores: number[][] = Array.from({ length: GRID_SIZE }, () =>
    Array(GRID_SIZE).fill(0)
  );

  const blocked = new Set<string>();
  const activeHitSet = new Set<string>();

  for (const s of shots) {
    const key = coordKey(s.row, s.col);
    if (s.result === "miss" || (s.shipId && sunkShipIds.includes(s.shipId))) {
      blocked.add(key);
      if (noTouch && s.shipId && sunkShipIds.includes(s.shipId)) {
        for (let dr = -1; dr <= 1; dr++) {
          for (let dc = -1; dc <= 1; dc++) {
            const nr = s.row + dr;
            const nc = s.col + dc;
            if (inBounds(nr, nc)) blocked.add(coordKey(nr, nc));
          }
        }
      }
    } else if (s.result === "hit") {
      activeHitSet.add(key);
    }
  }

  for (const size of remainingSizes) {
    // Horizontal placements
    for (let r = 0; r < GRID_SIZE; r++) {
      for (let c = 0; c <= GRID_SIZE - size; c++) {
        let valid = true;
        let hitOverlap = 0;
        for (let i = 0; i < size; i++) {
          const key = coordKey(r, c + i);
          if (blocked.has(key)) {
            valid = false;
            break;
          }
          if (activeHitSet.has(key)) hitOverlap++;
        }
        if (!valid) continue;
        const weight = hitOverlap > 0 ? 1 + hitOverlap * 18 : 1;
        for (let i = 0; i < size; i++) {
          if (!shotMap.has(coordKey(r, c + i))) {
            scores[r][c + i] += weight;
          }
        }
      }
    }
    // Vertical placements
    for (let r = 0; r <= GRID_SIZE - size; r++) {
      for (let c = 0; c < GRID_SIZE; c++) {
        let valid = true;
        let hitOverlap = 0;
        for (let i = 0; i < size; i++) {
          const key = coordKey(r + i, c);
          if (blocked.has(key)) {
            valid = false;
            break;
          }
          if (activeHitSet.has(key)) hitOverlap++;
        }
        if (!valid) continue;
        const weight = hitOverlap > 0 ? 1 + hitOverlap * 18 : 1;
        for (let i = 0; i < size; i++) {
          if (!shotMap.has(coordKey(r + i, c))) {
            scores[r + i][c] += weight;
          }
        }
      }
    }
  }

  // Prioritaskan kelanjutan garis lurus saat ada 2+ hit sejajar
  const lineTargets = findLineTargets(activeHits, shotMap);
  for (const t of lineTargets) {
    scores[t.row][t.col] += 60;
  }

  // Sedikit bonus bila adjacent ke hit aktif
  for (const h of activeHits) {
    for (const d of DIRS) {
      const r = h.row + d.row;
      const c = h.col + d.col;
      if (inBounds(r, c) && !shotMap.has(coordKey(r, c))) {
        scores[r][c] += 20;
      }
    }
  }

  let bestScore = -1;
  let bestCells: Coord[] = [];

  for (const cell of available) {
    const score = scores[cell.row][cell.col];
    if (score > bestScore) {
      bestScore = score;
      bestCells = [cell];
    } else if (score === bestScore) {
      bestCells.push(cell);
    }
  }

  return bestCells[Math.floor(Math.random() * bestCells.length)];
}

function findLineTargets(activeHits: ShotRecord[], shotMap: Map<string, ShotRecord>): Coord[] {
  const hitSet = new Set(activeHits.map((h) => coordKey(h.row, h.col)));
  const targets: Coord[] = [];

  for (const h of activeHits) {
    // Horizontal pair check
    if (hitSet.has(coordKey(h.row, h.col + 1))) {
      const left = { row: h.row, col: h.col - 1 };
      const right = { row: h.row, col: h.col + 2 };
      if (inBounds(left.row, left.col) && !shotMap.has(coordKey(left.row, left.col))) {
        targets.push(left);
      }
      if (inBounds(right.row, right.col) && !shotMap.has(coordKey(right.row, right.col))) {
        targets.push(right);
      }
    }
    // Vertical pair check
    if (hitSet.has(coordKey(h.row + 1, h.col))) {
      const up = { row: h.row - 1, col: h.col };
      const down = { row: h.row + 2, col: h.col };
      if (inBounds(up.row, up.col) && !shotMap.has(coordKey(up.row, up.col))) {
        targets.push(up);
      }
      if (inBounds(down.row, down.col) && !shotMap.has(coordKey(down.row, down.col))) {
        targets.push(down);
      }
    }
  }

  return targets;
}
