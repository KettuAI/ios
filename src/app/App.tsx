import { DarkTheme, DefaultTheme, NavigationContainer } from '@react-navigation/native'
import { createNativeStackNavigator } from '@react-navigation/native-stack'
import { useEffect, useMemo, useState } from 'react'
import { StatusBar } from 'react-native'
import { GestureHandlerRootView } from 'react-native-gesture-handler'
import { KeyboardProvider } from 'react-native-keyboard-controller'
import { SafeAreaProvider } from 'react-native-safe-area-context'
import { launched, type Launch } from '@/core/launch'
import { start } from '@/core/net/start'
import { loadPrefs } from '@/core/prefs'
import { GlassSource } from '@/design/Glass'
import { Sheets } from '@/design/Sheet'
import { useTheme } from '@/design/theme'
import { Toast } from '@/design/Toast'
import { showDemo } from '@/dev/home'
import { navigation, openOver, reaches, type PageName, type Pages } from './nav'
import { Guard } from './Guard'
import { Panel } from './Panel'
import { setTab, TABS, type Tab } from './place'
import { pull, Pulled } from './pull'
import { SelfCheck } from './SelfCheck'
import { Soon } from './pages/Soon'
import { Painter } from './session/Picture'
import { Session } from './session/Session'
import { Shell } from './Shell'

const Stack = createNativeStackNavigator<Pages>()

export function App(props: Launch) {
  const t = useTheme()
  const [ready, setReady] = useState(false)
  const [page, setPage] = useState<PageName>('Root')
  useEffect(() => {
    const demo = launched('demo', props)
    void loadPrefs().then(() => {
      if (demo) showDemo()
      else void start()
      setReady(true)
      // Which page a test run looks at.
      const show = launched('show', props)
      if (show === 'panel') setTimeout(() => pull(true), 800)
      else if (TABS.includes(show as Tab)) setTab(show as Tab)
      else if (show)
        setTimeout(() => openOver('Session', { hostId: 'demo-mac', sessionId: show }), 300)
    })
  }, [props])
  const colors = useMemo(() => {
    const base = t.dark ? DarkTheme : DefaultTheme
    return {
      ...base,
      colors: { ...base.colors, background: t.bg, card: t.bg, text: t.ink, primary: t.blue },
    }
  }, [t])
  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: t.bg }}>
      <SafeAreaProvider>
        <KeyboardProvider>
          <StatusBar barStyle={t.dark ? 'light-content' : 'dark-content'} />
          {ready && (
            <>
              <GlassSource>
                <Pulled reach={reaches(page)} deep={page !== 'Root'}>
                  <NavigationContainer
                    ref={navigation}
                    theme={colors}
                    onStateChange={() => setPage(navigation.getCurrentRoute()?.name ?? 'Root')}
                  >
                    <Stack.Navigator
                      initialRouteName={launched('check', props) ? 'Check' : 'Root'}
                      screenOptions={{ headerShown: false, fullScreenGestureEnabled: false }}
                      screenLayout={({ children }) => <Guard>{children}</Guard>}
                    >
                      <Stack.Screen name="Root" component={Shell} />
                      <Stack.Screen
                        name="Session"
                        component={Session}
                        options={({ route }) => ({
                          animation: route.params.still ? 'none' : 'default',
                        })}
                      />
                      <Stack.Screen name="Search" component={Soon} />
                      <Stack.Screen name="New" component={Soon} />
                      <Stack.Screen name="Pair" component={Soon} />
                      <Stack.Screen name="Check" component={SelfCheck} />
                    </Stack.Navigator>
                  </NavigationContainer>
                </Pulled>
              </GlassSource>
              <Panel />
              <Sheets />
              <Toast />
              <Painter />
            </>
          )}
        </KeyboardProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  )
}
