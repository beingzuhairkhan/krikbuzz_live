import { initials } from "@/lib/cricket";
import type { Team } from "@/types/api";

export function TeamBadge({ team, tone = "lime" }: { team: Team; tone?: "lime" | "cyan" }) {
  return (
    <span aria-label={team.name} className={`team-badge ${tone}`}>
      {team.short?.slice(0, 3) || initials(team.name)}
    </span>
  );
}
