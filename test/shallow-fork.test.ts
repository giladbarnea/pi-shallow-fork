import assert from "node:assert/strict";
import { appendFileSync, copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, test } from "node:test";
import type { SessionManager } from "@earendil-works/pi-coding-agent";
import { Home, parse } from "./pi.ts";

const ID = "01a2b3c4-1111-7000-8000-000000000001";
const DOT = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
let home: Home;
beforeEach(() => { home = new Home(); });
afterEach(() => home.remove());

const usage = (input: number) => ({ input, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: input, cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } });
const user = (text: string) => ({ role: "user" as const, content: [{ type: "text" as const, text }], timestamp: 1 });
const assistant = (content: any[], tokens = 10) => ({ role: "assistant" as const, content, api: "scripted", provider: "scripted", model: "one", usage: usage(tokens), stopReason: "stop" as const, timestamp: 2 });
const tool = (name: string) => ({ name, description: name, parameters: { type: "object", properties: {} } });
const tools = (change: object) => ({ role: "system", content: "", ...change, timestamp: 1 }) as any;
const saved = (file: string) => parse(file).filter((entry) => entry.type === "custom").map((entry) => [entry.customType, entry.data]);
/** Another extension, loaded with `-e`. */
const extension = (body: string) => {
  const file = join(home.root, "extension.ts");
  writeFileSync(file, `export default (pi) => { ${body} };`);
  return file;
};

/** A session with everything a long one collects: two compactions, edits, tools that changed, an abandoned branch, saved data, notes. */
function longSession(id = ID): { session: SessionManager; file: string } {
  const session = home.session(id);
  session.appendModelChange("scripted", "one");
  session.appendMessage(tools({ toolsAdded: [tool("read"), tool("bash")] }));
  session.appendMessage(user("FORGOTTEN question"));
  session.appendCustomEntry("todo", { list: 1 });
  const early = session.appendMessage(assistant([{ type: "text", text: "FORGOTTEN answer" }]));
  session.appendCompaction("FORGOTTEN summary", early, 100);
  session.appendMessage(user("Also FORGOTTEN"));
  session.appendCustomEntry("todo", { list: 2 });
  const kept = session.appendMessage(user("FORGOTTEN after the compaction kept it"));
  session.appendMessage(user("Kept by the compaction"));
  session.appendMessage(tools({ toolsRemoved: [{ name: "bash" }] }));
  session.appendCustomEntry("todo", { list: 3 });
  session.appendMessage(assistant([{ type: "toolCall", id: "call-1", name: "read", arguments: { path: "a" } }]));
  const result = session.appendMessage({ role: "toolResult", toolCallId: "call-1", toolName: "read", content: [{ type: "text", text: "FORGOTTEN long output" }], isError: false, timestamp: 3 });
  session.appendCompaction("The summary that counts", kept, 200);
  session.appendMessage(tools({ toolsAdded: [tool("ls")] }));
  session.appendThinkingLevelChange("high");
  session.appendModelChange("scripted", "two");
  session.appendSessionInfo("FORGOTTEN name");
  const fork = session.appendMessage(user("Line\u2028separator"));
  session.appendMessage(user("FORGOTTEN branch"));
  session.appendCustomEntry("todo", { list: "of the abandoned branch" });
  session.appendSessionInfo("Long one");
  session.branch(fork);
  const note = session.appendCustomMessageEntry("note", "FORGOTTEN note", true);
  const removed = session.appendMessage(user("FORGOTTEN and removed"));
  session.appendContextEdit(result, { content: "FORGOTTEN first edit" });
  session.appendContextEdit(result, { content: "Short output" });
  session.appendContextEdit(note, { content: "Edited note" });
  session.appendContextEdit(removed, null);
  session.appendContextEdit(kept, null);
  session.appendCustomEntry("values", { text: "FORGOTTEN data" });
  session.appendCustomEntry("todo", { list: 4 });
  session.appendUsage("cache_warm", "scripted", "one", usage(1) as any);
  return { session, file: session.getSessionFile()! };
}

