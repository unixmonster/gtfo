import type { NodeGateway } from "../../gateway";
import type { MCPCallOptions } from "../../mcp/client";
import type { LlmChatRequest, LlmChatResponse, LlmProvider } from "./types";

type OpenAIChatMessage =
  | { role: "system"; content: string }
  | { role: "user" | "assistant"; content: string };

export class OpenAIProvider implements LlmProvider {
  kind = "openai" as const;
  label = "OpenAI";
  supportsSearch = false;

  private gateway: NodeGateway;
  private apiKey: string;
  private model: string;

  constructor(opts: { gateway: NodeGateway; apiKey: string; model: string }) {
    this.gateway = opts.gateway;
    this.apiKey = opts.apiKey;
    this.model = opts.model;
  }

  isReady(): { ok: boolean; reason?: string } {
    if (!this.apiKey?.trim()) {
      return { ok: false, reason: "OpenAI API key is missing. Set it in Settings." };
    }
    if (!this.model?.trim()) {
      return { ok: false, reason: "OpenAI model is missing. Set it in Settings." };
    }
    return { ok: true };
  }

  async chat(req: LlmChatRequest, options: MCPCallOptions): Promise<LlmChatResponse> {
    const system = req.context.filter(Boolean).join("\n\n").trim();
    const messages: OpenAIChatMessage[] = [];
    if (system) messages.push({ role: "system", content: system });
    messages.push(...req.history.map((m) => ({ role: m.role, content: m.content })));
    messages.push({ role: "user", content: req.message });

    const body = JSON.stringify({
      model: this.model,
      messages,
      // Keep the response reasonably sized; the rest of GTFO (metadata parsing, etc.)
      // works the same regardless.
      max_tokens: 2048,
    });

    const resp = await this.gateway.http({
      url: "https://api.openai.com/v1/chat/completions",
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${this.apiKey}`,
      },
      body,
      signal: options.signal,
      timeout: options.timeout,
    });

    const raw = await resp.json();
    const bytes = safeBytes(raw);
    if (resp.status < 200 || resp.status >= 300) {
      const msg = extractOpenAIError(raw) ?? `HTTP ${resp.status} ${resp.statusText}`.trim();
      throw new Error(msg);
    }

    const content = extractOpenAIText(raw);
    return { content, raw, bytes };
  }
}

function extractOpenAIText(raw: unknown): string {
  if (!raw || typeof raw !== "object") return String(raw ?? "");
  const obj = raw as { choices?: { message?: { content?: unknown } }[] };
  const c0 = Array.isArray(obj.choices) ? obj.choices[0] : undefined;
  const content = c0?.message?.content;
  return typeof content === "string" ? content : "";
}

function extractOpenAIError(raw: unknown): string | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as { error?: { message?: unknown; type?: unknown; code?: unknown } };
  if (!obj.error) return null;
  const msg = typeof obj.error.message === "string" ? obj.error.message : "";
  const type = typeof obj.error.type === "string" ? obj.error.type : "";
  const code = typeof obj.error.code === "string" ? obj.error.code : "";
  const head = [code || type].filter(Boolean).join("");
  const combined = [head, msg].filter(Boolean).join(": ");
  return combined || null;
}

function safeBytes(val: unknown): number {
  try {
    return new Blob([JSON.stringify(val)]).size;
  } catch {
    return 0;
  }
}

