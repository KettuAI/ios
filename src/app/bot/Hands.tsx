import { useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { onHand, workWords } from '@/core/bots'
import { useHostLists } from '@/core/net/lists'
import { Fold } from '@/design/Fold'
import { Icon } from '@/design/Icon'
import { AgentMark, Dot, Dots, RowPress, T, tick } from '@/design/parts'
import { useTheme } from '@/design/theme'
import { t as say } from '@/i18n'
import { openSession } from '../nav'

/** What a Bot has on its hands besides this chat, folded to one line until it is asked for. */
export function Hands({ hostId, botId }: { hostId: string; botId: string }) {
  const t = useTheme()
  const work = onHand(useHostLists(hostId), botId)
  const [open, setOpen] = useState(false)
  if (!work.length) return null
  const waits = work.filter((w) => w.status === 'waiting_user').length
  return (
    <View style={[styles.card, { backgroundColor: t.sub }]}>
      <RowPress
        accessibilityState={{ expanded: open }}
        onPress={() => {
          tick()
          setOpen(!open)
        }}
        style={styles.line}
      >
        <T style={{ flex: 1, fontSize: 14, lineHeight: 20, fontWeight: '600', color: t.ink }}>
          {say('{n|thing|things} on its hands', { n: work.length })}
        </T>
        {waits > 0 && !open && (
          <>
            <Dot kind="waits" />
            <T style={{ fontSize: 13, lineHeight: 18, color: t.foxInk }}>
              {say('{n} waiting for you', { n: waits })}
            </T>
          </>
        )}
        <Icon name={open ? 'chevron-up' : 'chevron-down'} size={15} color={t.ink3} />
      </RowPress>
      <Fold open={open}>
        {work.map((w) => (
          <RowPress
            key={w.id}
            onPress={() => w.sessionId && openSession(w.targetHostId ?? hostId, w.sessionId)}
            style={[styles.work, { borderTopColor: t.line }]}
          >
            {w.status === 'queued' || w.status === 'received' ? (
              <Icon name="clock-01" size={19} color={t.ink2} />
            ) : (
              <AgentMark agentId={w.agentId} size={19} />
            )}
            <View style={{ flex: 1 }}>
              <T
                lines={1}
                style={{ fontSize: 15, lineHeight: 20, fontWeight: '500', color: t.ink }}
              >
                {w.title}
              </T>
              <T lines={1} style={{ fontSize: 13, lineHeight: 17, color: t.ink2 }}>
                {workWords(w)}
              </T>
            </View>
            {w.status === 'waiting_user' ? (
              <Dot kind="waits" />
            ) : (
              w.status === 'running' && <Dots />
            )}
          </RowPress>
        ))}
      </Fold>
    </View>
  )
}

const styles = StyleSheet.create({
  card: {
    marginHorizontal: 18,
    marginBottom: 14,
    borderRadius: 20,
    borderCurve: 'continuous',
    overflow: 'hidden',
  },
  line: { height: 42, gap: 7, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center' },
  work: {
    minHeight: 52,
    gap: 11,
    paddingVertical: 7,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    borderTopWidth: StyleSheet.hairlineWidth,
  },
})
