import type { NativeStackScreenProps } from '@react-navigation/native-stack'
import { useState } from 'react'
import { ScrollView, StyleSheet, TextInput, View } from 'react-native'
import type { AgentId } from '@shared/agents'
import {
  BOT_AVATAR_PALETTES,
  BOT_AVATAR_PRESETS,
  slugifyBotHandle,
  type BotAvatar,
  type BotGrant,
  type BotView,
} from '@shared/bots'
import { create } from 'zustand'
import { levels, placesOf, samePlace, seatOf } from '@/core/bots'
import { useOnline } from '@/core/computer'
import { agentName } from '@/core/handover'
import { menuAgents, type Picks } from '@/core/models'
import { ask } from '@/core/net/ask'
import { nameOf, useHosts } from '@/core/net/hosts'
import { useHostLists } from '@/core/net/lists'
import { chosen } from '@/core/options'
import { BotFace, hueOf } from '@/design/BotFace'
import { Cap, Card, Foot, Row } from '@/design/Group'
import { AgentMark, Big, Press, SystemMark, T, tick } from '@/design/parts'
import { plain, useTheme } from '@/design/theme'
import { failed } from '@/design/Toast'
import { t as say, type Text } from '@/i18n'
import { openBot, type Pages } from '../nav'
import { Page } from '../Page'
import { showAgentPanel } from '../session/AgentPanel'
import { showMenu } from '../session/pickers'
import { addPlaces } from './Places'
import { pickLevel, PlaceMark, placeName, withLevel } from './parts'

/** Things one wants looked after, to start from and change. */
const examples: [name: Text, what: Text][] = [
  [
    'Look after servers',
    'Watches the servers: disks, certificates and services. Puts right what it can by itself and calls me for the rest.',
  ],
  [
    'Keep an eye on pull requests',
    'Goes through open pull requests, says what is wrong with them and what can be merged.',
  ],
  [
    'Write the weekly report',
    'Collects what was done in the week and has a draft of the report ready on Friday.',
  ],
  [
    'A round every night',
    'Runs the tests and looks over dependencies and backups at night, with the outcome in the morning.',
  ],
]
/** Who will do its work, read by the panel over the page as well. */
const useWho = create<{ agentId: string; picks: Picks }>(() => ({ agentId: '', picks: {} }))

