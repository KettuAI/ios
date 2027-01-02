// Trial: the native Markdown view has no HarmonyOS side yet, so this draws the same styles from nested texts.
import { lexer, type Token, type Tokens } from 'marked'
import { memo, useMemo } from 'react'
import { ScrollView, Text, View } from 'react-native'

const plain = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&')
const face = (s: any) => ({ fontSize: s.fontSize, lineHeight: s.lineHeight, color: s.color, fontFamily: s.fontFamily, fontWeight: s.fontWeight })

function Inline({ tokens, s, link }: { tokens?: Token[]; s: any; link?: (e: { url: string }) => void }) {
  return (tokens ?? []).map((k: any, i) => {
    if (k.type === 'strong') return <Text key={i} style={{ fontWeight: 'bold' }}><Inline tokens={k.tokens} s={s} link={link} /></Text>
    if (k.type === 'em') return <Text key={i} style={{ fontStyle: 'italic' }}><Inline tokens={k.tokens} s={s} link={link} /></Text>
    if (k.type === 'del') return <Text key={i} style={{ textDecorationLine: 'line-through' }}><Inline tokens={k.tokens} s={s} link={link} /></Text>
    if (k.type === 'codespan') return <Text key={i} style={{ fontFamily: s.code.fontFamily, fontSize: s.code.fontSize, color: s.code.color, backgroundColor: s.code.backgroundColor }}>{plain(k.text)}</Text>
    if (k.type === 'link') return <Text key={i} style={{ color: s.link.color, textDecorationLine: 'underline' }} onPress={() => link?.({ url: k.href })}><Inline tokens={k.tokens} s={s} link={link} /></Text>
    if (k.type === 'br') return <Text key={i}>{'\n'}</Text>
    if (k.tokens) return <Inline key={i} tokens={k.tokens} s={s} link={link} />
    return <Text key={i}>{plain(k.text ?? k.raw ?? '')}</Text>
  })
}
function Block({ k, s, link }: { k: any; s: any; link?: any }) {
  switch (k.type) {
    case 'heading':
      return <Text style={face(s[`h${Math.min(k.depth, 3)}`])}><Inline tokens={k.tokens} s={s} link={link} /></Text>
    case 'code':
      return (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ backgroundColor: s.codeBlock.backgroundColor, borderRadius: s.codeBlock.borderRadius }} contentContainerStyle={{ padding: s.codeBlock.padding }}>
          <Text selectable style={face(s.codeBlock)}>{k.text}</Text>
        </ScrollView>
      )
    case 'list':
      return (
        <View style={{ gap: s.list.itemSpacing }}>
          {(k as Tokens.List).items.map((item, i) => (
            <View key={i} style={{ flexDirection: 'row' }}>
              <Text style={[face(s.list), { width: 22, color: s.list.bulletColor }]}>{k.ordered ? `${(k.start || 1) + i}.` : '•'}</Text>
              <View style={{ flex: 1, gap: 6 }}>{item.tokens.map((c, j) => <Block key={j} k={c} s={s} link={link} />)}</View>
            </View>
          ))}
        </View>
      )
    case 'table': {
      const b = s.table
      const row = (cells: any[], head: boolean, key: number) => (
        <View key={key} style={{ flexDirection: 'row', backgroundColor: head ? b.headerBackgroundColor : undefined, borderTopWidth: key ? 1 : 0, borderColor: b.borderColor }}>
          {cells.map((c, i) => (
            <View key={i} style={{ width: widths[i], paddingHorizontal: b.cellPaddingHorizontal, paddingVertical: b.cellPaddingVertical, borderLeftWidth: i ? 1 : 0, borderColor: b.borderColor }}>
              <Text style={{ fontSize: b.fontSize, lineHeight: b.lineHeight, color: b.color, fontWeight: head ? '600' : undefined }}><Inline tokens={c.tokens} s={s} link={link} /></Text>
            </View>
          ))}
        </View>
      )
      const widths = k.header.map((h: any, i: number) => Math.min(220, 30 + 8 * Math.max(h.text.length, ...k.rows.map((r: any) => r[i].text.length))))
      return (
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <View style={{ borderWidth: 1, borderColor: b.borderColor, borderRadius: b.borderRadius, overflow: 'hidden' }}>
            {row(k.header, true, 0)}
            {k.rows.map((r: any, i: number) => row(r, false, i + 1))}
          </View>
        </ScrollView>
      )
    }
    case 'blockquote':
      return <View style={{ borderLeftWidth: 3, borderColor: s.table.borderColor, paddingLeft: 12, gap: 8 }}>{k.tokens.map((c: any, i: number) => <Block key={i} k={c} s={s} link={link} />)}</View>
    case 'hr':
      return <View style={{ height: 1, backgroundColor: s.table.borderColor }} />
    case 'space':
      return null
    default:
      return <Text selectable style={face(s.paragraph)}>{k.tokens ? <Inline tokens={k.tokens} s={s} link={link} /> : plain(k.text ?? k.raw)}</Text>
  }
}
export const EnrichedMarkdownText = memo(function EnrichedMarkdownText({ markdown, markdownStyle, onLinkPress }: any) {
  const tokens = useMemo(() => lexer(markdown, { gfm: true }).filter((k) => k.type !== 'space'), [markdown])
  return <View style={{ gap: 12 }}>{tokens.map((k, i) => <Block key={i} k={k} s={markdownStyle} link={onLinkPress} />)}</View>
})
