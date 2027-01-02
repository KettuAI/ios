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
import { Agent } from './computer/Agent'
import { Agents } from './computer/Agents'
import { AtLimit } from './computer/AtLimit'
import { Entry } from './computer/Entry'
import { Load } from './computer/Load'
import { Layer, Memory } from './computer/Memory'
import { Allowed, Permissions } from './computer/Permissions'
import { Artifact } from './artifact/Artifact'
import { Artifacts, DeletedArtifacts } from './artifact/Gallery'
import { ComputerSettings, Devices, Storage } from './computer/Settings'
import { Bot } from './bot/Bot'
import { BotChat } from './bot/BotChat'
import { BotFiles } from './bot/Files'
import { BotHooks } from './bot/Hooks'
import { BotMemory } from './bot/Memory'
import { NewBot } from './bot/NewBot'
import { BotWork } from './bot/Work'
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
    // Whatever of this cannot be read, the app opens.
    void Promise.allSettled([loadPrefs(), loadDrafts(), loadOpened()]).then(() => {
      setReady(true)
      if (demo) showDemo()
      else void start()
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
                      <Stack.Screen name="Load" component={Load} />
                      <Stack.Screen name="Agents" component={Agents} />
                      <Stack.Screen name="Agent" component={Agent} />
                      <Stack.Screen name="AtLimit" component={AtLimit} />
                      <Stack.Screen name="Memory" component={Memory} />
                      <Stack.Screen name="Layer" component={Layer} />
                      <Stack.Screen name="Entry" component={Entry} />
                      <Stack.Screen name="Permissions" component={Permissions} />
                      <Stack.Screen name="Allowed" component={Allowed} />
                      <Stack.Screen name="ComputerSettings" component={ComputerSettings} />
                      <Stack.Screen name="Devices" component={Devices} />
                      <Stack.Screen name="Storage" component={Storage} />
                      <Stack.Screen name="Artifacts" component={Artifacts} />
                      <Stack.Screen name="DeletedArtifacts" component={DeletedArtifacts} />
                      <Stack.Screen name="Artifact" component={Artifact} />
                      <Stack.Screen
                        name="BotChat"
                        component={BotChat}
                        options={({ route }) => ({
                          animation: route.params.still ? 'none' : 'default',
                        })}
                      />
                      <Stack.Screen name="Bot" component={Bot} />
                      <Stack.Screen name="BotMemory" component={BotMemory} />
                      <Stack.Screen name="BotFiles" component={BotFiles} />
                      <Stack.Screen name="BotWork" component={BotWork} />
                      <Stack.Screen name="BotHooks" component={BotHooks} />
                      <Stack.Screen name="NewBot" component={NewBot} />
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
