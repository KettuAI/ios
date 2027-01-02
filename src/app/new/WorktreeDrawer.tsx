import { useEffect, useState } from 'react'
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native'
import Animated, { type CSSStyle } from 'react-native-reanimated'
import type { ViewStyle } from 'react-native'
import type { BranchList, GitStatus } from '@shared/git'
import { foldText } from '@shared/search-fold'
import {
  currentOf,
  refName,
  setApart,
  setBase,
  takesBranch,
  uncommitted,
  useApart,
  useBase,
  useFrame,
  useFresh,
} from '@/core/fresh'
import { request } from '@/core/net/hosts'
import { Icon } from '@/design/Icon'
import { Press, RowPress, T, tick } from '@/design/parts'
import { Handle, SheetHead, showSheet } from '@/design/Sheet'
import { MONO, plain, useTheme } from '@/design/theme'
import { t as say } from '@/i18n'
import { when } from '@/i18n/time'

/** Whether the session works in the project's folder or in a worktree, and what that is cut from. */
export const showWorktree = (status: GitStatus) =>
  showSheet((close) => <WorktreeDrawer status={status} close={close} />)

function WorktreeDrawer({ status, close }: { status: GitStatus; close: () => void }) {
  const [page, setPage] = useState<'main' | 'base' | 'branch'>('main')
  const back = () => setPage('main')
  // It is read here, so it is there by the time the branch is named.
  const frame = useFrame()
  if (page === 'base') return <Base status={status} back={back} />
  if (page === 'branch') return <Branch frame={frame} back={back} />
  return <Main status={status} frame={frame} open={setPage} close={close} />
}

const slides: CSSStyle<ViewStyle> = { transitionProperty: ['left'], transitionDuration: 220 }
function Main({
  status,
  frame,
  open,
  close,
}: {
  status: GitStatus
  frame?: { before: string; after: string }
  open: (page: 'base' | 'branch') => void
  close: () => void
}) {
  const t = useTheme()
  const apart = useApart()
  const base = useBase() ?? currentOf(status)
  const slug = useFresh((s) => s.slug)
  const left = uncommitted(status)
  const bad = !takesBranch(frame, slug)
  return (
    <>
      <SheetHead title={say('Where it works')} close={close} />
      <View style={[styles.two, { backgroundColor: t.sub }]}>
        <Animated.View
          style={[
            styles.thumb,
            slides,
            { left: apart ? 3 : '50%', backgroundColor: t.thumb },
            { boxShadow: '0 1px 3px rgba(0,0,0,0.1)' },
          ]}
        />
        {[true, false].map((to) => (
          <Pressable
            key={String(to)}
            accessibilityRole="button"
            accessibilityState={{ selected: apart === to }}
            onPress={() => {
              tick()
              setApart(to)
            }}
            style={styles.side}
          >
            <T style={{ fontSize: 15, fontWeight: '500', color: apart === to ? t.ink : t.ink2 }}>
              {say(to ? 'New worktree' : 'Project folder')}
            </T>
          </Pressable>
        ))}
      </View>
      <View style={[styles.card, { backgroundColor: t.sub }]}>
        <RowPress disabled={!apart} onPress={() => open('base')} style={styles.row}>
          <Icon name="branch" size={19} color={t.ink} />
          <T style={{ fontSize: 16, color: t.ink }}>{say(apart ? 'Cut from' : 'On branch')}</T>
          <T lines={1} cut="middle" style={[styles.value, { color: t.ink2 }]}>
            {refName(status, apart ? base : currentOf(status))}
          </T>
          {apart && <Icon name="chevron-right" size={14} color={t.faint} />}
        </RowPress>
        {apart && (
          <>
            <View style={[styles.rule, { backgroundColor: t.line }]} />
            <RowPress onPress={() => open('branch')} style={styles.row}>
              <Icon name="edit" size={19} color={t.ink} />
              <T style={{ fontSize: 16, color: t.ink }}>{say('Branch name')}</T>
              {slug ? (
                <T
                  lines={1}
                  cut="middle"
                  style={[styles.value, { color: bad ? t.badInk : t.ink2 }]}
                >
                  {`${frame?.before ?? ''}${slug}${frame?.after ?? ''}`}
                </T>
              ) : (
                <T style={[styles.auto, { color: t.ink3 }]}>{say('Named by itself')}</T>
              )}
              <Icon name="chevron-right" size={14} color={t.faint} />
            </RowPress>
          </>
        )}
      </View>
      <View style={styles.notes}>
        <T style={[styles.note, { color: t.ink2 }]}>
          {say(
            apart
              ? 'Files of its own, apart from the sessions that run.'
              : 'Other sessions in this project change the same files.',
          )}
        </T>
        {apart && left > 0 && (
          <T style={[styles.note, { fontWeight: '500', color: t.warnInk }]}>
            {say(
              '{n|uncommitted change stays|uncommitted changes stay} behind in the project folder.',
              { n: left },
            )}
          </T>
        )}
      </View>
    </>
  )
}

