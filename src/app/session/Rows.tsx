import * as Clipboard from 'expo-clipboard'
import { memo, useEffect, useState, type ReactNode } from 'react'
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native'
import { EnrichedMarkdownText } from 'react-native-enriched-markdown'
import Animated, { useAnimatedStyle, withTiming } from 'react-native-reanimated'
import { isToolContentDigest, toolContentItems, type ToolEntry } from '@shared/thread'
import { active, outcome, waits } from '@/core/home'
import { useSummary } from '@/core/net/lists'
import { readWhole } from '@/core/net/threads'
import { refsOf, textOf, type Place, type Row } from '@/core/rows'
import {
  baseName,
  diffLines,
  isBusy,
  runWords,
  shortPath,
  stepIcon,
  stepWords,
  type DiffContent,
  type Step,
} from '@/core/tools'
import { mix } from '@/design/BotFace'
import { Fold } from '@/design/Fold'
import { Icon } from '@/design/Icon'
import { AgentPlate, Dot, Dots, Press, RowPress, T, tick } from '@/design/parts'
import { replyStyle } from '@/design/reply'
import { MONO, plain, useTheme } from '@/design/theme'
import { t as say } from '@/i18n'
import { lasting } from '@/i18n/time'
import { openLink } from '../links'
import { navigation, openSession } from '../nav'
import { useAround, useOpen } from './around'
import { Diff } from './Diff'
import { Picture } from './Picture'
import { Refs } from './Refs'

/** Points down when there is more, up when it can close. */
function Arrow({ open }: { open: boolean }) {
  const t = useTheme()
  const turns = useAnimatedStyle(() => ({
    transform: [{ rotate: withTiming(open ? '180deg' : '0deg', { duration: 240 }) }],
  }))
  return (
    <Animated.View style={turns}>
      <Icon name="chevron-down" size={15} color={t.ink3} />
    </Animated.View>
  )
}
function Tile({ step, over }: { step: Step; over?: boolean }) {
  const t = useTheme()
  const failed = step.kind === 'tool' && step.status === 'failed'
  return (
    <View
      style={[
        styles.tile,
        { backgroundColor: t.card, borderColor: t.line2, marginLeft: over ? -6 : 0 },
      ]}
    >
      <Icon name={stepIcon(step)} size={14} color={failed ? t.bad : t.ink2} />
    </View>
  )
}

/** More steps than this are opened from the latest ones back. */
const SHOWN = 40
/** A run of steps in one line; opened, each on a line of time. */
function Work({ row }: { row: Extract<Row, { type: 'work' }> }) {
  const t = useTheme()
  const { project } = useAround()
  const [open, turn] = useOpen(row.key)
  const [all, showAll] = useOpen(`${row.key}/all`)
  const { steps } = row
  const busy = steps.findLast(isBusy)
  const now = busy && stepWords(busy, project)
  const kinds = new Map(steps.map((s) => [s.kind === 'thought' ? 'thought' : s.toolKind, s]))
  const tiles = [...kinds.values()]
    .filter((s) => kinds.size === 1 || s.kind !== 'thought')
    .slice(0, 3)
  const shown = all ? steps : steps.slice(-SHOWN)
  return (
    <View>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        onPress={() => {
          tick()
          turn()
        }}
        style={({ pressed }) => [styles.work, pressed && styles.pressed]}
      >
        {now ? (
          <Dots size={16} />
        ) : (
          <View style={{ flexDirection: 'row' }}>
            {tiles.map((s, i) => (
              <Tile key={i} step={s} over={i > 0} />
            ))}
          </View>
        )}
        <T lines={1} style={[styles.workText, { color: now ? t.ink : t.ink2 }]}>
          {now ? (
            <>
              {now.verb}
              {now.verb && now.what ? ' ' : ''}
              <T style={now.mono && styles.mono}>{now.what}</T>
            </>
          ) : (
            runWords(steps)
          )}
        </T>
        <Arrow open={open} />
      </Pressable>
      <Fold open={open}>
        <View style={styles.time}>
          <View style={[styles.thread, { backgroundColor: t.blueBg }]} />
          {steps.length > shown.length && (
            <Pressable accessibilityRole="button" onPress={showAll} style={styles.step}>
              <T style={{ fontSize: 14, color: t.blue }}>
                {say('{n|earlier step|earlier steps}', { n: steps.length - shown.length })}
              </T>
            </Pressable>
          )}
          {shown.map((s) => (
            <StepRow key={s.id} step={s} />
          ))}
        </View>
      </Fold>
    </View>
  )
}

