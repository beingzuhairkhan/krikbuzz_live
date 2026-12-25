"use client";

import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { Delivery } from "@/types/api";

function chartValue(delivery: Delivery, fallback: number): number {
  const runs = delivery.scoreAfterDelivery?.runs;
  return typeof runs === "number" ? runs : fallback;
}

export default function RunsChart({ deliveries }: { deliveries: Delivery[] }) {
  const data = deliveries.reduce<{ ball: string; runs: number; sequence: number }[]>(
    (points, delivery) => {
      const priorRuns = points.at(-1)?.runs ?? 0;
      const fallback = priorRuns + delivery.totalRuns;
      points.push({
        ball: `${delivery.over}.${delivery.ballInOver}`,
        runs: chartValue(delivery, fallback),
        sequence: delivery.seq,
      });
      return points;
    },
    [],
  );

  if (data.length === 0) {
    return <div className="chart-empty">Run progression will appear after the first delivery.</div>;
  }

  return (
    <div aria-label="Run progression by delivery" className="runs-chart" role="img">
      <ResponsiveContainer height="100%" width="100%">
        <LineChart data={data} margin={{ top: 10, right: 12, bottom: 4, left: -18 }}>
          <CartesianGrid stroke="var(--chart-grid)" strokeDasharray="3 5" vertical={false} />
          <XAxis axisLine={false} dataKey="ball" tick={{ fill: "var(--chart-text)", fontSize: 10 }} tickLine={false} />
          <YAxis axisLine={false} tick={{ fill: "var(--chart-text)", fontSize: 10 }} tickLine={false} />
          <Tooltip
            contentStyle={{ background: "var(--chart-surface)", border: "1px solid var(--chart-border)", borderRadius: 10, color: "var(--ink)" }}
            formatter={(value) => [`${value} runs`, "Score"]}
            labelFormatter={(label) => `Over.ball ${label}`}
          />
          <Line activeDot={{ r: 4, fill: "var(--chart-series)", stroke: "var(--chart-surface)", strokeWidth: 2 }} dataKey="runs" dot={false} stroke="var(--chart-series)" strokeWidth={2.5} type="monotone" />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
