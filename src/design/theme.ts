import { createContext, useContext } from 'react'
import { Platform, useColorScheme } from 'react-native'
import { create } from 'zustand'

/** The app's colors. Orange means someone waits for you, or something is at work; blue is what you can tap. */
const light = {
  dark: false,
  bg: '#ffffff',
  /** The ground of settings and lists of cards. */
  page: '#f6f6f7',
  card: '#ffffff',
  sub: '#f4f4f5',
  sub2: '#ebebed',
  ink: '#1f1f1f',
  ink2: '#5c5c5c',
  ink3: '#8a8a8f',
  faint: '#b4b4b6',
  line: 'rgba(0,0,0,0.08)',
  line2: 'rgba(0,0,0,0.12)',
  blue: '#0060e2',
  blueBg: '#e7f0fd',
  send: '#0055c8',
  sendBg: '#e0ecfd',
  on: '#3c85e9',
  fox: '#f2581b',
  foxInk: '#c2410c',
  foxBg: '#fff3ec',
  ok: '#22a06b',
  okInk: '#13693b',
  okBg: '#d6ecdf',
  bad: '#d1293d',
  badInk: '#b3261e',
  badBg: '#fbe4e3',
  warn: '#d99a00',
  warnInk: '#8a5b00',
  warnBg: '#fbeec9',
  merged: '#1a7f37',
  glass: 'rgba(255,255,255,0.72)',
  glassLine: 'rgba(0,0,0,0.06)',
  glassShadow: '0 6px 24px rgba(0,0,0,0.09), 0 1px 3px rgba(0,0,0,0.05)',
  selected: 'rgba(0,0,0,0.075)',
  press: 'rgba(0,0,0,0.04)',
  foxRing: 'rgba(242,88,27,0.2)',
  /** Around what waits for an answer. */
  askLine: 'rgba(242,88,27,0.55)',
  /** The side panel, from its near edge to its far one. */
  panel: 'rgba(242,242,243,0.97)',
  panelFar: 'rgba(255,255,255,0.86)',
  lens: 'rgba(255,255,255,0.88)',
  lensShadow: '0 0 0 0.5px rgba(0,0,0,0.12), 0 5px 16px rgba(0,0,0,0.16)',
  bubble: '#f1f1f2',
  code: '#a8431f',
  codeBg: '#fbede6',
  clear: 'rgba(255,255,255,0)',
  /** A drawer from the bottom. */
  sheet: '#ffffff',
  /** The message box: its tray, what is muted in it, and the meters of its row. */
  tray: 'rgba(249,249,250,0.8)',
  trayLine: 'rgba(0,0,0,0.17)',
  box: '#ffffff',
  /** Messages that wait their turn, behind the box. */
  queue: '#f5f5f5',
  queueFront: '#ffffff',
  queueEdge: 'rgba(0,0,0,0.16)',
  muted: 'rgba(0,0,0,0.52)',
  quiet: 'rgba(0,0,0,0.42)',
  idle: 'rgba(0,0,0,0.06)',
  full: '#dc3f3a',
  meter: { blue: '#2a78d6', amber: '#e5a000', red: '#dc3f3a', orange: '#d46a00', green: '#2b9a3f' },
  dim: 'rgba(0,0,0,0.34)',
  /** What fills the context: messages, memory files, the system's tools, MCP tools, then the small ones. */
  parts: ['#2a78d6', '#eb6834', '#1baf7a', '#eda100', '#7e8792', '#a3aab3', '#c5cad1'],
  /** How much of an allowance is used, as water in its card. */
  water: {
    ground: '#f4f4f5',
    mid: '#4069d8',
    from: 0.09,
    to: 0.21,
    behind: 0.11,
    edge: 0.36,
    ring: 0.26,
  },
  /** A model's small bars, and the thumb and track of what slides. */
  pip: 'rgba(0,0,0,0.27)',
  thumb: '#ffffff',
  track: '#d5dae1',
  accounts: {
    teal: '#2f8f83',
    violet: '#7a5cc0',
    amber: '#b07a12',
    rose: '#c0466c',
    green: '#4b8a39',
    slate: '#66707e',
  },
  syntax: {
    keyword: '#b6296b',
    string: '#2a7a3b',
    number: '#9a5b00',
    function: '#1f5fbf',
    type: '#0f7d70',
    comment: '#8a8a8e',
    property: '#5b45b5',
  },
}
export type Theme = typeof light

