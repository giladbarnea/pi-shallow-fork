import { existsSync, rmSync } from "node:fs";
import { type ExtensionAPI, type ExtensionContext, SessionManager } from "@earendil-works/pi-coding-agent";
import { findSession, readSession, shallowEntries, writeSession } from "./session.ts";

/** What a first message needs of the fork once it is open. */
type Fork = { sendUserMessage(...message: Parameters<ExtensionAPI["sendUserMessage"]>): Promise<void> };

/** Writes the shallow fork of `query`, or of the running session, and returns its file. */
function createFork(pi: ExtensionAPI, query: string, ctx: ExtensionContext, startup: boolean, projectDirectory?: string): string {
  const running = ctx.sessionManager;
  if (!running.getSessionFile()) throw new Error("A shallow fork is a new session file, and --no-session doesn't save any");
  // At startup, the fork takes over the ID and the file that Pi has just chosen for this start. So --session-id and --session-dir hold.
  const target = startup ? running : SessionManager.create(projectDirectory ?? ctx.cwd, projectDirectory === undefined ? running.getSessionDir() : undefined);
  const file = target.getSessionFile()!;
  if (existsSync(file)) throw new Error("--shallow-fork starts a new session. It can't be combined with a flag that opens or forks one");

  const source = query ? findSession(query, ctx.cwd, running.getSessionDir()) : running.getSessionFile()!;
  // Saved records stay behind, except those whose `customType` a loaded extension adds here.
  const recordTypes = new Set<string>();
  pi.events.emit("shallow-fork:records", recordTypes);
  const entries = shallowEntries(query ? readSession(source) : running, recordTypes);
  // --name is the first thing Pi records at startup. It wins over the name of the source, as with --fork.
  const name = startup ? running.getEntries().slice(0, 1).filter((entry) => entry.type === "session_info") : [];
  writeSession(file, { ...target.getHeader()!, parentSession: source }, [...entries, ...name]);
  return file;
}

export default function shallowFork(pi: ExtensionAPI): void {
  let query: string | undefined;
  /** While `pi --shallow-fork` opens its fork, first messages wait for this. It ends with nothing when there is no fork. */
  let opening: PromiseWithResolvers<Fork | undefined> | undefined;

  // The event-bus caller can supply a destination project without changing the source session.
  pi.events.on("shallow-fork", (answer) => {
    Object.assign(answer as object, { create: (ctx: ExtensionContext, projectDirectory?: string) => createFork(pi, "", ctx, false, projectDirectory) });
  });

  pi.registerFlag("shallow-fork", {
    description: "Fork a session by file path or full/partial ID, with only what the model still sees",
    type: "string",
  });

  pi.registerCommand("shallow-fork", {
    description: "Continue in a fork that holds only what the model still sees",
    handler: async (argument, ctx) => {
      try {
        const file = createFork(pi, argument.trim(), ctx, opening !== undefined);
        const { cancelled } = await ctx.switchSession(file, { withSession: async (fork) => opening?.resolve(fork) });
        if (!cancelled) return;
        rmSync(file);
        throw new Error("Another extension stopped the switch to the fork");
      } catch (error) {
        if (!opening) throw error;
        // As with an unknown ID after --fork: Pi closes, and the shell shows why.
        process.once("exit", () => {
          console.error(`Error: ${error instanceof Error ? error.message : error}`);
          process.exitCode = 1;
        });
        opening.resolve(undefined);
        ctx.shutdown();
      }
    },
  });

  pi.on("session_start", (event) => {
    const flag = pi.getFlag("shallow-fork");
    if (event.reason === "startup" && typeof flag === "string") query = flag;
  });

  // Only commands can switch sessions, so the flag runs the command. This event comes after every
  // extension's session_start: they all finish with the empty session before the fork replaces it.
  pi.on("resources_discover", async (_event, ctx) => {
    if (query === undefined) return;
    opening = Promise.withResolvers();
    pi.sendUserMessage(`/shallow-fork ${query}`, { expandPromptTemplates: true });
    // Without a terminal UI, Pi waits here, so whatever comes first reaches the fork. The terminal UI
    // would then draw the fork twice, so there only the messages wait, in the input handler below.
    if (ctx.mode !== "tui") await opening.promise;
  });

  pi.on("input", async ({ text, images = [] }) => {
    if (!opening) return;
    const fork = await opening.promise;
    await fork?.sendUserMessage([{ type: "text", text }, ...images], { expandPromptTemplates: true });
    return { action: "handled" };
  });
}
