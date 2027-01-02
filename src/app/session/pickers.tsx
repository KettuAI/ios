import { useState, type ReactNode } from 'react'
import { ScrollView, StyleSheet, TextInput, View } from 'react-native'
import type { ConfigOption } from '@shared/config-option'
import { choiceName, isOpenMode } from '@/core/options'
import { pickPictures, type Picked, type Source } from '@/core/pictures'
import { Icon, type IconName } from '@/design/Icon'
import { AgentMark, Press, RowPress, T, tick } from '@/design/parts'
import { SheetHead, showSheet } from '@/design/Sheet'
import { plain, useTheme } from '@/design/theme'
import { failed, toast } from '@/design/Toast'
import { t as say, type Text } from '@/i18n'

type Set = (optionId: string, value: string | boolean) => void

/** A line to pick in a drawer. */
export function PickRow({
  icon,
  name,
  note,
  on,
  bad,
  end,
  onPress,
}: {
  icon?: ReactNode
  name: string
  note?: string
  on?: boolean
  bad?: boolean
  end?: ReactNode
  onPress: () => void
}) {
  const t = useTheme()
  return (
    <RowPress
      accessibilityState={{ selected: !!on }}
      onPress={() => {
        tick()
        onPress()
      }}
      style={[styles.row, on && { backgroundColor: t.sub }]}
    >
      {icon}
      <View style={{ flex: 1 }}>
        <T lines={1} style={{ fontSize: 16, lineHeight: 22, color: bad ? t.badInk : t.ink }}>
          {name}
        </T>
        {!!note && (
          <T lines={2} style={{ fontSize: 13, lineHeight: 18, color: t.ink2 }}>
            {note}
          </T>
        )}
      </View>
      {end}
      {on && <Icon name="check" size={18} color={t.blue} />}
    </RowPress>
  )
}

const modeIcons: [RegExp, IconName][] = [
  [/bypass|full|danger|yolo/i, 'alert'],
  [/plan/i, 'check-list'],
  [/edit/i, 'edit'],
  [/auto/i, 'sparkles'],
  [/read/i, 'eye'],
]
const modeIcon = (value: string): IconName =>
  modeIcons.find(([pattern]) => pattern.test(value))?.[1] ?? 'shield'

/** How much the agent may do without asking. */
export function pickMode(option: ConfigOption, set: Set): void {
  const all = option.choices ?? []
  const safe = all.filter((c) => !isOpenMode(c.value))
  const open = all.filter((c) => isOpenMode(c.value))
  showSheet((close) => {
    const row = (c: (typeof all)[number]) => {
      const bad = isOpenMode(c.value)
      return (
        <PickRow
          key={c.value}
          icon={<Ink name={modeIcon(c.value)} bad={bad} />}
          name={choiceName(option, c)}
          on={c.value === option.value}
          bad={bad}
          onPress={() => {
            set(option.id, c.value)
            close()
          }}
        />
      )
    }
    return (
      <>
        <SheetHead title={say('Permissions')} close={close} />
        <View style={styles.list}>{safe.map(row)}</View>
        {open.length > 0 && (
          <>
            <Rule />
            <View style={styles.list}>{open.map(row)}</View>
          </>
        )}
      </>
    )
  })
}
function Ink({ name, bad }: { name: IconName; bad?: boolean }) {
  const t = useTheme()
  return <Icon name={name} size={21} color={bad ? t.badInk : t.ink} />
}
function Rule() {
  const t = useTheme()
  return <View style={[styles.rule, { backgroundColor: t.line2 }]} />
}

