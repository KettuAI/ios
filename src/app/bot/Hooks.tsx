import type { NativeStackScreenProps } from '@react-navigation/native-stack'
import * as Clipboard from 'expo-clipboard'
import type { BotView, BotWebhook, BotWebhookDelivery } from '@shared/bots'
import { levels } from '@/core/bots'
import { ask } from '@/core/net/ask'
import { Cap, Card, Foot, Row } from '@/design/Group'
import { Icon } from '@/design/Icon'
import { useTheme } from '@/design/theme'
import { failed, toast } from '@/design/Toast'
import { t as say, type Text } from '@/i18n'
import { when } from '@/i18n/time'
import type { Pages } from '../nav'
import { Nothing } from '../Page'
import { confirm, showMenu, Switch } from '../session/pickers'
import { BotPage } from './parts'

const fail = () => failed(say('That did not work'))
/** The addresses other services call to have a Bot do something, and who called lately. */
export function BotHooks({ route }: NativeStackScreenProps<Pages, 'BotHooks'>) {
  const { hostId, botId } = route.params
  return (
    <BotPage {...{ hostId, botId }} title="Webhooks">
      {(bot) => {
        const hooks = bot.webhooks ?? []
        const latest = bot.webhookDeliveries ?? []
        return hooks.length ? (
          <>
            <Card>
              {hooks.map((hook, i) => (
                <Hook
                  key={hook.id}
                  first={!i}
                  last={latest.find((d) => d.webhookId === hook.id)}
                  {...{ hostId, bot, hook }}
                />
              ))}
            </Card>
            <Foot>
              {say('When a service calls one, {name} does what is written there.', {
                name: bot.name,
              })}
            </Foot>
            {latest.length > 0 && (
              <>
                <Cap>{say('Called lately')}</Cap>
                <Card>
                  {latest.map((call, i) => (
                    <Call
                      key={call.id}
                      first={!i}
                      call={call}
                      name={hooks.find((h) => h.id === call.webhookId)?.name ?? say('Deleted')}
                    />
                  ))}
                </Card>
              </>
            )}
          </>
        ) : (
          <Nothing
            state="empty"
            words={say('Make one on the computer, and another service can call {name}.', {
              name: bot.name,
            })}
          />
        )
      }}
    </BotPage>
  )
}

function Hook({
  hostId,
  bot,
  hook,
  last,
  first,
}: {
  hostId: string
  bot: BotView
  hook: BotWebhook
  last?: BotWebhookDelivery
  first: boolean
}) {
  const t = useTheme()
  const at = { botId: bot.id, webhookId: hook.id }
  const more = () =>
    showMenu(hook.name, [
      bot.webhookBaseUrl
        ? [
            {
              icon: 'copy',
              name: say('Copy its address'),
              onPress: () => {
                void Clipboard.setStringAsync(`${bot.webhookBaseUrl}${hook.id}`)
                toast(say('Copied'))
              },
            },
          ]
        : [],
      [
        {
          icon: 'delete-02',
          name: say('Delete'),
          bad: true,
          onPress: () =>
            confirm(
              say('Delete {name}?', { name: hook.name }),
              say('Services that call it get no answer any more.'),
              say('Delete'),
              () => void ask(hostId, 'bots.webhookRemove', at).catch(fail()),
            ),
        },
      ],
    ])
  return (
    <Row
      first={first}
      icon={<Icon name="webhook" size={21} color={hook.enabled ? t.blue : t.ink3} />}
      name={hook.name}
      note={[
        say(levels[hook.maxLevel].name),
        last ? say('called {when}', { when: when(last.at) }) : say('never called'),
      ].join(' · ')}
      end={
        <Switch
          on={hook.enabled}
          label={hook.name}
          onChange={(enabled) =>
            void ask(hostId, 'bots.webhookUpdate', { ...at, changes: { enabled } }).catch(fail())
          }
        />
      }
      onPress={more}
    />
  )
}

const answers: Record<Exclude<BotWebhookDelivery['status'], 'accepted'>, Text> = {
  invalid_signature: 'The signature did not match, so it was not taken',
  rate_limited: 'Too many calls, so it was not taken',
  rejected: 'Not taken',
}
function Call({ call, name, first }: { call: BotWebhookDelivery; name: string; first: boolean }) {
  const t = useTheme()
  const ok = call.status === 'accepted'
  const words = !ok
    ? say(answers[call.status as keyof typeof answers] ?? 'Not taken')
    : call.outcome === 'joined'
      ? say('Went into a session at work')
      : call.outcome === 'repeat'
        ? say('The same call again')
        : say('Opened a session')
  return (
    <Row
      first={first}
      icon={<Icon name={ok ? 'check-circle' : 'alert'} size={20} color={ok ? t.ok : t.badInk} />}
      name={name}
      note={words}
      value={when(call.at)}
    />
  )
}
