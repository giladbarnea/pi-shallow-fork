![A row of cubes. Only the latest one forks off](https://raw.githubusercontent.com/giladbarnea/pi-shallow-fork/main/assets/cubes.svg)

<div align="center">

# Shallow Fork

> **A fork that leaves the past behind.**

[![Pi extension](https://shieldcn.dev/badge/pi-extension.svg?variant=secondary)](https://github.com/earendil-works/pi)
[![npm version](https://shieldcn.dev/npm/%40giladbarnea%2Fpi-shallow-fork.svg?variant=secondary)](https://www.npmjs.com/package/@giladbarnea/pi-shallow-fork)
[![CI tests](https://shieldcn.dev/github/ci/giladbarnea/pi-shallow-fork.svg?workflow=test.yml&branch=main&variant=secondary)](https://github.com/giladbarnea/pi-shallow-fork/actions/workflows/test.yml)
[![Pi 1.10 and 1.11](https://shieldcn.dev/badge/Pi-1.10_%7C_1.11.svg?variant=secondary)](https://github.com/earendil-works/pi)
[![zero dependencies](https://shieldcn.dev/badge/zero_dependencies.svg?variant=secondary)](https://github.com/giladbarnea/pi-shallow-fork/blob/main/package.json)
[![TypeScript](https://shieldcn.dev/badge/typescript.svg?logo=typescript&variant=secondary)](https://www.typescriptlang.org/)
[![MIT license](https://shieldcn.dev/github/license/giladbarnea/pi-shallow-fork.svg?variant=secondary)](https://github.com/giladbarnea/pi-shallow-fork/blob/main/LICENSE)

`pi --fork` copies the whole session file, including everything that compactions and context edits took away from the model long ago. A shallow fork copies only what the model still sees. The original stays as it is.

</div>

---

## Install

```sh
pi install npm:@giladbarnea/pi-shallow-fork
```

Pi 1.10 & 1.11 · zero config.

---

## One flag, one command

| You type | What happens |
|---|---|
| `pi --shallow-fork <session>` | Opens a shallow fork in the current folder. |
| `pi --shallow-fork <session> "do this"` | The same, and your message goes to the fork. |
| `pi -p --shallow-fork <session> "do this"` | Prints the answer and exits. |
| `/shallow-fork` | Moves you from the running session to its shallow fork, like `/clone` does with a full copy. |

`<session>` is a session ID, the beginning of one, or a file path. `--name`, `--session-id` and `--session-dir` work as they do with `--fork`.

---

## Long sessions are fast again

Pi keeps every message a session ever had, so one that runs for weeks gets slow. This one has eight compactions behind it:

| | `pi --fork` | `pi --shallow-fork` |
|---|---|---|
| Session file | 261 MB | **6 MB** |
| Ready for you | 14 s | **5 s** |
| A key shows up after | 56 ms | **6 ms** |
| Ten rounds of tool calls | 6.5 s | **2.3 s** |
| `Ctrl+O` | 5 s | **0.1 s** |

A real session on Pi 1.11.0 with 36 extensions and a scripted model, middle of three runs. Of 68 sessions of 60 MB and more, half came out at least 30 times smaller. Two hardly shrank: the model still sees all their images.

---

## The model carries on

- **Same start:** the fork opens with the messages, model, thinking level and tools of the original. So the prompt cache hits as after `pi --fork`.
- **The original is only read:** it can be open in another Pi. The fork gets what is saved at that moment.

---

## What stays behind

- **What extensions saved:** a todo list, plan mode, values that Code Mode scripts stored. An agent forked in the middle of planning still reads that it is planning, but plan mode is off. Only what an extension keeps inside a message comes along with it.
- **Old messages, on screen too:** you see what the model sees, and an edited message shows its edited text. For the rest, open the original.
- **Folded originals:** the agent can't restore in the fork what it edited away before.
- **The way back:** rewind the fork to before its last compaction, and the model gets neither the older messages nor their summary. Use the original for that.
- **Other branches and bookmarks** of `/tree`.
- **Past costs:** the footer counts only the messages that came along.

---

## Good to know

- **Forks grow too:** when one gets long and slow, fork it again.
- **An unknown ID** closes Pi with the reason, and your message isn't sent anywhere.
- **Commands of other extensions,** like `/plan`, don't work as the first message in the terminal: Pi shows an error. Type them once the fork is open. With `-p` they work.

### Works well with

- [`@giladbarnea/pi-custom-footer`](https://github.com/giladbarnea/custom-footer): the one exception to what stays behind. Its notes on loaded skills come along, so it still lists them in the fork.
- [`@giladbarnea/pi-self-edit-context`](https://github.com/giladbarnea/pi-self-edit-context): the agent folds what it no longer needs, and the session file keeps every original. A shallow fork starts without them.

---

## Development

```sh
npm ci
npm test
```

The tests run real Pi processes in throwaway homes on a scripted model, and compare what the model is asked with what it is asked after `pi --fork`.