/** Which model, how hard it thinks, and what else the agent lets one set. */
export function pickModel(agentId: string, options: ConfigOption[], set: Set): void {
  showSheet((close) => <Models agentId={agentId} options={options} set={set} close={close} />)
}
function Models({
  agentId,
  options,
  set,
  close,
}: {
  agentId: string
  options: ConfigOption[]
  set: Set
  close: () => void
}) {
  const t = useTheme()
  const [values, setValues] = useState<Record<string, string | boolean>>({})
  const [more, setMore] = useState(false)
  const valueOf = (o: ConfigOption) => values[o.id] ?? o.value
  const put = (o: ConfigOption, value: string | boolean) => {
    setValues((now) => ({ ...now, [o.id]: value }))
    set(o.id, value)
  }
  const model = options.find((o) => o.category === 'model')
  const rest = options.filter(
    (o) =>
      o !== model &&
      o.category !== 'mode' &&
      (o.type === 'boolean' || (o.choices?.length ?? 0) > 1),
  )
  const all = model?.choices ?? []
  const main = all.filter((c) => !c.older || c.value === model?.value)
  const older = all.filter((c) => !main.includes(c))
  return (
    <>
      <SheetHead title={model?.name ?? say('Model')} close={close} />
      <ScrollView style={{ maxHeight: 420 }} contentContainerStyle={styles.list}>
        {(more ? [...main, ...older] : main).map((c) => (
          <PickRow
            key={c.value}
            icon={<AgentMark agentId={agentId} size={20} />}
            name={c.name}
            on={c.value === valueOf(model!)}
            onPress={() => put(model!, c.value)}
          />
        ))}
        {!more && older.length > 0 && (
          <PickRow
            name={say('More models')}
            end={<T style={{ fontSize: 14, color: t.ink3 }}>{older.length}</T>}
            onPress={() => setMore(true)}
          />
        )}
      </ScrollView>
      {rest.length > 0 && <Rule />}
      <View style={styles.list}>
        {rest.map((o) =>
          o.type === 'boolean' ? (
            <View key={o.id} style={styles.row}>
              <T style={{ flex: 1, fontSize: 16, color: t.ink }}>{o.name}</T>
              <Switch on={valueOf(o) === true} onChange={(on) => put(o, on)} label={o.name} />
            </View>
          ) : (
            <View key={o.id} style={{ paddingVertical: 6, gap: 7 }}>
              <T style={{ paddingHorizontal: 10, fontSize: 14, color: t.ink2 }}>{o.name}</T>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ gap: 7, paddingHorizontal: 8 }}
              >
                {o.choices!.map((c) => {
                  const on = c.value === valueOf(o)
                  return (
                    <Press
                      key={c.value}
                      accessibilityState={{ selected: on }}
                      onPress={() => {
                        tick()
                        put(o, c.value)
                      }}
                      style={[styles.chip, { backgroundColor: on ? t.blueBg : t.sub }]}
                    >
                      <T style={{ fontSize: 14.5, fontWeight: '500', color: on ? t.blue : t.ink }}>
                        {c.name}
                      </T>
                    </Press>
                  )
                })}
              </ScrollView>
            </View>
          ),
        )}
      </View>
    </>
  )
}

/** The app's own switch, the same on the three systems. */
export function Switch({
  on,
  onChange,
  label,
}: {
  on: boolean
  onChange: (on: boolean) => void
  label: string
}) {
  const t = useTheme()
  return (
    <Press
      dip={1}
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked: on }}
      hitSlop={8}
      onPress={() => {
        tick()
        onChange(!on)
      }}
      style={[
        styles.switch,
        { backgroundColor: on ? t.on : t.sub2, alignItems: on ? 'flex-end' : 'flex-start' },
      ]}
    >
      <View style={styles.knob} />
    </Press>
  )
}

const sources: [Source, IconName, Text][] = [
  ['photos', 'image', 'Photos'],
  ['camera', 'camera-01', 'Camera'],
]
/** What can go with a message. */
export function pickMore(add: (pictures: Picked[]) => void): void {
  const from = (source: Source) =>
    void pickPictures(source).then(
      (made) => (made ? made.length && add(made) : toast(say('The camera is not allowed'), true)),
      failed(say('No picture was added')),
    )
  showSheet((close) => (
    <>
      <SheetHead title={say('Add')} close={close} />
      <View style={styles.list}>
        {sources.map(([source, icon, name]) => (
          <PickRow
            key={source}
            icon={<Ink name={icon} />}
            name={say(name)}
            onPress={() => {
              close()
              // The system shows its own page only once the drawer is out of the way.
              setTimeout(() => from(source), 320)
            }}
          />
        ))}
      </View>
    </>
  ))
}

