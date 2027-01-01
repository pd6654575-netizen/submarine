import { NextRequest, NextResponse } from "next/server";
import {
  getSanitizedRoom,
  handleRoomAction,
  joinRoom,
  RoomError,
} from "@/lib/roomStore";

export const dynamic = "force-dynamic";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ code: string }> }
) {
  try {
    const { code } = await context.params;
    const playerId = req.nextUrl.searchParams.get("playerId") ?? "";
    const token =
      req.nextUrl.searchParams.get("token") ??
      req.headers.get("x-player-token") ??
      "";
    const state = await getSanitizedRoom(code, playerId, token);
    return NextResponse.json({ state });
  } catch (err) {
    if (err instanceof RoomError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error("GET /api/rooms/[code] error:", err);
    return NextResponse.json({ error: "Gagal memuat room." }, { status: 500 });
  }
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ code: string }> }
) {
  try {
    const { code } = await context.params;
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const action = typeof body.action === "string" ? body.action : "";

    if (action === "join") {
      const joined = await joinRoom({
        code,
        playerName: typeof body.playerName === "string" ? body.playerName : undefined,
      });
      return NextResponse.json(joined);
    }

    const playerId = typeof body.playerId === "string" ? body.playerId : "";
    const token =
      (typeof body.playerToken === "string" ? body.playerToken : "") ||
      (req.headers.get("x-player-token") ?? "");

    const state = await handleRoomAction(code, playerId, token, body);
    return NextResponse.json({ state });
  } catch (err) {
    if (err instanceof RoomError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error("POST /api/rooms/[code] error:", err);
    return NextResponse.json(
      { error: "Gagal memproses aksi room." },
      { status: 500 }
    );
  }
}
