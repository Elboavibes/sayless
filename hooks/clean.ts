/**
 * Reduces a Markdown reply to the text worth hearing.
 *
 * Removed: code blocks, tables, images, URLs, HTML tags, emoji, and inline
 * code that looks like a path or a command. Kept: prose, headings, list
 * items (without the bullet), link text.
 */
export function clean(md: string): string {
  let t = md.replace(/\r\n/g, '\n')

  // Fenced code blocks (``` or ~~~), closed…
  t = t.replace(/^[ \t]*(`{3,}|~{3,})[^\n]*\n[\s\S]*?^[ \t]*\1[ \t]*$/gm, '')
  // …and one left open until the end.
  t = t.replace(/^[ \t]*(?:`{3,}|~{3,})[\s\S]*$/m, '')

  // Table rows and horizontal rules.
  t = t.replace(/^[ \t]*\|.*$/gm, '')
  t = t.replace(/^[ \t]*([-*_])(?:[ \t]*\1){2,}[ \t]*$/gm, '')

  // Images out; [text](url) -> text; autolinks and bare URLs out.
  t = t.replace(/!\[[^\]]*\]\([^)]*\)/g, '')
  t = t.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
  t = t.replace(/<https?:\/\/[^>]+>/g, '')
  t = t.replace(/https?:\/\/\S+/g, '')

  // HTML tags.
  t = t.replace(/<\/?[a-zA-Z][^>]*>/g, '')

  // Inline code: out if it looks like code, otherwise the word stays.
  t = t.replace(/`([^`\n]+)`/g, (_m, s: string) => (looksLikeCode(s) ? '' : s))

  // Headings, quotes, lists (bullets, numbers, checkboxes).
  t = t.replace(/^[ \t]*#{1,6}[ \t]+/gm, '')
  t = t.replace(/^[ \t]*>[ \t]?/gm, '')
  t = t.replace(/^[ \t]*(?:[-*+]|\d+[.)])[ \t]+(?:\[[ xX]\][ \t]+)?/gm, '')

  // Bold and italics.
  t = t.replace(/(\*\*|__)(.+?)\1/g, '$2')
  t = t.replace(/(^|[\s(])[*_]([^*_\n]+)[*_](?=[\s).,;:!?]|$)/gm, '$1$2')

  // Emoji and pictographs.
  t = t.replace(/[\p{Extended_Pictographic}\u{FE0F}\u{200D}]/gu, '')

  // Whitespace: single spaces, none at the edges, at most one blank line.
  t = t.replace(/[ \t]+/g, ' ')
  t = t.replace(/^ +| +$/gm, '')
  t = t.replace(/[ \t]+([.,;:!?])(?=\s|$)/gm, '$1')
  t = t.replace(/\n{3,}/g, '\n\n')
  return t.trim()
}

/** A piece of inline code that makes no sense read aloud. */
export function looksLikeCode(s: string): boolean {
  if (/[\/\\=<>{}$|;]|--|\(\)/.test(s)) return true
  if (/^\.|\.(tsx?|jsx?|mjs|cjs|json|md|sql|sh|yml|yaml|toml|env|html|css|py|txt|pdf|png|jpg|svg|plist|lock)$/i.test(s)) return true
  return /^(npm|npx|git|claude|brew|uv|uvx|curl|cd|ls|cat|gh|vercel|wrangler|sudo|say)\b/.test(s)
}
