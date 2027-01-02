import type { NativeStackScreenProps } from '@react-navigation/native-stack'
import type { CommentAnchor } from '@shared/artifact-comments'
import type { Pin } from '@shared/artifact-runtime/page-messages'
import { CONTENT_ENTRIES } from '@shared/artifact-types'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { boardOf, type Board as Canvas } from '@/core/artifact/canvas'
import { entryOf, TYPES, type Version } from '@/core/artifact/files'
import { keyOf, type Artifact as Listed } from '@/core/artifact/lists'
import { ask, onSaid, useRead } from '@/core/net/ask'
import { useLists } from '@/core/net/lists'
import { setPrefs, usePrefs } from '@/core/prefs'
import { Card, Row } from '@/design/Group'
import { Glass, GlassSource } from '@/design/Glass'
import { Icon } from '@/design/Icon'
import { Press, T } from '@/design/parts'
import { SheetHead, showSheet } from '@/design/Sheet'
import { useTheme } from '@/design/theme'
import { failed, toast } from '@/design/Toast'
import { t as say } from '@/i18n'
import { when } from '@/i18n/time'
import { openSession, type Pages } from '../nav'
import { Nothing, useWaiting } from '../Page'
import { askText, Switch } from '../session/pickers'
import { useEdges } from '../place'
import { Head, Top } from '../Top'
import { Board, type Looked } from './Board'
import { numbered, showComments, write } from './Comments'
import { Deck } from './Deck'
import { Diagram } from './Diagram'
import { Document } from './Document'
import { askConsent, inDrawer, levels, openShared, showShare, showVersions } from './drawers'
import { Sheet } from './Sheet'
import { Web, type Pick } from './Web'

/** What a version holds, once read: one page, the pages of a canvas, or the text of a type. */
type Held =
  | { kind: 'page' }
  | { kind: 'canvas'; board: Canvas }
  | { kind: 'document' | 'slides' | 'sheet' | 'diagram'; text: string }
async function hold(version: Version): Promise<Held> {
  const type = version.content.type?.name
  if (type) return { kind: type, text: (await entryOf(version)) ?? '' }
  const board = await boardOf(version)
  return board ? { kind: 'canvas', board } : { kind: 'page' }
}

