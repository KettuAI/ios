import type { NativeStackScreenProps } from '@react-navigation/native-stack'
import { useEffect, useRef, useState } from 'react'
import { ScrollView, StyleSheet, View } from 'react-native'
import { KeyboardStickyView } from 'react-native-keyboard-controller'
import type { KettuRole } from '@shared/agent-host'
import type { UserContent } from '@shared/thread'
import { NEW, useSaid } from '@/core/drafts'
import {
  beginFresh,
  pickAgent,
  pickOption,
  playRole,
  startFresh,
  useApart,
  useCheckout,
  useFresh,
  useFreshSeat,
  usePreparing,
} from '@/core/fresh'
import { needsSignIn } from '@/core/models'
import { nameOf, request, useHosts } from '@/core/net/hosts'
import { useHostLists } from '@/core/net/lists'
import { Icon } from '@/design/Icon'
import { Press, RowPress, SERIFS, SystemMark, T, tick } from '@/design/parts'
import { useTheme } from '@/design/theme'
import { t as say } from '@/i18n'
import type { Pages } from '../nav'
import { NoComputer } from '../pages/Home'
import { useEdges, usePlace } from '../place'
import { showAgentPanel } from '../session/AgentPanel'
import { Box, type BoxHandle } from '../session/Box'
import { pickMode, pickMore } from '../session/pickers'
import { Head, Top } from '../Top'
import { showProjects } from './ProjectDrawer'
import { showWorktree } from './WorktreeDrawer'

const SHOWN = 3
/** Where the next session is to work, and the box to say what is to be done. */
export function New({ navigation, route }: NativeStackScreenProps<Pages, 'New'>) {
  const t = useTheme()
  const { top, rest } = useEdges()
  const box = useRef<BoxHandle>(null)
  const { hostId, project, text } = route.params ?? {}
  useState(() => beginFresh({ hostId: hostId ?? usePlace.getState().only, project }))
  const seat = useFreshSeat()
  usePreparing(seat)
  const status = useCheckout()
  const apart = useApart()
  const role = useFresh((s) => s.role)
  const at = useFresh((s) => s.project)
  const host = useHosts((s) => s.hosts.find((h) => h.id === seat.hostId))
  const online = useHosts((s) => s.connections[seat.hostId]?.state === 'online')
  const lists = useHostLists(seat.hostId)
  const agent = lists.agents.find((a) => a.id === seat.agentId)
  const said = useSaid((s) => s.said)
  const roles = useRoles(seat.hostId, online)
  useEffect(() => {
    if (text) box.current?.write([{ type: 'text', text }])
  }, [text])

  const back = () => navigation.goBack()
  const title = <Top left={[{ icon: 'back', name: 'Back', onPress: back }]} />
  if (!host)
    return (
      <View style={{ flex: 1, paddingTop: top }}>
        <NoComputer />
        {title}
      </View>
    )
  const mode = seat.options.find((o) => o.category === 'mode')
  const send = async (content: UserContent[]) => {
    const started = await startFresh(seat, content, apart)
    navigation.replace('Session', started)
  }
  const note = !online
    ? say('{name} is not connected', { name: nameOf(host) })
    : agent && needsSignIn(agent)
      ? say('Sign in on the computer to use {name}', { name: agent.name })
      : null
  return (
    <View style={{ flex: 1 }}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={{ paddingTop: top, paddingBottom: 180 }}
      >
        <Question
          project={at === null ? null : (lists.projects.find((p) => p.path === at)?.name ?? '')}
        />
        <View style={styles.where}>
          <SystemMark platform={host.platform} size={14} color={t.ink2} />
          <T lines={1} style={{ flexShrink: 1, fontSize: 15, color: t.ink2 }}>
            {nameOf(host)}
          </T>
          {status && (
            <Press
              onPress={() => {
                tick()
                showWorktree(status)
              }}
              style={[styles.pill, { backgroundColor: t.sub }]}
            >
              <Icon name={apart ? 'branch' : 'folder'} size={15} color={t.ink} />
              <T style={{ fontSize: 14.5, fontWeight: '500', color: t.ink }}>
                {say(apart ? 'New worktree' : 'Project folder')}
              </T>
              <Icon name="chevron-down" size={13} color={t.ink3} />
            </Press>
          )}
          {role && (
            <Press
              accessibilityLabel={say('Remove')}
              onPress={() => playRole(seat, null)}
              style={[styles.pill, { backgroundColor: t.sub }]}
            >
              <Icon name="user" size={15} color={t.ink} />
              <T lines={1} style={{ maxWidth: 110, fontSize: 14.5, color: t.ink }}>
                {role.title}
              </T>
              <Icon name="close" size={12} color={t.ink3} />
            </Press>
          )}
        </View>
        {said.length > 0 && (
          <>
            <T style={[styles.section, { color: t.ink2 }]}>{say('Said lately')}</T>
            {said.slice(0, SHOWN).map((line) => (
              <RowPress
                key={line}
                onPress={() => {
                  tick()
                  box.current?.write([{ type: 'text', text: line }])
                }}
                style={styles.said}
              >
                <T lines={1} style={{ flex: 1, fontSize: 16, lineHeight: 22, color: t.ink }}>
                  {line}
                </T>
                <Icon name="arrow-up-left-01" size={16} color={t.ink3} />
              </RowPress>
            ))}
          </>
        )}
      </ScrollView>
      <Head />
      <KeyboardStickyView style={styles.foot} offset={{ closed: -rest, opened: -8 }}>
        {note && <T style={[styles.note, { color: t.warnInk }]}>{note}</T>}
        <Box
          ref={box}
          draft={NEW}
          hostId={seat.hostId}
          agentId={seat.agentId}
          running={false}
          options={seat.options}
          commands={seat.prepared?.prepared?.commands}
          hint={say('What is to be done?')}
          autoFocus
          onSend={send}
          onPlus={pickMore}
          onMode={() => mode && pickMode(mode, (id, value) => pickOption(seat, id, value))}
          onModel={() =>
            showAgentPanel(usePanelSeat, {
              set: (id, value) => pickOption(seat, id, value),
              choose: pickAgent,
            })
          }
        />
      </KeyboardStickyView>
      {title}
    </View>
  )

  function usePanelSeat() {
    const now = useFreshSeat()
    const playing = useFresh((s) => s.role)
    return {
      ...now,
      roles: { list: roles, role: playing, play: (r: KettuRole | null) => playRole(now, r) },
    }
  }
}

