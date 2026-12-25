![Dark layers of ground, and one thin lit layer lifted off the top](https://raw.githubusercontent.com/giladbarnea/pi-shallow-fork/main/assets/layers.svg)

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

`pi --fork` copies the whole session file, including everything that compactions and context edits took away from the model long ago. A shallow fork copies what the model still sees, and the records your extensions saved. The original stays as it is.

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
| Session file | 258 MB | **10 MB** |
| Ready for you | 17 s | **5 s** |
| A key shows up after | 55 ms | **4 ms** |
| Ten rounds of tool calls | 7.9 s | **2.5 s** |
| `Ctrl+O` | 6 s | **0.1 s** |

A real session on Pi 1.11.0 with 36 extensions and a scripted model, middle of three runs. Others of 60 MB and more came out 5 to 45 times smaller.

---

## The model carries on

- **Same request:** the fork's messages, model, thinking level and tools are the ones the original would send. So the prompt cache hits as after `pi --fork`.
- **Saved records come along:** all that extensions saved on this branch as entries of their own (`pi.appendEntry`), such as plan mode or the values that Code Mode scripts stored.
- **The original is only read:** it can be open in another Pi. The fork gets what is saved at that moment.

---

## What stays behind

- **Old messages, on screen too:** you see what the model sees, and an edited message shows its edited text. For the rest, open the original.
- **Folded originals:** the agent can't restore in the fork what it edited away before.
- **Extension data inside old messages:** some extensions keep their state in tool results or in messages of their own. It stays behind with them, so such an extension can start empty or repeat a notice.
- **The way back:** rewind the fork to before its last compaction, and the model gets neither the older messages nor their summary. Use the original for that.
- **Other branches and bookmarks** of `/tree`.
- **Past costs:** the footer counts only the messages that came along.

---

## Good to know

- **Forks grow too:** when one gets long and slow, fork it again.
- **A size to expect:** an extension that saves a lot makes the fork larger, because all its records come along.
- **An unknown ID** closes Pi with the reason, and your message isn't sent anywhere.
- **Commands of other extensions,** like `/plan`, don't work as the first message in the terminal: Pi shows an error. Type them once the fork is open. With `-p` they work.

### Works well with

- [`@giladbarnea/pi-self-edit-context`](https://github.com/giladbarnea/pi-self-edit-context): the agent folds what it no longer needs, and the session file keeps every original. A shallow fork starts without them.

---

## Development

```sh
npm ci
npm test
```

The tests run real Pi processes in throwaway homes on a scripted model, and compare what the model is asked with what it is asked after `pi --fork`.
