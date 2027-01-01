"use client";

import { useEffect, useRef, useState } from "react";
import { MessageSquare, Send } from "lucide-react";
import type { ChatMessage } from "@/lib/types";

const QUICK_PHRASES = [
  "Siap tempur!",
  "Hampir kena!",
  "Bagus!",
  "Waspada sonar!",
  "GG!",
];

interface RoomChatProps {
  messages: ChatMessage[];
  youId: string;
  onSend: (text: string) => void;
}

export default function RoomChat({ messages, youId, onSend }: RoomChatProps) {
  const [text, setText] = useState("");
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length]);

  const submit = (msg: string) => {
    const clean = msg.trim();
    if (!clean) return;
    onSend(clean);
    setText("");
  };

  return (
    <div className="glass-panel flex flex-col rounded-2xl p-3">
      <div className="mb-2 flex items-center gap-2 text-xs font-semibold tracking-wider text-cyan-300 uppercase">
        <MessageSquare className="h-3.5 w-3.5" />
        Komunikasi Radio
      </div>

      <div className="mb-2 max-h-44 min-h-[110px] space-y-1.5 overflow-y-auto rounded-xl border border-slate-800/90 bg-slate-950/60 p-2">
        {messages.length === 0 ? (
          <p className="py-4 text-center text-[11px] text-slate-500">
            Belum ada pesan radio.
          </p>
        ) : (
          messages.map((m) => (
            <div
              key={m.id}
              className={`rounded-lg px-2 py-1 text-[11px] leading-relaxed ${
                m.system
                  ? "bg-slate-800/50 text-slate-400 italic"
                  : m.senderId === youId
                  ? "bg-emerald-500/15 text-emerald-100"
                  : "bg-sky-500/15 text-sky-100"
              }`}
            >
              {!m.system && (
                <span className="mr-1 font-semibold text-white/90">
                  {m.senderName}:
                </span>
              )}
              <span>{m.text}</span>
            </div>
          ))
        )}
        <div ref={endRef} />
      </div>

      <div className="mb-2 flex flex-wrap gap-1">
        {QUICK_PHRASES.map((phrase) => (
          <button
            key={phrase}
            type="button"
            onClick={() => submit(phrase)}
            className="rounded-full border border-slate-700/80 bg-slate-900/70 px-2 py-0.5 text-[10px] text-slate-300 transition hover:border-emerald-400/50 hover:text-emerald-200"
          >
            {phrase}
          </button>
        ))}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit(text);
        }}
        className="flex gap-1.5"
      >
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={120}
          placeholder="Kirim pesan..."
          className="min-w-0 flex-1 rounded-lg border border-slate-700/80 bg-slate-950/70 px-2.5 py-1.5 text-xs text-slate-100 placeholder-slate-500 focus:border-emerald-400/60 focus:outline-none"
        />
        <button
          type="submit"
          aria-label="Kirim pesan"
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-500/90 text-slate-950 transition hover:bg-emerald-400"
        >
          <Send className="h-3.5 w-3.5" />
        </button>
      </form>
    </div>
  );
}
