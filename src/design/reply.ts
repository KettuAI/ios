import { Platform } from 'react-native'
import type { MarkdownStyle } from 'react-native-enriched-markdown'
import { heavy, MONO, type Theme } from './theme'

const still = { marginTop: 0, marginBottom: 0 }

function make(t: Theme): MarkdownStyle {
  const body = { ...still, fontSize: 16, lineHeight: 25, color: t.ink }
  // Android takes a heading's weight only together with a font.
  const family = Platform.OS === 'android' ? { fontFamily: 'sans-serif' } : {}
  const weight = { fontWeight: '600' } as const
  const head = { ...still, ...family, color: t.ink, ...weight, ...heavy(weight) } as const
  return {
    paragraph: body,
    h1: { ...head, fontSize: 21, lineHeight: 28 },
    h2: { ...head, fontSize: 19, lineHeight: 26 },
    h3: { ...head, fontSize: 17, lineHeight: 24 },
    list: {
      ...body,
      bulletColor: t.ink3,
      bulletSize: 5,
      itemSpacing: 6,
      gapWidth: 10,
      marginLeft: 4,
    },
    strong: { fontWeight: 'bold', color: t.ink },
    link: { color: t.blue, underline: true },
    code: {
      fontFamily: MONO,
      fontSize: 14,
      color: t.code,
      backgroundColor: t.codeBg,
      borderColor: 'transparent',
    },
    codeBlock: {
      ...still,
      fontFamily: MONO,
      fontSize: 13,
      lineHeight: 20,
      color: t.ink,
      backgroundColor: t.sub,
      borderColor: 'transparent',
      borderWidth: 0,
      borderRadius: 14,
      padding: 14,
      syntaxColors: t.syntax,
    },
    table: {
      ...still,
      fontSize: 14,
      lineHeight: 20,
      color: t.ink,
      headerBackgroundColor: t.sub,
      headerTextColor: t.ink,
      rowEvenBackgroundColor: t.card,
      rowOddBackgroundColor: t.card,
      borderColor: t.line2,
      borderWidth: 1,
      borderRadius: 12,
      cellPaddingHorizontal: 12,
      cellPaddingVertical: 9,
    },
    math: {
      ...still,
      fontSize: 19,
      color: t.ink,
      backgroundColor: 'transparent',
      padding: 0,
      textAlign: 'center',
    },
    inlineMath: { color: t.ink },
  }
}

const read = (t: Theme): MarkdownStyle => {
  const reply = make(t)
  const text = { fontSize: 16.5, lineHeight: 27 }
  return {
    ...reply,
    paragraph: { ...reply.paragraph, ...text },
    list: { ...reply.list, ...text, itemSpacing: 7 },
    h1: { ...reply.h1, fontSize: 24, lineHeight: 32 },
    h2: { ...reply.h2, fontSize: 20, lineHeight: 28 },
    h3: { ...reply.h3, fontSize: 18, lineHeight: 25 },
  }
}
const documents = new Map<Theme, MarkdownStyle>()
/** The same for a document, which is read at length. */
export function documentStyle(t: Theme): MarkdownStyle {
  let style = documents.get(t)
  if (!style) documents.set(t, (style = read(t)))
  return style
}

const made = new Map<Theme, MarkdownStyle>()
/** How a reply's Markdown looks. One object per theme, so a reply is not laid out again for the same one. */
export function replyStyle(t: Theme): MarkdownStyle {
  let style = made.get(t)
  if (!style) made.set(t, (style = make(t)))
  return style
}
