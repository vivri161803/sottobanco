export type LlmProvider = "openrouter" | "ollama" | "openai-compatible" | "webllm" | "none";

export interface LlmSettings {
  provider: LlmProvider;
  baseUrl: string;
  model: string;
  apiKey: string;
}

export interface LlmMessage {
  role: "system" | "user";
  content: string;
}

export const LLM_SETTINGS_KEY = "sottobanco.llm";

const PROVIDERS: readonly LlmProvider[] = ["openrouter", "ollama", "openai-compatible", "webllm", "none"];

const DEFAULT_ENDPOINTS: Partial<Record<LlmProvider, string>> = {
  openrouter: "https://openrouter.ai/api/v1",
  ollama: "http://localhost:11434/v1",
};

const ID_LIST_FIELDS = new Set(["ids", "cited"]);

export const DEFAULT_LLM_SETTINGS: LlmSettings = { provider: "none", baseUrl: "", model: "", apiKey: "" };

const text = (value: unknown): string => (typeof value === "string" ? value : "");

export function loadLlmSettings(storage: Pick<Storage, "getItem">): LlmSettings {
  try {
    const raw = storage.getItem(LLM_SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_LLM_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<Record<keyof LlmSettings, unknown>>;
    const provider = PROVIDERS.includes(parsed.provider as LlmProvider) ? (parsed.provider as LlmProvider) : "none";
    return { provider, baseUrl: text(parsed.baseUrl), model: text(parsed.model), apiKey: text(parsed.apiKey) };
  } catch {
    return { ...DEFAULT_LLM_SETTINGS };
  }
}

export function saveLlmSettings(storage: Pick<Storage, "setItem">, settings: LlmSettings): void {
  const { provider, baseUrl, model, apiKey } = settings;
  storage.setItem(LLM_SETTINGS_KEY, JSON.stringify({ provider, baseUrl, model, apiKey }));
}

export function endpointOf(settings: Pick<LlmSettings, "provider" | "baseUrl">): string {
  const base = settings.baseUrl.trim() || DEFAULT_ENDPOINTS[settings.provider] || "";
  return base.replace(/\/+$/, "");
}

function keepKnown(value: unknown, known: ReadonlySet<string>, field?: string): unknown {
  if (Array.isArray(value)) {
    const listOfIds = field !== undefined && ID_LIST_FIELDS.has(field);
    return value
      .filter((item) => {
        if (listOfIds && typeof item === "string") return known.has(item);
        if (item && typeof item === "object" && !Array.isArray(item)) {
          const id = (item as { id?: unknown }).id;
          if (typeof id === "string") return known.has(id);
        }
        return true;
      })
      .map((item) => keepKnown(item, known));
  }
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([key, inner]) => [key, keepKnown(inner, known, key)]));
  }
  return value;
}

export class LlmHttpError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

export function createLlmClient(settings: LlmSettings, fetchFn: typeof fetch) {
  return {
    async chatJson(messages: LlmMessage[], opts: { candidates?: readonly string[]; temperature?: number } = {}): Promise<unknown> {
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (settings.apiKey) headers.Authorization = `Bearer ${settings.apiKey}`;
      const response = await fetchFn(`${endpointOf(settings)}/chat/completions`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          model: settings.model,
          messages,
          temperature: opts.temperature ?? 0,
          response_format: { type: "json_object" },
        }),
      });
      if (!response.ok) throw new LlmHttpError(response.status, `The model service answered HTTP ${response.status}.`);
      const body = (await response.json()) as { choices?: { message?: { content?: unknown } }[] };
      const content = body.choices?.[0]?.message?.content;
      if (typeof content !== "string") throw new Error("The model service sent no answer.");
      const parsed: unknown = JSON.parse(content);
      return opts.candidates ? keepKnown(parsed, new Set(opts.candidates)) : parsed;
    },
  };
}

export async function testConnection(
  settings: LlmSettings,
  fetchFn: typeof fetch,
  now: () => number = () => Date.now(),
): Promise<{ ok: true; model: string; ms: number } | { ok: false; error: string }> {
  const started = now();
  try {
    await createLlmClient(settings, fetchFn).chatJson([
      { role: "system", content: 'Reply with the JSON object {"ok": true} and nothing else.' },
      { role: "user", content: "ping" },
    ]);
    return { ok: true, model: settings.model, ms: Math.round(now() - started) };
  } catch (error) {
    if (error instanceof LlmHttpError) return { ok: false, error: error.message };
    if (error instanceof SyntaxError) return { ok: false, error: "The model service did not answer in JSON." };
    return { ok: false, error: `Nothing is answering on ${endpointOf(settings) || "this endpoint"}.` };
  }
}