/** The head of a page within the drawer: back to the first. */
function PageHead({ title, back }: { title: string; back: () => void }) {
  const t = useTheme()
  return (
    <Handle>
      <View style={styles.head}>
        <Press
          accessibilityLabel={say('Back')}
          onPress={back}
          style={[styles.back, { backgroundColor: t.sub }]}
        >
          <Icon name="chevron-left" size={20} color={t.ink} />
        </Press>
        <T style={{ fontSize: 17, lineHeight: 24, fontWeight: '600', color: t.ink }}>{title}</T>
        <View style={{ width: 44 }} />
      </View>
    </Handle>
  )
}

/** The project's branches, the current one first, then those of its remotes. */
function Base({ status, back }: { status: GitStatus; back: () => void }) {
  const t = useTheme()
  const { hostId, project } = useFresh()
  const picked = useBase()
  const [list, setList] = useState<BranchList | null>(null)
  const [failed, setFailed] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  useEffect(() => {
    request<BranchList>(hostId, 'git.branches', { projectPath: project }).then(setList, (error) =>
      setFailed(String(error?.message ?? error).split('\n')[0]!),
    )
  }, [hostId, project])
  const current = currentOf(status)
  const words = foldText(query).trim()
  const has = (name: string) => foldText(name).includes(words)
  const local = [
    { name: current, at: list?.branches.find((b) => b.name === current)?.committedAt },
    ...(list?.branches ?? [])
      .filter((b) => b.name !== current)
      .map((b) => ({ name: b.name, at: b.committedAt })),
  ].filter((b) => has(b.name))
  const remote = (list?.remoteBranches ?? [])
    .filter((b) => has(b.name) && !local.some((l) => l.name === b.name))
    .map((b) => ({ name: b.name, at: b.committedAt }))
  const part = (title: string, items: typeof local, far = false) =>
    items.length > 0 && (
      <View key={title}>
        <T style={[styles.part, { color: t.ink2 }]}>{title}</T>
        <View style={[styles.card, { backgroundColor: t.sub }]}>
          {items.slice(0, 80).map((b, i) => (
            <View key={b.name}>
              {i > 0 && <View style={[styles.rule, { backgroundColor: t.line }]} />}
              <RowPress
                onPress={() => {
                  tick()
                  setBase(b.name === current ? undefined : b.name)
                  back()
                }}
                style={styles.row}
              >
                <Icon name={far ? 'cloud' : 'branch'} size={17} color={t.ink2} />
                <T lines={1} cut="middle" style={[styles.branch, { color: t.ink }]}>
                  {refName(status, b.name)}
                </T>
                {b.name === current && !far && (
                  <T style={{ fontSize: 12.5, color: t.ink3 }}>{say('current')}</T>
                )}
                <View style={{ flex: 1 }} />
                {!!b.at && <T style={{ fontSize: 13, color: t.ink3 }}>{when(b.at)}</T>}
                {b.name === (picked ?? current) && <Icon name="check" size={16} color={t.blue} />}
              </RowPress>
            </View>
          ))}
        </View>
      </View>
    )
  return (
    <>
      <PageHead title={say('Cut from')} back={back} />
      <View style={[styles.field, { backgroundColor: t.sub }]}>
        <Icon name="search" size={17} color={t.ink3} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          autoCorrect={false}
          autoCapitalize="none"
          placeholder={say('Find a branch')}
          placeholderTextColor={t.ink3}
          selectionColor={t.blue}
          style={[styles.input, plain, { color: t.ink }]}
        />
      </View>
      <ScrollView
        style={{ height: 380 }}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: 20 }}
      >
        {part(say('On the computer'), local)}
        {part(say('Remote'), remote, true)}
        {failed ? (
          <T style={[styles.nothing, { color: t.badInk }]}>{failed}</T>
        ) : !list ? (
          <ActivityIndicator style={{ marginTop: 20 }} color={t.ink3} />
        ) : (
          !local.length &&
          !remote.length && (
            <T style={[styles.nothing, { color: t.ink3 }]}>{say('No branches match')}</T>
          )
        )}
      </ScrollView>
    </>
  )
}