function useRoles(hostId: string, online: boolean): KettuRole[] {
  const [roles, setRoles] = useState<KettuRole[]>([])
  useEffect(() => {
    setRoles([])
    if (online)
      void request<{ roles: KettuRole[] }>(hostId, 'roles.list').then(
        (result) => setRoles(result.roles),
        () => undefined,
      )
  }, [hostId, online])
  return roles
}

/** "What shall we do in habit-tracker?", the project in it being what one picks. */
function Question({ project }: { project: string | null }) {
  const t = useTheme()
  const text =
    project === null ? say('{project} What shall we do?') : say('In {project} what shall we do?')
  return (
    <View accessibilityRole="header" style={styles.question}>
      {text.split(' ').map((word, i) =>
        word === '{project}' ? (
          <Press
            key={i}
            dip={0.98}
            accessibilityLabel={say('Pick a project')}
            hold={{ flexShrink: 1 }}
            onPress={() => {
              tick()
              showProjects()
            }}
            style={[styles.project, { borderColor: t.line2 }]}
          >
            <T
              lines={1}
              style={[styles.word, SERIFS(project ?? ''), { flexShrink: 1, color: t.ink }]}
            >
              {project ?? say('No project')}
            </T>
            <Icon name="chevron-down" size={16} color={t.ink3} />
          </Press>
        ) : (
          <T key={i} style={[styles.word, SERIFS(word), { color: t.ink }]}>
            {word}
          </T>
        ),
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  question: {
    columnGap: 8,
    paddingTop: 4,
    paddingHorizontal: 22,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
  },
  word: { fontSize: 28, lineHeight: 42, fontWeight: '500' },
  project: {
    gap: 4,
    borderBottomWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
  },
  where: {
    gap: 7,
    minHeight: 34,
    paddingTop: 12,
    paddingHorizontal: 22,
    flexDirection: 'row',
    alignItems: 'center',
  },
  pill: {
    height: 32,
    gap: 6,
    marginLeft: 6,
    paddingHorizontal: 12,
    borderRadius: 16,
    flexDirection: 'row',
    alignItems: 'center',
  },
  section: {
    paddingTop: 34,
    paddingBottom: 4,
    paddingHorizontal: 20,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '500',
  },
  said: {
    minHeight: 42,
    gap: 12,
    paddingHorizontal: 20,
    flexDirection: 'row',
    alignItems: 'center',
  },
  foot: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  note: { paddingHorizontal: 24, paddingBottom: 8, fontSize: 14, lineHeight: 20 },
})