export interface MenuItem {
  icon: IconName
  name: string
  bad?: boolean
  onPress: () => void
}
export function showMenu(title: string, groups: MenuItem[][]): void {
  showSheet((close) => (
    <>
      <SheetHead title={title} close={close} />
      {groups.map((items, i) => (
        <View key={i}>
          {i > 0 && <Rule />}
          <View style={styles.list}>
            {items.map(({ icon, name, bad, onPress }) => (
              <PickRow
                key={name}
                icon={<Ink name={icon} bad={bad} />}
                name={name}
                bad={bad}
                onPress={() => {
                  close()
                  setTimeout(onPress, 300)
                }}
              />
            ))}
          </View>
        </View>
      ))}
    </>
  ))
}

/** Asks once more before what cannot be taken back. */
export function confirm(title: string, text: string, action: string, run: () => void): void {
  showSheet((close) => <Confirm {...{ title, text, action, run, close }} />)
}
function Confirm({
  title,
  text,
  action,
  run,
  close,
}: {
  title: string
  text: string
  action: string
  run: () => void
  close: () => void
}) {
  const t = useTheme()
  return (
    <>
      <SheetHead title={title} close={close} />
      <T
        style={{
          paddingHorizontal: 22,
          paddingBottom: 16,
          fontSize: 15,
          lineHeight: 22,
          color: t.ink2,
        }}
      >
        {text}
      </T>
      <Press
        onPress={() => {
          close()
          run()
        }}
        style={[styles.big, { backgroundColor: t.badBg }]}
      >
        <T style={{ fontSize: 16, fontWeight: '600', color: t.badInk }}>{action}</T>
      </Press>
    </>
  )
}
/** One line to write, such as a new name. */
export function askText(title: string, was: string, done: (text: string) => void): void {
  showSheet((close) => <Line {...{ title, was, done, close }} />)
}
function Line({
  title,
  was,
  done,
  close,
}: {
  title: string
  was: string
  done: (text: string) => void
  close: () => void
}) {
  const t = useTheme()
  const [text, setText] = useState(was)
  const go = () => {
    close()
    if (text.trim() && text.trim() !== was) done(text.trim())
  }
  return (
    <>
      <SheetHead title={title} close={close} />
      <TextInput
        value={text}
        onChangeText={setText}
        autoFocus
        selectTextOnFocus
        returnKeyType="done"
        onSubmitEditing={go}
        selectionColor={t.blue}
        style={[styles.line, plain, { color: t.ink, backgroundColor: t.sub }]}
      />
      <Press onPress={go} style={[styles.big, { backgroundColor: t.blueBg }]}>
        <T style={{ fontSize: 16, fontWeight: '600', color: t.blue }}>{say('Save')}</T>
      </Press>
    </>
  )
}

const styles = StyleSheet.create({
  list: { paddingHorizontal: 12 },
  row: {
    minHeight: 46,
    gap: 11,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 14,
    borderCurve: 'continuous',
    flexDirection: 'row',
    alignItems: 'center',
  },
  rule: { height: StyleSheet.hairlineWidth, marginVertical: 6, marginHorizontal: 20 },
  chip: { height: 36, paddingHorizontal: 14, borderRadius: 18, justifyContent: 'center' },
  switch: { width: 50, height: 30, padding: 3, borderRadius: 15 },
  knob: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: '#ffffff',
    boxShadow: '0 1px 4px rgba(0,0,0,0.2)',
  },
  big: {
    height: 50,
    marginHorizontal: 16,
    borderRadius: 25,
    alignItems: 'center',
    justifyContent: 'center',
  },
  line: {
    height: 50,
    marginHorizontal: 16,
    marginBottom: 14,
    paddingHorizontal: 16,
    borderRadius: 18,
    borderCurve: 'continuous',
    fontSize: 16,
  },
})
