export interface AiCompletionRequest {
  system: string;
  user: string;
  json: boolean;
  maxTokens: number;
  timeoutMs: number;
}

export interface AiCompletionResult {
  text: string;
  provider: 'groq' | 'gemini';
}

export interface AiProvider {
  readonly name: 'groq' | 'gemini';
  isConfigured(): boolean;
  complete(req: AiCompletionRequest): Promise<AiCompletionResult>;
}
