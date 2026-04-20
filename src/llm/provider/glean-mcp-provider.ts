import type { GleanMCPClient } from "../../mcp/client";
import type { MCPCallOptions } from "../../mcp/client";
import type { LlmChatRequest, LlmChatResponse, LlmProvider } from "./types";

export class GleanMcpProvider implements LlmProvider {
  kind = "glean_mcp" as const;
  label = "Glean";
  supportsSearch = true;

  private mcp: GleanMCPClient;
  private getChatId: () => string | undefined;
  private setChatId: (id: string | undefined) => void;

  constructor(opts: {
    mcp: GleanMCPClient;
    getChatId: () => string | undefined;
    setChatId: (id: string | undefined) => void;
  }) {
    this.mcp = opts.mcp;
    this.getChatId = opts.getChatId;
    this.setChatId = opts.setChatId;
  }

  isReady(): { ok: boolean; reason?: string } {
    if (!this.mcp.connected) {
      return { ok: false, reason: "Not connected to Glean. Configure in Settings." };
    }
    return { ok: true };
  }

  async chat(req: LlmChatRequest, options: MCPCallOptions): Promise<LlmChatResponse> {
    const response = await this.mcp.chat(
      {
        message: req.message,
        chatId: this.getChatId(),
        context: req.context,
      },
      options,
    );

    this.extractChatId(response);

    const bytes = safeBytes(response);
    const content = extractMcpText(response);
    return { content, raw: response, bytes };
  }

  async search(query: string, options: MCPCallOptions): Promise<unknown> {
    return this.mcp.search(query, options);
  }

  private extractChatId(response: unknown): void {
    if (!response || typeof response !== "object") return;
    const resp = response as Record<string, unknown>;
    if (typeof resp.chatId === "string") {
      this.setChatId(resp.chatId);
      return;
    }
    if (Array.isArray(resp.content)) {
      for (const item of resp.content as { type: string; text: string }[]) {
        if (item.type === "text") {
          const match = item.text.match(/chatId:\s*([a-f0-9]+)/i);
          if (match) {
            this.setChatId(match[1]);
            return;
          }
        }
      }
    }
  }
}

function safeBytes(response: unknown): number {
  try {
    return new Blob([JSON.stringify(response)]).size;
  } catch {
    return 0;
  }
}

function extractMcpText(response: unknown): string {
  if (!response || typeof response !== "object") return String(response ?? "");
  const resp = response as Record<string, unknown>;
  if (!Array.isArray(resp.content)) return JSON.stringify(response, null, 2);
  const textParts = (resp.content as { type: string; text: string }[])
    .filter((c) => c.type === "text")
    .map((c) => c.text);
  return textParts.join("\n");
}