/** Everything that decides what the model gets. Only the time of a message that Pi creates at the start may differ. */
const asked = (request: any) => JSON.parse(JSON.stringify(request, (key, value) => (key === "timestamp" ? undefined : value)));

test("the model gets the same request as after pi --fork, and the past stays behind", () => {
  const { file } = longSession();
  const original = readFileSync(file);

  assert.equal(home.print("--fork", ID, "Go on").stdout, "done\n");
  const [full] = home.requests();
  const shallow = home.print("--shallow-fork", ID.slice(0, 8), "Go on");
  assert.deepEqual(shallow, { code: 0, stdout: "done\n", stderr: "" });
  const [request, ...more] = home.requests();
  assert.deepEqual(asked(request), asked(full));
  assert.deepEqual(more, []);
  for (const text of ["The summary that counts", "Kept by the compaction", "Short output", "Edited note"]) assert.ok(JSON.stringify(request).includes(text), text);
  assert.deepEqual(request.tools, ["read", "ls"]);

  const fork = home.forks().at(-1)!;
  assert.ok(!readFileSync(fork, "utf8").includes("FORGOTTEN"), "the fork holds the past");
  assert.equal(parse(fork)[0].parentSession, file);
  assert.ok(readFileSync(file).equals(original), "the original changed");
});

test("what extensions saved stays behind", () => {
  longSession();
  home.print("--shallow-fork", ID, "Go on");
  assert.deepEqual(saved(home.forks().at(-1)!), []);
});

test("a todo list stays behind, also where the tool saved it with a result that the model still sees", () => {
  const session = home.session(ID);
  session.appendMessage(user("Plan it"));
  session.appendMessage(assistant([{ type: "toolCall", id: "call-1", name: "todo", arguments: {} }, { type: "toolCall", id: "call-2", name: "edit", arguments: {} }]));
  const result = (toolCallId: string, toolName: string, details: object) => session.appendMessage({ role: "toolResult", toolCallId, toolName, content: [{ type: "text", text: "Done" }], details, isError: false, timestamp: 3 });
  result("call-1", "todo", { tasks: ["First"] });
  result("call-2", "edit", { diff: "+ 1" });
  home.print("--shallow-fork", ID, "Go on");
  const results = parse(home.forks().at(-1)!).filter((entry) => entry.message?.role === "toolResult").map(({ message }) => [message.toolName, message.content[0].text, message.details]);
  assert.deepEqual(results, [["todo", "Done", undefined], ["edit", "Done", { diff: "+ 1" }]]);
});

test("an extension that asks for its records gets them, from the oldest message that came along on", () => {
  longSession();
  home.print("-e", extension('pi.events.on("shallow-fork:records", (types) => types.add("todo"));'), "--shallow-fork", ID, "Go on");
  assert.deepEqual(saved(home.forks().at(-1)!), [["todo", { list: 3 }], ["todo", { list: 4 }]]);
});

test("another extension can have a fork made, and a Pi without this extension opens it as it is", () => {
  const { file } = longSession();
  const asks = extension('pi.registerCommand("fork-it", { handler: async (_, ctx) => { const answer = {}; pi.events.emit("shallow-fork", answer); console.error(answer.create(ctx)); } });');
  const fork = home.print("-e", asks, "--session", file, "/fork-it").stderr.trim();
  assert.equal(parse(fork)[0].parentSession, file);
  const written = readFileSync(fork, "utf8");
  assert.ok(!written.includes("FORGOTTEN"), "the fork holds the past");

  assert.equal(home.printPlain("--session", fork, "Go on").stdout, "done\n");
  assert.ok(readFileSync(fork, "utf8").startsWith(written), "the fork was written again");
  home.printPlain("--session", file, "Go on");
  const [ofFork, ofOriginal] = home.requests();
  assert.deepEqual(asked(ofFork), asked(ofOriginal));
});

