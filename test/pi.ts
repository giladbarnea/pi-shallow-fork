// Runs the installed Pi with this extension and a local model, in a home of its own.
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { SessionManager } from "@earendil-works/pi-coding-agent";

const path = (relative: string) => fileURLToPath(new URL(relative, import.meta.url));
const CLI = path("../node_modules/@earendil-works/pi-coding-agent/dist/bundle/cli.js");
const PLAIN = ["-ne", "-e", path("./scripted-model.ts")];
const FLAGS = [...PLAIN, "-e", path("../index.ts")];

export type Run = { code: number | null; stdout: string; stderr: string };

export class Home {
  readonly root = realpathSync(mkdtempSync(join(tmpdir(), "shallow-fork-")));
  readonly project = join(this.root, "project");
  readonly sessions = join(this.root, "agent", "sessions");
  readonly #requests = join(this.root, "requests.jsonl");
  readonly #env = {
    PATH: process.env.PATH, HOME: this.root, PI_CODING_AGENT_DIR: join(this.root, "agent"),
    PI_OFFLINE: "1", PI_TELEMETRY: "0", REQUESTS: this.#requests,
  };

  constructor() {
    mkdirSync(this.project);
  }

  remove(): void {
    rmSync(this.root, { recursive: true, force: true });
  }

  /** A new session of another project, saved where Pi saves it. */
  session(id: string): SessionManager {
    return SessionManager.create("/", join(this.sessions, "--elsewhere--"), { id });
  }

  /** `pi -p`, and what it wrote. */
  print(...args: string[]): Run {
    return this.printPlain(...FLAGS.slice(PLAIN.length), ...args);
  }

  /** The same without this extension. */
  printPlain(...args: string[]): Run {
    const { status, stdout, stderr } = spawnSync(process.execPath, [CLI, ...PLAIN, "-p", ...args], {
      cwd: this.project, env: this.#env, input: "", encoding: "utf8", timeout: 60_000,
    });
    return { code: status, stdout, stderr };
  }

  /** Pi's terminal UI, in a terminal that Python provides. Ends when the model got as many requests as named, or by itself. */
  async terminal(requests: number, ...args: string[]): Promise<{ code: number | null; screen: string }> {
    const script = "import os, pty, sys; sys.exit(os.waitstatus_to_exitcode(pty.spawn(sys.argv[1:])))";
    const child = spawn("python3", ["-c", script, process.execPath, CLI, ...FLAGS, ...args], { cwd: this.project, env: { ...this.#env, TERM: "xterm-256color" }, stdio: ["pipe", "pipe", "ignore"] });
    let screen = "";
    child.stdout.setEncoding("utf8").on("data", (chunk: string) => { screen += chunk; });
    const exited = new Promise<number | null>((done) => child.once("exit", done));
    const answered = setInterval(() => {
      if (requests > 0 && existsSync(this.#requests) && parse(this.#requests).length >= requests) child.kill();
    }, 100);
    const code = await exited;
    clearInterval(answered);
    return { code, screen };
  }

  /** A Pi that takes RPC commands one at a time. `ask` gives the response of each. */
  rpc(...args: string[]): { ask(command: object): Promise<any>; close(): Promise<void> } {
    const child = spawn(process.execPath, [CLI, ...FLAGS, "--mode", "rpc", ...args], { cwd: this.project, env: this.#env, stdio: ["pipe", "pipe", "ignore"] });
    const exited = new Promise<void>((done) => child.once("exit", () => done()));
    const lines: any[] = [];
    let output = "", wake = () => {};
    child.stdout.setEncoding("utf8").on("data", (chunk: string) => {
      const parts = (output + chunk).split("\n");
      output = parts.pop()!;
      lines.push(...parts.map((line) => JSON.parse(line)));
      wake();
    });
    let asked = 0;
    return {
      async ask(command) {
        const id = String(++asked);
        child.stdin.write(`${JSON.stringify({ ...command, id })}\n`);
        while (true) {
          const response = lines.find((line) => line.type === "response" && line.id === id);
          if (response) return response.data;
          await Promise.race([new Promise<void>((done) => { wake = done; }), exited.then(() => { throw new Error(`Pi closed before it answered ${JSON.stringify(command)}`); })]);
        }
      },
      async close() {
        child.stdin.end();
        await exited;
      },
    };
  }

  /** What the model was asked since the last call. */
  requests(): any[] {
    if (!existsSync(this.#requests)) return [];
    const requests = parse(this.#requests);
    rmSync(this.#requests);
    return requests;
  }

  /** The files of the sessions that belong to the project, newest last. */
  forks(folder = join(this.sessions, `--${this.project.slice(1).replaceAll("/", "-")}--`)): string[] {
    return existsSync(folder) ? readdirSync(folder).sort().map((name) => join(folder, name)) : [];
  }
}

export const parse = (file: string): any[] => readFileSync(file, "utf8").trimEnd().split("\n").map((line) => JSON.parse(line));
