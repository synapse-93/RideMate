"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { MessageSquare, Send } from "lucide-react";
import type { ChatMessage, RideDetail } from "@/components/ride/types";
import { formatRelativeTime } from "@/lib/format";
import { hapticImpact } from "@/lib/hapticsClient";
import type { CurrentUser } from "@/lib/useCurrentUser";

interface RideChatTabProps {
  ride: RideDetail;
  me: CurrentUser | null;
  active: boolean;
}

export function RideChatTab({ ride, me, active }: RideChatTabProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [chatInput, setChatInput] = useState("");
  const [sending, setSending] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [selectedThreadId, setSelectedThreadId] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  const isDriver = me?.id === ride.driverId;

  const driverThreads = useMemo(() => {
    const map = new Map<string, { id: string; fullName: string }>();
    for (const req of ride.requests) {
      map.set(req.passenger.id, {
        id: req.passenger.id,
        fullName: req.passenger.fullName,
      });
    }
    for (const msg of messages) {
      if (msg.senderId !== ride.driverId) {
        map.set(msg.senderId, msg.sender);
      }
      if (msg.receiverId !== ride.driverId) {
        map.set(msg.receiverId, msg.receiver);
      }
    }
    return Array.from(map.values());
  }, [ride.requests, ride.driverId, messages]);

  const effectiveTargetId = isDriver
    ? selectedThreadId ?? driverThreads[0]?.id ?? null
    : ride.driverId;

  // Poll chat ONLY when this tab is active, user is signed in, and document is visible
  useEffect(() => {
    if (!active || !me) return;

    let cancelled = false;
    async function loadMessages(): Promise<void> {
      try {
        const res = await fetch(`/api/messages?rideId=${ride.id}`, {
          cache: "no-store",
        });
        if (!cancelled && res.ok) {
          const data = (await res.json()) as { messages?: ChatMessage[] };
          setMessages(data.messages ?? []);
        }
      } catch {
        // Ignore transient network errors
      }
    }

    void loadMessages();

    function handlePushOrWake(): void {
      if (document.visibilityState === "visible") {
        void loadMessages();
      }
    }

    window.addEventListener("ridemate:push-received", handlePushOrWake);
    document.addEventListener("visibilitychange", handlePushOrWake);

    const interval = setInterval(() => {
      if (document.visibilityState === "visible") {
        void loadMessages();
      }
    }, 6000);

    return () => {
      cancelled = true;
      clearInterval(interval);
      window.removeEventListener("ridemate:push-received", handlePushOrWake);
      document.removeEventListener("visibilitychange", handlePushOrWake);
    };
  }, [active, me, ride.id]);

  const threadMessages = useMemo(() => {
    if (!me || !effectiveTargetId) return [];
    return messages.filter(
      (m) =>
        (m.senderId === me.id && m.receiverId === effectiveTargetId) ||
        (m.senderId === effectiveTargetId && m.receiverId === me.id)
    );
  }, [messages, me, effectiveTargetId]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [threadMessages.length]);

  async function handleSend(e: FormEvent): Promise<void> {
    e.preventDefault();
    const trimmed = chatInput.trim();
    if (!trimmed || !me || !effectiveTargetId) return;

    setChatError(null);
    setSending(true);
    void hapticImpact("light");

    const optimisticId = `optimistic-${Date.now()}`;
    const receiverName = isDriver
      ? driverThreads.find((t) => t.id === effectiveTargetId)?.fullName ??
        "Student"
      : ride.driver.fullName;

    const optimisticMsg: ChatMessage = {
      id: optimisticId,
      body: trimmed,
      createdAt: new Date().toISOString(),
      senderId: me.id,
      receiverId: effectiveTargetId,
      sender: { id: me.id, fullName: me.fullName },
      receiver: { id: effectiveTargetId, fullName: receiverName },
      optimistic: true,
    };

    setMessages((prev) => [...prev, optimisticMsg]);
    setChatInput("");

    try {
      const res = await fetch("/api/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rideId: ride.id,
          receiverId: effectiveTargetId,
          body: trimmed,
        }),
      });
      const data = (await res.json()) as {
        message?: ChatMessage;
        error?: string;
      };
      if (!res.ok || !data.message) {
        setMessages((prev) => prev.filter((m) => m.id !== optimisticId));
        setChatInput(trimmed);
        setChatError(data.error ?? "Could not send message.");
        return;
      }
      const saved = data.message;
      setMessages((prev) =>
        prev.map((m) => (m.id === optimisticId ? saved : m))
      );
    } catch {
      setMessages((prev) => prev.filter((m) => m.id !== optimisticId));
      setChatInput(trimmed);
      setChatError("Network error — try again.");
    } finally {
      setSending(false);
    }
  }

  if (!me) {
    return (
      <div className="rounded-[16px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-6 text-center text-xs text-[var(--text-muted)]">
        Sign in to message the student driver or co-riders.
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {isDriver && driverThreads.length > 0 && (
        <div className="no-scrollbar flex gap-2 overflow-x-auto pb-1">
          {driverThreads.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSelectedThreadId(t.id)}
              className={`min-h-[38px] shrink-0 rounded-full px-3.5 text-xs font-semibold ${
                effectiveTargetId === t.id
                  ? "bg-[var(--primary)] text-[var(--on-primary)]"
                  : "border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-ink)]"
              }`}
            >
              {t.fullName.split(" ")[0]}
            </button>
          ))}
        </div>
      )}

      {!effectiveTargetId ? (
        <div className="space-y-1.5 rounded-[16px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-6 text-center">
          <MessageSquare className="mx-auto h-5 w-5 text-[var(--text-muted)]" />
          <p className="text-[13px] font-semibold text-[var(--text-ink)]">
            No rider conversations yet
          </p>
          <p className="text-xs text-[var(--text-muted)]">
            Chat opens as soon as a student requests a seat on your ride.
          </p>
        </div>
      ) : (
        <>
          <div className="sheet-scroll max-h-[260px] space-y-2 rounded-[16px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-3">
            {threadMessages.length === 0 ? (
              <p className="py-6 text-center text-xs text-[var(--text-muted)]">
                Say hi or confirm the exact pickup landmark.
              </p>
            ) : (
              threadMessages.map((msg) => {
                const mine = msg.senderId === me.id;
                return (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${mine ? "items-end" : "items-start"}`}
                  >
                    <div
                      className={`max-w-[82%] rounded-[16px] px-3.5 py-2 text-[13px] leading-relaxed ${
                        mine
                          ? "bg-[var(--primary)] text-[var(--on-primary)]"
                          : "border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-ink)]"
                      } ${msg.optimistic ? "opacity-70" : ""}`}
                    >
                      {msg.body}
                    </div>
                    <span className="mt-0.5 px-1 font-mono text-[10px] text-[var(--text-muted)]">
                      {formatRelativeTime(msg.createdAt)}
                    </span>
                  </div>
                );
              })
            )}
            <div ref={endRef} />
          </div>

          {chatError && (
            <p className="text-xs font-semibold text-[var(--sos-red-text)]">
              {chatError}
            </p>
          )}

          <form onSubmit={handleSend} className="flex items-center gap-2">
            <input
              type="text"
              maxLength={400}
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              placeholder="Message pickup gate or ETA…"
              className="min-h-[46px] flex-1 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-4 text-base text-[var(--text-ink)] placeholder:text-[var(--text-muted)]"
            />
            <button
              type="submit"
              disabled={sending || !chatInput.trim()}
              aria-label="Send message"
              className="btn-press flex h-[46px] w-[46px] shrink-0 items-center justify-center rounded-full bg-[var(--primary)] text-[var(--on-primary)] disabled:opacity-45"
            >
              <Send className="h-4 w-4" />
            </button>
          </form>
        </>
      )}
    </div>
  );
}
