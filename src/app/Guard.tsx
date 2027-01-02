import { Component, type ReactNode } from 'react'
import { StyleSheet, View } from 'react-native'
import { Press, T } from '@/design/parts'
import { useTheme } from '@/design/theme'
import { t as say } from '@/i18n'
import { navigation } from './nav'

/** Around each page: one that breaks says so and leaves the rest of the app as it is. */
export class Guard extends Component<{ children: ReactNode }, { error: Error | null }> {
  override state = { error: null }
  static getDerivedStateFromError = (error: Error) => ({ error })
  override render() {
    return this.state.error ? (
      <Broken error={this.state.error} again={() => this.setState({ error: null })} />
    ) : (
      this.props.children
    )
  }
}
function Broken({ error, again }: { error: Error; again: () => void }) {
  const t = useTheme()
  return (
    <View style={[styles.page, { backgroundColor: t.bg }]}>
      <T style={{ fontSize: 18, lineHeight: 25, fontWeight: '600', color: t.ink }}>
        {say('This page ran into a problem')}
      </T>
      <T
        selectable
        lines={6}
        style={{ fontSize: 14, lineHeight: 20, textAlign: 'center', color: t.ink2 }}
      >
        {error.message}
      </T>
      <View style={{ gap: 10, flexDirection: 'row', marginTop: 10 }}>
        {navigation.canGoBack() && (
          <Press
            onPress={() => navigation.goBack()}
            style={[styles.button, { backgroundColor: t.sub }]}
          >
            <T style={{ fontSize: 15, fontWeight: '600', color: t.ink }}>{say('Back')}</T>
          </Press>
        )}
        <Press onPress={again} style={[styles.button, { backgroundColor: t.blueBg }]}>
          <T style={{ fontSize: 15, fontWeight: '600', color: t.blue }}>{say('Try again')}</T>
        </Press>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  page: { flex: 1, gap: 8, padding: 36, alignItems: 'center', justifyContent: 'center' },
  button: { height: 42, paddingHorizontal: 20, borderRadius: 21, justifyContent: 'center' },
})
