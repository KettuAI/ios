import type { NativeStackScreenProps } from '@react-navigation/native-stack'
import { Fragment, useState, type ReactNode } from 'react'
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'
import { fold, matchSpans } from '@shared/search-fold'
import { active, endedWhen, projectName, titleOf, type Place } from '@/core/home'
import { useRecent, useSearch } from '@/core/search'
import { BotFace } from '@/design/BotFace'
import { Icon } from '@/design/Icon'
import { AgentMark, Dots, Drawing, Press, RowPress, T } from '@/design/parts'
import { plain, useTheme } from '@/design/theme'
import { t as say } from '@/i18n'
import { openSession, type Pages } from '../nav'
import { useEdges } from '../place'
import { GlassButtons, Head } from '../Top'

/** How many of a kind show before the rest is asked for. */
const FEW = 5
export function Search({ navigation }: NativeStackScreenProps<Pages, 'Search'>) {
  const t = useTheme()
  const { bar, top } = useEdges()
  const [query, setQuery] = useState('')
  const recent = useRecent()
  const { words, found, asking, away } = useSearch(query)
  const text = query.trim()
  const nothing = !found.sessions.length && !found.bots.length && !found.projects.length
  const anew = (params: Pages['New']) => navigation.replace('New', params)
  return (
    <View style={{ flex: 1 }}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={{ paddingTop: top + 2, paddingBottom: 340 }}
      >
        {!text ? (
          recent.length > 0 && (
            <>
              <Part name={say('Opened lately')} />
              {recent.map((place) => (
                <SessionRow key={`${place.hostId}/${place.session.id}`} place={place} words={[]} />
              ))}
            </>
          )
        ) : nothing ? (
          asking ? (
            <View style={styles.asking}>
              <Dots size={18} />
            </View>
          ) : (
            <View style={styles.none}>
              <View style={[styles.mark, { backgroundColor: t.sub }]}>
                <Icon name="search" size={28} color={t.ink2} />
              </View>
              <T style={[styles.noneTitle, { color: t.ink }]}>
                {say('Nothing for “{text}”', { text })}
              </T>
              <T style={[styles.noneText, { color: t.ink2 }]}>
                {say('No session, Bot or project has it.')}
              </T>
              <Press
                onPress={() => anew({ text })}
                style={[styles.start, { backgroundColor: t.blueBg }]}
              >
                <Icon name="new-session" size={18} color={t.blue} />
                <T style={{ fontSize: 16, fontWeight: '600', color: t.blue }}>
                  {say('Start a session with it')}
                </T>
              </Press>
            </View>
          )
        ) : (
          <>
            <Few
              name={say('Sessions')}
              rows={found.sessions.map(({ place, said }) => (
                <SessionRow
                  key={`${place.hostId}/${place.session.id}`}
                  {...{ place, said, words }}
                />
              ))}
            />
            <Few
              name="Bots"
              rows={found.bots.map(({ hostId, bot }) => (
                <Row
                  key={`${hostId}/${bot.id}`}
                  mark={<BotFace hostId={hostId} bot={bot} size={24} />}
                  title={<Marked text={bot.name} words={words} />}
                  beside={`@${bot.handle}`}
                  onPress={() => bot.mainSessionId && openSession(hostId, bot.mainSessionId)}
                />
              ))}
            />
            <Few
              name={say('Projects')}
              rows={found.projects.map(({ hostId, project }) => (
                <Row
                  key={`${hostId}/${project.path}`}
                  mark={
                    <Drawing
                      name={project.repositories?.length ? 'repository' : 'folder'}
                      size={22}
                    />
                  }
                  title={<Marked text={project.name} words={words} />}
                  beside={say('New session')}
                  onPress={() => anew({ hostId, project: project.path })}
                >
                  <Icon name="new-session" size={17} color={t.ink3} />
                </Row>
              ))}
            />
          </>
        )}
        {!!text && !asking && away.length > 0 && (
          <T style={[styles.away, { color: t.ink3 }]}>
            {say('{names} is not connected, so what was said there was not searched.', {
              names: away.join(', '),
            })}
          </T>
        )}
      </ScrollView>
      <Head />
      <View style={[styles.bar, { top: bar }]}>
        <GlassButtons
          actions={[{ icon: 'back', name: 'Back', onPress: () => navigation.goBack() }]}
        />
        <View style={[styles.field, { backgroundColor: t.sub }]}>
          <Icon name="search" size={18} color={t.ink2} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            autoFocus
            autoCorrect={false}
            autoCapitalize="none"
            returnKeyType="search"
            placeholder={say('Sessions, what was said, projects')}
            placeholderTextColor={t.ink3}
            selectionColor={t.blue}
            style={[styles.input, plain, { color: t.ink }]}
          />
          {!!query && (
            <Press
              hitSlop={10}
              accessibilityLabel={say('Clear')}
              onPress={() => setQuery('')}
              style={[styles.clear, { backgroundColor: t.ink3 }]}
            >
              <Icon name="close" size={11} color={t.sub} />
            </Press>
          )}
        </View>
      </View>
    </View>
  )
}

