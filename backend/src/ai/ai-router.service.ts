import { ConfigService } from "@nestjs/config";
import { Injectable, Logger, OnModuleDestroy } from "@nestjs/common";
import {
  AiCompletionRequest,
  AiCompletionResult,
} from "./providers/provider.interface";
import { GroqProvider } from "./providers/groq.provider";
import { GeminiProvider } from "./providers/gemini.provider";
import {
  aiLatency,
  aiFallbackTotal,
  aiProviderErrors,
} from "../observability/metrics";
import { unavailable } from "../common/errors/api.errors";

export class AiRouterFailureError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AiRouterFailureError";
  }
}

interface CircuitState {
  failures: number;
  openUntil: number;
}

@Injectable()
export class AiRouterService implements OnModuleDestroy {
  private readonly logger = new Logger(AiRouterService.name);
  private readonly circuits = new Map<string, CircuitState>();
  private inFlight = 0;
  private readonly queue: (() => void)[] = [];
  private readonly maxConcurrency: number;
  private readonly requestTimeout: number;
  private readonly totalDeadline: number;
  private readonly maxRetries: number;

  constructor(
    private readonly groq: GroqProvider,
    private readonly gemini: GeminiProvider,
    private readonly config: ConfigService,
  ) {
    this.maxConcurrency = this.config.get<number>("AI_CONCURRENCY") as number;
    this.requestTimeout = this.config.get<number>("AI_TIMEOUT_MS") as number;
    this.totalDeadline = this.config.get<number>(
      "AI_TOTAL_DEADLINE_MS",
    ) as number;
    this.maxRetries = this.config.get<number>("AI_MAX_RETRIES") as number;
  }

  onModuleDestroy(): void {
    this.queue.length = 0;
  }

  private circuitOpen(name: string): boolean {
    const st = this.circuits.get(name);
    return Boolean(st && st.openUntil > Date.now());
  }

  private recordFailure(name: string): void {
    const st = this.circuits.get(name) ?? { failures: 0, openUntil: 0 };
    st.failures += 1;
    if (st.failures >= 3) {
      st.openUntil = Date.now() + 30_000;
      st.failures = 0;
      this.logger.warn(`AI circuit opened for ${name}`);
    }
    this.circuits.set(name, st);
  }

  private recordSuccess(name: string): void {
    this.circuits.set(name, { failures: 0, openUntil: 0 });
  }

  private async acquireSlot(): Promise<() => void> {
    if (this.inFlight < this.maxConcurrency) {
      this.inFlight += 1;
      return () => {
        this.inFlight -= 1;
      };
    }
    await new Promise<void>((resolve) => this.queue.push(resolve));
    this.inFlight += 1;
    return () => {
      this.inFlight -= 1;
      const next = this.queue.shift();
      if (next) next();
    };
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((r) => setTimeout(r, ms));
  }

  /** Runs a completion across providers with bounded retries, backoff, deadline. */
  async complete(
    req: Omit<AiCompletionRequest, "timeoutMs"> & {
      validate?: (text: string) => boolean;
    },
  ): Promise<AiCompletionResult> {
    const release = await this.acquireSlot();
    try {
      const deadline = Date.now() + this.totalDeadline;
      const { validate, ...completion } = req;
      const providers = [this.groq, this.gemini].filter((p) =>
        p.isConfigured(),
      );
      if (providers.length === 0) {
        throw unavailable("No AI providers configured");
      }
      for (
        let providerIndex = 0;
        providerIndex < providers.length;
        providerIndex += 1
      ) {
        const provider = providers[providerIndex];
        const fallbackTarget = providers[providerIndex + 1]?.name ?? "fallback";
        if (this.circuitOpen(provider.name)) {
          aiFallbackTotal.inc({ from: provider.name, to: fallbackTarget });
          continue;
        }
        let attempt = 0;
        while (attempt <= this.maxRetries) {
          const remaining = deadline - Date.now();
          if (remaining <= 200) break;
          const startedAt = Date.now();
          try {
            const result = await provider.complete({
              ...completion,
              timeoutMs: Math.min(this.requestTimeout, remaining),
            });
            if (validate && !validate(result.text)) {
              throw new Error(
                `${provider.name} returned invalid structured output`,
              );
            }
            this.recordSuccess(provider.name);
            aiLatency.observe(
              { provider: provider.name },
              (Date.now() - startedAt) / 1000,
            );
            return result;
          } catch (err) {
            aiLatency.observe(
              { provider: provider.name },
              (Date.now() - startedAt) / 1000,
            );
            attempt += 1;
            const status = (err as { status?: number }).status;
            const reason = (err as { reason?: string }).reason;
            const code = status
              ? `${status}${reason ? `_${reason}` : ""}`
              : (err as Error)?.name === "AbortError"
                ? "timeout"
                : err instanceof Error &&
                    err.message.includes("invalid structured output")
                  ? "invalid_response"
                  : "network";
            aiProviderErrors.inc({ provider: provider.name, code });
            this.logger.warn(
              `AI provider failed: provider=${provider.name} code=${code}`,
            );
            const isPermanent = status === 401 || status === 403;
            this.recordFailure(provider.name);
            const retryAfter = (err as { retryAfter?: number }).retryAfter;
            if (
              status === 429 &&
              attempt === 1 &&
              retryAfter !== undefined &&
              retryAfter > 0 &&
              retryAfter <= 1 &&
              deadline - Date.now() > retryAfter * 1000 + 200
            ) {
              await this.sleep(retryAfter * 1000);
              continue;
            }
            if (isPermanent || status === 429 || (status && status < 500))
              break; // provider/model errors are not helped by a retry
            if (attempt > this.maxRetries) break;
            const backoff = Math.min(
              retryAfter
                ? retryAfter * 1000
                : 250 * 2 ** attempt + Math.random() * 250,
              Math.max(200, deadline - Date.now()),
            );
            await this.sleep(backoff);
          }
        }
        aiFallbackTotal.inc({ from: provider.name, to: fallbackTarget });
      }
      throw unavailable("AI providers unavailable");
    } finally {
      release();
    }
  }
}
