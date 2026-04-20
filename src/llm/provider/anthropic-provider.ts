import type { NodeGateway } from "../../gateway";
import type { MCPCallOptions } from "../../mcp/client";
import type { LlmChatRequest, LlmChatResponse, LlmProvider } from "./types";

type AnthropicMessage = { role: "user" | "assistant"; content: string };

export class AnthropicProvider implements LlmProvider {
  kind = "anthropic" as const;
  label = "Anthropic";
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
      return { ok: false, reason: "Anthropic API key is missing. Set it in Settings." };
    }
    if (!this.model?.trim()) {
      return { ok: false, reason: "Anthropic model is missing. Set it in Settings." };
    }
    return { ok: true };
  }

  async chat(req: LlmChatRequest, options: MCPCallOptions): Promise<LlmChatResponse> {
    const system = req.context.filter(Boolean).join("\n\n");
    const messages: AnthropicMessage[] = [
      ...req.history.map((m) => ({ role: m.role, content: m.content })),
      { role: "user", content: req.message },
    ];

    const body = JSON.stringify({
      model: this.model,
      max_tokens: 2048,
      system,
      messages,
    });

    const resp = await this.gateway.http({
      url: "https://api.anthropic.com/v1/messages",
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-api-key": this.apiKey,
        "anthropic-version": "2023-06-01",
      },
      body,
      signal: options.signal,
      // Use the same user-configured timeout; NodeGateway only enforces a timeout when set.
      timeout: options.timeout,
    });

    const raw = await resp.json();
    const bytes = safeBytes(raw);
    if (resp.status < 200 || resp.status >= 300) {
      const msg = extractAnthropicError(raw) ?? `HTTP ${resp.status} ${resp.statusText}`.trim();
      throw new Error(msg);
    }

    const content = extractAnthropicText(raw);
    return { content, raw, bytes };
  }
}

function extractAnthropicText(raw: unknown): string {
  if (!raw || typeof raw !== "object") return String(raw ?? "");
  const obj = raw as { content?: { type: string; text?: string }[] };
  const parts = Array.isArray(obj.content) ? obj.content : [];
  const texts = parts
    .filter((p) => p && p.type === "text" && typeof p.text === "string")
    .map((p) => p.text as string);
  return texts.join("\n");
}

function extractAnthropicError(raw: unknown): string | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as { error?: { message?: unknown; type?: unknown } };
  if (!obj.error) return null;
  const msg = typeof obj.error.message === "string" ? obj.error.message : "";
  const type = typeof obj.error.type === "string" ? obj.error.type : "";
  const combined = [type, msg].filter(Boolean).join(": ");
  return combined || null;
}

function safeBytes(val: unknown): number {
  try {
    return new Blob([JSON.stringify(val)]).size;
  } catch {
    return 0;
  }
}