function Part({ name, count }: { name: string; count?: number }) {
  const t = useTheme()
  return (
    <View style={styles.part}>
      <T style={[styles.partName, { color: t.ink2 }]}>{name}</T>
      {count !== undefined && <T style={[styles.partName, { color: t.ink3 }]}>{count}</T>}
    </View>
  )
}
/** One kind of what was found, the rest of it behind a line. */
function Few({ name, rows }: { name: string; rows: ReactNode[] }) {
  const t = useTheme()
  const [all, setAll] = useState(false)
  if (!rows.length) return null
  return (
    <>
      <Part name={name} count={rows.length} />
      {all ? rows : rows.slice(0, FEW)}
      {!all && rows.length > FEW && (
        <RowPress onPress={() => setAll(true)} style={styles.rest}>
          <T style={{ fontSize: 14.5, color: t.blue }}>
            {say('{n} more', { n: rows.length - FEW })}
          </T>
        </RowPress>
      )}
    </>
  )
}

/** A text with the words that were searched standing out of it. */
function Marked({ text, words }: { text: string; words: string[] }) {
  const t = useTheme()
  if (!words.length) return text
  const { text: folded, from } = fold(text)
  const parts: ReactNode[] = []
  let at = 0
  for (const { start, end } of matchSpans(folded, words, 20)) {
    const [a, b] = [from[start]!, from[end]!]
    parts.push(
      <Fragment key={a}>
        {text.slice(at, a)}
        <Text style={{ color: t.blue, backgroundColor: t.blueBg }}>{text.slice(a, b)}</Text>
      </Fragment>,
    )
    at = b
  }
  return [...parts, text.slice(at)]
}

function SessionRow({ place, said, words }: { place: Place; said?: string; words: string[] }) {
  const t = useTheme()
  const { hostId, session, bot } = place
  return (
    <Row
      mark={
        bot ? (
          <BotFace hostId={hostId} bot={bot} size={24} />
        ) : (
          <AgentMark agentId={session.agentId} size={21} />
        )
      }
      title={<Marked text={titleOf(place)} words={said ? [] : words} />}
      beside={bot ? '' : projectName(place)}
      line={said && <Marked text={said} words={words} />}
      onPress={() => openSession(hostId, session.id)}
    >
      {active(session) ? (
        <Dots />
      ) : (
        <T style={{ fontSize: 13, color: t.ink3 }}>{endedWhen(place)}</T>
      )}
    </Row>
  )
}
function Row({
  mark,
  title,
  beside,
  line,
  onPress,
  children,
}: {
  mark: ReactNode
  title: ReactNode
  beside?: string
  line?: ReactNode
  onPress: () => void
  children?: ReactNode
}) {
  const t = useTheme()
  return (
    <RowPress onPress={onPress} style={styles.row}>
      <View style={styles.face}>{mark}</View>
      <View style={{ flex: 1 }}>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8 }}>
          <T lines={1} style={[styles.title, { color: t.ink }]}>
            {title}
          </T>
          {!!beside && (
            <T lines={1} style={[styles.beside, { color: t.ink3 }]}>
              {beside}
            </T>
          )}
        </View>
        {line && (
          <T lines={2} style={{ fontSize: 13.5, lineHeight: 19, color: t.ink2 }}>
            {line}
          </T>
        )}
      </View>
      {children}
    </RowPress>
  )
}

const styles = StyleSheet.create({
  bar: {
    position: 'absolute',
    left: 16,
    right: 16,
    height: 44,
    gap: 8,
    flexDirection: 'row',
  },
  field: {
    flex: 1,
    gap: 8,
    paddingHorizontal: 15,
    borderRadius: 22,
    flexDirection: 'row',
    alignItems: 'center',
  },
  input: { flex: 1, height: 44, padding: 0, fontSize: 16 },
  clear: {
    width: 19,
    height: 19,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  part: { gap: 6, paddingTop: 16, paddingBottom: 6, paddingHorizontal: 20, flexDirection: 'row' },
  partName: { fontSize: 14, lineHeight: 20, fontWeight: '500' },
  row: {
    minHeight: 44,
    gap: 12,
    paddingVertical: 7,
    paddingHorizontal: 20,
    flexDirection: 'row',
    alignItems: 'center',
  },
  face: { width: 24, alignItems: 'center' },
  title: { flexShrink: 1, fontSize: 16, lineHeight: 22, fontWeight: '500' },
  beside: { flexShrink: 2, fontSize: 13, lineHeight: 18 },
  rest: { height: 40, paddingLeft: 56, justifyContent: 'center' },
  asking: { paddingTop: 60, alignItems: 'center' },
  none: { paddingTop: 20, paddingHorizontal: 30, alignItems: 'center' },
  mark: {
    width: 72,
    height: 72,
    marginBottom: 18,
    borderRadius: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  noneTitle: { fontSize: 20, lineHeight: 28, fontWeight: '600', textAlign: 'center' },
  noneText: { marginTop: 6, fontSize: 15, lineHeight: 22, textAlign: 'center' },
  start: {
    height: 46,
    gap: 8,
    marginTop: 20,
    paddingHorizontal: 24,
    borderRadius: 23,
    flexDirection: 'row',
    alignItems: 'center',
  },
  away: { paddingTop: 18, paddingHorizontal: 20, fontSize: 13.5, lineHeight: 20 },
})
