import { closeSync, existsSync, mkdirSync, openSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import {
  type ExtensionContext,
  type FileEntry,
  getAgentDir,
  type SessionEntry,
  type SessionHeader,
  type SessionMessageEntry,
  SessionManager,
} from "@earendil-works/pi-coding-agent";

export type Session = ExtensionContext["sessionManager"];

/** Of these, only the newest counts. The context edit is a marker: without one, Pi takes the size measured before the edit for the current one. */
const NEWEST_ONLY = ["model_change", "thinking_level_change", "context_edit"];

/**
 * Finds a session like `pi --fork` does: by file path, or by ID or its beginning.
 * Looks at file names only, `<time>_<id>.jsonl`, because Pi's own search reads every session in full.
 */
export function findSession(query: string, cwd: string, sessionDir: string): string {
  if (/[/\\]|\.jsonl$/.test(query)) return resolve(cwd, query);
  const folders = [join(getAgentDir(), "sessions"), sessionDir].filter((folder) => existsSync(folder));
  const files = folders.flatMap((folder) => readdirSync(folder, { recursive: true, encoding: "utf8" }).map((name) => join(folder, name)));
  const named = (file: string) => basename(file).slice(basename(file).indexOf("_") + 1);
  const matches = [...new Set(files)].filter((file) => file.endsWith(".jsonl") && named(file).startsWith(query));
  const exact = matches.filter((file) => named(file) === `${query}.jsonl`);
  const [found, another] = exact.length > 0 ? exact : matches;
  if (!found) throw new Error(`No session found matching '${query}'`);
  if (another) throw new Error(`More than one session matches '${query}'. Use more of the ID, or the file path`);
  return found;
}

/** Reads a session without touching its file. Pi's own readers may repair or migrate it, and another Pi may be writing to it. */
export function readSession(file: string): Session {
  const bytes = readFileSync(file);
  const entries: FileEntry[] = [];
  for (let start = 0, end = 0; start < bytes.length; start = end + 1) {
    end = bytes.indexOf("\n", start);
    if (end === -1) end = bytes.length;
    try {
      entries.push(JSON.parse(bytes.toString("utf8", start, end)));
    } catch {
      // Pi skips such lines too: an empty one, or the last one while it is still being written.
    }
  }
  if (entries[0]?.type !== "session") throw new Error(`Not a Pi session: ${file}`);
  return SessionManager.inMemory("/", undefined, entries);
}

/** Pi restores the active tools from all system messages, also those that a compaction took away from the model. */
const isSystemMessage = (entry: SessionEntry) => entry.type === "message" && entry.message.role === "system";

/** Todo extensions, such as rpiv-todo and Pi's own example, save the whole list with each result of their tool. A fork starts without it. */
const withoutTodoList = <Message extends SessionMessageEntry["message"]>(message: Message): Message =>
  message.role === "toolResult" && message.toolName === "todo" ? { ...message, details: undefined } : message;

/**
 * What stays of a session: each entry the model sees, as the model sees it, and what Pi itself reads back.
 * Of the data that extensions saved, only `recordTypes` stay, from the oldest entry that the model sees on.
 */
export function shallowEntries(session: Session, recordTypes: ReadonlySet<string>): SessionEntry[] {
  const seen = new Map<string, SessionEntry>();
  for (const { sourceEntry, messages } of session.buildSessionProjection().entries) {
    const message = messages[0];
    if (!message) continue;
    if (sourceEntry.type === "message") seen.set(sourceEntry.id, { ...sourceEntry, message: withoutTodoList(message) });
    else if (sourceEntry.type === "custom_message" && message.role === "custom") seen.set(sourceEntry.id, { ...sourceEntry, content: message.content });
    else seen.set(sourceEntry.id, sourceEntry);
  }
  if (seen.size === 0) throw new Error("Nothing to fork yet");

  const branch = session.getBranch();
  const newest = new Map(branch.map((entry) => [entry.type, entry]));
  const state = new Set(NEWEST_ONLY.map((type) => newest.get(type as SessionEntry["type"])));
  const oldest = branch.findIndex((entry) => seen.has(entry.id));
  const isWantedRecord = (entry: SessionEntry, index: number) => entry.type === "custom" && index > oldest && recordTypes.has(entry.customType);
  const kept = branch.flatMap((entry, index) => seen.get(entry.id) ?? (isSystemMessage(entry) || state.has(entry) || isWantedRecord(entry, index) ? entry : []));
  const firstKeptEntryId = branch[oldest]!.id;
  // Pi takes the newest name in the file, also one that was given on another branch.
  const name = session.getEntries().filter((entry) => entry.type === "session_info").slice(-1);
  return [...kept.map((entry) => (entry.type === "compaction" ? { ...entry, firstKeptEntryId } : entry)), ...name];
}

/** Writes a new session file with the entries in one line, each the parent of the next. */
export function writeSession(file: string, header: SessionHeader, entries: SessionEntry[]): void {
  mkdirSync(dirname(file), { recursive: true });
  const descriptor = openSync(file, "wx");
  try {
    writeFileSync(descriptor, `${JSON.stringify(header)}\n`);
    for (const [index, entry] of entries.entries()) {
      writeFileSync(descriptor, `${JSON.stringify({ ...entry, parentId: entries[index - 1]?.id ?? null })}\n`);
    }
  } finally {
    closeSync(descriptor);
  }
}