const unfenced = (markdown: string) =>
  markdown.replace(/^```[^\n]*\n/, '').replace(/\n?```\s*$/, '')
/** What a step printed or changed, read whole from the computer when the page left it out. */
function StepBody({ step }: { step: ToolEntry }) {
  const t = useTheme()
  const { hostId, sessionId } = useAround()
  const items = toolContentItems(step)
  const cut = items.some(isToolContentDigest)
  useEffect(() => {
    if (cut) void readWhole(hostId, sessionId, step).catch(() => undefined)
  }, [cut, hostId, sessionId, step])
  if (cut) return <ActivityIndicator style={{ marginVertical: 14 }} />
  const command = step.toolKind === 'execute' ? step.rawInput : undefined
  return (
    <>
      {command && (
        <T selectable style={[styles.out, { color: t.ink }]}>
          <T style={{ color: t.ink3 }}>$ </T>
          {command}
        </T>
      )}
      {items.map((item, i) =>
        isToolContentDigest(item) ? null : item.type === 'diff' ? (
          <Diff key={i} lines={diffLines(item as DiffContent)} />
        ) : item.type === 'markdown' ? (
          <ScrollView key={i} nestedScrollEnabled style={{ maxHeight: 260 }}>
            <T selectable style={[styles.out, { color: t.ink2 }]}>
              {unfenced(item.markdown).slice(0, 20_000)}
            </T>
          </ScrollView>
        ) : null,
      )}
    </>
  )
}
function StepRow({ step }: { step: Step }) {
  const t = useTheme()
  const { project } = useAround()
  const [open, turn] = useOpen(step.id)
  const words = stepWords(step, project)
  const has =
    step.kind === 'thought'
      ? !!step.markdown.trim()
      : toolContentItems(step).length > 0 || (step.toolKind === 'execute' && !!step.rawInput)
  const failed = step.kind === 'tool' && step.status === 'failed'
  const at = words.mono ? words.what.lastIndexOf('/') + 1 : 0
  return (
    <>
      <Pressable
        accessibilityRole="button"
        disabled={!has}
        onPress={turn}
        style={({ pressed }) => [styles.step, pressed && styles.pressed]}
      >
        <View
          style={[
            styles.bead,
            {
              backgroundColor: failed ? t.bad : isBusy(step) ? t.fox : t.on,
              boxShadow: `0 0 0 3px ${t.bg}`,
            },
          ]}
        />
        {!!words.verb && <T style={{ fontSize: 14, color: t.ink2 }}>{words.verb}</T>}
        <T
          lines={1}
          style={[
            { flex: 1, fontSize: 14, color: t.ink2 },
            words.mono && [styles.path, { color: t.ink }],
          ]}
        >
          {at > 0 && !/\s/.test(words.what) ? (
            <>
              <T style={{ color: t.ink3 }}>{words.what.slice(0, at)}</T>
              {words.what.slice(at)}
            </>
          ) : (
            words.what
          )}
        </T>
        {failed && <T style={{ fontSize: 12.5, color: t.bad }}>{say('Failed')}</T>}
      </Pressable>
      <Fold open={open && has}>
        <View style={[styles.body, { backgroundColor: t.sub }]}>
          {step.kind === 'thought' ? (
            <T selectable style={[styles.thought, { color: t.ink2 }]}>
              {step.markdown.trim()}
            </T>
          ) : (
            <StepBody step={step} />
          )}
        </View>
      </Fold>
    </>
  )
}