export function NewBot({ navigation, route }: NativeStackScreenProps<Pages, 'NewBot'>) {
  const t = useTheme()
  const { hosts, connections } = useHosts()
  useState(() => useWho.setState({ agentId: '', picks: {} }))
  const [hostId, setHost] = useState(
    () =>
      route.params?.hostId ??
      hosts.find((h) => connections[h.id]?.state === 'online')?.id ??
      hosts[0]?.id ??
      '',
  )
  const online = useOnline(hostId)
  const lists = useHostLists(hostId)
  const host = hosts.find((h) => h.id === hostId)
  const [look, setLook] = useState<Extract<BotAvatar, { kind: 'preset' }>>({
    kind: 'preset',
    preset: 'fox',
    palette: 'fox',
  })
  const [name, setName] = useState('')
  const [what, setWhat] = useState('')
  const [grants, setGrants] = useState<BotGrant[]>([])
  const [busy, setBusy] = useState(false)
  const { agentId, options } = useSeat(hostId)
  const model = options.find((o) => o.category === 'model' && o.type !== 'boolean')
  const draft = { id: 'new', name, avatar: look, status: 'idle', grants } as unknown as BotView
  const places = placesOf(draft)
  const make = () => {
    const { picks } = useWho.getState()
    const value = (category: string) => {
      const option = options.find((o) => o.category === category && o.type !== 'boolean')
      return option && option.id in picks ? String(option.value) : null
    }
    const text = what.trim()
    setBusy(true)
    void ask(hostId, 'bots.create', {
      name: name.trim(),
      handle: handleFor(name, lists.bots),
      avatar: look,
      agentId: agentId as AgentId,
      model: value('model'),
      effort: value('thought_level'),
      grants,
      ...(text ? { roleMarkdown: text, description: firstLine(text) } : {}),
    })
      .then(
        (bot) => {
          navigation.goBack()
          openBot(hostId, bot)
        },
        failed(say('That did not work')),
      )
      .finally(() => setBusy(false))
  }
  return (
    <Page
      title={say('New Bot')}
      foot={
        <View style={{ flex: 1 }}>
          <Big main off={!online || busy || !name.trim()} name={say('Create')} onPress={make} />
        </View>
      }
    >
      <View style={{ alignItems: 'center', paddingTop: 6, paddingBottom: 16 }}>
        <BotFace hostId={hostId} bot={draft} size={96} />
      </View>
      <ScrollView
        horizontal
        style={{ flexGrow: 0 }}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.faces}
      >
        {BOT_AVATAR_PRESETS.map((preset) => (
          <Press
            key={preset}
            accessibilityLabel={preset}
            accessibilityState={{ selected: preset === look.preset }}
            onPress={() => {
              tick()
              setLook({ ...look, preset })
            }}
            style={[
              styles.face,
              { borderColor: preset === look.preset ? hueOf(look) : 'transparent' },
            ]}
          >
            <BotFace
              hostId={hostId}
              bot={{ ...draft, id: preset, avatar: { ...look, preset } }}
              size={40}
            />
          </Press>
        ))}
      </ScrollView>
      <View style={styles.colors}>
        {BOT_AVATAR_PALETTES.map((palette) => {
          const hue = hueOf({ ...look, palette })
          const on = palette === look.palette
          return (
            <Press
              key={palette}
              hitSlop={6}
              accessibilityLabel={palette}
              accessibilityState={{ selected: on }}
              onPress={() => {
                tick()
                setLook({ ...look, palette })
              }}
              style={[styles.color, { borderColor: on ? hue : `${hue}00` }]}
            >
              <View style={{ flex: 1, borderRadius: 9, backgroundColor: hue }} />
            </Press>
          )
        })}
      </View>
      <Card style={styles.name}>
        <T style={{ fontSize: 16, lineHeight: 22, color: t.ink }}>{say('Name')}</T>
        <TextInput
          value={name}
          onChangeText={setName}
          placeholder={say('Such as Dev')}
          placeholderTextColor={t.faint}
          selectionColor={t.blue}
          maxLength={40}
          returnKeyType="done"
          style={[plain, styles.field, { color: t.ink }]}
        />
      </Card>
      <Cap>{say('What it looks after')}</Cap>
      <Card style={{ marginBottom: 12 }}>
        <TextInput
          value={what}
          onChangeText={setWhat}
          multiline
          scrollEnabled={false}
          placeholder={say('What it looks after and how it works')}
          placeholderTextColor={t.faint}
          selectionColor={t.blue}
          style={[plain, styles.what, { color: t.ink }]}
        />
      </Card>
      <ScrollView
        horizontal
        style={{ flexGrow: 0 }}
        keyboardShouldPersistTaps="handled"
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.pills}
      >
        {examples.map(([title, text]) => (
          <Press
            key={title}
            onPress={() => {
              tick()
              setWhat(say(text))
            }}
            style={[styles.pill, { backgroundColor: t.card, borderColor: t.line }]}
          >
            <T style={{ fontSize: 14.5, lineHeight: 20, fontWeight: '500', color: t.ink }}>
              {say(title)}
            </T>
          </Press>
        ))}
      </ScrollView>
      <Cap>{say('How it runs')}</Cap>
      <Card>
        <Row
          first
          icon={<AgentMark agentId={agentId} size={21} />}
          name={say('Agent')}
          value={chosen(model) ?? agentName(hostId, agentId)}
          onPress={() =>
            showAgentPanel(() => useSeat(hostId), {
              set: (id, value) =>
                useWho.setState(({ picks }) => ({ agentId, picks: { ...picks, [id]: value } })),
              choose: (id, picks) => useWho.setState({ agentId: id, picks }),
            })
          }
        />
        <Row
          icon={<SystemMark platform={host?.platform ?? ''} size={20} color={t.ink2} />}
          name={say('Lives on')}
          value={nameOf(host)}
          onPress={
            hosts.length > 1
              ? () =>
                  showMenu(say('Lives on'), [
                    hosts.map((h) => ({
                      icon: 'computer',
                      name: nameOf(h),
                      onPress: () => {
                        setHost(h.id)
                        setGrants([])
                        useWho.setState({ agentId: '', picks: {} })
                      },
                    })),
                  ])
              : undefined
          }
        />
      </Card>
      <Cap>{say('What it may touch')}</Cap>
      <Card>
        {places.map((grant, i) => (
          <Row
            key={`${grant.kind}/${grant.hostId}/${'path' in grant ? grant.path : ''}`}
            first={!i}
            icon={<PlaceMark hostId={hostId} grant={grant} />}
            name={placeName(grant)}
            value={say(levels[grant.level].name)}
            onPress={() => pickLevel(grant, (level) => setGrants(withLevel(grants, grant, level)))}
          />
        ))}
        {grants.map(
          (grant, i) =>
            grant.kind === 'ssh' && (
              <Row
                key={grant.serverId}
                first={!places.length && !i}
                plain
                icon="server-stack-01"
                name={grant.name ?? say('SSH server')}
                value={say('Runs commands')}
                onPress={() => setGrants(grants.filter((g) => !samePlace(g, grant)))}
              />
            ),
        )}
        {online && (
          <Row
            first={!grants.length}
            plain
            kind="blue"
            icon="plus"
            name={say('Add a project or server')}
            onPress={() =>
              addPlaces(hostId, name.trim() || say('the Bot'), grants, (next) =>
                setGrants([...grants, ...next]),
              )
            }
          />
        )}
      </Card>
      <Foot>{say('It asks in the chat when it needs more.')}</Foot>
    </Page>
  )
}
/** What it is called by with an @, with a number when another Bot has that. */
function handleFor(name: string, bots: BotView[]): string {
  const taken = new Set(bots.map((b) => b.handle))
  const wanted = slugifyBotHandle(name)
  for (let n = 1; ; n++) {
    const handle = n === 1 ? wanted : `${wanted}-${n}`
    if (!taken.has(handle)) return handle
  }
}
/** The first sentence says in short what the whole is about. */
const firstLine = (text: string) => (/^.*?[.!?。！？]/.exec(text)?.[0] ?? text).slice(0, 120)

