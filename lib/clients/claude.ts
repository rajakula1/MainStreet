import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import { config } from "../config";
import { logEvent } from "../log";

let client: Anthropic | null = null;

function getClient() {
  if (!client) client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
  return client;
}

async function callOnce<T>(
  toolName: string,
  schema: z.ZodType<T>,
  system: string,
  user: string,
  maxTokens: number,
): Promise<unknown> {
  const started = Date.now();
  const opus = config.modelId === "claude-opus-5-5";
  const params = {
    model: config.modelId,
    max_tokens: maxTokens,
    system,
    messages: [{ role: "user" as const, content: user }],
    ...(config.workspaceId ? { workspace_id: config.workspaceId } : {}),
    output_config: {
      format: zodOutputFormat(schema),
      // Opus 5.5 always thinks. Low effort keeps the brief inside the route timeout.
      ...(opus ? { effort: "low" as const } : {}),
    },
  };
  // Structured output replaces forced tool_choice, which current models reject.
  // Sonnet 5.5 only accepts between_tools. Opus 5.5 rejects that value, so omit thinking.
  const message = await getClient().messages.parse({
    ...params,
    ...(opus ? {} : { thinking: { type: "between_tools" as const } }),
  });
  logEvent({
    stage: "claude",
    tool: toolName,
    ms: Date.now() - started,
    inputTokens: message.usage.input_tokens,
    outputTokens: message.usage.output_tokens,
  });
  if (message.parsed_output == null) {
    throw new Error(`Claude did not return structured output for ${toolName}`);
  }
  return message.parsed_output;
}

export async function completeTool<T>(args: {
  toolName: string;
  schema: z.ZodType<T>;
  system: string;
  user: string;
  maxTokens: number;
}): Promise<T> {
  const first = await callOnce(
    args.toolName,
    args.schema,
    args.system,
    args.user,
    args.maxTokens,
  );
  const parsed = args.schema.safeParse(first);
  if (parsed.success) return parsed.data;

  const repaired = await callOnce(
    args.toolName,
    args.schema,
    args.system,
    `${args.user}\n\nThe previous tool input failed validation:\n${parsed.error.message}\nReturn a corrected tool input. Do not add facts that are not in the sources.`,
    args.maxTokens,
  );
  return args.schema.parse(repaired);
}
