import { DarkTheme, DefaultTheme, NavigationContainer } from '@react-navigation/native'
import { createNativeStackNavigator } from '@react-navigation/native-stack'
import { useEffect, useMemo, useState } from 'react'
import { Linking, StatusBar } from 'react-native'
import { GestureHandlerRootView } from 'react-native-gesture-handler'
import { KeyboardProvider } from 'react-native-keyboard-controller'
import { SafeAreaProvider } from 'react-native-safe-area-context'
import { launched, type Launch } from '@/core/launch'
import { start } from '@/core/net/start'
import { loadDrafts } from '@/core/drafts'
import { linkOf } from '@/core/pairing'
import { loadPrefs } from '@/core/prefs'
import { loadOpened } from '@/core/search'
import { GlassSource } from '@/design/Glass'
import { Sheets } from '@/design/Sheet'
import { barStyle } from '@/design/bar'
import { useTheme } from '@/design/theme'
import { Toast } from '@/design/Toast'
import { showDemo } from '@/dev/home'
import { look } from '@/dev/look'
import { navigation, reaches, type PageName, type Pages } from './nav'
import { Guard } from './Guard'
import { Panel } from './Panel'
import { Pulled } from './pull'
import { SelfCheck } from './SelfCheck'
import { New } from './new/New'
import { Search } from './pages/Search'
import { Pair } from './pair/Pair'
import { Painter } from './session/Picture'
import { Requests } from './session/Requests'
import { Session } from './session/Session'
import { Shell } from './Shell'

const Stack = createNativeStackNavigator<Pages>()
/** What the app was opened with from outside: the link under a code, from the system's camera. */
function opened(url?: string | null): void {
  const link = url && linkOf(url)
  if (link) navigation.navigate('Pair', { link })
}

export function App(props: Launch) {
  const t = useTheme()
  const [ready, setReady] = useState(false)
  const [page, setPage] = useState<PageName>('Root')
  useEffect(() => {
    const demo = launched('demo', props)
    void Promise.all([loadPrefs(), loadDrafts(), loadOpened()]).then(() => {
      if (demo) showDemo()
      else void start()
      setReady(true)
      const at = launched('show', props)
      if (at) setTimeout(() => look(at), 500)
    })
  }, [props])
  useEffect(() => {
    const links = Linking.addEventListener('url', ({ url }) => opened(url))
    return () => links.remove()
  }, [])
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
                    onReady={() => void Linking.getInitialURL().then(opened)}
                    onStateChange={() => setPage(navigation.getCurrentRoute()?.name ?? 'Root')}
                  >
                    <Stack.Navigator
                      initialRouteName={launched('check', props) ? 'Check' : 'Root'}
                      screenOptions={{
                        headerShown: false,
                        fullScreenGestureEnabled: false,
                        ...barStyle(t.dark),
                      }}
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
                      <Stack.Screen name="Requests" component={Requests} />
                      <Stack.Screen name="Search" component={Search} />
                      <Stack.Screen name="New" component={New} />
                      <Stack.Screen name="Pair" component={Pair} />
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
