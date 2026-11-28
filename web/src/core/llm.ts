export type LlmProvider = "openrouter" | "ollama" | "openai-compatible" | "webllm" | "none";

export interface ProviderFields {
  baseUrl: string;
  model: string;
  apiKey: string;
}

export interface LlmSettings extends ProviderFields {
  provider: LlmProvider;
  saved?: Partial<Record<LlmProvider, ProviderFields>>;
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

const CATALOGUE_ID = /^(OL\d+[WAM]|author:.+|subject:.+|list:.+)$/;
const DROP = Symbol("drop");

export const DEFAULT_LLM_SETTINGS: LlmSettings = { provider: "none", baseUrl: "", model: "", apiKey: "" };

const text = (value: unknown): string => (typeof value === "string" ? value : "");

export function loadLlmSettings(storage: Pick<Storage, "getItem">): LlmSettings {
  try {
    const raw = storage.getItem(LLM_SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_LLM_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<Record<keyof LlmSettings, unknown>>;
    const provider = PROVIDERS.includes(parsed.provider as LlmProvider) ? (parsed.provider as LlmProvider) : "none";
    const settings: LlmSettings = { provider, baseUrl: text(parsed.baseUrl), model: text(parsed.model), apiKey: text(parsed.apiKey) };
    const saved = savedFields(parsed.saved);
    return saved ? { ...settings, saved } : settings;
  } catch {
    return { ...DEFAULT_LLM_SETTINGS };
  }
}

function savedFields(value: unknown): Partial<Record<LlmProvider, ProviderFields>> | undefined {
  if (!value || typeof value !== "object") return undefined;
  const out: Partial<Record<LlmProvider, ProviderFields>> = {};
  for (const [key, fields] of Object.entries(value)) {
    if (key === "none" || !PROVIDERS.includes(key as LlmProvider) || !fields || typeof fields !== "object") continue;
    const f = fields as Record<string, unknown>;
    out[key as LlmProvider] = { baseUrl: text(f.baseUrl), model: text(f.model), apiKey: text(f.apiKey) };
  }
  return Object.keys(out).length ? out : undefined;
}

export function saveLlmSettings(storage: Pick<Storage, "setItem">, settings: LlmSettings): void {
  const { provider, baseUrl, model, apiKey, saved } = settings;
  storage.setItem(LLM_SETTINGS_KEY, JSON.stringify(saved ? { provider, baseUrl, model, apiKey, saved } : { provider, baseUrl, model, apiKey }));
}

export function endpointOf(settings: Pick<LlmSettings, "provider" | "baseUrl">): string {
  const base = settings.baseUrl.trim() || DEFAULT_ENDPOINTS[settings.provider] || "";
  return base.replace(/\/+$/, "");
}

export function isCatalogueId(value: string): boolean {
  return CATALOGUE_ID.test(value);
}

function keepKnown(value: unknown, known: ReadonlySet<string>): unknown {
  if (typeof value === "string") return isCatalogueId(value) && !known.has(value) ? DROP : value;
  if (Array.isArray(value)) return value.map((item) => keepKnown(item, known)).filter((item) => item !== DROP);
  if (value && typeof value === "object") {
    const id = (value as { id?: unknown }).id;
    if (typeof id === "string" && isCatalogueId(id) && !known.has(id)) return DROP;
    const kept: [string, unknown][] = [];
    for (const [key, inner] of Object.entries(value)) {
      const next = keepKnown(inner, known);
      if (next !== DROP) kept.push([key, next]);
    }
    return Object.fromEntries(kept);
  }
  return value;
}

export function hasHttpEndpoint(settings: Pick<LlmSettings, "provider" | "baseUrl">): boolean {
  try {
    const url = new URL(endpointOf(settings));
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

export class LlmEndpointError extends Error {}

export class LlmHttpError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

export const LLM_TIMEOUT_MS = 30_000;
export const LLM_MAX_TOKENS = 1500;
const DEFAULT_RETRY_AFTER_MS = 2000;

export interface LlmRequest {
  messages: LlmMessage[];
  temperature: number;
  max_tokens: number;
  response_format: { type: "json_object" };
}

export interface WebLlmEngine {
  chat: {
    completions: {
      create(request: LlmRequest): Promise<{ choices: { message: { content: string | null } }[] }>;
    };
  };
  unload?(): Promise<void>;
  interruptGenerate?(): void;
}

export interface LlmClientOptions {
  sleep?: (ms: number) => Promise<void>;
  timeoutMs?: number;
  webllm?: (model: string) => Promise<WebLlmEngine>;
}

interface EngineSlot {
  model: string;
  create: (model: string) => Promise<WebLlmEngine>;
  engine: Promise<WebLlmEngine>;
}

let activeEngine: EngineSlot | null = null;

function engineFor(model: string, create: (model: string) => Promise<WebLlmEngine>): Promise<WebLlmEngine> {
  const slot = activeEngine;
  if (slot && slot.model === model && slot.create === create) return slot.engine;
  const unloadPrevious = slot ? slot.engine.then((old) => old.unload?.(), () => undefined) : Promise.resolve();
  const next: EngineSlot = { model, create, engine: unloadPrevious.then(() => create(model)) };
  activeEngine = next;
  next.engine.catch(() => {
    if (activeEngine === next) activeEngine = null;
  });
  return next.engine;
}

async function loadWebLlmEngine(model: string): Promise<WebLlmEngine> {
  const { CreateMLCEngine } = await import("@mlc-ai/web-llm");
  return (await CreateMLCEngine(model)) as unknown as WebLlmEngine;
}

class RetryableError extends Error {
  constructor(readonly cause: unknown, readonly waitMs = 0) {
    super(cause instanceof Error ? cause.message : String(cause));
  }
}

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export function retryAfterMs(header: string | null): number {
  const raw = header?.trim() ?? "";
  const seconds = raw === "" ? Number.NaN : Number(raw);
  if (!Number.isFinite(seconds) || seconds < 0) return DEFAULT_RETRY_AFTER_MS;
  return Math.min(seconds * 1000, LLM_TIMEOUT_MS);
}

export function createLlmClient(settings: LlmSettings, fetchFn: typeof fetch, options: LlmClientOptions = {}) {
  const sleep = options.sleep ?? defaultSleep;
  const timeoutMs = options.timeoutMs ?? LLM_TIMEOUT_MS;
  let calls = 0;
  const createEngine = options.webllm ?? loadWebLlmEngine;

  function parseContent(content: unknown): unknown {
    if (typeof content !== "string") throw new RetryableError(new SyntaxError("The model service sent no answer."));
    try {
      return JSON.parse(content);
    } catch (error) {
      throw new RetryableError(error);
    }
  }

  async function attemptLocal(request: LlmRequest): Promise<unknown> {
    calls++;
    const engine = await engineFor(settings.model, createEngine);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        engine.interruptGenerate?.();
        reject(new RetryableError(new Error(`The local model did not answer within ${Math.round(timeoutMs / 1000)} seconds.`)));
      }, timeoutMs);
    });
    try {
      const reply = await Promise.race([engine.chat.completions.create(request), timeout]);
      return parseContent(reply.choices?.[0]?.message?.content);
    } finally {
      clearTimeout(timer);
    }
  }