function Count({ added, removed }: { added: number; removed: number }) {
  const t = useTheme()
  return (
    <T style={[styles.mono, { color: t.ok }]}>
      +{added}
      {removed > 0 && <T style={{ color: t.bad }}> −{removed}</T>}
    </T>
  )
}
const FEW = 5
/** The files a turn changed. */
function Changes({ row }: { row: Extract<Row, { type: 'changes' }> }) {
  const t = useTheme()
  const { project } = useAround()
  const [all, turn] = useOpen(row.key)
  const { files } = row
  const sum = (k: 'added' | 'removed') => files.reduce((n, f) => n + f[k], 0)
  const line = { borderTopWidth: StyleSheet.hairlineWidth, borderColor: t.line }
  return (
    <View style={[styles.changes, { backgroundColor: t.sub }]}>
      <View style={styles.file}>
        <Icon name="edit" size={17} color={t.ink} />
        <T style={{ flex: 1, fontSize: 15, color: t.ink }}>
          {say('Changed {n|file|files}', { n: files.length })}
        </T>
        <Count added={sum('added')} removed={sum('removed')} />
      </View>
      {files.slice(0, all ? undefined : FEW).map((f) => {
        const path = shortPath(f.path, project)
        const name = baseName(path)
        return (
          <View key={f.path} style={[styles.file, line]}>
            <Icon name="source-code" size={17} color={t.ink} />
            <T lines={1} style={[styles.path, { flex: 1, color: t.ink3 }]}>
              {path.slice(0, path.length - name.length)}
              <T style={{ color: t.ink }}>{name}</T>
            </T>
            <Count added={f.added} removed={f.removed} />
          </View>
        )
      })}
      {files.length > FEW && (
        <Pressable accessibilityRole="button" onPress={turn} style={[styles.file, line]}>
          <T style={{ flex: 1, fontSize: 14, color: t.ink2 }}>
            {all ? say('Collapse') : say('{n|more file|more files}', { n: files.length - FEW })}
          </T>
          <Arrow open={all} />
        </Pressable>
      )}
    </View>
  )
}

function Bubble({ row }: { row: Extract<Row, { type: 'user' | 'from' }> }) {
  const t = useTheme()
  const { hostId, hue } = useAround()
  const sender = useSummary(hostId, row.type === 'from' ? (row.senderId ?? '') : '')
  const label =
    row.type === 'from'
      ? sender?.title
        ? say('From {name}', { name: sender.title })
        : say('From another session')
      : row.label
  const text = textOf(row.content).trim()
  const long = text.length > 900
  const [open, turn] = useOpen(`b-${row.key}`)
  return (
    <View style={{ gap: 6, opacity: row.type === 'user' && row.sending ? 0.6 : 1 }}>
      {label && (
        <T lines={1} style={[styles.label, { color: t.ink3 }]}>
          {label}
        </T>
      )}
      <Refs refs={refsOf(row.content)} right />
      {!!text && (
        <View
          style={[
            styles.bubble,
            { backgroundColor: t.bubble },
            !!hue && { borderBottomRightRadius: 7 },
          ]}
        >
          <T selectable style={{ fontSize: 16, lineHeight: 23, color: t.ink }}>
            {long && !open ? `${text.slice(0, 600)}…` : text}
          </T>
          {long && (
            <Pressable
              accessibilityRole="button"
              onPress={turn}
              hitSlop={8}
              style={{ paddingTop: 6 }}
            >
              <T style={{ fontSize: 14, color: t.ink3 }}>
                {open ? say('Collapse') : say('Show all')}
              </T>
            </Pressable>
          )}
        </View>
      )}
    </View>
  )
}