const MOST_OPENED = 200
/** An artifact, as it is now or was in an earlier version. */
export function Artifact({ route, navigation }: NativeStackScreenProps<Pages, 'Artifact'>) {
  const { hostId, id } = route.params
  const t = useTheme()
  const { top } = useEdges()
  const { bottom } = useSafeAreaInsets()
  const waiting = useWaiting()
  const [picked, setPicked] = useState<number | null>(route.params.version ?? null)
  const [held, setHeld] = useState<{ version: Version; held: Held } | { failed: string }>()
  const [points, setPoints] = useState(false)
  const [looked, setLooked] = useState<Looked>()
  const [turn, setTurn] = useState(0)

  const live = useRead(hostId, 'artifacts.list', { types: TYPES }, [
    'artifacts.changed',
    'artifacts.version',
    'artifacts.writing',
  ])
  const gone = useRead(hostId, 'artifacts.list', { deleted: true, types: TYPES }, [
    'artifacts.changed',
  ])
  const sharing = useRead(hostId, 'sharing.status', undefined, ['sharing.changed'])
  const page = sharing.data?.published.find((p) => p.id === id)
  const found = [...(live.data ?? []), ...(gone.data ?? [])].find((a) => a.id === id)
  const artifact: Listed | undefined = found && { ...found, hostId, page }
  const {
    data: content,
    failed: why,
    again,
  } = useRead(
    hostId,
    'artifacts.read',
    { id, types: TYPES, ...(picked && { version: picked }) },
    picked ? [] : ['artifacts.version'],
  )
  const version = useMemo(
    () => content && { hostId, id, content },
    // A version never changes, so the same one read again is not shown anew.
    [hostId, id, content?.version, content?.strict],
  )
  const { data: threads, again: readComments } = useRead(hostId, 'artifacts.comments', { id }, [
    'artifacts.comments',
    'artifacts.version',
  ])
  const author = useLists((s) => s[hostId]?.sessions[found?.sessionId ?? ''])
  const { data: versions } = useRead(hostId, 'artifacts.versions', { id }, ['artifacts.version'])
  const agent = useLists(
    (s) => s[hostId]?.agents.find((a) => a.id === author?.agentId)?.name ?? undefined,
  )
  const wide = usePrefs((s) => !!s.wide[`${hostId} ${id}`])

  useEffect(() => {
    ask(hostId, 'artifacts.watch', { id }).catch(() => undefined)
    const { opened } = usePrefs.getState()
    const newest = Object.entries({ ...opened, [keyOf({ hostId, id })]: Date.now() })
      .sort((a, b) => b[1] - a[1])
      .slice(0, MOST_OPENED)
    setPrefs({ opened: Object.fromEntries(newest) })
    const offs = [
      onSaid(hostId, 'artifacts.consentAsked', ({ ask: asked }) => {
        if (asked.artifactId === id) askConsent(hostId, asked)
      }),
      // The page stopped waiting before the user allowed it, so it opens again to use it.
      onSaid(hostId, 'artifacts.consentSettled', ({ artifactId, reload }) => {
        if (artifactId === id && reload) setTurn((n) => n + 1)
      }),
    ]
    return () => {
      offs.forEach((off) => off())
      ask(hostId, 'artifacts.unwatch', { id }).catch(() => undefined)
    }
  }, [hostId, id])
  useEffect(() => {
    if (!version) return
    let here = true
    hold(version).then(
      (made) => here && setHeld({ version, held: made }),
      (error) => here && setHeld({ failed: (error as Error)?.message ?? String(error) }),
    )
    if (!picked)
      ask(hostId, 'artifacts.seen', { id, version: version.content.version }).catch(() => undefined)
    return () => void (here = false)
  }, [version])

  const order = useMemo(() => numbered(threads), [threads])
  const pinsOf = useCallback(
    (path: string): Pin[] =>
      order.flatMap((thread, i) =>
        thread.anchor.path === path && !thread.resolvedAt
          ? [
              {
                n: i + 1,
                src: thread.anchor.missing ? null : thread.anchor.offset,
                answered: !!thread.changedAt,
                ...(thread.anchor.point && { point: thread.anchor.point }),
              },
            ]
          : [],
      ),
    [order],
  )
  const pins = useMemo(() => pinsOf('index.html'), [pinsOf])
  const head = found?.version
  const shown = held && 'held' in held ? held : undefined
  const kind = shown?.held.kind
  const title = artifact?.title ?? content?.title ?? ''
  const number = content?.version ?? head
  const now = useLists((s) => found?.editing.map((e) => s[hostId]?.sessions[e]).find(Boolean))

  const anchor = (pick?: Pick): CommentAnchor => ({
    version: number ?? 1,
    path:
      pick?.path ??
      (content?.type
        ? CONTENT_ENTRIES[content.type.name]
        : kind === 'canvas' && looked
          ? looked.path
          : 'index.html'),
    page: kind === 'canvas' && looked ? { number: looked.number, name: looked.name || null } : null,
    offset: pick?.src ?? null,
    tag: pick?.tag ?? null,
    text: pick?.text ?? '',
    ...(pick?.point && { point: pick.point }),
    missing: false,
  })
  const comments = () =>
    artifact &&
    showComments(
      artifact,
      kind === 'page' || kind === 'canvas' ? () => setPoints(true) : undefined,
      anchor(),
    )
  const point = (pick: Pick) => {
    setPoints(false)
    write(say('Comment'), pick.text || `<${pick.tag}>`, (body) =>
      ask(hostId, 'artifacts.comment', { id, anchor: anchor(pick), body }).then(
        () => {
          readComments()
          comments()
        },
        failed(say('The comment did not arrive')),
      ),
    )
  }
  const share = () => showShare(hostId, id, head ?? number ?? 1, title)
  const pickVersion = () => showVersions({ hostId, id, picked, pick: setPicked })
  const more = () =>
    artifact &&
    showSheet((close) => (
      <More
        artifact={artifact}
        wide={kind === 'page'}
        versions={versions?.length}
        pickVersion={pickVersion}
        share={share}
        close={close}
        left={() => navigation.goBack()}
      />
    ))

  const inside = () => {
    if (held && 'failed' in held)
      return (
        <Nothing
          state="failed"
          words={`${say('This did not open')} · ${held.failed}`}
          again={again}
        />
      )
    if (!shown)
      return <Nothing state={why && !content ? 'failed' : 'reading'} words={why} again={again} />
    const { version: of, held: what } = shown
    switch (what.kind) {
      case 'page':
        return (
          <Web
            key={turn}
            version={of}
            width={wide ? 1024 : undefined}
            picks={points}
            pins={pins}
            onPick={point}
            onPin={comments}
            style={{ paddingTop: top - 8, backgroundColor: t.bg }}
          />
        )
      case 'canvas':
        return (
          <Board
            key={turn}
            version={of}
            board={what.board}
            picks={points}
            pinsOf={pinsOf}
            onLook={setLooked}
            onPick={point}
            onPin={comments}
            share={share}
          />
        )
      case 'document': {
        const made = versions?.find((v) => v.version === of.content.version)
        const by = made && `${agent ?? say('You')} · ${when(made.createdAt)}`
        return <Document version={of} text={what.text} by={by} />
      }
      case 'slides':
        return <Deck version={of} text={what.text} />
      case 'sheet':
        return <Sheet text={what.text} />
      case 'diagram':
        return <Diagram text={what.text} />
    }
  }
  const pill = kind === 'page' || kind === 'document' || kind === 'diagram'
  const level = levels[page?.access ?? 'private']
  const ground = kind === 'canvas' || kind === 'slides' ? 'page' : 'bg'
  return (
    <View style={{ flex: 1, backgroundColor: t[ground] }}>
      <GlassSource>
        {inside()}
        <Head ground={ground} />
      </GlassSource>
      <Top
        left={[
          {
            icon: 'back',
            name: 'Back',
            count: waiting,
            onPress: () => navigation.goBack(),
          },
        ]}
        title={
          <Press onPress={pickVersion} style={{ alignItems: 'center' }}>
            <T lines={1} style={{ fontSize: 17, lineHeight: 22, fontWeight: '600', color: t.ink }}>
              {title}
            </T>
            <View style={styles.sub}>
              <T lines={1} style={{ fontSize: 13, lineHeight: 17, color: t.ink2 }}>
                {[
                  number ? say('Version {n}', { n: number }) : '',
                  now && !picked ? say('being written') : '',
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </T>
              {!!number && <Icon name="chevron-down" size={12} color={t.ink3} />}
            </View>
          </Press>
        }
        right={
          artifact && [
            {
              icon: 'comment',
              name: 'Comments',
              dot: order.some((thread) => !thread.resolvedAt) && 'blue',
              onPress: comments,
            },
            { icon: 'more', name: 'More', onPress: more },
          ]
        }
      />
      {points ? (
        <View pointerEvents="box-none" style={[styles.foot, { bottom: Math.max(bottom, 14) }]}>
          <Glass over style={styles.pill}>
            <T style={[styles.words, { color: t.ink }]}>{say('Tap what should change')}</T>
            <View style={[styles.rule, { backgroundColor: t.line2 }]} />
            <Press hitSlop={10} onPress={() => setPoints(false)}>
              <T style={[styles.words, { color: t.blue }]}>{say('Cancel')}</T>
            </Press>
          </Glass>
        </View>
      ) : picked && head && picked !== head ? (
        <View pointerEvents="box-none" style={[styles.foot, { bottom: Math.max(bottom, 14) }]}>
          <Glass over style={styles.pill}>
            <Icon name="clock" size={16} color={t.ink2} />
            <T style={[styles.words, { color: t.ink2 }]}>{say('An earlier version')}</T>
            <View style={[styles.rule, { backgroundColor: t.line2 }]} />
            <Press hitSlop={10} onPress={() => setPicked(null)}>
              <T style={[styles.words, { color: t.blue }]}>{say('Show the newest')}</T>
            </Press>
          </Glass>
        </View>
      ) : (
        pill &&
        artifact && (
          <View pointerEvents="box-none" style={[styles.foot, { bottom: Math.max(bottom, 14) }]}>
            <Press onPress={share}>
              <Glass over style={styles.pill}>
                <Icon name={level.icon} size={16} color={t.ink2} />
                <T style={[styles.words, { color: t.ink2 }]}>{say(level.short)}</T>
                <View style={[styles.rule, { backgroundColor: t.line2 }]} />
                <T style={[styles.words, { color: t.ink2 }]}>{say('Share')}</T>
              </Glass>
            </Press>
          </View>
        )
      )}
    </View>
  )
}

/** What else can be done with an artifact. */
function More({
  artifact,
  wide,
  versions,
  pickVersion,
  share,
  close,
  left,
}: {
  artifact: Listed
  /** It is a page, which can be laid out as on a computer. */
  wide: boolean
  versions?: number
  pickVersion: () => void
  share: () => void
  close: () => void
  left: () => void
}) {
  const t = useTheme()
  const { hostId, id, title, page, sessionId } = artifact
  const key = `${hostId} ${id}`
  const all = usePrefs((s) => s.wide)
  const session = useLists((s) => s[hostId]?.sessions[sessionId])
  const then = (next: () => void) => () => {
    close()
    setTimeout(next, 300)
  }
  const ground = [inDrawer, { backgroundColor: t.sub }]
  const online = page?.target === 'kettu' || page?.target === 'cloudflare'
  return (
    <>
      <SheetHead title={title} close={close} />
      <Card style={ground}>
        {wide && (
          <Row
            first
            plain
            icon="computer"
            name={say('As wide as on a computer')}
            end={
              <Switch
                on={!!all[key]}
                label={say('As wide as on a computer')}
                onChange={(on) => setPrefs({ wide: { ...all, [key]: on || undefined } })}
              />
            }
          />
        )}
        <Row
          first={!wide}
          icon="share"
          name={say('Who can see it')}
          value={say(levels[page?.access ?? 'private'].name)}
          onPress={then(share)}
        />
        {online && (
          <Row
            plain
            icon="globe"
            name={say('Open in the browser')}
            onPress={then(
              () => void openShared(hostId, page).catch(failed(say('This did not open'))),
            )}
          />
        )}
      </Card>
      <Card style={ground}>
        <Row
          first
          icon="bubble-chat"
          name={say('Its session')}
          value={session ? (session.title ?? say('New session')) : say('Gone')}
          onPress={session && then(() => openSession(hostId, sessionId))}
        />
        <Row
          icon="clock"
          name={say('Versions')}
          value={versions ? say('{n}', { n: versions }) : undefined}
          onPress={then(pickVersion)}
        />
        <Row
          icon="edit"
          plain
          name={say('Rename')}
          onPress={then(() =>
            askText(
              say('Rename'),
              title,
              (next) =>
                void ask(hostId, 'artifacts.rename', { id, title: next.slice(0, 120) }).catch(
                  failed(say('It was not renamed')),
                ),
            ),
          )}
        />
      </Card>
      <Card style={[ground, { marginBottom: 4 }]}>
        <Row
          first
          plain
          kind="bad"
          icon="delete-02"
          name={say('Delete')}
          onPress={() => {
            close()
            ask(hostId, 'artifacts.delete', { id }).then(
              () => {
                left()
                toast(say('It is in Recently deleted for 30 days'))
              },
              failed(say('It was not deleted')),
            )
          }}
        />
      </Card>
    </>
  )
}

const styles = StyleSheet.create({
  sub: { height: 17, gap: 2, flexDirection: 'row', alignItems: 'center' },
  foot: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
  pill: {
    height: 44,
    gap: 7,
    paddingLeft: 15,
    paddingRight: 18,
    borderRadius: 22,
    flexDirection: 'row',
    alignItems: 'center',
  },
  words: { fontSize: 14.5, lineHeight: 20, fontWeight: '500' },
  rule: { width: StyleSheet.hairlineWidth, height: 18, marginHorizontal: 4 },
})
