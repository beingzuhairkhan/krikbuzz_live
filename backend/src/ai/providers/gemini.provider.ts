import { Injectable, Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import {
  AiProvider,
  AiCompletionRequest,
  AiCompletionResult,
} from "./provider.interface";
import { aiProviderErrors } from "../../observability/metrics";

@Injectable()
export class GeminiProvider implements AiProvider {
  readonly name = "gemini" as const;
  private readonly logger = new Logger(GeminiProvider.name);

  constructor(private readonly config: ConfigService) {}

  isConfigured(): boolean {
    return Boolean(
      this.config.get<string>("GEMINI_API_KEY") || process.env.GEMINI_API_KEY,
    );
  }

  async complete(req: AiCompletionRequest): Promise<AiCompletionResult> {
    const apiKey =
      this.config.get<string>("GEMINI_API_KEY") ||
      process.env.GEMINI_API_KEY ||
      "";
    const model =
      this.config.get<string>("GEMINI_MODEL") ||
      process.env.GEMINI_MODEL ||
      "gemini-2.5-flash-lite";
    const models = [...new Set([
      model,
      "gemini-2.5-flash-lite",
      "gemini-3.5-flash-lite",
      "gemini-3.8-flash",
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
        // Only retry another model when the selected model is unavailable.
        // Quota, credentials, and transient service errors are provider-wide.
        if (status && status !== 400 && status !== 404) throw error;
        if (candidate === models[models.length - 1]) throw error;
        this.logger.warn(
          `Gemini model failed; retrying fallback model (${code})`,
        );
      }
    }
    throw lastError;
  }

  private async completeWithModel(
    req: AiCompletionRequest,
    apiKey: string,
    model: string,
  ): Promise<AiCompletionResult> {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model,
    )}:generateContent`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), req.timeoutMs);
    try {
      const res = await fetch(url, {
        method: "POST",
        signal: controller.signal,
        headers: {
          "content-type": "application/json",
          "x-goog-api-key": apiKey,
        },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: req.system }] },
          contents: [{ role: "user", parts: [{ text: req.user }] }],
          generationConfig: {
            temperature: 0.4,
            maxOutputTokens: req.maxTokens,
            ...(req.json ? { responseMimeType: "application/json" } : {}),
          },
        }),
      });
      if (!res.ok) {
        const retryAfter = res.headers.get("retry-after");
        const payload = (await res.json().catch(() => null)) as
          | { error?: { code?: string; type?: string; status?: string } }
          | null;
        const reason =
          payload?.error?.code ??
          payload?.error?.status ??
          payload?.error?.type;
        const err = new Error(`gemini http ${res.status}`) as Error & {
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
        candidates?: { content?: { parts?: { text?: string }[] } }[];
      };
      const text = body.candidates?.[0]?.content?.parts
        ?.map((p) => p.text ?? "")
        .join("");
      if (typeof text !== "string" || text.length === 0) {
        throw new Error("gemini returned empty/invalid content");
      }
      return { text, provider: this.name };
    } finally {
      clearTimeout(timer);
    }
  }
}
