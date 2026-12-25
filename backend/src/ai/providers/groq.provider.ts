import { Injectable, Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import {
  AiProvider,
  AiCompletionRequest,
  AiCompletionResult,
} from "./provider.interface";
import { aiProviderErrors } from "../../observability/metrics";

const GROQ_URL = "https://api.groq.com/openai/v1/chat/completions";

@Injectable()
export class GroqProvider implements AiProvider {
  readonly name = "groq" as const;
  private readonly logger = new Logger(GroqProvider.name);

  constructor(private readonly config: ConfigService) {}

  isConfigured(): boolean {
    return Boolean(
      this.config.get<string>("GROQ_API_KEY") || process.env.GROQ_API_KEY,
    );
  }

  async complete(req: AiCompletionRequest): Promise<AiCompletionResult> {
    const apiKey =
      this.config.get<string>("GROQ_API_KEY") || process.env.GROQ_API_KEY || "";
    const model =
      this.config.get<string>("GROQ_MODEL") ||
      process.env.GROQ_MODEL ||
      "llama-3.1-8b-instant";
    const models = [...new Set([
      model,
      "llama-3.1-8b-instant",
      "openai/gpt-oss-20b",
    ])];
    let lastError: unknown;
    for (const candidate of models) {
      try {
        return await this.completeWithModel(req, apiKey, candidate);
      } catch (error) {
        lastError = error;
        const status = (error as { status?: number }).status;
        const code = status
          ? `${status}${(error as { reason?: string }).reason ? `_${(error as { reason?: string }).reason}` : ""}`
          : (error as Error)?.name === "AbortError"
            ? "timeout"
            : "network";
        aiProviderErrors.inc({ provider: this.name, code });
        // Model rotation helps with invalid/retired IDs; it cannot clear an
        // account quota or credential failure, so do not spend another call.
        if (status && status !== 400 && status !== 404) throw error;
        if (candidate === models[models.length - 1]) throw error;
        this.logger.warn(`Groq model failed; retrying default model (${code})`);
      }
    }
    throw lastError;
  }

  private async completeWithModel(
    req: AiCompletionRequest,
    apiKey: string,
    model: string,
  ): Promise<AiCompletionResult> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), req.timeoutMs);
    try {
      const res = await fetch(GROQ_URL, {
        method: "POST",
        signal: controller.signal,
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model,
          messages: [
            { role: "system", content: req.system },
            { role: "user", content: req.user },
          ],
          temperature: 0.4,
          max_tokens: req.maxTokens,
          ...(req.json ? { response_format: { type: "json_object" } } : {}),
        }),
      });
      if (!res.ok) {
        const retryAfter = res.headers.get("retry-after");
        const payload = (await res.json().catch(() => null)) as
          | { error?: { code?: string; type?: string; status?: string } }
          | null;
        const reason =
          payload?.error?.code ??
          payload?.error?.type ??
          payload?.error?.status;
        const err = new Error(`groq http ${res.status}`) as Error & {
          status?: number;
          retryAfter?: number;
          reason?: string;
        };
        err.status = res.status;
        if (reason) err.reason = reason.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 40);
        if (retryAfter) err.retryAfter = parseInt(retryAfter, 10);
        throw err;
      }
      const body = (await res.json()) as {
        choices?: { message?: { content?: string } }[];
      };
      const text = body.choices?.[0]?.message?.content;
      if (typeof text !== "string" || text.length === 0) {
        throw new Error("groq returned empty/invalid content");
      }
      return { text, provider: this.name };
    } finally {
      clearTimeout(timer);
    }
  }
}