const dark: Theme = {
  dark: true,
  bg: '#141416',
  page: '#0f0f11',
  card: '#212124',
  sub: '#222225',
  sub2: '#2d2d31',
  ink: '#e9e9ea',
  ink2: '#ababad',
  ink3: '#85858a',
  faint: '#6c6c70',
  line: 'rgba(255,255,255,0.09)',
  line2: 'rgba(255,255,255,0.14)',
  blue: '#8ab8ff',
  blueBg: '#1d2d47',
  send: '#a9caff',
  sendBg: '#2b4266',
  on: '#4d8dff',
  fox: '#ff7a3d',
  foxInk: '#ff9a5c',
  foxBg: '#2e211a',
  ok: '#3fbf86',
  okInk: '#7fdcae',
  okBg: '#1b3b2b',
  bad: '#ff7b72',
  badInk: '#ff9a93',
  badBg: '#43211f',
  warn: '#e3b341',
  warnInk: '#f0c968',
  warnBg: '#3a2f14',
  merged: '#56d364',
  glass: 'rgba(44,44,48,0.74)',
  glassLine: 'rgba(255,255,255,0.1)',
  glassShadow: '0 6px 24px rgba(0,0,0,0.42)',
  selected: 'rgba(255,255,255,0.12)',
  press: 'rgba(255,255,255,0.05)',
  foxRing: 'rgba(255,122,61,0.2)',
  askLine: 'rgba(255,122,61,0.55)',
  panel: 'rgba(17,17,19,0.97)',
  panelFar: 'rgba(20,20,22,0.84)',
  lens: 'rgba(98,98,106,0.62)',
  lensShadow: '0 0 0 0.5px rgba(255,255,255,0.14), 0 5px 16px rgba(0,0,0,0.16)',
  bubble: '#2a2a2d',
  code: '#f0a27e',
  codeBg: '#3a2a22',
  clear: 'rgba(20,20,22,0)',
  sheet: '#1b1b1e',
  tray: 'rgba(40,40,44,0.78)',
  trayLine: 'rgba(255,255,255,0.17)',
  box: '#1b1b1e',
  queue: '#222226',
  queueFront: '#28282d',
  queueEdge: 'rgba(255,255,255,0.18)',
  muted: 'rgba(255,255,255,0.54)',
  quiet: 'rgba(255,255,255,0.42)',
  idle: 'rgba(255,255,255,0.09)',
  full: '#e5605a',
  meter: { blue: '#3987e5', amber: '#d4a017', red: '#e5605a', orange: '#f2a03d', green: '#4cc15a' },
  dim: 'rgba(0,0,0,0.55)',
  parts: ['#3987e5', '#d95926', '#199e70', '#c98500', '#8a939e', '#69727d', '#4f5761'],
  water: {
    ground: 'rgba(255,255,255,0.044)',
    mid: '#748ff0',
    from: 0.14,
    to: 0.3,
    behind: 0.16,
    edge: 0.52,
    ring: 0.36,
  },
  pip: 'rgba(255,255,255,0.27)',
  thumb: '#3a3a3f',
  track: '#3a424d',
  accounts: {
    teal: '#45a99a',
    violet: '#9a80dc',
    amber: '#d29a32',
    rose: '#da6489',
    green: '#6aac55',
    slate: '#8d96a4',
  },
  syntax: {
    keyword: '#ff7b9c',
    string: '#8fd18b',
    number: '#e3b341',
    function: '#8ab8ff',
    type: '#7fd5c8',
    comment: '#8b8b90',
    property: '#c6b6ff',
  },
}

/** The system's own light or dark, or the one picked in Settings. */
export type Appearance = 'system' | 'light' | 'dark'
export const useAppearance = create<{ appearance: Appearance }>(() => ({ appearance: 'system' }))

/** Around what is dark whatever the rest of the app is, such as the camera. */
export const Night = createContext(false)
export function useTheme(): Theme {
  const system = useColorScheme()
  const picked = useAppearance((s) => s.appearance)
  const night = useContext(Night)
  return night || (picked === 'system' ? system : picked) === 'dark' ? dark : light
}

export const MONO = 'JetBrainsMono'
/** What headings of first meetings are set in. */
export const SERIF = 'SourceSerif4-Medium'
/** Android centers a line by its font's own padding, which the other systems leave out. */
export const plain = Platform.OS === 'android' ? ({ includeFontPadding: false } as const) : {}
/** Before Android 9 there is no weight between regular and bold, only a medium font with a name of its own. */
const fewWeights = Platform.OS === 'android' && Platform.Version < 28
export const heavy = (style: { fontWeight?: unknown; fontFamily?: string } | null | undefined) =>
  fewWeights && !style?.fontFamily && ['500', '600'].includes(String(style?.fontWeight))
    ? ({ fontFamily: 'sans-serif-medium', fontWeight: 'normal' } as const)
    : undefined
/** How everything that slides moves. */
export const EASE = [0.32, 0.72, 0, 1] as const
