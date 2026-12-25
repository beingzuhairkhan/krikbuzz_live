import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MatchShell } from "@/components/match/match-shell";
import { api } from "@/lib/api/client";

const matchLoadError = vi.hoisted(() => ({
  current: null as { status: number; message: string } | null,
}));
const matchConnection = vi.hoisted(() => ({
  matchId: "missing",
  status: "offline" as "offline" | "connecting",
}));

vi.mock("@/hooks/useMatchSocket", () => ({ useMatchSocket: vi.fn() }));
vi.mock("next/navigation", () => ({ usePathname: () => "/match/missing" }));
vi.mock("next/link", () => ({
  default: ({ children, href, ...props }: React.AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) => (
    <a href={href} {...props}>{children}</a>
  ),
}));
vi.mock("@/stores/match.store", () => ({
  useMatchStore: (
    selector: (state: {
      match: null;
      matchId: string;
      connection: "offline" | "connecting";
      loadError: typeof matchLoadError.current;
      setLoadError: (error: typeof matchLoadError.current) => void;
    }) => unknown,
  ) =>
    selector({
      match: null,
      matchId: matchConnection.matchId,
      connection: matchConnection.status,
      loadError: matchLoadError.current,
      setLoadError: (error) => {
        matchLoadError.current = error;
      },
    }),
}));

afterEach(() => {
  matchLoadError.current = null;
  matchConnection.status = "offline";
  cleanup();
  vi.restoreAllMocks();
});

describe("MatchShell", () => {
  it("stops showing the loading shell when the match connection is offline", async () => {
    matchLoadError.current = { status: 0, message: "Match service offline" };
    vi.spyOn(api, "match").mockReturnValue(new Promise(() => {}));
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    render(
      <QueryClientProvider client={queryClient}>
        <MatchShell matchId="missing"><div>Match content</div></MatchShell>
      </QueryClientProvider>,
    );

    expect(await screen.findByText("Match unavailable")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Return home" })).toHaveAttribute("href", "/");
    expect(screen.queryByLabelText("Loading live match")).not.toBeInTheDocument();
    queryClient.clear();
  });

  it("identifies a 404 as a missing match", async () => {
    matchConnection.status = "connecting";
    vi.spyOn(api, "match").mockRejectedValue(
      Object.assign(new Error("Match not found"), { status: 404 }),
    );
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    render(
      <QueryClientProvider client={queryClient}>
        <MatchShell matchId="missing"><div>Match content</div></MatchShell>
      </QueryClientProvider>,
    );

    expect(await screen.findByRole("alert")).toHaveTextContent("Match not found");
    expect(screen.getByRole("link", { name: "Return home" })).toHaveAttribute("href", "/");
    queryClient.clear();
  });
});
