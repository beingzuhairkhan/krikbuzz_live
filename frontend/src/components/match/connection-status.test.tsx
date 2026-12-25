import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ConnectionStatusBadge } from "@/components/match/connection-status";

describe("connection status badge", () => {
  it("announces the live connection state accessibly", () => {
    render(<ConnectionStatusBadge status="live" />);
    expect(screen.getByText("Live")).toBeInTheDocument();
    expect(screen.getByText("Live").closest("[aria-live='polite']")).toBeInTheDocument();
  });

  it("distinguishes reconnecting from live", () => {
    render(<ConnectionStatusBadge status="reconnecting" />);
    expect(screen.getByText("Reconnecting")).toBeInTheDocument();
  });
});
