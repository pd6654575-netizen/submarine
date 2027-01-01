import { NextRequest, NextResponse } from "next/server";
import { createRoom, listPublicRooms, RoomError } from "@/lib/roomStore";
import type { RoomOptions, RoomVisibility } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const rooms = await listPublicRooms();
    return NextResponse.json({ rooms });
  } catch (err) {
    console.error("GET /api/rooms error:", err);
    return NextResponse.json(
      { error: "Gagal memuat daftar room." },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json().catch(() => ({}))) as {
      hostName?: string;
      visibility?: RoomVisibility;
      options?: Partial<RoomOptions>;
    };

    const result = await createRoom({
      hostName: body.hostName,
      visibility: body.visibility,
      options: body.options,
    });

    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    if (err instanceof RoomError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error("POST /api/rooms error:", err);
    return NextResponse.json(
      { error: "Gagal membuat room." },
      { status: 500 }
    );
  }
}
