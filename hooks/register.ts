import type { EngineInterface, Register } from 'claude-code'
import { detectLanguage, rateArg, spokenLine, voiceFor, type Lang } from './spoken'

// Keys in $.store (they survive across sessions).
const CHATS = 'chats' // Record<chat id, boolean>: the chats switched on or off by hand, oldest first
const ALWAYS = 'always' // boolean: chats nobody switched start on; absent = off
const WELCOMED = 'welcomed' // boolean: the first-run hint was shown
const VOICE = 'voice' // string: an edge-tts voice; absent or empty = follow each reply's language
const RATE = 'rate' // number: speed in percent, -50..100; absent = 0
const MAX_CHATS = 200 // chats remembered; past it the oldest forgets its switch

const SECTION_ID = 'sayless:spoken-line'
const SECTION = [
  'sayless is on: the person listens to a short spoken summary of each reply.',
  'End every reply with one final line that starts with "🔊 " followed by two or three short sentences,',
  'at most 60 words, in the language the person writes in: what you did or found, why it matters,',
  'and what you need from them, if anything.',
  'Write it for someone who does not read code: no file names, paths, commands, code, URLs or jargon;',
  'when a technical idea matters, explain it with an everyday comparison.',
  'Only that line is read aloud; write the rest of the reply as you normally would.',
].join(' ')

const USAGE =
  'Usage: /sayless [on | off | always [off] | stop | test | voice <name> | voices [language] | speed <-50..100>]'
const DESCRIPTION =
  'Spoken summaries in this chat: on, off, always [off], stop, test, voice <name>, voices [language], speed <n>'
const ARGUMENT_HINT = '[on|off|always [off]|stop|test|voice <name>|voices [lang]|speed <n>]'
const WELCOME = 'sayless is installed and silent. Type /sayless on in the chat you want to hear.'
const FAILED = 'sayless: that did not work. Try /sayless test, or see ~/.claude/sayless/error.log.'
const TEST_LINE = "Hi, this is sayless. From now on I'll tell you what I did, out loud."

// Where uv and Homebrew usually live, for an engine started with a short PATH.
const LIST_VOICES = [
  'PATH="$PATH:$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin"',
  'if command -v edge-tts >/dev/null 2>&1; then edge-tts --list-voices; else uvx --quiet edge-tts --list-voices; fi',
].join('\n')

// Order of preference among the Mac's Italian voices (Premium > Enhanced > base).
const MAC_PREFERRED = ['federica', 'alice', 'emma', 'paola', 'luca']

// Module state: starts over at each reload, which is fine for both.
let macItalian: string | undefined // best Italian Mac voice, '' when none; undefined = not looked up yet
let lastLang: Exclude<Lang, 'other'> = 'en'

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const started = await next(e)
    await $.command.register({ name: 'sayless', description: DESCRIPTION, argumentHint: ARGUMENT_HINT, immediate: true })
    await $.command.register({ name: 'voce', description: DESCRIPTION, argumentHint: ARGUMENT_HINT, immediate: true })
    await showStatus($)
    if (e.isInteractive && (await $.store.get(WELCOMED)) !== true) {
      $.ui.toast(WELCOME)
      await $.store.set(WELCOMED, true)
    }
    return started
  })

  // At the end of a main-thread answer, say its 🔊 line.
  on('turn.complete', async ($, e, next) => {
    const done = await next(e)
    if (e.agentId !== undefined || e.reason !== 'answer' || e.isAborted) return done
    if (!(await isOn($))) return done
    const text = spokenLine(e.answer)
    if (text !== '') await speak($, text)
    return done
  }).catch(($, e, next) => next(e))

  // While on, ask the model for the 🔊 line.
  on('prompt.compose', async ($, e, next) => {
    const composed = await next(e)
    if (e.traits.includes('teammate') || e.traits.includes('analysis')) return composed
    if (!(await isOn($))) return composed
    const sections = composed.sections.filter(s => s.id !== SECTION_ID)
    return { sections: [...sections, { id: SECTION_ID, text: SECTION, scope: 'session' as const }] }
  }).catch(($, e, next) => next(e))

  on('command.run', { command: 'sayless' }, async ($, e) => command($, e.args)).catch(async () => ({ text: FAILED }))
  on('command.run', { command: 'voce' }, async ($, e) => command($, e.args)).catch(async () => ({ text: FAILED }))
}