test("another extension can make its fork in the destination project, not the source project", () => {
  const { file } = longSession();
  const original = readFileSync(file);
  const target = join(home.root, "destination");
  mkdirSync(target);
  const asks = extension(`pi.registerCommand("fork-it", { handler: async (_, ctx) => {
    const answer = {}; pi.events.emit("shallow-fork", answer);
    console.error(answer.create(ctx, ${JSON.stringify(target)}));
  } });`);
  const run = home.print("-e", asks, "--session", file, "/fork-it");
  assert.equal(run.code, 0, run.stderr);
  const fork = run.stderr.trim();
  assert.deepEqual(home.forks(join(home.sessions, `--${target.slice(1).replaceAll("/", "-")}--`)), [fork]);
  assert.equal(parse(fork)[0].cwd, target);
  assert.equal(parse(fork)[0].parentSession, file);
  assert.doesNotMatch(readFileSync(fork, "utf8"), /FORGOTTEN/);
  assert.deepEqual(readFileSync(file), original);
});

test("/shallow-fork moves the running session to its fork", async () => {
  const { file } = longSession();
  const pi = home.rpc("--session", file);
  const before = { messages: await pi.ask({ type: "get_messages" }), state: await pi.ask({ type: "get_state" }) };
  await pi.ask({ type: "prompt", message: "/shallow-fork" });
  const after = { messages: await pi.ask({ type: "get_messages" }), state: await pi.ask({ type: "get_state" }) };
  await pi.close();

  assert.deepEqual(after.messages, before.messages);
  assert.notEqual(after.state.sessionId, before.state.sessionId);
  for (const same of ["model", "thinkingLevel", "sessionName"]) assert.deepEqual(after.state[same], before.state[same], same);
  assert.equal(parse(after.state.sessionFile)[0].parentSession, file);
  assert.ok(!readFileSync(after.state.sessionFile, "utf8").includes("FORGOTTEN"), "the fork holds the past");
});

test("Pi knows that the last measured size is from before an edit", async () => {
  const session = home.session(ID);
  const big = session.appendMessage(user("Something big"));
  session.appendMessage(assistant([{ type: "text", text: "ok" }], 900_000));
  session.appendContextEdit(big, null);

  const pi = home.rpc("--session", session.getSessionFile()!);
  const before = (await pi.ask({ type: "get_session_stats" })).contextUsage;
  await pi.ask({ type: "prompt", message: "/shallow-fork" });
  const after = (await pi.ask({ type: "get_session_stats" })).contextUsage;
  await pi.close();
  assert.ok(before.tokens < 100_000, `the original counts ${before.tokens}`);
  assert.deepEqual(after, before);
});

test("whatever comes first reaches the fork: several messages, a command, an RPC client's question", async () => {
  const { file } = longSession();
  home.print("--shallow-fork", ID, "/write-down", "First", "Second");
  const [command, first, second] = home.requests();
  assert.deepEqual(command, { commandIn: file });
  assert.equal(first.messages.at(-1).content[0].text, "First");
  assert.deepEqual(second.messages.slice(-3).map((message: any) => message.content[0].text), ["First", "done", "Second"]);

  const pi = home.rpc("--shallow-fork", ID);
  const state = await pi.ask({ type: "get_state" });
  await pi.close();
  assert.equal(state.sessionName, "Long one");
});

test("in the terminal, first messages and their images wait for the fork", async () => {
  longSession();
  writeFileSync(join(home.project, "dot.png"), DOT);
  await home.terminal(2, "--shallow-fork", ID, "@dot.png", "First", "Second");
  const [first, second] = home.requests();
  const { content } = first.messages.at(-1);
  assert.match(content[0].text, /First$/);
  assert.equal(content[1].type, "image");
  assert.match(JSON.stringify(first.messages), /The summary that counts/);
  assert.equal(second.messages.at(-1).content[0].text, "Second");
  assert.equal(second.messages.length, first.messages.length + 2);
});

