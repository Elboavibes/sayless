import type { On } from 'claude-code'
import type { Engine as Eng } from 'claude-code/testing'
import { describe, expect, mock, test } from 'claude-code/testing'
import { clean, looksLikeCode } from '../hooks/clean'
import { detectLanguage, rateArg, spokenLine, voiceFor } from '../hooks/spoken'

describe('clean', () => {
  test('toglie codice, tabelle, link e emoji; tiene la prosa', async () => {
    const md = [
      '## Ecco il punto ✅',
      '',
      'La **PR** è pronta, vedi [la guida](https://x.y/z) e `src/lib/a.ts`.',
      '',
      '```ts',
      'const a = 1',
      '```',
      '',
      '| a | b |',
      '|---|---|',
      '| 1 | 2 |',
      '',
      '- Primo: va *bene*',
      '2. Secondo con `is_available` in `.env.local`',
      '',
      '---',
      'Fine. https://esempio.it/pagina',
    ].join('\n')
    expect(clean(md)).toBe(
      ['Ecco il punto', '', 'La PR è pronta, vedi la guida e.', '', 'Primo: va bene', 'Secondo con is_available in', '', 'Fine.'].join('\n'),
    )
  })

  test('keeps the space before a name that starts with a dot', async () => {
    expect(clean('Il file .env resta tuo , sempre .')).toBe('Il file .env resta tuo, sempre.')
  })

  test('un blocco di codice lasciato aperto non viene letto', async () => {
    expect(clean('Prima.\n```\nsegreto\nmai chiuso')).toBe('Prima.')
  })

  test('looksLikeCode distingue percorsi e comandi dalle parole', async () => {
    expect(looksLikeCode('src/app/page.tsx')).toBe(true)
    expect(looksLikeCode('npm run build')).toBe(true)
    expect(looksLikeCode('--force')).toBe(true)
    expect(looksLikeCode('is_available')).toBe(false)
    expect(looksLikeCode('provisionBooking')).toBe(false)
  })
})

describe('spokenLine', () => {
  test("prende l'ultima riga 🔊 e la pulisce", async () => {
    const a = 'Ho fatto tre cose.\n\n```ts\nx()\n```\n\n🔊 Prima riga vecchia.\n\n🔊 Ho sistemato il **login**: ora il bottone ti porta alla pagina giusta.'
    expect(spokenLine(a)).toBe('Ho sistemato il login: ora il bottone ti porta alla pagina giusta.')
  })
  test('senza riga 🔊 legge al massimo 3 frasi della prosa', async () => {
    expect(spokenLine('Uno. Due! Tre? Quattro.\n\n| a |\n|---|')).toBe('Uno. Due! Tre?')
  })
  test('il ripiego non supera 300 caratteri', async () => {
    expect(spokenLine('parola '.repeat(100)).length).toBeLessThanOrEqual(300)
  })
  test('solo codice: niente da dire', async () => {
    expect(spokenLine('```sh\nnpm run build\n```')).toBe('')
  })
  test('percorsi e comandi nella riga 🔊 spariscono', async () => {
    expect(spokenLine('🔊 Ho cambiato `src/app/page.tsx` e funziona.')).toBe('Ho cambiato e funziona.')
  })
})