async function command($: EngineInterface, args: string): Promise<{ text: string }> {
  const [action = '', ...rest] = args.trim().split(/\s+/)
  const arg = rest.join(' ').trim()
  switch (action.toLowerCase()) {
    case '':
      return setChat($, !(await isOn($)))
    case 'on':
      return setChat($, true)
    case 'off':
      return setChat($, false)
    case 'always':
    case 'sempre':
      if (arg === '' || arg.toLowerCase() === 'on') return setAlways($, true)
      if (arg.toLowerCase() === 'off') return setAlways($, false)
      return { text: USAGE }
    case 'stop':
      await stop($)
      return { text: 'Stopped.' }
    case 'test':
    case 'prova': {
      const voice = (await chosenVoice($)) || voiceFor('en')
      await speak($, TEST_LINE, voice)
      return { text: `Speaking a test line with ${voice}.` }
    }
    case 'voice':
    case 'voce': {
      if (arg === '') {
        await $.store.delete(VOICE)
        return { text: 'Voice back to automatic: it follows the language of each reply.' }
      }
      await $.store.set(VOICE, arg)
      await speak($, `This is ${arg.replace(/Neural$/, '')}.`, arg)
      return { text: `Voice set to ${arg}. /sayless voice with no name goes back to automatic.` }
    }
    case 'voices':
    case 'voci':
      return { text: await listVoices($, arg) }
    case 'speed':
    case 'velocita':
    case 'velocità': {
      if (arg === '') {
        await $.store.delete(RATE)
        return { text: 'Speed back to normal.' }
      }
      const n = Number(arg)
      if (!Number.isFinite(n) || n < -50 || n > 100) {
        return { text: 'Speed is a percentage between -50 and 100 (0 is normal).' }
      }
      await $.store.set(RATE, Math.round(n))
      await speak($, `Now I speak at ${rateArg(n)}.`)
      return { text: `Speed set to ${rateArg(n)}.` }
    }
    default:
      return { text: USAGE }
  }
}

/** Switches sayless on or off in this chat only. */
async function setChat($: EngineInterface, on: boolean): Promise<{ text: string }> {
  const id = await $.session.id()
  const chats = await readChats($)
  delete chats[id]
  chats[id] = on // last = newest
  const ids = Object.keys(chats)
  for (const old of ids.slice(0, Math.max(0, ids.length - MAX_CHATS))) delete chats[old]
  await $.store.set(CHATS, chats)
  if (!on) await stop($)
  await showStatus($)
  return {
    text: on
      ? 'sayless is on in this chat: each reply ends with a short spoken summary. Other chats are not affected. /sayless off turns it off here.'
      : 'sayless is off in this chat. /sayless on turns it back on here.',
  }
}

/** Whether chats nobody switched by hand start on. */
async function setAlways($: EngineInterface, always: boolean): Promise<{ text: string }> {
  await $.store.set(ALWAYS, always)
  await showStatus($)
  return {
    text: always
      ? 'sayless now starts on in every new chat. /sayless off silences one chat; /sayless always off goes back to switching it on chat by chat.'
      : 'New chats start silent again: type /sayless on in the chat you want to hear. Chats you already switched keep their setting.',
  }
}

/** On in this chat: its own switch if someone flipped it, otherwise the always setting. */
async function isOn($: EngineInterface): Promise<boolean> {
  const own = (await readChats($))[await $.session.id()]
  if (own !== undefined) return own
  return (await $.store.get(ALWAYS)) === true
}

async function readChats($: EngineInterface): Promise<Record<string, boolean>> {
  const v = await $.store.get(CHATS)
  const chats: Record<string, boolean> = {}
  if (v !== null && typeof v === 'object' && !Array.isArray(v)) {
    for (const [id, on] of Object.entries(v)) if (typeof on === 'boolean') chats[id] = on
  }
  return chats
}

