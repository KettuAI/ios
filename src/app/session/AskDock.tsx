import { useState, type ReactNode } from 'react'
import { Linking, ScrollView, StyleSheet, TextInput, View } from 'react-native'
import { KeyboardController } from 'react-native-keyboard-controller'
import type {
  FormField,
  FormValues,
  PendingPermission,
  PermissionOption,
  QuestionAnswer,
  ToolEntry,
} from '@shared/thread'
import { respond } from '@/core/net/asks'
import { changesOf, diffLines, shortPath, stepIcon, type DiffContent } from '@/core/tools'
import { Icon, type IconName } from '@/design/Icon'
import { Press, T, thump, tick } from '@/design/parts'
import { MONO, plain, useTheme } from '@/design/theme'
import { t as say, type Text } from '@/i18n'
import { useAround } from './around'
import { Diff } from './Diff'

const bare = (name: string) => name.replace(/`/g, '')
/** What agents call the answers every one of them has, in the app's words. */
const known: Record<string, Text> = {
  Allow: 'Allow',
  'Allow once': 'Allow once',
  'Always allow': 'Always allow',
  'Allow always': 'Always allow',
  Reject: 'Reject',
  Deny: 'Reject',
  'Reject once': 'Reject',
  No: 'No',
  Yes: 'Yes',
}
const nameOf = (o: PermissionOption) => (known[o.name] ? say(known[o.name]!) : bare(o.name))

type Answer = (id: string, params: Record<string, unknown>) => void
interface Asked {
  entry: ToolEntry
  ask: PendingPermission
  busy: string | null
  answer: Answer
}

/** What waits for the user, where the message box stands otherwise. */
export function AskDock({ entry, onWrite }: { entry: ToolEntry; onWrite: () => void }) {
  const t = useTheme()
  const { hostId, sessionId } = useAround()
  const [busy, setBusy] = useState<string | null>(null)
  const [failed, setFailed] = useState<string | null>(null)
  const ask = entry.permission!
  const answer: Answer = (id, params) => {
    thump()
    setBusy(id)
    setFailed(null)
    void KeyboardController.dismiss()
    respond(hostId, sessionId, ask.requestId, params).catch((error) => {
      setBusy(null)
      // Another device was faster: this goes as the conversation says so.
      if (error?.code !== 'not_found') setFailed(error?.message ?? String(error))
    })
  }
  const asked = { entry, ask, busy, answer }
  const body = ask.plan ? (
    <Plan {...asked} />
  ) : ask.questions?.length || entry.question ? (
    <Questions {...asked} onWrite={onWrite} />
  ) : ask.elicitation ? (
    <Form {...asked} />
  ) : (
    <Allow {...asked} onWrite={onWrite} />
  )
  return (
    <View
      style={[
        styles.dock,
        { backgroundColor: t.box, borderColor: t.askLine, boxShadow: t.glassShadow },
      ]}
    >
      {failed && <T style={[styles.failed, { color: t.badInk }]}>{failed}</T>}
      {body}
    </View>
  )
}

function Big({
  name,
  icon,
  kind,
  disabled,
  onPress,
}: {
  name: string
  icon?: IconName
  kind: 'yes' | 'no' | 'go' | 'plain'
  disabled?: boolean
  onPress: () => void
}) {
  const t = useTheme()
  const [ground, ink] = {
    yes: [t.okBg, t.okInk],
    no: [t.badBg, t.badInk],
    go: [t.blueBg, t.blue],
    plain: [t.sub, t.ink],
  }[kind] as [string, string]
  return (
    <Press
      disabled={disabled}
      onPress={onPress}
      hold={{ flexGrow: 1, flexBasis: '40%' }}
      style={[styles.big, { backgroundColor: ground }, disabled && { opacity: 0.45 }]}
    >
      {icon && <Icon name={icon} size={18} color={ink} />}
      <T lines={1} style={{ flexShrink: 1, fontSize: 16, fontWeight: '600', color: ink }}>
        {name}
      </T>
    </Press>
  )
}
interface Small {
  name: string
  icon: IconName
  onPress: () => void
}
function Smalls({ items }: { items: Small[] }) {
  const t = useTheme()
  if (!items.length) return <View style={{ height: 8 }} />
  return (
    <View style={styles.smalls}>
      {items.map(({ name, icon, onPress }, i) => (
        <Press
          key={name}
          onPress={onPress}
          hold={{ flex: 1 }}
          style={[
            styles.small,
            i > 0 && { borderLeftWidth: StyleSheet.hairlineWidth, borderColor: t.line2 },
          ]}
        >
          <Icon name={icon} size={17} color={t.ink2} />
          <T lines={1} style={{ flexShrink: 1, fontSize: 14, color: t.ink2 }}>
            {name}
          </T>
        </Press>
      ))}
    </View>
  )
}

function Allow({ entry, ask, busy, answer, onWrite }: Asked & { onWrite: () => void }) {
  const t = useTheme()
  const { project } = useAround()
  const command = entry.toolKind === 'execute' ? (entry.rawInput ?? entry.title) : null
  const files = changesOf(entry)
  const diffs = entry.content.filter((c): c is DiffContent => c.type === 'diff')
  const path = files[0]?.path ?? entry.locations[0]?.path
  const title = command
    ? (entry.description ?? say('Run a command'))
    : entry.toolKind === 'edit' && path
      ? say('Edit {what}', { what: shortPath(path, project) })
      : bare(entry.title)
  const danger = ask.risk === 'destructive'
  const risky = danger || (ask.risk ? ask.risk !== 'safe' : !!ask.risky)
  const of = (kind: string) => ask.options.filter((o) => o.kind === kind)
  const give = (o: PermissionOption) => answer(o.id, { optionId: o.id })
  const [no, ...noes] = [...of('reject_once'), ...of('reject_always')]
  const [yes, ...yeses] = [...of('allow_once'), ...of('allow_always')]
  return (
    <>
      <View style={[styles.what, { backgroundColor: t.sub }]}>
        <View style={styles.title}>
          <Icon name={stepIcon(entry)} size={18} color={t.ink} />
          <T
            lines={2}
            style={{ flex: 1, fontSize: 15, lineHeight: 21, fontWeight: '500', color: t.ink }}
          >
            {title}
          </T>
          {risky && (
            <T
              style={[
                styles.tag,
                danger
                  ? { color: t.badInk, backgroundColor: t.badBg }
                  : { color: t.warnInk, backgroundColor: t.warnBg },
              ]}
            >
              {danger ? say('may delete data') : say('risky')}
            </T>
          )}
        </View>
        {command && (
          <ScrollView nestedScrollEnabled style={{ maxHeight: 150, marginTop: 5 }}>
            <T selectable style={[styles.mono, { color: t.ink2 }]}>
              {command}
            </T>
          </ScrollView>
        )}
        {diffs.length > 0 && (
          <ScrollView nestedScrollEnabled style={styles.diffs}>
            {diffs.map((d, i) => (
              <Diff key={i} lines={diffLines(d)} />
            ))}
          </ScrollView>
        )}
        {ask.reason && (
          <View style={styles.reason}>
            <Icon name="eye" size={15} color={risky ? t.warnInk : t.ink2} />
            <T
              lines={3}
              style={{ flex: 1, fontSize: 13, lineHeight: 18, color: risky ? t.warnInk : t.ink2 }}
            >
              {ask.reason}
            </T>
          </View>
        )}
      </View>
      <View style={styles.bigs}>
        {no && (
          <Big
            name={nameOf(no)}
            icon="close"
            kind="no"
            disabled={!!busy}
            onPress={() => give(no)}
          />
        )}
        {yes && (
          <Big
            // Beside an "always", a bare yes says that it is for this time.
            name={yeses.length && yes.name === 'Allow' ? say('Allow once') : nameOf(yes)}
            icon="check"
            kind="yes"
            disabled={!!busy}
            onPress={() => give(yes)}
          />
        )}
      </View>
      {[...yeses, ...noes].slice(1).map((o) => (
        <Smalls
          key={o.id}
          items={[{ name: nameOf(o), icon: 'check-double', onPress: () => give(o) }]}
        />
      ))}
      <Smalls
        items={[
          ...[...yeses, ...noes].slice(0, 1).map((o): Small => ({
            name: nameOf(o),
            icon: o.kind.startsWith('allow') ? 'check-double' : 'cancel-circle',
            onPress: () => give(o),
          })),
          { name: say('Reply instead'), icon: 'comment', onPress: onWrite },
        ]}
      />
    </>
  )
}

function Plan({ ask, busy, answer }: Asked) {
  const t = useTheme()
  const [noting, setNoting] = useState<PermissionOption | null>(null)
  const [note, setNote] = useState('')
  const change = ask.options.find((o) => o.note)
  const give = (o: PermissionOption) => answer(o.id, { optionId: o.id })
  const allow = ask.options.filter((o) => o.kind.startsWith('allow') && !o.note)
  const yes = allow.find((o) => o.preferred) ?? allow[0]
  const no = ask.options.find((o) => o.kind.startsWith('reject') && !o.note)
  const rest = allow.filter((o) => o !== yes)
  if (noting)
    return (
      <>
        <T style={[styles.ask, { color: t.ink2 }]}>{say('What should change?')}</T>
        <Field value={note} onChange={setNote} hint={say('Say it in your words')} tall autoFocus />
        <View style={styles.bigs}>
          <Big name={say('Back')} kind="plain" onPress={() => setNoting(null)} />
          <Big
            name={say('Send')}
            kind="go"
            disabled={!note.trim() || !!busy}
            onPress={() => answer(noting.id, { optionId: noting.id, note: note.trim() })}
          />
        </View>
        <View style={{ height: 8 }} />
      </>
    )
  return (
    <>
      <T style={[styles.ask, { color: t.ink2 }]}>{say('Go ahead with this plan?')}</T>
      <View style={styles.bigs}>
        {change ? (
          <Big
            name={say('Change it')}
            icon="edit"
            kind="plain"
            disabled={!!busy}
            onPress={() => setNoting(change)}
          />
        ) : (
          no && (
            <Big
              name={nameOf(no)}
              icon="close"
              kind="no"
              disabled={!!busy}
              onPress={() => give(no)}
            />
          )
        )}
        {yes && (
          <Big
            name={nameOf(yes)}
            icon="check"
            kind="yes"
            disabled={!!busy}
            onPress={() => give(yes)}
          />
        )}
      </View>
      {rest.map((o) => (
        <Smalls
          key={o.id}
          items={[{ name: nameOf(o), icon: 'check-double', onPress: () => give(o) }]}
        />
      ))}
      <Smalls
        items={change && no ? [{ name: nameOf(no), icon: 'close', onPress: () => give(no) }] : []}
      />
    </>
  )
}

function Choice({
  label,
  text,
  on,
  many,
  onPress,
}: {
  label: string
  text?: string
  on: boolean
  many?: boolean
  onPress: () => void
}) {
  const t = useTheme()
  return (
    <Press
      dip={0.985}
      accessibilityRole={many ? 'checkbox' : 'radio'}
      accessibilityState={{ checked: on }}
      onPress={() => {
        tick()
        onPress()
      }}
      style={[styles.choice, { backgroundColor: on ? t.blueBg : t.sub }]}
    >
      <View
        style={[
          styles.mark,
          many && { borderRadius: 6 },
          on ? { backgroundColor: t.on, borderColor: t.on } : { borderColor: t.line2 },
        ]}
      >
        {on &&
          (many ? <Icon name="check" size={13} color="#ffffff" /> : <View style={styles.dot} />)}
      </View>
      <View style={{ flex: 1 }}>
        <T style={{ fontSize: 15.5, lineHeight: 21, color: t.ink }}>{bare(label)}</T>
        {!!text && <T style={{ fontSize: 13, lineHeight: 18, color: t.ink2 }}>{text}</T>}
      </View>
    </Press>
  )
}
function Field({
  value,
  onChange,
  hint,
  tall,
  secret,
  number,
  autoFocus,
}: {
  value: string
  onChange: (text: string) => void
  hint?: string
  tall?: boolean
  secret?: boolean
  number?: boolean
  autoFocus?: boolean
}) {
  const t = useTheme()
  return (
    <TextInput
      value={value}
      onChangeText={onChange}
      placeholder={hint}
      placeholderTextColor={t.faint}
      selectionColor={t.blue}
      secureTextEntry={secret}
      multiline={tall && !secret}
      autoFocus={autoFocus}
      autoCapitalize={number || secret ? 'none' : 'sentences'}
      keyboardType={number ? 'numbers-and-punctuation' : 'default'}
      style={[styles.field, plain, tall && styles.tall, { color: t.ink, backgroundColor: t.sub }]}
    />
  )
}

/** One question at a time, as many as there are. */
function Questions({ entry, ask, busy, answer, onWrite }: Asked & { onWrite: () => void }) {
  const t = useTheme()
  const [at, setAt] = useState(0)
  const [picked, setPicked] = useState<Record<number, number[]>>({})
  const [texts, setTexts] = useState<Record<number, string>>({})
  const [own, setOwn] = useState(false)
  const questions = ask.questions
  if (!questions?.length)
    return (
      <>
        <T style={[styles.question, { color: t.ink }]}>{entry.question}</T>
        <ScrollView style={{ maxHeight: 330 }} contentContainerStyle={styles.choices}>
          {ask.options.map((o) => (
            <Choice
              key={o.id}
              label={o.name}
              text={o.description}
              on={busy === o.id}
              onPress={() => answer(o.id, { optionId: o.id })}
            />
          ))}
        </ScrollView>
        <Smalls items={[{ name: say('Reply instead'), icon: 'comment', onPress: onWrite }]} />
      </>
    )
  const q = questions[at]!
  const now = picked[at] ?? []
  const text = texts[at] ?? ''
  const last = at === questions.length - 1
  const given = now.length > 0 || !!text.trim()
  const go = (skip: boolean) => {
    if (skip) {
      setPicked({ ...picked, [at]: [] })
      setTexts({ ...texts, [at]: '' })
    }
    setOwn(false)
    if (!last) return setAt(at + 1)
    const answers: QuestionAnswer[] = questions.flatMap((_, question) => {
      if (skip && question === at) return []
      const choices = picked[question] ?? []
      const said = texts[question]?.trim()
      return choices.length || said ? [{ question, choices, ...(said ? { text: said } : {}) }] : []
    })
    answer('all', { answers })
  }
  const writes = own || !q.options.length || !!text
  return (
    <>
      <View style={styles.top}>
        <T style={[styles.question, { flex: 1, color: t.ink }]}>{q.question}</T>
        {questions.length > 1 && (
          <T style={{ fontSize: 13, lineHeight: 22, color: t.ink3 }}>
            {at + 1} / {questions.length}
          </T>
        )}
      </View>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        style={{ maxHeight: 330 }}
        contentContainerStyle={styles.choices}
      >
        {q.options.map((o, i) => {
          const on = now.includes(i)
          return (
            <Choice
              key={i}
              label={o.label}
              text={o.description}
              on={on}
              many={q.multiSelect}
              onPress={() =>
                setPicked({
                  ...picked,
                  [at]: q.multiSelect
                    ? on
                      ? now.filter((x) => x !== i)
                      : [...now, i]
                    : on
                      ? []
                      : [i],
                })
              }
            />
          )
        })}
        {q.allowsText && writes && (
          <Field
            value={text}
            onChange={(v) => setTexts({ ...texts, [at]: v })}
            hint={say('Your answer')}
            secret={q.secret}
            tall={!q.secret}
            autoFocus={own}
          />
        )}
      </ScrollView>
      <View style={styles.bigs}>
        {at > 0 ? (
          <Big name={say('Back')} kind="plain" onPress={() => setAt(at - 1)} />
        ) : (
          questions.length > 1 && <Big name={say('Skip')} kind="plain" onPress={() => go(true)} />
        )}
        <Big
          name={last ? say('Answer') : say('Next')}
          kind="go"
          disabled={!given || !!busy}
          onPress={() => go(false)}
        />
      </View>
      <Smalls
        items={
          q.allowsText && !writes
            ? [{ name: say('Write my own'), icon: 'comment', onPress: () => setOwn(true) }]
            : []
        }
      />
    </>
  )
}

/** What a server asks for: fields to fill in, or a page to open. */
function Form({ ask, busy, answer }: Asked) {
  const t = useTheme()
  const asked = ask.elicitation!
  const fields = asked.kind === 'form' ? asked.fields : []
  const [values, setValues] = useState<FormValues>(
    () =>
      Object.fromEntries(
        fields.flatMap((f) =>
          f.default !== undefined
            ? [[f.key, f.default]]
            : f.type === 'boolean'
              ? [[f.key, false]]
              : [],
        ),
      ) as FormValues,
  )
  const put = (key: string, value: FormValues[string]) => setValues({ ...values, [key]: value })
  const given = (f: FormField) => values[f.key] !== undefined && values[f.key] !== ''
  const allow = ask.options.find((o) => o.kind.startsWith('allow'))
  const no = ask.options.find((o) => o.kind.startsWith('reject'))
  const input = (f: FormField): ReactNode => {
    switch (f.type) {
      case 'boolean':
        return (
          <Choice
            many
            label={f.title}
            on={values[f.key] === true}
            onPress={() => put(f.key, values[f.key] !== true)}
          />
        )
      case 'choice':
        return f.choices.map((c) => (
          <Choice
            key={c.value}
            label={c.label}
            on={values[f.key] === c.value}
            onPress={() => put(f.key, c.value)}
          />
        ))
      case 'choices': {
        const now = (values[f.key] as string[] | undefined) ?? []
        return f.choices.map((c) => (
          <Choice
            key={c.value}
            many
            label={c.label}
            on={now.includes(c.value)}
            onPress={() =>
              put(
                f.key,
                now.includes(c.value) ? now.filter((v) => v !== c.value) : [...now, c.value],
              )
            }
          />
        ))
      }
      default:
        return (
          <Field
            value={values[f.key] === undefined ? '' : String(values[f.key])}
            onChange={(v) => put(f.key, v)}
            number={f.type === 'number'}
          />
        )
    }
  }
  const sent = () =>
    Object.fromEntries(
      fields
        .filter(given)
        .map((f) => [f.key, f.type === 'number' ? Number(values[f.key]) : values[f.key]!]),
    )
  return (
    <>
      <T style={[styles.question, { color: t.ink }]}>{asked.message}</T>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        style={{ maxHeight: 360 }}
        contentContainerStyle={styles.choices}
      >
        {fields.map((f) => (
          <View key={f.key} style={{ gap: 6, paddingBottom: 6 }}>
            {f.type !== 'boolean' && (
              <T style={{ paddingHorizontal: 8, fontSize: 14, color: t.ink2 }}>
                {f.title}
                {!f.required && <T style={{ color: t.ink3 }}> {say('optional')}</T>}
              </T>
            )}
            {!!f.description && (
              <T style={{ paddingHorizontal: 8, fontSize: 13, color: t.ink3 }}>{f.description}</T>
            )}
            {input(f)}
          </View>
        ))}
        {asked.kind === 'url' && (
          <T selectable style={[styles.mono, { paddingHorizontal: 8, color: t.ink2 }]}>
            {asked.url}
          </T>
        )}
      </ScrollView>
      <View style={styles.bigs}>
        {no && (
          <Big
            name={nameOf(no)}
            kind="plain"
            disabled={!!busy}
            onPress={() => answer(no.id, { optionId: no.id })}
          />
        )}
        {asked.kind === 'url' ? (
          <Big
            name={say('Open the page')}
            kind="go"
            disabled={!!busy}
            onPress={() => {
              void Linking.openURL(asked.url)
              if (allow) answer('url', { optionId: allow.id })
            }}
          />
        ) : (
          <Big
            name={say('Submit')}
            kind="go"
            disabled={!!busy || !fields.every((f) => !f.required || given(f))}
            onPress={() => answer('form', { values: sent() })}
          />
        )}
      </View>
      <View style={{ height: 8 }} />
    </>
  )
}

const styles = StyleSheet.create({
  dock: {
    marginHorizontal: 8,
    paddingTop: 13,
    paddingHorizontal: 4,
    borderRadius: 30,
    borderCurve: 'continuous',
    borderWidth: 1,
  },
  failed: { paddingHorizontal: 18, paddingBottom: 8, fontSize: 13, lineHeight: 18 },
  what: {
    marginHorizontal: 9,
    marginBottom: 10,
    paddingHorizontal: 13,
    paddingVertical: 11,
    borderRadius: 14,
    borderCurve: 'continuous',
    overflow: 'hidden',
  },
  title: { gap: 8, flexDirection: 'row', alignItems: 'center' },
  tag: {
    paddingHorizontal: 8,
    paddingVertical: 1,
    borderRadius: 7,
    overflow: 'hidden',
    fontSize: 12,
    lineHeight: 18,
    fontWeight: '500',
  },
  mono: { ...plain, fontFamily: MONO, fontSize: 13, lineHeight: 19 },
  diffs: { maxHeight: 240, marginTop: 8, marginHorizontal: -13, marginBottom: -11 },
  reason: { marginTop: 5, gap: 6, flexDirection: 'row', alignItems: 'flex-start' },
  bigs: { paddingHorizontal: 9, gap: 10, flexDirection: 'row', flexWrap: 'wrap' },
  big: {
    height: 46,
    gap: 7,
    paddingHorizontal: 12,
    borderRadius: 23,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  smalls: { paddingVertical: 6, paddingHorizontal: 9, flexDirection: 'row' },
  small: {
    height: 38,
    gap: 6,
    paddingHorizontal: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  ask: { paddingHorizontal: 14, paddingBottom: 9, fontSize: 13.5, lineHeight: 19 },
  top: { paddingRight: 14, gap: 10, flexDirection: 'row' },
  question: {
    paddingHorizontal: 14,
    paddingBottom: 6,
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '600',
  },
  choices: { paddingHorizontal: 7, paddingBottom: 10, gap: 6 },
  choice: {
    minHeight: 46,
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 18,
    borderCurve: 'continuous',
    flexDirection: 'row',
    alignItems: 'center',
  },
  mark: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#ffffff' },
  field: {
    minHeight: 46,
    paddingHorizontal: 14,
    borderRadius: 18,
    borderCurve: 'continuous',
    fontSize: 16,
  },
  tall: { minHeight: 64, maxHeight: 140, paddingVertical: 11, textAlignVertical: 'top' },
})
