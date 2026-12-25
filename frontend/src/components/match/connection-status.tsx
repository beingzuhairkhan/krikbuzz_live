import { Wifi, WifiOff } from "lucide-react";
import type { ConnectionStatus } from "@/types/api";

const labels: Record<ConnectionStatus, string> = {
  connecting: "Connecting",
  "catching-up": "Catching up",
  live: "Live",
  reconnecting: "Reconnecting",
  offline: "Offline",
};

export function ConnectionStatusBadge({ status }: { status: ConnectionStatus }) {
  const isLive = status === "live";
  const Icon = status === "offline" ? WifiOff : Wifi;
  return (
    <span aria-live="polite" className={`connection-badge ${isLive ? "is-live" : ""} ${status}`}>
      <Icon aria-hidden="true" size={13} />
      <span>{labels[status]}</span>
      {isLive && <span aria-hidden="true" className="status-pulse" />}
    </span>
  );
}
