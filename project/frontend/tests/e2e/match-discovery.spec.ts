import { expect, test } from "@playwright/test";

const match = {
  publicId: "demo",
  teamA: { name: "Coastal Chargers", short: "CCH" },
  teamB: { name: "Highland Hawks", short: "HHK" },
  status: "live",
  cycle: 1,
  innings: 1,
  over: 1,
  runs: 10,
  wickets: 0,
  legalBalls: 2,
  overs: 0.2,
  extras: { wide: 0, noball: 0, bye: 0, legbye: 0 },
  runRate: 30,
  currentBatters: { striker: "a1", nonStriker: "a2" },
  currentBowler: "b1",
  lastSeq: 2,
};

const deliveries = [
  {
    matchId: "demo", seq: 1, cycle: 1, innings: 1, over: 1, ballInOver: 1,
    batterId: "a1", bowlerId: "b1", runsOffBat: 4,
    extras: { wide: 0, noball: 0, bye: 0, legbye: 0 },
    totalRuns: 4, legal: true, wicket: null,
    scoreAfterDelivery: { runs: 4, wickets: 0, legalBalls: 1 },
  },
  {
    matchId: "demo", seq: 2, cycle: 1, innings: 1, over: 1, ballInOver: 2,
    batterId: "a1", bowlerId: "b1", runsOffBat: 6,
    extras: { wide: 0, noball: 0, bye: 0, legbye: 0 },
    totalRuns: 6, legal: true, wicket: null,
    scoreAfterDelivery: { runs: 10, wickets: 0, legalBalls: 2 },
  },
];

test("shows backend match data on discovery", async ({ page }) => {
  await page.route("http://localhost:3000/api/matches", (route) =>
    route.fulfill({ json: [match] }),
  );
  await page.route("http://localhost:3000/api/matches/demo", (route) =>
    route.fulfill({ json: match }),
  );
  await page.route("**/api/matches/demo/balls?since=0", (route) =>
    route.fulfill({ json: { balls: deliveries } }),
  );

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  const scoreboard = page.getByRole("region", { name: "Live scoreboard" });
  await expect(scoreboard).toBeVisible();
  await expect(scoreboard.locator(".score-value")).toContainText("10/0");
  await expect(scoreboard.getByText("0.2")).toBeVisible();
  await expect(page.getByText(/last six/i)).toBeVisible();
});

test("opens a direct match route", async ({ page }) => {
  await page.route("http://localhost:3000/api/matches/demo", (route) =>
    route.fulfill({ json: match }),
  );
  await page.route("**/api/matches/demo/balls?since=0", (route) =>
    route.fulfill({ json: { balls: deliveries } }),
  );
  await page.goto("/match/demo", { waitUntil: "domcontentloaded" });
  await expect(page).toHaveURL(/\/match\/demo$/);
  await expect(page.getByRole("navigation", { name: "Match sections" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Live scoreboard" })).toBeVisible();
});

test("shows an honest empty state when the API returns no fixtures", async ({ page }) => {
  await page.route("http://localhost:3000/api/matches", (route) =>
    route.fulfill({ json: [] }),
  );
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/matches");
  await expect(page.getByText("No matches available yet")).toBeVisible();
});