test("in the terminal, Pi closes when there is no such session", async () => {
  const { code, screen } = await home.terminal(0, "--shallow-fork", "nowhere", "Go on");
  assert.equal(code, 1);
  assert.match(screen, /Error: No session found matching 'nowhere'/);
  assert.deepEqual(home.requests(), []);
});

test("--name, --session-id and --session-dir hold", () => {
  longSession();
  const folder = join(home.root, "elsewhere");
  home.print("--shallow-fork", ID, "--name", "Mine", "--session-id", "chosen", "--session-dir", folder, "Go on");
  const [fork, ...others] = home.forks(folder);
  assert.match(fork!, /_chosen\.jsonl$/);
  assert.deepEqual(others, []);
  assert.equal(parse(fork!).findLast((entry) => entry.type === "session_info").name, "Mine");

  assert.equal(home.print("--shallow-fork", "chosen", "--session-dir", folder, "Go on").code, 0, "a session in that folder is found by its ID");
});

test("a session is found by its path, by its exact ID, and by a beginning that only one has", () => {
  longSession("review");
  const { file } = longSession("review-2");
  const elsewhere = join(home.root, "copy.jsonl");
  copyFileSync(file, elsewhere);
  const sourceOf = (query: string) => {
    const { code, stderr } = home.print("--shallow-fork", query, "Go on");
    assert.equal(code, 0, stderr);
    return parse(home.forks().at(-1)!)[0].parentSession;
  };
  assert.equal(sourceOf(elsewhere), elsewhere);
  assert.match(sourceOf("review"), /_review\.jsonl$/);
  assert.match(sourceOf("review-"), /_review-2\.jsonl$/);
});

test("without a fork, Pi closes with the reason and sends nothing", () => {
  const { file } = longSession("twin-1");
  longSession("twin-2");
  const empty = home.session("empty");
  writeFileSync(empty.getSessionFile()!, `${JSON.stringify(empty.getHeader())}\n`);
  const other = join(home.root, "other.jsonl");
  writeFileSync(other, '{"type":"message"}\n');
  const cases: [string[], RegExp][] = [
    [[other], /^Error: Not a Pi session: .*other\.jsonl$/m],
    [["empty"], /^Error: Nothing to fork yet$/m],
    [["nowhere"], /^Error: No session found matching 'nowhere'$/m],
    [["twin"], /^Error: More than one session matches 'twin'/m],
    [["/nowhere.jsonl"], /^Error: .*\/nowhere\.jsonl/m],
    [["twin-1", "--no-session"], /^Error: .*--no-session/m],
    [["twin-1", "--session", file], /^Error: .*can't be combined/m],
  ];
  for (const [args, reason] of cases) {
    const before = home.forks();
    const { code, stdout, stderr } = home.print("--shallow-fork", ...args, "Go on");
    assert.match(stderr, reason);
    assert.deepEqual({ code, stdout, forks: home.forks(), requests: home.requests() }, { code: 1, stdout: "", forks: before, requests: [] }, args.join(" "));
  }
});

test("when another extension stops the switch, no fork is left", () => {
  longSession();
  const guard = extension('pi.on("session_before_switch", () => ({ cancel: true }));');
  const { code, stderr } = home.print("-e", guard, "--shallow-fork", ID, "Go on");
  assert.match(stderr, /^Error: Another extension stopped the switch/m);
  assert.deepEqual({ code, forks: home.forks(), requests: home.requests() }, { code: 1, forks: [], requests: [] });
});

test("a session that another Pi is writing to is read up to its last whole entry, and left alone", () => {
  const { file } = longSession();
  appendFileSync(file, '{"type":"message","id":"half');
  const original = readFileSync(file);
  assert.equal(home.print("--shallow-fork", ID, "Go on").code, 0);
  assert.ok(readFileSync(file).equals(original), "the original changed");
});