function SessionCard({ sessionId, lead }: { sessionId: string; lead?: string }) {
  const t = useTheme()
  const { hostId } = useAround()
  const s = useSummary(hostId, sessionId)
  const state = !s
    ? say('Archived or deleted')
    : waits(s)
      ? say('It waits for you')
      : active(s)
        ? (s.activity?.title.replace(/`/g, '') ?? say('Working'))
        : outcome({ hostId, session: s })
  return (
    <RowPress
      onPress={() => openSession(hostId, sessionId)}
      style={[styles.card, styles.across, { backgroundColor: t.card, borderColor: t.line2 }]}
    >
      <AgentPlate agentId={s?.agentId ?? 'claude-code'} />
      <View style={{ flex: 1 }}>
        <T lines={1} style={{ fontSize: 15, lineHeight: 20, fontWeight: '500', color: t.ink }}>
          {lead && <T style={{ fontWeight: '400', color: t.ink2 }}>{lead} </T>}
          {s?.title ?? say('New session')}
        </T>
        <T
          lines={1}
          style={{ fontSize: 13, lineHeight: 18, color: s && waits(s) ? t.foxInk : t.ink2 }}
        >
          {state}
        </T>
      </View>
      {s && waits(s) ? <Dot kind="waits" /> : s && active(s) ? <Dots /> : null}
      <Icon name="chevron-right" size={15} color={t.ink3} />
    </RowPress>
  )
}

function End({ row }: { row: Extract<Row, { type: 'end' }> }) {
  const t = useTheme()
  const [copied, setCopied] = useState(false)
  const copy = () => {
    void Clipboard.setStringAsync(row.markdown)
    tick()
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }
  return (
    <View style={styles.end}>
      <T style={{ flex: 1, fontSize: 13, color: t.ink3 }}>
        {row.stopped ? `${row.stopped} · ` : ''}
        {lasting(row.ms)}
      </T>
      {!!row.markdown && (
        <Pressable
          hitSlop={12}
          accessibilityRole="button"
          accessibilityLabel={say('Copy')}
          onPress={copy}
          style={({ pressed }) => pressed && styles.pressed}
        >
          <Icon name={copied ? 'check' : 'copy'} size={17} color={copied ? t.ok : t.ink3} />
        </Pressable>
      )}
    </View>
  )
}

/** What the agent does now, when no step says so, with how long it has been at it. */
function Status({ row }: { row: Extract<Row, { type: 'status' }> }) {
  const t = useTheme()
  const [, again] = useState(0)
  useEffect(() => {
    const timer = setInterval(() => again((n) => n + 1), 1000)
    return () => clearInterval(timer)
  }, [])
  const took = row.since ? Math.max(0, Date.now() - row.since) : 0
  return (
    <View style={styles.work}>
      <Dots size={16} />
      <T style={{ flex: 1, fontSize: 14.5, color: t.ink }}>{row.text}</T>
      {took > 1000 && (
        <T style={{ fontSize: 13, color: t.ink3, fontVariant: ['tabular-nums'] }}>
          {lasting(took)}
        </T>
      )}
    </View>
  )
}

function Answered({ entry }: { entry: ToolEntry }) {
  const t = useTheme()
  const result = entry.permissionResult
  const given = typeof result === 'object' && result ? result : null
  const answers =
    given?.questions?.map((q) => ({
      head: q.question,
      text: q.answered ? (q.answer ?? say('Answered')) : say('No answer'),
    })) ??
    (given?.name
      ? [{ head: '', text: given.name }]
      : given?.fields?.map((f) => ({ head: f.title, text: String(f.value) })))
  const allowed = given?.kind.startsWith('allow')
  const head =
    entry.planVersion !== undefined
      ? allowed
        ? say('Plan approved')
        : given
          ? say('Plan sent back')
          : say('Plan left open')
      : given
        ? say('Answered')
        : say('Question cancelled')
  return (
    <View style={[styles.note, { backgroundColor: t.sub }]}>
      <View style={styles.noteHead}>
        <Icon
          name={given ? 'check-circle' : 'cancel-circle'}
          size={17}
          color={given ? t.ok : t.ink3}
        />
        <T style={{ fontSize: 14, fontWeight: '500', color: t.ink2 }}>{head}</T>
      </View>
      {answers?.map((a, i) => (
        <View key={i}>
          {!!a.head && <T style={{ fontSize: 13, lineHeight: 19, color: t.ink2 }}>{a.head}</T>}
          <T style={{ fontSize: 15, lineHeight: 22, color: t.ink }}>{a.text}</T>
        </View>
      ))}
      {given?.note && <T style={{ fontSize: 15, lineHeight: 22, color: t.ink }}>{given.note}</T>}
    </View>
  )
}

function Divider({ text, busy }: { text: string; busy?: boolean }) {
  const t = useTheme()
  const rule = <View style={[styles.rule, { backgroundColor: t.line2 }]} />
  return (
    <View style={styles.divider}>
      {rule}
      {busy && <Dots size={13} />}
      <T lines={1} style={{ flexShrink: 1, fontSize: 13, color: t.ink3 }}>
        {text}
      </T>
      {rule}
    </View>
  )
}
function Notice({ row }: { row: Extract<Row, { type: 'notice' }> }) {
  const t = useTheme()
  const color = { info: t.ink2, warning: t.warnInk, error: t.badInk }[row.severity]
  return (
    <View style={{ gap: 3 }}>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <View style={{ paddingTop: 2 }}>
          <Icon name={row.severity === 'info' ? 'info' : 'alert'} size={17} color={color} />
        </View>
        <T style={{ flex: 1, fontSize: 14.5, lineHeight: 21, color }}>{row.title}</T>
      </View>
      {!!row.text && (
        <T style={{ paddingLeft: 25, fontSize: 13.5, lineHeight: 20, color: t.ink2 }}>{row.text}</T>
      )}
    </View>
  )
}
/** One thing to open, or one this phone can only name. */
function Named({
  icon,
  title,
  note,
  waiting,
  onPress,
}: {
  icon: ReactNode
  title: string
  note: string
  waiting?: boolean
  onPress?: () => void
}) {
  const t = useTheme()
  const inside = (
    <>
      <View style={[styles.box, { backgroundColor: t.sub }]}>{icon}</View>
      <View style={{ flex: 1 }}>
        <T lines={2} style={{ fontSize: 15, lineHeight: 20, fontWeight: '500', color: t.ink }}>
          {title}
        </T>
        {!!note && (
          <T lines={2} style={{ fontSize: 13, lineHeight: 18, color: t.ink2 }}>
            {note}
          </T>
        )}
        {waiting && (
          <T style={{ fontSize: 13, lineHeight: 18, color: t.foxInk }}>
            {say('Answer it on the computer')}
          </T>
        )}
      </View>
      {onPress && <Icon name="chevron-right" size={15} color={t.ink3} />}
    </>
  )
  const look = [
    styles.card,
    styles.across,
    { backgroundColor: t.card, borderColor: waiting ? t.fox : t.line2 },
  ]
  return onPress ? (
    <Press dip={0.98} onPress={onPress} style={look}>
      {inside}
    </Press>
  ) : (
    <View style={look}>{inside}</View>
  )
}

const streaming = { tableMode: 'progressive', codeBlockMode: 'progressive' } as const
export function Reply({
  markdown,
  live,
  style = replyStyle,
}: {
  markdown: string
  live?: boolean
  style?: typeof replyStyle
}) {
  const t = useTheme()
  const { hostId } = useAround()
  return (
    <EnrichedMarkdownText
      markdown={markdown}
      markdownStyle={style(t)}
      flavor="github"
      selectable
      allowTrailingMargin={false}
      streamingAnimation={live}
      streamingConfig={streaming}
      onLinkPress={({ url }) => openLink(url, hostId)}
    />
  )
}

/** Part of what a Bot says, in the bubble all its parts make up. */
function Spoken({ at: { first, last }, children }: { at: Place; children: ReactNode }) {
  const t = useTheme()
  const { hue = t.blue } = useAround()
  return (
    <View
      style={[
        styles.spoken,
        { backgroundColor: mix(hue, t.dark ? 0.2 : 0.1, t.dark ? t.bg : '#ffffff') },
        // One of several parts is as wide as the others.
        !(first && last) && { alignSelf: 'stretch' },
        first && styles.spokenFirst,
        last && styles.spokenLast,
      ]}
    >
      {children}
    </View>
  )
}

export const RowView = memo(function RowView({ row }: { row: Row }) {
  const t = useTheme()
  const { hostId } = useAround()
  switch (row.type) {
    case 'md':
      return row.at ? (
        <Spoken at={row.at}>
          <Reply markdown={row.markdown} live={row.streaming} />
        </Spoken>
      ) : (
        <Reply markdown={row.markdown} live={row.streaming} />
      )
    case 'card':
      return <Reply markdown={row.markdown} />
    case 'picture':
      return (
        <Picture
          key={row.key}
          markdown={row.markdown}
          fallback={<Reply markdown={row.markdown} />}
        />
      )
    case 'work':
      return <Work row={row} />
    case 'answered':
      return <Answered entry={row.entry} />
    case 'user':
    case 'from':
      return <Bubble key={row.key} row={row} />
    case 'images':
      return <Refs key={row.key} refs={row.refs} />
    case 'session':
      return <SessionCard sessionId={row.sessionId} lead={row.lead} />
    case 'changes':
      return <Changes key={row.key} row={row} />
    case 'divider':
      return <Divider text={row.text} busy={row.busy} />
    case 'notice':
      return <Notice row={row} />
    case 'artifact':
      return (
        <Named
          icon={<Icon name="file-01" size={18} color={t.ink2} />}
          title={row.title}
          note={row.note}
          onPress={() => navigation.navigate('Artifact', { hostId, id: row.artifactId })}
        />
      )
    case 'other':
      return (
        <Named
          icon={<Icon name="info" size={18} color={t.ink2} />}
          title={row.title}
          note={row.note}
          waiting={row.waiting}
        />
      )
    case 'ask':
      // The answer is given at the foot of the page; a plan is read here.
      return row.entry.permission?.plan ? (
        <View style={[styles.plan, { backgroundColor: t.sub }]}>
          <Reply markdown={row.entry.permission.plan.markdown} />
        </View>
      ) : null
    case 'end':
      return <End key={row.key} row={row} />
    case 'status':
      return <Status key={row.key} row={row} />
  }
})

const styles = StyleSheet.create({
  pressed: { opacity: 0.55 },
  tile: {
    width: 24,
    height: 24,
    borderRadius: 8,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  work: { minHeight: 28, gap: 8, flexDirection: 'row', alignItems: 'center' },
  workText: { flex: 1, fontSize: 14.5, lineHeight: 20 },
  mono: { fontFamily: MONO, fontSize: 13 },
  path: { fontFamily: MONO, fontSize: 12.5, lineHeight: 18 },
  time: { marginTop: 6, marginBottom: 2, paddingLeft: 31 },
  thread: { position: 'absolute', left: 11.5, top: 8, bottom: 8, width: 2, borderRadius: 1 },
  step: { minHeight: 34, gap: 7, flexDirection: 'row', alignItems: 'center' },
  bead: { position: 'absolute', left: -22, width: 7, height: 7, borderRadius: 4 },
  body: {
    marginBottom: 6,
    paddingVertical: 10,
    borderRadius: 14,
    borderCurve: 'continuous',
    overflow: 'hidden',
  },
  thought: { fontSize: 14, lineHeight: 21, paddingHorizontal: 14 },
  out: { ...plain, fontFamily: MONO, fontSize: 12, lineHeight: 19, paddingHorizontal: 14 },
  plan: { paddingHorizontal: 16, paddingVertical: 13, borderRadius: 18, borderCurve: 'continuous' },
  changes: {
    paddingHorizontal: 14,
    paddingVertical: 4,
    borderRadius: 18,
    borderCurve: 'continuous',
  },
  file: { height: 40, gap: 9, flexDirection: 'row', alignItems: 'center' },
  label: { alignSelf: 'flex-end', maxWidth: '86%', fontSize: 12.5 },
  spoken: {
    maxWidth: 330,
    alignSelf: 'flex-start',
    borderCurve: 'continuous',
    paddingHorizontal: 15,
    paddingBottom: 12,
  },
  spokenFirst: { paddingTop: 10, borderTopLeftRadius: 20, borderTopRightRadius: 20 },
  spokenLast: { paddingBottom: 10, borderBottomRightRadius: 20, borderBottomLeftRadius: 7 },
  bubble: {
    alignSelf: 'flex-end',
    maxWidth: '85%',
    paddingHorizontal: 15,
    paddingVertical: 10,
    borderRadius: 20,
    borderCurve: 'continuous',
  },
  card: {
    borderRadius: 18,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  across: {
    minHeight: 56,
    gap: 11,
    paddingHorizontal: 12,
    paddingVertical: 9,
    flexDirection: 'row',
    alignItems: 'center',
  },
  box: {
    width: 34,
    height: 34,
    borderRadius: 11,
    borderCurve: 'continuous',
    alignItems: 'center',
    justifyContent: 'center',
  },
  end: { minHeight: 24, gap: 14, flexDirection: 'row', alignItems: 'center' },
  note: { gap: 8, padding: 14, borderRadius: 18, borderCurve: 'continuous' },
  noteHead: { gap: 7, flexDirection: 'row', alignItems: 'center' },
  divider: { gap: 10, paddingVertical: 4, flexDirection: 'row', alignItems: 'center' },
  rule: { flex: 1, height: StyleSheet.hairlineWidth },
})
