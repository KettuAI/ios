import type { Deck, DeckTheme } from '@shared/artifact-slides'

/** The colors a deck is drawn in, whatever those of the app, as its PowerPoint file has them. */
export const palettes: Record<
  DeckTheme,
  Record<'background' | 'text' | 'muted' | 'accent' | 'surface' | 'line', string>
> = {
  light: {
    background: '#ffffff',
    text: '#1b1e23',
    muted: '#5d6672',
    accent: '#d9590f',
    surface: '#f3f4f6',
    line: '#dde0e5',
  },
  dark: {
    background: '#16181c',
    text: '#f2f3f5',
    muted: '#a4abb5',
    accent: '#ff8d4d',
    surface: '#22252b',
    line: '#363a41',
  },
}
export type Palette = (typeof palettes)[DeckTheme]
/** What a slide is laid out in, and scaled from. */
export const sizeOf = (deck: Deck) => ({ width: deck.aspect === '4:3' ? 960 : 1280, height: 720 })

export function readDeck(text: string): Deck | null {
  try {
    const deck = JSON.parse(text) as Deck
    return Array.isArray(deck?.slides) && deck.slides.length ? deck : null
  } catch {
    return null
  }
}
