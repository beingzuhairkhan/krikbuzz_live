"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDown, LoaderCircle, LockKeyhole, Send, Trash2 } from "lucide-react";
import Link from "next/link";
import { FormEvent, KeyboardEvent, useEffect, useMemo, useRef, useState } from "react";
import { ApiError, api } from "@/lib/api/client";
import { initials } from "@/lib/cricket";
import { useAuthStore } from "@/stores/auth.store";
import { useMatchStore } from "@/stores/match.store";
import type { ChatMessage } from "@/types/api";

export function ChatPanel({ matchId, compact = false }: { matchId: string; compact?: boolean }) {
  const user = useAuthStore((state) => state.user);
  const token = useAuthStore((state) => state.token);
  const messages = useMatchStore((state) => state.chat);
  const setMessages = useMatchStore((state) => state.setChat);
  const upsertMessage = useMatchStore((state) => state.upsertChat);
  const removeMessage = useMatchStore((state) => state.removeChat);
  const queryClient = useQueryClient();
  const [text, setText] = useState("");
  const [notice, setNotice] = useState("");
  const [newMessages, setNewMessages] = useState(0);
  const [pagination, setPagination] = useState<{ matchId: string; cursor: string | null } | null>(null);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const nearBottom = useRef(true);
  const history = useQuery({
    queryKey: ["chat", matchId],
    queryFn: () => api.chatHistory(matchId),
  });
  const initialMessages = useMemo(
    () => [...(history.data?.messages ?? [])].reverse(),
    [history.data],
  );
  const olderCursor = pagination?.matchId === matchId
    ? pagination.cursor
    : history.data?.nextCursor ?? null;
  const visibleMessages = useMemo(() => {
    const byId = new Map<string, ChatMessage>();
    for (const message of [...initialMessages, ...messages]) {
      const key = message.id ?? message._id
        ?? `${message.matchId}:${message.userId}:${message.createdAt}:${message.text}`;
      byId.set(key, message);
    }
    return [...byId.values()].sort(
      (a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt),
    );
  }, [initialMessages, messages]);

  useEffect(() => {
    const node = scrollRef.current;
    if (!node) return;
    if (nearBottom.current) {
      node.scrollTop = node.scrollHeight;
      setNewMessages(0);
    } else {
      setNewMessages((count) => count + 1);
    }
  }, [messages.length]);

  const send = useMutation({
    mutationFn: () => {
      if (!token) throw new ApiError("Sign in to send a message.", 401);
      return api.sendChat(matchId, token, text.trim(), crypto.randomUUID());
    },
    onSuccess: (result) => {
      if (user) {
        const message: ChatMessage = {
          id: result.id,
          matchId,
          userId: user.id,
          userName: user.name,
          text: result.text,
          createdAt: String(result.createdAt),
        };
        upsertMessage(message);
      }
      setText("");
      setNotice("");
      void queryClient.invalidateQueries({ queryKey: ["chat", matchId] });
    },
  });
  const remove = useMutation({
    mutationFn: (messageId: string) => {
      if (!token) throw new ApiError("Sign in as an admin to remove messages.", 401);
      return api.deleteChat(matchId, token, messageId);
    },
    onSuccess: (_result, messageId) => {
      removeMessage(messageId);
      void queryClient.invalidateQueries({ queryKey: ["chat", matchId] });
    },
    onError: (error) => setNotice(error instanceof Error ? error.message : "Could not remove message."),
  });

  const loadOlder = async () => {
    if (!olderCursor || loadingOlder) return;
    setLoadingOlder(true);
    try {
      const older = await queryClient.fetchQuery({
        queryKey: ["chat", matchId, "before", olderCursor],
        queryFn: () => api.chatHistory(matchId, olderCursor),
      });
      setMessages([[...older.messages].reverse(), ...useMatchStore.getState().chat].flat());
      setPagination({ matchId, cursor: older.nextCursor });
      setNotice("");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not load older messages.");
    } finally {
      setLoadingOlder(false);
    }
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!text.trim() || send.isPending) return;
    setNotice("");
    send.mutate();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      event.currentTarget.form?.requestSubmit();
    }
  };

  const sendError = send.error;
  const apiError = sendError instanceof ApiError ? sendError : null;
  const errorMessage = apiError
    ? apiError.status === 422
      ? "That message didn’t pass moderation. Edit it and try again."
      : apiError.status === 429
        ? `You’re sending messages too quickly.${apiError.retryAfter ? ` Try again in ${apiError.retryAfter}s.` : ""}`
        : apiError.status === 503
          ? "Chat moderation is unavailable right now. Your message was not sent."
          : apiError.status === 401
            ? "Sign in to send a message."
            : apiError.message
    : sendError?.message;

  return (
    <section className={`panel chat-panel ${compact ? "compact-panel" : "chat-full"}`}>
      <div className="panel-heading">
        <div><p className="eyebrow">THE FAN STAND</p><h2>Live chat</h2></div>
        <span className="chat-live-label"><i /> MATCH CHAT</span>
      </div>
      {!compact && olderCursor && (
        <button className="text-button load-older" disabled={loadingOlder} onClick={() => void loadOlder()} type="button">{loadingOlder ? "Loading…" : "Load older messages"}</button>
      )}
      <div
        aria-label="Match chat messages"
        aria-live="polite"
        className={`chat-messages ${compact ? "chat-preview" : ""}`}
        onScroll={(event) => {
          const node = event.currentTarget;
          nearBottom.current = node.scrollHeight - node.scrollTop - node.clientHeight < 72;
          if (nearBottom.current) setNewMessages(0);
        }}
        ref={scrollRef}
        role="log"
      >
        {history.isPending ? (
          <div className="chat-placeholder"><LoaderCircle className="spin" size={16} /> Connecting to the fan stand…</div>
        ) : history.isError && visibleMessages.length === 0 ? (
          <p className="chat-placeholder">Chat history is unavailable. Try again shortly.</p>
        ) : visibleMessages.length === 0 ? (
          <div className="chat-empty"><span className="empty-ball">✦</span><strong>The stand is quiet.</strong><span>Be the first to join the conversation.</span></div>
        ) : (
          visibleMessages.slice(compact ? -3 : 0).map((message) => (
            <article className={`chat-message ${message.userId === user?.id ? "own-message" : ""}`} key={message.id ?? message._id ?? `${message.userId}-${message.createdAt}`}>
              <span className="avatar chat-avatar">{initials(message.userName || "Fan")}</span>
              <div className="chat-message-content">
                <div className="chat-message-meta"><strong>{message.userName}</strong><time dateTime={message.createdAt}>{new Date(message.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</time></div>
                <p>{message.text}</p>
              </div>
              {user?.role === "admin" && (message.id || message._id) && (
                <button aria-label={`Delete message from ${message.userName}`} className="chat-delete-button" disabled={remove.isPending} onClick={() => remove.mutate(message.id ?? message._id!)} type="button">
                  <Trash2 aria-hidden="true" size={14} />
                </button>
              )}
            </article>
          ))
        )}
      </div>
      {newMessages > 0 && !compact && (
        <button className="new-messages-button" onClick={() => { if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight; }} type="button">
          <ArrowDown size={14} /> {newMessages} new message{newMessages === 1 ? "" : "s"}
        </button>
      )}
      {notice && <p className="chat-error" role="alert">{notice}</p>}
      {errorMessage && (
        <div className="chat-error" role="alert">
          <span>{errorMessage}</span>
          {apiError?.status === 401 && <Link href={`/login?next=${encodeURIComponent(`/match/${matchId}/chat`)}`}>Sign in</Link>}
        </div>
      )}
      {compact ? (
        <Link className="text-link chat-open-link" href={`/match/${matchId}/chat`}>Open chat <ArrowDown aria-hidden="true" size={14} /></Link>
      ) : user ? (
        <form className="chat-composer" method="post" onSubmit={submit}>
          <label className="sr-only" htmlFor="chat-text">Write a match chat message</label>
          <textarea
            id="chat-text"
            maxLength={280}
            onChange={(event) => { setText(event.target.value); send.reset(); }}
            onKeyDown={handleKeyDown}
            placeholder="Say something about the over…"
            rows={1}
            value={text}
          />
          <span aria-live="polite" className={`character-count ${text.length > 250 ? "near-limit" : ""}`}>{text.length}/280</span>
          <button aria-label="Send message" className="send-button" disabled={!text.trim() || send.isPending} type="submit">
            {send.isPending ? <LoaderCircle className="spin" size={17} /> : <Send aria-hidden="true" size={17} />}
          </button>
        </form>
      ) : (
        <div className="chat-signin">
          <LockKeyhole aria-hidden="true" size={15} />
          <span>Sign in to join the conversation.</span>
          <Link href={`/login?next=${encodeURIComponent(`/match/${matchId}/chat`)}`}>Sign in</Link>
        </div>
      )}
      {!compact && <p className="chat-guideline">Keep it cricket. Messages are moderated before they appear.</p>}
    </section>
  );
}
