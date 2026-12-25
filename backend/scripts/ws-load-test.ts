/**
 * WebSocket load test for Krikbuzz Live.
 *
 * Usage:
 *   npx ts-node scripts/ws-load-test.ts --url ws://localhost:3000/ws --matchId demo --clients 50 --duration 30
 *
 * Clock assumption: live latency is measured from `commitTs` after the ready
 * frame, excluding historical replay. Client and server must be on the same
 * host or NTP-synchronized; otherwise treat absolute latencies as indicative.
 *
 * Fails (exit 1) on sequence gaps, ordering violations, duplicates, or p95
 * latency above 1000 ms.
 */
import WebSocket from 'ws';

interface Options {
  url: string;
  matchId: string;
  clients: number;
  duration: number;
  reconnectEvery?: number;
  maxP95: number;
}

function parseArgs(): Options {
  const args = process.argv.slice(2);
  const get = (k: string): string | undefined => {
    const i = args.indexOf(`--${k}`);
    return i >= 0 ? args[i + 1] : undefined;
  };
  const options = {
    url: get('url') ?? 'ws://localhost:3000/ws',
    matchId: get('matchId') ?? 'demo',
    clients: parseInt(get('clients') ?? '50', 10),
    duration: parseInt(get('duration') ?? '30', 10),
    reconnectEvery: get('reconnectEvery') ? parseInt(get('reconnectEvery') as string, 10) : undefined,
    maxP95: parseInt(get('maxP95') ?? '1000', 10),
  };
  if (
    !Number.isInteger(options.clients) ||
    options.clients < 1 ||
    !Number.isInteger(options.duration) ||
    options.duration < 1 ||
    !Number.isInteger(options.maxP95) ||
    options.maxP95 < 1
  ) {
    throw new Error('clients, duration, and maxP95 must be positive integers');
  }
  if (
    options.reconnectEvery !== undefined &&
    (!Number.isInteger(options.reconnectEvery) || options.reconnectEvery < 1)
  ) {
    throw new Error('reconnectEvery must be a positive integer');
  }
  return options;
}

interface ClientStats {
  received: number[];
  seen: Set<number>;
  latencies: number[];
  lastSeq: number;
  outOfOrder: number;
  duplicates: number;
  sequenceGaps: number;
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length));
  return sorted[idx];
}

async function run(): Promise<void> {
  const opts = parseArgs();
  const stats: (ClientStats | undefined)[] = [];
  const sockets: WebSocket[] = [];
  let reconnected = 0;

  const makeClient = (
    idx: number,
    since: number,
    isReconnect = false,
  ): WebSocket => {
    const ws = new WebSocket(`${opts.url}?matchId=${opts.matchId}&since=${since}`);
    let live = false;
    const stat = stats[idx] ?? {
      received: [],
      seen: new Set<number>(),
      latencies: [],
      lastSeq: since,
      outOfOrder: 0,
      duplicates: 0,
      sequenceGaps: 0,
    };
    stats[idx] = stat;
    ws.on('open', () => {
      if (isReconnect) reconnected += 1;
    });
    ws.on('message', (raw: Buffer) => {
      try {
        const msg = JSON.parse(raw.toString('utf8')) as {
          type: string;
          seq?: number;
          commitTs?: number;
        };
        if (msg.type === 'ready') {
          live = true;
          return;
        }
        if (msg.type !== 'ball' || typeof msg.seq !== 'number') return;
        if (stat.seen.has(msg.seq)) {
          stat.duplicates += 1;
        } else {
          stat.seen.add(msg.seq);
          if (msg.seq < stat.lastSeq) stat.outOfOrder += 1;
          if (msg.seq > stat.lastSeq + 1) {
            stat.sequenceGaps += msg.seq - stat.lastSeq - 1;
          }
          stat.lastSeq = Math.max(stat.lastSeq, msg.seq);
        }
        stat.received.push(msg.seq);
        if (live && msg.commitTs) stat.latencies.push(Date.now() - msg.commitTs);
      } catch {
        // Ignore malformed frames.
      }
    });
    sockets[idx] = ws;
    return ws;
  };

  await Promise.all(
    Array.from({ length: opts.clients }, (_, i) =>
      new Promise<WebSocket>((resolve, reject) => {
        const ws = makeClient(i, 0);
        ws.on('open', () => resolve(ws));
        ws.on('error', reject);
      }),
    ),
  );
  // eslint-disable-next-line no-console
  console.log(`Connected ${opts.clients} clients to ${opts.url}`);

  const reconnectTimer = opts.reconnectEvery
    ? setInterval(() => {
        const idx = Math.floor(Math.random() * opts.clients);
        const old = sockets[idx];
      const clientStats = stats[idx];
      if (
        old &&
        clientStats &&
        old.readyState === WebSocket.OPEN
      ) {
        const lastSeq = clientStats.lastSeq;
          old.close();
          makeClient(idx, lastSeq, true);
        }
      }, opts.reconnectEvery * 1000)
    : null;

  await new Promise((r) => setTimeout(r, opts.duration * 1000));
  if (reconnectTimer) clearInterval(reconnectTimer);
  for (const ws of sockets) ws.close();
  await new Promise((r) => setTimeout(r, 500));

  // Aggregate.
  const clientStats = stats.filter((s): s is ClientStats => s !== undefined);
  const allSeqs = clientStats.flatMap((s) => s.received);
  const unique = new Set(allSeqs);
  const sortedUnique = [...unique].sort((a, b) => a - b);
  let missingSeq = 0;
  let expectedSeq = 1;
  for (const seq of sortedUnique) {
    if (seq > expectedSeq) missingSeq += seq - expectedSeq;
    expectedSeq = Math.max(expectedSeq, seq + 1);
  }
  const allLatencies = clientStats.flatMap((s) => s.latencies).sort((a, b) => a - b);
  const totalOutOfOrder = clientStats.reduce((s, c) => s + c.outOfOrder, 0);
  const totalDuplicates = clientStats.reduce((s, c) => s + c.duplicates, 0);
  const clientSequenceGaps = clientStats.reduce(
    (sum, client) => sum + client.sequenceGaps,
    0,
  );

  const report = {
    connectedClients: opts.clients,
    ballsPerClient: clientStats.map((s) => s.received.length),
    receivedBallEvents: allSeqs.length,
    uniqueBallsDelivered: sortedUnique.length,
    missingSeq,
    clientSequenceGaps,
    duplicateSeq: totalDuplicates,
    outOfOrder: totalOutOfOrder,
    reconnections: reconnected,
    latencyP50: percentile(allLatencies, 50),
    latencyP95: percentile(allLatencies, 95),
    latencyP99: percentile(allLatencies, 99),
    latencyMax: allLatencies.length > 0 ? allLatencies[allLatencies.length - 1] : 0,
  };

  // eslint-disable-next-line no-console
  console.log(JSON.stringify(report, null, 2));

  const failed =
    sortedUnique.length === 0 ||
    missingSeq > 0 ||
    clientSequenceGaps > 0 ||
    totalOutOfOrder > 0 ||
    totalDuplicates > 0 ||
    report.latencyP95 > opts.maxP95;
  if (failed) {
    // eslint-disable-next-line no-console
    console.error('LOAD TEST FAILED: gaps, ordering violations, duplicates, or latency above threshold');
    process.exit(1);
  }
  // eslint-disable-next-line no-console
  console.log('LOAD TEST PASSED');
  process.exit(0);
}

void run();
