"use client";

import { useQuery } from "@tanstack/react-query";
import { ChevronDown, Filter, History, Radio } from "lucide-react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { api } from "@/lib/api/client";
import { deliveryDescription, deliveryLabel, overRuns } from "@/lib/cricket";
import { useMatchStore } from "@/stores/match.store";
import type { Delivery } from "@/types/api";

type FilterMode = "all" | "boundaries" | "wickets";

function isBoundary(delivery: Delivery): boolean {
  return delivery.runsOffBat === 4 || delivery.runsOffBat === 6;
}

function groupDeliveries(deliveries: Delivery[]) {
  const groups = new Map<string, Delivery[]>();
  for (const delivery of deliveries) {
    const key = `${delivery.cycle}:${delivery.innings}:${delivery.over}`;
    const group = groups.get(key) ?? [];
    group.push(delivery);
    groups.set(key, group);
  }
  return [...groups.entries()].map(([key, balls]) => ({ key, balls }));
}

export function CommentaryTimeline({ matchId }: { matchId: string }) {
  const allDeliveries = useMatchStore((state) => state.deliveries);
  const commentary = useMatchStore((state) => state.commentary);
  const setCommentary = useMatchStore((state) => state.setCommentary);
  const [filter, setFilter] = useState<FilterMode>("all");
  const [visibleCount, setVisibleCount] = useState(60);
  const [newCount, setNewCount] = useState(0);
  const scrollRef = useRef<HTMLDivElement>(null);
  const priorCount = useRef(allDeliveries.length);
  const history = useQuery({
    queryKey: ["commentary", matchId],
    queryFn: () => api.commentary(matchId),
  });

  useEffect(() => {
    if (history.data) setCommentary(history.data);
  }, [history.data, setCommentary]);

  useLayoutEffect(() => {
    const node = scrollRef.current;
    const added = allDeliveries.length - priorCount.current;
    if (node && added > 0) {
      if (node.scrollTop < 50) {
        node.scrollTop = 0;
        setNewCount(0);
      } else {
        setNewCount((count) => count + added);
      }
    }
    priorCount.current = allDeliveries.length;
  }, [allDeliveries.length]);

  const commentaryBySeq = useMemo(
    () => new Map(commentary.map((item) => [`${item.matchId}:${item.seq}`, item])),
    [commentary],
  );
  const filtered = useMemo(() => {
    const ordered = [...allDeliveries].reverse();
    if (filter === "boundaries") return ordered.filter(isBoundary);
    if (filter === "wickets") return ordered.filter((delivery) => Boolean(delivery.wicket));
    return ordered;
  }, [allDeliveries, filter]);
  const visible = filtered.slice(0, visibleCount);
  const allGroups = new Map(groupDeliveries(allDeliveries).map((group) => [group.key, group.balls]));
  const groups = groupDeliveries(visible).map((group) => ({
    ...group,
    summaryBalls: allGroups.get(group.key) ?? group.balls,
  }));

  return (
    <section className="panel commentary-panel">
      <div className="panel-heading commentary-heading">
        <div><p className="eyebrow">BALL BY BALL</p><h2>Commentary</h2></div>
        <div className="timeline-tools">
          <span className="delivery-count">{allDeliveries.length} deliveries</span>
          <span className="panel-icon"><History aria-hidden="true" size={17} /></span>
        </div>
      </div>
      <div aria-label="Filter commentary" className="filter-tabs" role="group">
        {([
          ["all", "All"],
          ["boundaries", "Boundaries"],
          ["wickets", "Wickets"],
        ] as const).map(([key, label]) => (
          <button
            aria-pressed={filter === key}
            className={`filter-tab ${filter === key ? "active" : ""}`}
            key={key}
            onClick={() => setFilter(key)}
            type="button"
          >
            {key === "all" && <Filter aria-hidden="true" size={12} />}{label}
          </button>
        ))}
        {history.isFetching && <span aria-label="Refreshing commentary" className="refresh-indicator"><Radio size={12} /> Updating</span>}
      </div>

      <div
        aria-label="Delivery commentary timeline"
        className="timeline-scroll"
        onScroll={(event) => {
          if (event.currentTarget.scrollTop < 50) setNewCount(0);
        }}
        ref={scrollRef}
      >
        {allDeliveries.length === 0 ? (
          history.isError ? (
            <p className="empty-inline">Commentary is unavailable until the match service reconnects.</p>
          ) : (
            <div className="empty-timeline"><span className="empty-ball">✦</span><strong>Waiting for the first ball</strong><span>Delivery facts will appear here as the match progresses.</span></div>
          )
        ) : filtered.length === 0 ? (
          <div className="empty-timeline"><strong>No {filter} in this history</strong><span>Try another commentary filter.</span></div>
        ) : (
          groups.map((group, groupIndex) => {
            const first = group.balls[0];
            const wickets = group.summaryBalls.filter((ball) => ball.wicket).length;
            return (
              <details className="over-group" key={group.key} open={groupIndex === 0}>
                <summary className="over-summary">
                  <span className="over-title">OVER {first.over}<small>INN {first.innings} · CYCLE {first.cycle}</small></span>
                  <span className="over-result">{overRuns(group.summaryBalls)} runs{wickets > 0 ? ` · ${wickets} W` : ""}</span>
                  <ChevronDown aria-hidden="true" className="over-chevron" size={15} />
                </summary>
                <ol className="delivery-list">
                  {group.balls.map((delivery) => {
                    const line = commentaryBySeq.get(`${matchId}:${delivery.seq}`);
                    return (
                      <li className="delivery-row" key={`${delivery.matchId}-${delivery.seq}`}>
                        <span className="delivery-position tabular">{delivery.over}.{delivery.ballInOver}</span>
                        <span className={`delivery-result ${delivery.wicket ? "wicket" : deliveryLabel(delivery) === "4" ? "four" : deliveryLabel(delivery) === "6" ? "six" : delivery.extras.wide || delivery.extras.noball ? "extra" : ""}`}>{deliveryLabel(delivery)}</span>
                        <div className="delivery-copy">
                          <p>{line?.text ?? deliveryDescription(delivery)}</p>
                          <small>{line?.source === "ai" ? "AI commentary" : "Verified delivery facts"} · seq {delivery.seq}</small>
                        </div>
                        <span className="delivery-total tabular">+{delivery.totalRuns}</span>
                      </li>
                    );
                  })}
                </ol>
              </details>
            );
          })
        )}
      </div>

      {newCount > 0 && (
        <button className="new-deliveries-button" onClick={() => { if (scrollRef.current) scrollRef.current.scrollTo({ top: 0, behavior: "smooth" }); setNewCount(0); }} type="button">
          <Radio aria-hidden="true" size={13} /> {newCount} new {newCount === 1 ? "delivery" : "deliveries"}
        </button>
      )}
      {visibleCount < filtered.length && (
        <button className="load-history-button" onClick={() => setVisibleCount((count) => count + 60)} type="button">
          <History aria-hidden="true" size={14} /> Load older deliveries
        </button>
      )}
      {history.isError && allDeliveries.length > 0 && <p className="muted-copy timeline-note">Using stored deliveries. AI commentary may arrive when the service is available.</p>}
    </section>
  );
}
