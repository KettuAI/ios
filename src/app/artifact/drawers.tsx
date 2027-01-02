import type { VersionSummary } from '@shared/artifacts'
import type { PublishedArtifact, ShareAccess, SharingFailure, SharingStatus } from '@shared/sharing'
import * as Clipboard from 'expo-clipboard'
import * as Browser from 'expo-web-browser'
import { useEffect, useState } from 'react'
import { ScrollView, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { ask, useRead, type Result } from '@/core/net/ask'
import { useLists } from '@/core/net/lists'
import { Card, Foot, Row, Small } from '@/design/Group'
import { Icon, type IconName } from '@/design/Icon'
import { Big, Dots, T, tick } from '@/design/parts'
import { SheetHead, showSheet } from '@/design/Sheet'
import { MONO, useTheme } from '@/design/theme'
import { failed, toast } from '@/design/Toast'
import { t as say, type Text } from '@/i18n'
import { when } from '@/i18n/time'
import { confirm } from '../session/pickers'

export const inDrawer = { borderWidth: 0, marginBottom: 12 }

/** Every version there was; picking one shows it behind the drawer. */
export const showVersions = (given: Parameters<typeof Versions>[0]) =>
  showSheet((close) => <Versions {...given} close={close} />, { scrolls: true })
function Versions({
  hostId,
  id,
  picked,
  pick,
  close = () => undefined,
}: {
  hostId: string
  id: string
  picked: number | null
  /** Null for the newest, whichever that is. */
  pick: (version: number | null) => void
  close?: () => void
}) {
  const t = useTheme()
  const { bottom } = useSafeAreaInsets()
  const { data } = useRead(hostId, 'artifacts.versions', { id }, ['artifacts.version'])
  const [at, setAt] = useState(picked)
  const all = [...(data ?? [])].sort((a, b) => b.version - a.version)
  const head = all[0]?.version
  const now = at ?? head
  const back = () => {
    close()
    ask(hostId, 'artifacts.restoreVersion', { id, version: now!, baseVersion: head! }).then(
      ({ version }) => {
        pick(null)
        toast(say('Restored as version {n}', { n: version }))
      },
      failed(say('It was not restored')),
    )
  }
  const note = ({ version, createdAt, note: words }: VersionSummary) =>
    [version === head ? say('Now') : when(createdAt), words].filter(Boolean).join(' · ')
  return (
    <>
      <SheetHead title={say('Versions')} close={close} />
      <ScrollView style={{ maxHeight: 420 }} showsVerticalScrollIndicator={false}>
        <Card style={[inDrawer, { backgroundColor: t.sub }]}>
          {all.length === 0 && <Dots size={18} />}
          {all.map((version, i) => (
            <Row
              key={version.version}
              first={!i}
              plain
              name={say('Version {n}', { n: version.version })}
              note={note(version)}
              end={
                version.version === now ? <Icon name="check" size={19} color={t.blue} /> : undefined
              }
              onPress={() => {
                tick()
                const to = version.version === head ? null : version.version
                setAt(to)
                pick(to)
              }}
            />
          ))}
        </Card>
      </ScrollView>
      <View style={[styles.foot, { paddingBottom: Math.max(bottom + 6, 20) }]}>
        <Big
          fill
          main
          icon="refresh"
          name={say('Restore this version')}
          off={at === null || at === head}
          onPress={back}
        />
      </View>
    </>
  )
}

export const levels: Record<ShareAccess, { icon: IconName; name: Text; note: Text; short: Text }> =
  {
    private: {
      icon: 'lock',
      name: 'Only you',
      note: 'Opens signed in to your account',
      short: 'Only you can see it',
    },
    code: {
      icon: 'key',
      name: 'People with the code',
      note: 'The link and its access code',
      short: 'Seen with a code',
    },
    public: {
      icon: 'globe',
      name: 'Anyone with the link',
      note: 'No need to sign in',
      short: 'Seen by anyone with the link',
    },
  }
const reasons: Partial<Record<SharingFailure, Text>> = {
  signed_out: 'Sign in to a Kettu account on the computer first',
  other_account: 'Another account shared this page',
  storage_full: 'The account’s storage is full',
  page_too_large: 'The page is too large to share',
  taken_down: 'This page was taken down',
  rate_limited: 'Too many changes at once. Try again in a while',
  network: 'The computer could not reach the service',
}
type Answer = Result<'sharing.publish'>

/** Who can open an artifact's page, and its link. */
export const showShare = (hostId: string, id: string, version: number, title: string) =>
  showSheet((close) => <Share {...{ hostId, id, version, title, close }} />)
function Share({
  hostId,
  id,
  version,
  title,
  close,
}: {
  hostId: string
  id: string
  version: number
  title: string
  close: () => void
}) {
  const t = useTheme()
  const { data, failed: why } = useRead(hostId, 'sharing.status', undefined, ['sharing.changed'])
  const [said, setSaid] = useState<SharingStatus>()
  const [busy, setBusy] = useState<ShareAccess | 'other' | null>(null)
  const [people, setPeople] = useState<number | null>(null)
  useEffect(() => setSaid(undefined), [data])
  const status = said ?? data
  const page: PublishedArtifact | undefined = status?.published.find((p) => p.id === id)
  const online = !!page && page.target === 'kettu'
  useEffect(() => {
    if (online) void ask(hostId, 'sharing.visitors', { id }).then(setPeople, () => undefined)
  }, [online])
  const run = (what: ShareAccess | 'other', asked: Promise<Answer>) => {
    setBusy(what)
    asked
      .then(
        (answer) => {
          if ('status' in answer) return setSaid(answer.status)
          const reason = reasons[answer.failed]
          toast(
            reason
              ? say(reason)
              : `${say('This did not work')} · ${answer.message ?? answer.failed}`,
            true,
          )
        },
        failed(say('This did not work')),
      )
      .finally(() => setBusy(null))
  }
  const pick = (access: ShareAccess) => {
    tick()
    if (page && page.access === access) return
    run(
      access,
      page
        ? ask(hostId, 'sharing.setAccess', { id, access })
        : ask(hostId, 'sharing.publish', { id, version, target: 'kettu', access }),
    )
  }
  const copy = (text: string, what: string) =>
    void Clipboard.setStringAsync(text).then(() => toast(what))
  const signedOut = !!status && !status.kettu.account && !page
  const locked = signedOut || page?.otherAccount || page?.target === 'cloudflare'
  const ground = [inDrawer, { backgroundColor: t.sub }]
  return (
    <>
      <SheetHead title={say('Who can see it')} close={close} />
      <Card style={[ground, locked && { opacity: 0.5 }]}>
        {(Object.keys(levels) as ShareAccess[]).map((access, i) => (
          <Row
            key={access}
            first={!i}
            plain
            icon={levels[access].icon}
            name={say(levels[access].name)}
            note={say(levels[access].note)}
            onPress={locked || busy || !status ? undefined : () => pick(access)}
            end={
              busy === access ? (
                <Dots size={17} />
              ) : (page?.access ?? 'private') === access ? (
                <Icon name="check" size={19} color={t.blue} />
              ) : undefined
            }
          />
        ))}
      </Card>
      {locked && (
        <Foot>
          {signedOut
            ? say('Sign in to a Kettu account on the computer first')
            : page?.target === 'cloudflare'
              ? say('This page is on Cloudflare. Change it on the computer.')
              : say('Another account shared this page')}
        </Foot>
      )}
      {!status && why && <Foot>{why}</Foot>}
      {page && (
        <>
          <View style={[styles.link, { backgroundColor: t.sub }]}>
            <T
              lines={1}
              cut="middle"
              style={{ flex: 1, fontFamily: MONO, fontSize: 14, color: t.ink }}
            >
              {page.url.replace(/^https:\/\//, '')}
            </T>
            <Small name={say('Copy')} onPress={() => copy(page.url, say('Link copied'))} />
          </View>
          {page.access === 'code' && page.code && (
            <View style={[styles.link, { backgroundColor: t.sub }]}>
              <T style={{ fontSize: 15, color: t.ink2 }}>{say('Code')}</T>
              <T style={{ flex: 1, fontFamily: MONO, fontSize: 15, color: t.ink }}>{page.code}</T>
              {!locked && (
                <Small
                  main={false}
                  name={say('New code')}
                  onPress={() => run('other', ask(hostId, 'sharing.newCode', { id }))}
                />
              )}
              <Small
                name={say('Copy')}
                onPress={() =>
                  copy(`${page.url}\n${say('Code')} ${page.code}`, say('Link and code copied'))
                }
              />
            </View>
          )}
          <View style={{ marginTop: 14 }}>
            <Foot>
              {[
                people ? say('{n|person looks|people look} at it now', { n: people }) : '',
                page.version < version && !status?.auto.enabled
                  ? say('It shows version {n}', { n: page.version })
                  : say('The link stays the same for new versions'),
              ]
                .filter(Boolean)
                .join(' · ')}
            </Foot>
          </View>
          {!locked && (
            <Card style={[ground, { marginTop: -8, marginBottom: 4 }]}>
              {page.version < version && (
                <Row
                  first
                  plain
                  icon="refresh"
                  name={say('Show version {n} there', { n: version })}
                  end={busy === 'other' ? <Dots size={17} /> : undefined}
                  onPress={() => run('other', ask(hostId, 'sharing.update', { id, version }))}
                />
              )}
              <Row
                first={page.version >= version}
                plain
                kind="bad"
                icon="close"
                name={say('Stop sharing')}
                onPress={() =>
                  confirm(
                    say('Stop sharing “{name}”?', { name: title }),
                    say('Its link stops working for everyone. The artifact stays.'),
                    say('Stop sharing'),
                    () => run('other', ask(hostId, 'sharing.unpublish', { id })),
                  )
                }
              />
            </Card>
          )}
        </>
      )}
    </>
  )
}
/** Opens a shared page in the browser, signed in where only the user can see it. */
export async function openShared(hostId: string, page: PublishedArtifact): Promise<void> {
  if (page.access === 'public') return void (await Browser.openBrowserAsync(page.url))
  const answer = await ask(hostId, 'sharing.openLink', { id: page.id })
  if ('url' in answer) await Browser.openBrowserAsync(answer.url)
  else {
    const reason = reasons[answer.failed]
    toast(reason ? say(reason) : (answer.message ?? answer.failed), true)
  }
}

/** A page asks to read the project's files or to ask an agent, and waits. */
export function askConsent(
  hostId: string,
  {
    requestId,
    title,
    project,
    capability,
    agent,
  }: {
    requestId: string
    title: string
    project: string
    capability: 'files' | 'sample'
    agent: string | null
  },
): void {
  const folder = project.replace(/.*[/\\]/, '')
  const name = useLists.getState()[hostId]?.agents.find((a) => a.id === agent)?.name ?? agent
  const answer = (allow: boolean) =>
    void ask(hostId, 'artifacts.consent', { requestId, allow }).catch(
      failed(say('The answer did not arrive')),
    )
  showSheet((close) => (
    <Consent
      title={title}
      text={
        capability === 'files'
          ? say('It wants to read the files of {project}. It can change nothing.', {
              project: folder,
            })
          : say('It wants to ask {agent}, which uses your plan.', {
              agent: name ?? say('an agent'),
            })
      }
      answer={(allow) => {
        close()
        answer(allow)
      }}
    />
  ))
}
function Consent({
  title,
  text,
  answer,
}: {
  title: string
  text: string
  answer: (allow: boolean) => void
}) {
  const t = useTheme()
  return (
    <>
      <SheetHead title={title} close={() => answer(false)} />
      <T style={[styles.text, { color: t.ink2 }]}>{text}</T>
      <View style={styles.foot}>
        <Big fill name={say('Don’t allow')} onPress={() => answer(false)} />
        <Big fill main name={say('Allow')} onPress={() => answer(true)} />
      </View>
    </>
  )
}

const styles = StyleSheet.create({
  foot: { gap: 10, paddingTop: 4, paddingHorizontal: 16, flexDirection: 'row' },
  link: {
    minHeight: 50,
    gap: 8,
    marginHorizontal: 16,
    marginBottom: 8,
    paddingLeft: 18,
    paddingRight: 8,
    borderRadius: 25,
    flexDirection: 'row',
    alignItems: 'center',
  },
  text: { paddingHorizontal: 22, paddingBottom: 16, fontSize: 15, lineHeight: 22 },
})