  async function attempt(request: LlmRequest): Promise<unknown> {
    if (settings.provider === "webllm") return attemptLocal(request);
    const body = JSON.stringify({ model: settings.model, ...request });
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (settings.apiKey) headers.Authorization = `Bearer ${settings.apiKey}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    calls++;
    try {
      let response: Response;
      try {
        response = await fetchFn(`${endpointOf(settings)}/chat/completions`, { method: "POST", headers, body, signal: controller.signal });
      } catch (error) {
        throw new RetryableError(error);
      }
      if (response.status === 429) throw new RetryableError(new LlmHttpError(429, "The model service is busy (HTTP 429)."), retryAfterMs(response.headers.get("Retry-After")));
      if (response.status >= 500) throw new RetryableError(new LlmHttpError(response.status, `The model service answered HTTP ${response.status}.`));
      if (!response.ok) throw new LlmHttpError(response.status, `The model service answered HTTP ${response.status}.`);
      const payload = (await response.json()) as { choices?: { message?: { content?: unknown } }[] };
      return parseContent(payload.choices?.[0]?.message?.content);
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    get calls() {
      return calls;
    },
    async chatJson(messages: LlmMessage[], opts: { candidates?: readonly string[]; temperature?: number } = {}): Promise<unknown> {
      if (settings.provider !== "webllm" && !hasHttpEndpoint(settings)) {
        throw new LlmEndpointError("Set the endpoint URL first: it must start with http:// or https://.");
      }
      const body: LlmRequest = {
        messages,
        temperature: opts.temperature ?? 0,
        max_tokens: LLM_MAX_TOKENS,
        response_format: { type: "json_object" },
      };
      let parsed: unknown;
      try {
        parsed = await attempt(body);
      } catch (error) {
        if (!(error instanceof RetryableError)) throw error;
        if (error.waitMs > 0) await sleep(error.waitMs);
        try {
          parsed = await attempt(body);
        } catch (second) {
          throw second instanceof RetryableError ? second.cause : second;
        }
      }
      if (!opts.candidates) return parsed;
      const kept = keepKnown(parsed, new Set(opts.candidates));
      return kept === DROP ? null : kept;
    },
  };
}

export async function testConnection(
  settings: LlmSettings,
  fetchFn: typeof fetch,
  now: () => number = () => Date.now(),
  options: LlmClientOptions = {},
): Promise<{ ok: true; model: string; ms: number } | { ok: false; error: string }> {
  const started = now();
  try {
    await createLlmClient(settings, fetchFn, options).chatJson([
      { role: "system", content: 'Reply with the JSON object {"ok": true} and nothing else.' },
      { role: "user", content: "ping" },
    ]);
    return { ok: true, model: settings.model, ms: Math.round(now() - started) };
  } catch (error) {
    if (error instanceof LlmHttpError || error instanceof LlmEndpointError) return { ok: false, error: error.message };
    if (settings.provider === "webllm" && !(error instanceof SyntaxError)) {
      return { ok: false, error: `WebLLM could not start in this browser: ${error instanceof Error ? error.message : String(error)}` };
    }
    if (error instanceof SyntaxError) return { ok: false, error: "The model service did not answer in JSON." };
    return { ok: false, error: `Nothing is answering on ${endpointOf(settings) || "this endpoint"}.` };
  }
}