describe('lingua e voce', () => {
  test('riconosce italiano, inglese, spagnolo', async () => {
    expect(detectLanguage('Ho sistemato il bottone e adesso funziona come volevi')).toBe('it')
    expect(detectLanguage('I fixed the button and now it works the way you wanted')).toBe('en')
    expect(detectLanguage('He arreglado el botón y ahora funciona como querías')).toBe('es')
  })
  test('frasi vere: italiano con molti "un" e "le" non diventa francese; fr, pt, de riconosciuti', async () => {
    expect(detectLanguage('Un database è come un grande schedario digitale. Serve a conservare le informazioni in ordine, così un programma le ritrova e le aggiorna in un attimo.')).toBe('it')
    expect(detectLanguage("J'ai corrigé le bouton de connexion et maintenant il fonctionne comme tu voulais.")).toBe('fr')
    expect(detectLanguage('Eu corrigi o botão de login e agora ele funciona do jeito que você queria.')).toBe('pt')
    expect(detectLanguage('Ich habe den Login-Button repariert und jetzt funktioniert er so, wie du wolltest.')).toBe('de')
  })
  test('testo troppo corto o ignoto → other → voce multilingue', async () => {
    expect(detectLanguage('ok')).toBe('other')
    expect(voiceFor('other')).toBe('en-US-AvaMultilingualNeural')
    expect(voiceFor('it')).toBe('it-IT-IsabellaNeural')
  })
  test('rateArg', async () => {
    expect(rateArg(0)).toBe('+0%')
    expect(rateArg(15)).toBe('+15%')
    expect(rateArg(-20)).toBe('-20%')
  })
})

const KEYBOARD = { origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 80 } } as const

type Run = { argv: readonly string[]; env: Readonly<Record<string, string>> }

/** Which chat the engine says it is: a test switches `chat.id` to stand for another chat. */
type Chat = { id: string }

type Engine = { runs: Run[]; toasts: string[]; chat: Chat }

