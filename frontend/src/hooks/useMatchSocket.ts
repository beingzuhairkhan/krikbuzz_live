"use client";

import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ApiError, api, getWebSocketUrl } from "@/lib/api/client";
import { useMatchStore } from "@/stores/match.store";
import type {
  ChatMessage,
  Commentary,
  Delivery,
  LeaderboardEntry,
  MatchSnapshot,
} from "@/types/api";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function numberField(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function normalizeBallEvent(
  value: unknown,
  matchId: string,
  match: MatchSnapshot | null,
): Delivery | null {
  if (!isRecord(value) || value.type !== "ball" || value.matchId !== matchId) return null;
  if (!numberField(value.seq) || !isRecord(value.ball)) return null;
  const ball = value.ball;
  const extras = isRecord(ball.extras) ? ball.extras : null;
  if (
    !numberField(ball.over) ||
    !numberField(ball.ballInOver) ||
    !numberField(ball.runsOffBat) ||
    !numberField(ball.totalRuns) ||
    typeof ball.legal !== "boolean" ||
    typeof ball.batterId !== "string" ||
    typeof ball.bowlerId !== "string" ||
    !extras ||
    !numberField(extras.wide) ||
    !numberField(extras.noball) ||
    !numberField(extras.bye) ||
    !numberField(extras.legbye)
  ) {
    return null;
  }
  const wicket =
    isRecord(ball.wicket) &&
    typeof ball.wicket.playerOut === "string" &&
    typeof ball.wicket.kind === "string"
      ? { playerOut: ball.wicket.playerOut, kind: ball.wicket.kind }
      : null;
  return {
    matchId,
    seq: value.seq,
    cycle: numberField(value.cycle)
      ? value.cycle
      : numberField(ball.cycle)
        ? ball.cycle
        : match?.cycle ?? 1,
    innings: numberField(value.innings)
      ? value.innings
      : numberField(ball.innings)
        ? ball.innings
        : match?.innings ?? 1,
    over: ball.over,
    ballInOver: ball.ballInOver,
    batterId: ball.batterId,
    bowlerId: ball.bowlerId,
    runsOffBat: ball.runsOffBat,
    extras: {
      wide: extras.wide,
      noball: extras.noball,
      bye: extras.bye,
      legbye: extras.legbye,
    },
    totalRuns: ball.totalRuns,
    legal: ball.legal,
    wicket,
    scoreAfterDelivery: isRecord(value.score) ? value.score : null,
    ...(numberField(value.commitTs) ? { commitTs: value.commitTs } : {}),
  };
}

function normalizeCommentary(value: Record<string, unknown>, matchId: string): Commentary | null {
  const payload = isRecord(value.payload) ? value.payload : value;
  if (
    value.matchId !== matchId ||
    !numberField(payload.seq) ||
    typeof payload.text !== "string"
  ) {
    return null;
  }
  return {
    matchId,
    seq: payload.seq,
    cycle: numberField(payload.cycle) ? payload.cycle : 1,
    text: payload.text,
    source: typeof payload.source === "string" ? payload.source : "fallback",
  };
}

function normalizeChat(value: Record<string, unknown>, matchId: string): ChatMessage | null {
  const payload = isRecord(value.payload) ? value.payload : value;
  if (
    value.matchId !== matchId ||
    typeof payload.text !== "string" ||
    typeof payload.userId !== "string" ||
    typeof payload.userName !== "string" ||
    typeof payload.createdAt !== "string"
  ) {
    return null;
  }
  return {
    id: typeof payload.id === "string" ? payload.id : undefined,
    _id: typeof payload._id === "string" ? payload._id : undefined,
    matchId,
    userId: payload.userId,
    userName: payload.userName,
    text: payload.text,
    createdAt: payload.createdAt,
  };
}

export function useMatchSocket(matchId: string): void {
  const queryClient = useQueryClient();

  useEffect(() => {
    let disposed = false;
    let socket: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let retryCount = 0;
    let recovery: Promise<void> | null = null;
    const state = useMatchStore.getState();
    state.reset(matchId);

    const refreshMatch = () => {
      void queryClient
        .fetchQuery({
          queryKey: ["match", matchId],
          queryFn: () => api.match(matchId),
          staleTime: 0,
        })
        .then((match) => {
          if (!disposed) useMatchStore.getState().setMatch(match);
        })
        .catch(() => {
          if (!disposed) useMatchStore.getState().setConnection("reconnecting");
        });
    };

    const recoverGap = () => {
      if (recovery || disposed) return;
      recovery = (async () => {
        state.setConnection("catching-up");
        try {
          const cursor = useMatchStore.getState().cursor;
          const history = await queryClient.fetchQuery({
            queryKey: ["balls", matchId, cursor],
            queryFn: () => api.balls(matchId, cursor),
            staleTime: 0,
          });
          for (const delivery of history) {
            useMatchStore.getState().receiveDelivery(delivery);
          }
          const latest = useMatchStore.getState();
          if (latest.buffered.size > 0) {
            socket?.close(1013, "sequence-gap");
          } else if (socket?.readyState === WebSocket.OPEN) {
            latest.setConnection("live");
          }
        } catch {
          useMatchStore.getState().setConnection("reconnecting");
          socket?.close(1013, "history-recovery-failed");
        } finally {
          recovery = null;
        }
      })();
    };

    const connect = (since: number) => {
      if (disposed) return;
      useMatchStore.getState().setConnection(retryCount ? "reconnecting" : "connecting");
      try {
        socket = new WebSocket(getWebSocketUrl(matchId, since));
      } catch {
        scheduleReconnect();
        return;
      }

      socket.addEventListener("open", () => {
        if (!disposed) useMatchStore.getState().setConnection("catching-up");
      });
      socket.addEventListener("message", (message) => {
        if (disposed) return;
        let event: unknown;
        try {
          event = JSON.parse(String(message.data)) as unknown;
        } catch {
          return;
        }
        if (!isRecord(event) || typeof event.type !== "string") return;
        if (event.type === "ready") {
          retryCount = 0;
          useMatchStore.getState().setConnection("live");
          return;
        }
        if (event.type === "ball") {
          const current = useMatchStore.getState();
          const ballEvent = normalizeBallEvent(event, matchId, current.match);
          if (!ballEvent) return;
          const result = current.receiveDelivery(ballEvent);
          if (result === "buffered" || result === "invalid") recoverGap();
          const score = isRecord(event.score) ? event.score : null;
          const ball = isRecord(event.ball) ? event.ball : null;
          if (
            (score && numberField(score.legalBalls) && score.legalBalls > 0 && score.legalBalls % 6 === 0) ||
            (ball && isRecord(ball.wicket))
          ) {
            refreshMatch();
          }
          return;
        }
        if (event.type === "commentary") {
          const item = normalizeCommentary(event, matchId);
          if (item) useMatchStore.getState().upsertCommentary(item);
          void queryClient.invalidateQueries({ queryKey: ["commentary", matchId] });
        } else if (event.type === "chat") {
          const item = normalizeChat(event, matchId);
          if (item) useMatchStore.getState().upsertChat(item);
          void queryClient.invalidateQueries({ queryKey: ["chat", matchId] });
        } else if (event.type === "chat_deleted") {
          const payload = isRecord(event.payload) ? event.payload : event;
          if (typeof payload.messageId === "string") useMatchStore.getState().removeChat(payload.messageId);
          void queryClient.invalidateQueries({ queryKey: ["chat", matchId] });
        } else if (event.type === "leaderboard") {
          const payload = isRecord(event.payload) ? event.payload : event;
          if (Array.isArray(payload.entries)) {
            useMatchStore.getState().setLeaderboard(payload.entries as LeaderboardEntry[]);
          }
          void queryClient.invalidateQueries({ queryKey: ["leaderboard", matchId] });
        } else if (event.type === "innings_summary") {
          void queryClient.invalidateQueries({ queryKey: ["innings-summary", matchId] });
        } else if (event.type === "match_cycle") {
          refreshMatch();
        }
      });
      socket.addEventListener("close", (event) => {
        if (disposed) return;
        if (event.code === 1008) {
          useMatchStore.getState().setConnection("offline");
          return;
        }
        scheduleReconnect();
      });
      socket.addEventListener("error", () => {
        if (!disposed) useMatchStore.getState().setConnection("reconnecting");
      });
    };

    function scheduleReconnect() {
      if (disposed || reconnectTimer) return;
      retryCount += 1;
      useMatchStore.getState().setConnection("reconnecting");
      const base = Math.min(30_000, 500 * 2 ** Math.min(retryCount - 1, 6));
      const delay = Math.round(base * (0.8 + Math.random() * 0.4));
      reconnectTimer = setTimeout(() => {
        reconnectTimer = null;
        connect(useMatchStore.getState().cursor);
      }, delay);
    }

    useMatchStore.getState().setConnection("catching-up");
    void Promise.all([
      queryClient.fetchQuery({
        queryKey: ["match", matchId],
        queryFn: () => api.match(matchId),
        staleTime: 0,
      }),
      queryClient.fetchQuery({
        queryKey: ["balls", matchId, 0],
        queryFn: () => api.balls(matchId, 0),
        staleTime: 0,
      }),
    ])
      .then(([match, deliveries]) => {
        if (disposed) return;
        const current = useMatchStore.getState();
        current.setLoadError(null);
        current.setMatch(match);
        current.seedDeliveries(deliveries);
        connect(useMatchStore.getState().cursor);
      })
      .catch((error: unknown) => {
        if (disposed) return;
        const loadError =
          error instanceof ApiError
            ? { status: error.status, message: error.message }
            : {
                status: 0,
                message:
                  error instanceof Error ? error.message : "Unable to load this match.",
              };
        const current = useMatchStore.getState();
        current.setLoadError(loadError);
        current.setConnection("offline");
      });

    return () => {
      disposed = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      socket?.close(1000, "match-view-unmounted");
    };
  }, [matchId, queryClient]);
}