function useSeat(hostId: string) {
  const lists = useHostLists(hostId)
  const { agentId: picked, picks } = useWho()
  const agents = menuAgents(lists.agents)
  const agentId = agents.some((a) => a.id === picked) ? picked : (agents[0]?.id ?? '')
  const nobody = { agentId: '', model: null, effort: null } as unknown as BotView
  return {
    hostId,
    agentId,
    options: seatOf(lists, nobody, agentId, picks).filter((o) => o.category !== 'mode'),
    running: false,
  }
}

const styles = StyleSheet.create({
  faces: { gap: 6, paddingHorizontal: 16, paddingBottom: 14 },
  face: { padding: 4, borderWidth: 2, borderRadius: 17, borderCurve: 'continuous' },
  colors: { gap: 12, paddingBottom: 20, flexDirection: 'row', justifyContent: 'center' },
  color: { width: 28, height: 28, padding: 3, borderWidth: 2, borderRadius: 14 },
  name: { minHeight: 50, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center' },
  field: { flex: 1, paddingVertical: 12, fontSize: 16, textAlign: 'right' },
  what: {
    minHeight: 96,
    paddingHorizontal: 16,
    paddingVertical: 12,
    fontSize: 16,
    lineHeight: 23,
    textAlignVertical: 'top',
  },
  pills: { gap: 9, paddingHorizontal: 16, paddingBottom: 20 },
  pill: {
    height: 36,
    paddingHorizontal: 14,
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
    justifyContent: 'center',
  },
})