/** The name of the branch, in the frame the project gives its branches. */
function Branch({ frame, back }: { frame?: { before: string; after: string }; back: () => void }) {
  const t = useTheme()
  const slug = useFresh((s) => s.slug)
  const fine = takesBranch(frame, slug)
  const around = [styles.branch, { color: t.ink3 }]
  return (
    <>
      <PageHead title={say('Branch name')} back={back} />
      <View style={[styles.field, styles.named, { backgroundColor: t.sub }]}>
        {!!frame?.before && <T style={around}>{frame.before}</T>}
        <TextInput
          value={slug}
          onChangeText={(text) => useFresh.setState({ slug: text.replace(/\s+/g, '-') })}
          autoFocus
          autoCorrect={false}
          autoCapitalize="none"
          returnKeyType="done"
          onSubmitEditing={back}
          placeholder="fix-rss-feed-timezones"
          placeholderTextColor={t.faint}
          selectionColor={t.blue}
          style={[styles.input, plain, { fontFamily: MONO, color: fine ? t.ink : t.badInk }]}
        />
        {!!frame?.after && <T style={around}>{frame.after}</T>}
      </View>
      <T style={[styles.note, styles.under, { color: fine ? t.ink2 : t.badInk }]}>
        {say(
          fine
            ? 'Left empty, Kettu names it from what you write.'
            : 'Git does not take this name for a branch.',
        )}
      </T>
    </>
  )
}

const styles = StyleSheet.create({
  two: { height: 42, marginHorizontal: 16, borderRadius: 21, flexDirection: 'row' },
  thumb: { position: 'absolute', top: 3, width: '49%', height: 36, borderRadius: 18 },
  side: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  card: {
    marginTop: 12,
    marginHorizontal: 16,
    borderRadius: 22,
    borderCurve: 'continuous',
    overflow: 'hidden',
  },
  row: {
    minHeight: 50,
    gap: 12,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
  },
  value: { flex: 1, textAlign: 'right', fontFamily: MONO, fontSize: 14 },
  auto: { flex: 1, textAlign: 'right', fontSize: 15 },
  rule: { height: StyleSheet.hairlineWidth, marginLeft: 47 },
  notes: { gap: 2, paddingTop: 16, paddingBottom: 8, paddingHorizontal: 22 },
  note: { fontSize: 14, lineHeight: 21 },
  under: { paddingHorizontal: 22, paddingTop: 10, paddingBottom: 12 },
  head: {
    paddingLeft: 16,
    paddingRight: 16,
    paddingBottom: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  back: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  field: {
    height: 44,
    gap: 8,
    marginHorizontal: 16,
    paddingHorizontal: 15,
    borderRadius: 22,
    flexDirection: 'row',
    alignItems: 'center',
  },
  named: { gap: 0, height: 50, borderRadius: 18, borderCurve: 'continuous' },
  input: { flex: 1, height: 44, padding: 0, fontSize: 15.5 },
  part: { paddingTop: 14, paddingHorizontal: 30, fontSize: 14, lineHeight: 20, fontWeight: '600' },
  branch: { flexShrink: 1, fontFamily: MONO, fontSize: 14, lineHeight: 20 },
  nothing: { paddingVertical: 24, paddingHorizontal: 22, textAlign: 'center', fontSize: 14 },
})
