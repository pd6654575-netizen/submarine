import { NextRequest } from "next/server";
import {
  getRoomVersion,
  getSanitizedRoom,
  subscribeToRoom,
} from "@/lib/roomStore";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ code: string }> }
) {
  const { code } = await context.params;
  const playerId = req.nextUrl.searchParams.get("playerId") ?? "";
  const token = req.nextUrl.searchParams.get("token") ?? "";

  if (!playerId || !token) {
    return new Response("Missing credentials", { status: 401 });
  }

  let initial;
  try {
    initial = await getSanitizedRoom(code, playerId, token);
  } catch {
    return new Response("Unauthorized or room not found", { status: 404 });
  }

  const encoder = new TextEncoder();
  let lastVersion = initial.version;
  let closed = false;

  const stream = new ReadableStream({
    start(controller) {
      const send = (event: string, data: unknown) => {
        if (closed) return;
        try {
          controller.enqueue(
            encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
          );
        } catch {
          closed = true;
        }
      };

      send("state", initial);

      const pushIfChanged = async () => {
        if (closed) return;
        try {
          const latestVersion = await getRoomVersion(code);
          if (latestVersion === null) {
            send("closed", { reason: "expired" });
            return;
          }
          if (latestVersion !== lastVersion) {
            lastVersion = latestVersion;
            const state = await getSanitizedRoom(code, playerId, token);
            send("state", state);
          }
        } catch {
          // ignore transient poll error
        }
      };

      const unsub = subscribeToRoom(code, () => {
        void pushIfChanged();
      });

      const pollTimer = setInterval(() => {
        void pushIfChanged();
      }, 2200);

      const heartbeat = setInterval(() => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(": ping\n\n"));
        } catch {
          closed = true;
        }
      }, 15_000);

      const cleanup = () => {
        if (closed) return;
        closed = true;
        unsub();
        clearInterval(pollTimer);
        clearInterval(heartbeat);
        try {
          controller.close();
        } catch {
          // already closed
        }
      };

      req.signal.addEventListener("abort", cleanup);
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