async function chosenVoice($: EngineInterface): Promise<string> {
  const v = await $.store.get(VOICE)
  return typeof v === 'string' ? v.trim() : ''
}

async function chosenRate($: EngineInterface): Promise<number> {
  const v = await $.store.get(RATE)
  return typeof v === 'number' && Number.isFinite(v) ? v : 0
}

async function showStatus($: EngineInterface): Promise<void> {
  $.ui.status((await isOn($)) ? '🔊 sayless' : undefined)
}

/** Starts speaking `text` in the background (returns at once); what was playing stops. */
async function speak($: EngineInterface, text: string, voice?: string): Promise<void> {
  const lang = detectLanguage(text)
  if (lang !== 'other') lastLang = lang
  const chosen = voice ?? ((await chosenVoice($)) || voiceFor(lang))
  const env = {
    SAYLESS_TEXT: text,
    SAYLESS_VOICE: chosen,
    SAYLESS_RATE: rateArg(await chosenRate($)),
    SAYLESS_MACVOICE: lang === 'it' ? await macItalianVoice($) : '',
  }
  try {
    await $.process.run(['/bin/sh', `${$.plugin.root}/scripts/speak.sh`, 'say'], { env, timeoutMs: 10_000 })
  } catch (err) {
    $.ui.toast(`sayless: couldn't speak (${err instanceof Error ? err.message : String(err)})`)
  }
}

async function stop($: EngineInterface): Promise<void> {
  try {
    await $.process.run(['/bin/sh', `${$.plugin.root}/scripts/speak.sh`, 'stop'], { timeoutMs: 5_000 })
  } catch {
    // nothing to stop
  }
}

/** The edge-tts voices of a language (`it`, `en-GB`…), at most 20. */
async function listVoices($: EngineInterface, arg: string): Promise<string> {
  const prefix = (arg || lastLang).toLowerCase()
  try {
    const { stdout } = await $.process.run(['/bin/sh', '-c', LIST_VOICES], { timeoutMs: 30_000 })
    const voices = stdout
      .split('\n')
      .map(line => line.trim().split(/\s+/))
      .filter(([name]) => name !== undefined && /^[a-z]{2,3}-[A-Za-z]+-.+Neural$/.test(name) && name.toLowerCase().startsWith(`${prefix}-`))
      .map(([name, gender]) => `  ${name}${gender ? ` (${gender})` : ''}`)
    if (voices.length === 0) {
      return `No voices found for "${prefix}". Try a language code like it, en, es, fr, de, pt (needs internet and uv).`
    }
    const shown = voices.slice(0, 20)
    const more = voices.length > shown.length ? `\n  …and ${voices.length - shown.length} more` : ''
    return `Voices for "${prefix}" (pick one with /sayless voice <name>):\n${shown.join('\n')}${more}`
  } catch {
    return "Couldn't fetch the voice list: it needs internet and uv (https://docs.astral.sh/uv/)."
  }
}

/** The best Italian voice installed on the Mac, for the offline fallback; '' when none. */
async function macItalianVoice($: EngineInterface): Promise<string> {
  if (macItalian !== undefined) return macItalian
  try {
    const { stdout } = await $.process.run(['say', '-v', '?'], { timeoutMs: 5_000 })
    const names = new Set<string>()
    for (const line of stdout.split('\n')) {
      const m = /^(.*?)\s+it_IT\s/.exec(line)
      const name = m?.[1]?.trim().replace(/\s*\(Italiano \(Italia\)\)\s*$/, '').trim()
      if (name) names.add(name)
    }
    macItalian = rankMac([...names])[0] ?? ''
  } catch {
    macItalian = ''
  }
  return macItalian
}

function rankMac(voices: string[]): string[] {
  const score = (v: string): number => {
    const l = v.toLowerCase()
    let p = l.includes('premium') ? 200 : l.includes('enhanced') ? 100 : 0
    const i = MAC_PREFERRED.findIndex(n => l.startsWith(n))
    if (i >= 0) p += (MAC_PREFERRED.length - i) * 10
    return p
  }
  return [...voices].sort((a, b) => score(b) - score(a) || a.localeCompare(b))
}
