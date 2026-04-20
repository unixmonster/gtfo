import type { MCPCallOptions } from "../../mcp/client";

export type LlmProviderKind = "glean_mcp" | "anthropic" | "openai";

export interface LlmChatRequest {
  /**
   * The user's current message (only what they typed).
   */
  message: string;
  /**
   * Context blocks to prepend for the model (bootstrap/runtime/vault listing/etc).
   * Provider decides how these map to system/context fields.
   */
  context: string[];
  /**
   * Prior turns for providers that don't have a server-side chatId.
   * Should exclude any loading placeholders.
   */
  history: { role: "user" | "assistant"; content: string }[];
}

export interface LlmChatResponse {
  /** Natural markdown reply from the model (may include obsidian_metadata block). */
  content: string;
  /** Raw provider response payload for debug logging. */
  raw: unknown;
  /** Approx response size in bytes (best-effort). */
  bytes: number;
}

export interface LlmProvider {
  kind: LlmProviderKind;
  /** Human label used in the chat header (e.g. "Glean", "Anthropic"). */
  label: string;
  /** If false, Ctrl+Enter search should be disabled/hidden. */
  supportsSearch: boolean;

  chat(req: LlmChatRequest, options: MCPCallOptions): Promise<LlmChatResponse>;
  search?(query: string, options: MCPCallOptions): Promise<unknown>;
  isReady(): { ok: boolean; reason?: string };
}

