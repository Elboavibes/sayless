import { clean } from './clean'

/** The mark that starts the line Claude writes to be read aloud. */
export const SPOKEN_MARK = '🔊'

/** Longest spoken line kept, a guard against a runaway line. */
const MAX_LINE = 600
/** Longest fallback read when the reply has no 🔊 line. */
const MAX_FALLBACK = 300
const FALLBACK_SENTENCES = 3

/**
 * What to say for a reply: its last line that starts with 🔊, cleaned of
 * Markdown and code; without one, the first sentences of its prose.
 * Empty when there is nothing worth hearing (a reply made only of code).
 */
export function spokenLine(answer: string): string {
  const lines = answer.split(/\r?\n/)
  for (let i = lines.length - 1; i >= 0; i--) {
    // Tolerate a mark wrapped in Markdown: "> 🔊", "- 🔊", "**🔊**".
    const line = (lines[i] ?? '').replace(/^[\s>*_\-]+/, '')
    if (!line.startsWith(SPOKEN_MARK)) continue
    const text = oneLine(clean(line.slice(SPOKEN_MARK.length).replace(/^[\s*_:]+/, '')))
    if (text !== '') return cut(text, MAX_LINE)
  }
  return fallback(answer)
}

function fallback(answer: string): string {
  const prose = oneLine(clean(answer))
  if (prose === '') return ''
  const sentences = prose.match(/[^.!?]+[.!?]+(?=\s|$)|[^.!?]+$/g) ?? [prose]
  const text = sentences
    .slice(0, FALLBACK_SENTENCES)
    .map(s => s.trim())
    .filter(s => s !== '')
    .join(' ')
  return cut(text, MAX_FALLBACK)
}

function oneLine(s: string): string {
  return s.replace(/\s+/g, ' ').trim()
}

/** Cuts to at most `max` characters, on the last space when there is one. */
function cut(s: string, max: number): string {
  if (s.length <= max) return s
  const head = s.slice(0, max)
  const space = head.lastIndexOf(' ')
  return (space > 0 ? head.slice(0, space) : head).trim()
}

export type Lang = 'it' | 'en' | 'es' | 'pt' | 'de' | 'fr' | 'other'

/**
 * Frequent short words of each language, checked in this order on a tie.
 * Only words that belong to one language of the six: shared ones ("un", "le",
 * "la", "que", "e", "da", "no"…) are left out, as they would tip an Italian
 * line into French or Portuguese.
 */
const COMMON: ReadonlyArray<readonly [Exclude<Lang, 'other'>, ReadonlySet<string>]> = [
  ['it', new Set(['il', 'di', 'che', 'è', 'per', 'come', 'ho', 'hai', 'sono', 'adesso', 'ora', 'della', 'delle', 'dei', 'questo', 'questa', 'anche', 'perché', 'così', 'gli', 'più', 'già', 'ci', 'tutto', 'fatto', 'ecco', 'puoi', 'nel', 'nella', 'alla', 'dove', 'ancora', 'bene', 'poi'])],
  ['en', new Set(['the', 'and', 'is', 'it', 'you', 'i', 'to', 'of', 'that', 'now', 'this', 'with', 'for', 'was', 'what', 'your', 'are', 'have', "it's", "i've", 'just', 'so', 'be', 'can', 'will'])],
  ['es', new Set(['el', 'los', 'las', 'y', 'por', 'para', 'ahora', 'he', 'has', 'pero', 'muy', 'qué', 'también', 'porque', 'cuando', 'ya', 'eso', 'esto', 'hay', 'puedes'])],
  ['pt', new Set(['o', 'os', 'em', 'um', 'uma', 'é', 'não', 'agora', 'você', 'isso', 'mas', 'na', 'eu', 'ele', 'ela', 'também', 'jeito', 'muito'])],
  ['de', new Set(['der', 'die', 'das', 'und', 'ist', 'ich', 'nicht', 'mit', 'ein', 'eine', 'jetzt', 'du', 'zu', 'auf', 'wie', 'dass', 'den', 'dem', 'habe', 'hat', 'er', 'sie', 'es', 'wir', 'auch', 'noch'])],
  ['fr', new Set(['les', 'des', 'et', 'est', 'je', 'pas', 'avec', 'pour', 'une', 'maintenant', 'vous', 'tu', 'ce', 'dans', 'qui', 'sur', 'au', 'du', "j'ai", "c'est", 'mais', 'été'])],
]

/** A rough guess of the language of `text`; 'other' when too little matches. */
export function detectLanguage(text: string): Lang {
  const words = text.toLowerCase().replace(/[’`]/g, "'").match(/[\p{L}']+/gu) ?? []
  let best: Lang = 'other'
  let bestScore = 1 // a language needs at least 2 hits
  for (const [lang, common] of COMMON) {
    let score = 0
    for (const w of words) if (common.has(w)) score++
    if (score > bestScore) {
      best = lang
      bestScore = score
    }
  }
  return best
}

const VOICES: Record<Lang, string> = {
  it: 'it-IT-IsabellaNeural',
  en: 'en-US-AvaNeural',
  es: 'es-ES-ElviraNeural',
  pt: 'pt-BR-FranciscaNeural',
  de: 'de-DE-TanjaNeural',
  fr: 'fr-FR-YvetteNeural',
  other: 'en-US-AvaMultilingualNeural',
}

/** The default free neural voice for a language. */
export function voiceFor(lang: Lang): string {
  return VOICES[lang]
}

/** A speed in percent as edge-tts takes it: 0 → '+0%', -20 → '-20%'. */
export function rateArg(pct: number): string {
  const n = Math.round(pct)
  return `${n >= 0 ? '+' : ''}${n}%`
}
