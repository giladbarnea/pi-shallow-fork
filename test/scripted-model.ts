// A local model that answers "done" and writes down each request it gets, in $REQUESTS.
import { appendFileSync } from "node:fs";
import { type AssistantMessage, createAssistantMessageEventStream, getCurrentTools } from "@earendil-works/pi-ai";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

export default function scriptedModel(pi: ExtensionAPI): void {
  pi.registerCommand("write-down", {
    description: "Write the session's ID to $REQUESTS",
    handler: async (_argument, ctx) => appendFileSync(process.env.REQUESTS!, `${JSON.stringify({ commandIn: ctx.sessionManager.getHeader()?.parentSession })}\n`),
  });
  pi.registerProvider("scripted", {
    api: "scripted",
    baseUrl: "http://model.invalid",
    apiKey: "none",
    models: ["one", "two"].map((id) => ({
      id, name: id, reasoning: true, input: ["text", "image"], contextWindow: 1_000_000, maxTokens: 1000,
      cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
    })),
    streamSimple(model, context, options) {
      appendFileSync(process.env.REQUESTS!, `${JSON.stringify({ model: model.id, thinking: options?.reasoning, tools: getCurrentTools(context.messages).map((tool) => tool.name), messages: context.messages })}\n`);
      const cost = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 };
      const message: AssistantMessage = {
        role: "assistant", content: [{ type: "text", text: "done" }], api: "scripted", provider: "scripted", model: model.id,
        usage: { input: 10, output: 1, cacheRead: 0, cacheWrite: 0, totalTokens: 11, cost }, stopReason: "stop", timestamp: Date.now(),
      };
      const stream = createAssistantMessageEventStream();
      stream.push({ type: "done", reason: "stop", message });
      stream.end(message);
      return stream;
    },
  });
}
