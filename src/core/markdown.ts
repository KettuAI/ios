import { fenceBracketMath } from '@shared/reply/maths'
import { mayHoldReplyCards, joinCodeNotes } from '@shared/reply-cards'

export type Block = 'text' | 'code' | 'table' | 'math' | 'card' | 'picture'
/** `at` is where the part begins in the source it was cut from. */
export interface Part {
  text: string
  block: Block
  closed: boolean
  at: number
}

const NEAR = '[\\p{L}\\p{N}\\p{Script=Han}，。、；：！？（）「」]'
// Our renderer takes `$` as a formula only beside a space or a mark, which Chinese text has not.
const TIGHT = new RegExp(
  `(${NEAR})?\\$(?=[^\\s$])([^$\`\\n]*?[^\\s$\\\\])\\$(?!\\d)(${NEAR})?`,
  'gu',
)
const looksLikeMath = (tex: string) => !/^[\d.,]+$/.test(tex) && !/\p{Script=Han}/u.test(tex)

function inline(line: string): string {
  if (!line.includes('$') && !line.includes('\\(') && !line.includes('\\[')) return line
  // What is in code stays as it is.
  return line
    .split(/(`+[^`]*`+)/)
    .map((part, i) => {
      if (i % 2) return part
      return part
        .replace(/\\\((.+?)\\\)/g, (_, tex: string) => ` $${tex.trim()}$ `)
        .replace(/\\\[(.+?)\\\]/g, (_, tex: string) => ` $${tex.trim()}$ `)
        .replace(
          TIGHT,
          (
            whole,
            before: string | undefined,
            tex: string,
            after: string | undefined,
            at: number,
            all: string,
          ) => {
            if (all[at - 1] === '\\' || all[at - 1] === '$' || !looksLikeMath(tex)) return whole
            return `${before ? `${before}\u200a` : ''}$${tex}$${after ? `\u200a${after}` : ''}`
          },
        )
    })
    .join('')
}

const FENCE = /^\s{0,3}(`{3,}|~{3,})\s*([^`]*)$/

/** Cuts a reply at its blank lines, but never inside code or a formula, so each block is a row of
 *  its own: only what is on screen is laid out, and only the last one is written again. */
export function blocks(source: string, streaming = false): Part[] {
  const whole = mayHoldReplyCards(source) ? joinCodeNotes(source) : source
  const markdown = whole.includes('\\[') ? fenceBracketMath(whole, streaming) : whole
  const out: Part[] = []
  let held: string[] = []
  let at = 0
  let from = 0
  let code: { mark: string; word: string } | null = null
  let math = false
  const push = (block?: Block, closed = true) => {
    const text = held.join('\n').replace(/^\n+|\s+$/g, '')
    held = []
    if (text.trim())
      out.push({
        text,
        block: block ?? (text.startsWith('$$') ? 'math' : text.startsWith('|') ? 'table' : 'text'),
        closed,
        at: from,
      })
  }
  const kindOf = (word: string): Block =>
    /^ui(\s|$)/i.test(word) ? 'card' : /^(mermaid|svg)\b/i.test(word) ? 'picture' : 'code'
  for (const line of markdown.split('\n')) {
    const start = at
    at += line.length + 1
    if (held.length === 0) from = start
    if (code) {
      held.push(line)
      const end = FENCE.exec(line)
      if (end && !end[2] && end[1]![0] === code.mark[0] && end[1]!.length >= code.mark.length) {
        push(kindOf(code.word))
        code = null
      }
      continue
    }
    const open = math ? null : FENCE.exec(line)
    if (open) {
      push()
      from = start
      code = { mark: open[1]!, word: open[2]!.trim() }
      held.push(line)
      continue
    }
    if (line.trim() === '$$') {
      if (!math) {
        push()
        from = start
      }
      held.push(line.trim())
      if (math) push('math')
      math = !math
      continue
    }
    if (math) {
      held.push(line)
      continue
    }
    if (line.trim() === '') push()
    // A list goes on after a blank line when the next one is indented, so it stays whole.
    else if (/^\s{2,}\S/.test(line) && held.length === 0 && out.at(-1)?.block === 'text') {
      const last = out.pop()!
      from = last.at
      held = [last.text, '', inline(line)]
    } else held.push(inline(line))
  }
  if (code) push(kindOf(code.word), false)
  else push(math ? 'math' : undefined, !math)
  return out
}

// These are written differently before they are cut, so where a part begins says nothing.
const rewritten = (source: string) => source.includes('\\[') || source.includes('ui code')
/** The same as `blocks` for a reply still being written: what came before its last part is done, so
 *  only that part is cut again. */
export function grow(source: string, before?: { source: string; parts: Part[] }): Part[] {
  const last = before?.parts.at(-1)
  if (!last || !source.startsWith(before!.source) || rewritten(source)) return blocks(source, true)
  const done = before!.parts.slice(0, -1)
  return [
    ...done,
    ...blocks(source.slice(last.at), true).map((part) => ({ ...part, at: part.at + last.at })),
  ]
}

/** The word after the fence and what is between the fences. */
export function fenced(text: string): { word: string; source: string } {
  const lines = text.split('\n')
  const open = FENCE.exec(lines[0]!)
  const end = lines.length > 1 && /^\s{0,3}(`{3,}|~{3,})\s*$/.test(lines.at(-1)!) ? -1 : undefined
  return { word: open?.[2]?.trim() ?? '', source: lines.slice(1, end).join('\n') }
}