/** Stands for the engine beneath the mod: records every process the mod runs and every toast. */
function engine(on: On, chat: Chat = { id: 'chat-A' }): Engine {
  mock.store(on)
  const runs: Run[] = []
  const toasts: string[] = []
  on('process.run', async (_$, e) => {
    runs.push({ argv: e.argv, env: e.init?.env ?? {} })
    return { value: { exitCode: 0, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })
  on('session.id', async () => ({ value: chat.id }))
  on('session.start', async (_$, e) => ({ cwd: e.cwd }))
  on('command.register', async (_$, e) => ({ value: { command: e.name } }))
  on('turn.complete', async () => ({ text: '' }))
  on('ui.status', async () => ({ value: undefined }))
  on('ui.toast', async (_$, e) => {
    toasts.push(e.text)
    return { value: undefined }
  })
  on('prompt.compose', async () => ({ sections: [{ id: 'base', text: 'base', scope: 'shared' as const }] }))
  return { runs, toasts, chat }
}

/** The runs of speak.sh that say something. */
const spoken = (runs: Run[]): Run[] =>
  runs.filter(r => r.argv.some(a => a.endsWith('scripts/speak.sh')) && r.argv[r.argv.length - 1] === 'say')

const turn = (answer: string, extra: Record<string, unknown> = {}) =>
  ({ answer, reason: 'answer', isAborted: false, durationMs: 1, turnId: 't1', ...extra }) as const

const COMPOSE = {
  model: 'claude-opus-5-5',
  promptModel: 'claude-opus-5-5',
  surfaces: ['terminal'],
  tools: [],
  outputStyle: null,
  traits: [],
} as const

const REPLY = 'Fatto.\n\n🔊 Ho sistemato il bottone del login.'

const START = { cwd: '/tmp/progetto', surface: 'terminal', isInteractive: true } as const

describe('turn.complete', () => {
  test('dice la riga 🔊 con la voce della sua lingua', async ($, on) => {
    const { runs } = engine(on)
    await $.command.run({ command: 'sayless', args: 'on', ...KEYBOARD })
    await $.turn.complete(turn(REPLY))
    const said = spoken(runs)
    expect(said.length).toBe(1)
    expect(said[0]?.env.SAYLESS_TEXT).toBe('Ho sistemato il bottone del login.')
    expect(said[0]?.env.SAYLESS_VOICE).toBe('it-IT-IsabellaNeural')
    expect(said[0]?.env.SAYLESS_RATE).toBe('+0%')
  })

  test('i subagent e i turni interrotti non parlano', async ($, on) => {
    const { runs } = engine(on)
    await $.command.run({ command: 'sayless', args: 'on', ...KEYBOARD })
    await $.turn.complete(turn(REPLY, { agentId: 'a1' }))
    await $.turn.complete(turn(REPLY, { reason: 'aborted', isAborted: true }))
    expect(spoken(runs).length).toBe(0)
  })

  test('spenta non parla', async ($, on) => {
    const { runs } = engine(on)
    await $.command.run({ command: 'sayless', args: 'on', ...KEYBOARD })
    await $.command.run({ command: 'sayless', args: 'off', ...KEYBOARD })
    await $.turn.complete(turn(REPLY))
    expect(spoken(runs).length).toBe(0)
  })

  test('voce e velocità scelte a mano', async ($, on) => {
    const { runs } = engine(on)
    await $.command.run({ command: 'sayless', args: 'on', ...KEYBOARD })
    await $.command.run({ command: 'sayless', args: 'voice en-US-AndrewNeural', ...KEYBOARD })
    await $.command.run({ command: 'sayless', args: 'speed 20', ...KEYBOARD })
    runs.length = 0
    await $.turn.complete(turn(REPLY))
    const said = spoken(runs)
    expect(said[0]?.env.SAYLESS_VOICE).toBe('en-US-AndrewNeural')
    expect(said[0]?.env.SAYLESS_RATE).toBe('+20%')
  })
})

describe('/sayless', () => {
  test('velocità fuori scala', async ($, on) => {
    engine(on)
    const r = await $.command.run({ command: 'sayless', args: 'speed 500', ...KEYBOARD })
    expect(r.text).toContain('between -50 and 100')
  })

  test('/voce off funziona come /sayless off, il comando nudo riaccende', async ($, on) => {
    const { runs } = engine(on)
    await $.command.run({ command: 'voce', args: 'on', ...KEYBOARD })
    const off = await $.command.run({ command: 'voce', args: 'off', ...KEYBOARD })
    expect(off.text).toContain('off')
    await $.turn.complete(turn(REPLY))
    expect(spoken(runs).length).toBe(0)
    const back = await $.command.run({ command: 'sayless', args: '', ...KEYBOARD })
    expect(back.text).toContain('on')
    await $.turn.complete(turn(REPLY))
    expect(spoken(runs).length).toBe(1)
  })

  test('argomento sconosciuto spiega l\'uso', async ($, on) => {
    engine(on)
    const r = await $.command.run({ command: 'sayless', args: 'boh', ...KEYBOARD })
    expect(r.text).toContain('Usage:')
  })
})

describe('prompt.compose', () => {
  test('accesa: aggiunge per ultima la sezione della riga 🔊', async ($, on) => {
    engine(on)
    await $.command.run({ command: 'sayless', args: 'on', ...KEYBOARD })
    const r = await $.prompt.compose(COMPOSE)
    const last = r.sections[r.sections.length - 1]
    expect(last?.id).toBe('sayless:spoken-line')
    expect(last?.scope).toBe('session')
    expect(last?.text).toContain('🔊')
  })

  test('spenta: nessuna sezione', async ($, on) => {
    engine(on)
    await $.command.run({ command: 'sayless', args: 'off', ...KEYBOARD })
    const r = await $.prompt.compose(COMPOSE)
    expect(r.sections.some(s => s.id === 'sayless:spoken-line')).toBe(false)
  })
})

const hasSection = async ($: Eng): Promise<boolean> =>
  (await $.prompt.compose(COMPOSE)).sections.some(s => s.id === 'sayless:spoken-line')

describe('una chat alla volta', () => {
  test('appena installata è muta: niente voce e niente sezione 🔊', async ($, on) => {
    const { runs } = engine(on)
    await $.turn.complete(turn(REPLY))
    expect(spoken(runs).length).toBe(0)
    expect(await hasSection($)).toBe(false)
  })

  test('/sayless on accende solo la chat dove lo scrivi', async ($, on) => {
    const { runs, chat } = engine(on)
    const r = await $.command.run({ command: 'sayless', args: 'on', ...KEYBOARD })
    expect(r.text).toContain('this chat')
    await $.turn.complete(turn(REPLY))
    expect(spoken(runs).length).toBe(1)
    expect(await hasSection($)).toBe(true)

    chat.id = 'chat-B'
    await $.turn.complete(turn(REPLY))
    expect(spoken(runs).length).toBe(1)
    expect(await hasSection($)).toBe(false)

    chat.id = 'chat-A'
    await $.turn.complete(turn(REPLY))
    expect(spoken(runs).length).toBe(2)
  })

  test('/sayless off in una chat non spegne le altre', async ($, on) => {
    const { runs, chat } = engine(on)
    await $.command.run({ command: 'sayless', args: 'on', ...KEYBOARD })
    chat.id = 'chat-B'
    await $.command.run({ command: 'sayless', args: 'on', ...KEYBOARD })
    await $.command.run({ command: 'sayless', args: 'off', ...KEYBOARD })
    await $.turn.complete(turn(REPLY))
    expect(spoken(runs).length).toBe(0)
    chat.id = 'chat-A'
    await $.turn.complete(turn(REPLY))
    expect(spoken(runs).length).toBe(1)
  })

  test('/sayless nudo alterna solo la chat corrente', async ($, on) => {
    const { chat } = engine(on)
    await $.command.run({ command: 'sayless', args: '', ...KEYBOARD })
    expect(await hasSection($)).toBe(true)
    chat.id = 'chat-B'
    expect(await hasSection($)).toBe(false)
    await $.command.run({ command: 'sayless', args: '', ...KEYBOARD })
    expect(await hasSection($)).toBe(true)
    await $.command.run({ command: 'sayless', args: '', ...KEYBOARD })
    expect(await hasSection($)).toBe(false)
    chat.id = 'chat-A'
    expect(await hasSection($)).toBe(true)
  })

  test('/sayless always: le chat nuove partono accese; off ne zittisce una; always off torna a mano', async ($, on) => {
    const { runs, chat } = engine(on)
    const r = await $.command.run({ command: 'sayless', args: 'always', ...KEYBOARD })
    expect(r.text).toContain('every new chat')
    chat.id = 'chat-B'
    await $.turn.complete(turn(REPLY))
    expect(spoken(runs).length).toBe(1)

    await $.command.run({ command: 'sayless', args: 'off', ...KEYBOARD })
    await $.turn.complete(turn(REPLY))
    expect(spoken(runs).length).toBe(1)

    chat.id = 'chat-A'
    await $.command.run({ command: 'sayless', args: 'on', ...KEYBOARD })
    await $.command.run({ command: 'sayless', args: 'always off', ...KEYBOARD })
    chat.id = 'chat-C'
    expect(await hasSection($)).toBe(false)
    chat.id = 'chat-A'
    expect(await hasSection($)).toBe(true)
  })

  test('/voce sempre è lo stesso di /sayless always', async ($, on) => {
    const { chat } = engine(on)
    await $.command.run({ command: 'voce', args: 'sempre', ...KEYBOARD })
    chat.id = 'chat-Z'
    expect(await hasSection($)).toBe(true)
  })

  test('la prima volta in assoluto spiega come accenderla, poi mai più', async ($, on) => {
    const { toasts } = engine(on)
    await $.session.start(START)
    expect(toasts.length).toBe(1)
    expect(toasts[0]).toContain('/sayless on')
    await $.session.start(START)
    expect(toasts.length).toBe(1)
  })

  test('ricorda al massimo 200 chat: la più vecchia torna muta', async ($, on) => {
    const { chat } = engine(on)
    for (let i = 0; i <= 200; i++) {
      chat.id = `chat-${i}`
      await $.command.run({ command: 'sayless', args: 'on', ...KEYBOARD })
    }
    chat.id = 'chat-0'
    expect(await hasSection($)).toBe(false)
    chat.id = 'chat-1'
    expect(await hasSection($)).toBe(true)
    chat.id = 'chat-200'
    expect(await hasSection($)).toBe(true)
  })
})
