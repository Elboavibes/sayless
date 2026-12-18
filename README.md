# 🗣️ sayless

**Claude Code, out loud, in plain words. No code. Say less.**

Talk to Claude Code with `/voice` (hold Space). It does the work. **sayless** tells you what it did, out
loud, in two or three plain sentences: no file names, no code, no jargon. Made for vibe coders.

## What you hear

sayless starts silent. Type `/sayless on` in the chat you want to hear: only that chat speaks, so ten
open chats never talk over each other. From then on, at the end of every reply Claude adds one line, like:

> 🔊 I fixed the login button: before, nothing happened when you pressed it; now it takes you to the right page.

sayless reads only that line, with a free natural voice (Microsoft Edge's neural voices, through
[edge-tts](https://github.com/rany2/edge-tts)). The voice follows the language of the line: Italian,
English, Spanish, Portuguese, German and French each have their own, and a multilingual voice covers
the rest.

## Requirements

- macOS
- Claude Code in the terminal or the desktop app
- [uv](https://docs.astral.sh/uv/), for the natural voices:

  ```
  curl -LsSf https://astral.sh/uv/install.sh | sh
  ```

  Without uv, or without internet, sayless falls back to the Mac's own voice.

You don't need any dictation app: type as usual, or talk with `/voice`, Mac Dictation, Handy or
Wispr Flow.

## Install

At the prompt of a Claude Code session in the terminal:

```
/plugin install sayless --marketplace Elboavibes/sayless
```

Answer `y` to add the marketplace, then pick a scope (*user* makes it available in every session).
Installed, it stays silent until you type `/sayless on` in a chat.

From a shell:

```
claude plugin install sayless --marketplace Elboavibes/sayless
```

In the desktop app, where `/plugin` is not available: click **+** next to the prompt box, then
**Plugins**, **Add marketplace** with `Elboavibes/sayless`, then **Add plugin**.

Claude Code may warn that a hook "may approve or rewrite every tool call". It shows that warning
when it can't check what a plugin's code does. sayless never touches tool calls: it adds one instruction to
Claude's system prompt and reads the end of each reply (see *How it works* below).

## Commands

| Command | What it does |
| --- | --- |
| `/sayless on` | turns it on in this chat only (every chat starts silent) |
| `/sayless off` | turns it off in this chat only |
| `/sayless` | switches this chat on or off |
| `/sayless always` | every new chat starts on; `/sayless off` still silences one chat |
| `/sayless always off` | back to the start: new chats are silent until you turn them on |
| `/sayless stop` | stops the line being read |
| `/sayless test` | says a test line |
| `/sayless voices [language]` | lists the voices of a language: `it`, `en`, `es`, `en-GB`… |
| `/sayless voice <name>` | always uses one voice, e.g. `/sayless voice en-US-AndrewNeural`; with no name, back to automatic |
| `/sayless speed <n>` | speed in percent, from -50 to 100; with no number, back to normal |

`/voce` works too. In a chat where sayless is on, the status line shows `🔊 sayless`.

Each chat remembers its own switch, even when it is closed and reopened. The voice and the speed are
the same for every chat.

To remove sayless: `/plugin uninstall sayless`.

## How it works

- In a chat where it is on, sayless adds a short instruction to Claude's system prompt: end each reply with a
  🔊 line, in plain words, at most 60 words, in the language you write in.
- When a reply ends, sayless takes its last 🔊 line (or, if Claude forgot it, the first sentences of
  the reply, without code) and runs `scripts/speak.sh` in the background: edge-tts makes the audio,
  `afplay` plays it. A new reply stops the previous one.
- If edge-tts fails, sayless tries the newest edge-tts, then a multilingual voice, then the Mac's `say`.
  The last run's errors are in `~/.claude/sayless/error.log`.
- Subagents and interrupted replies stay silent.

## Privacy

The text of the 🔊 line is sent to Microsoft's online text-to-speech service (the one Edge uses to read
pages aloud) to make the audio. Nothing else leaves your Mac. edge-tts is an unofficial client of that
service: if Microsoft changes it, sayless uses the Mac voice until edge-tts catches up.

## Roadmap

- Local voices that work offline (Kokoro)
- ElevenLabs, with your own key
- Narration while Claude works

## Development

```
claude plugin validate .
claude plugin test .
sh tests/speak.test.sh
claude --plugin-dir .
```

## License

[MIT](LICENSE)
