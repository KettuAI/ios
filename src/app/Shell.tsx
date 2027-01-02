import { useState } from 'react'
import { StyleSheet, View } from 'react-native'
import Animated from 'react-native-reanimated'
import { homeOf } from '@/core/home'
import { nameOf, useHosts } from '@/core/net/hosts'
import { useLists } from '@/core/net/lists'
import { GlassSource } from '@/design/Glass'
import { useTheme } from '@/design/theme'
import { t as say } from '@/i18n'
import { Dock } from './Dock'
import { navigation } from './nav'
import { Computers, ComputerTitle } from './pages/Computers'
import { Home } from './pages/Home'
import { Library } from './pages/Library'
import { TABS, usePlace, type Tab } from './place'
import { pull } from './pull'
import { Head, Top } from './Top'

const pages = { home: Home, library: Library, computers: Computers }
const appear = { from: { opacity: 0 }, to: { opacity: 1 } }

/** The three pages at the root. One that was opened stays as it was left. */
export function Shell() {
  const t = useTheme()
  const { tab, only } = usePlace()
  const [seen, setSeen] = useState<Tab[]>([tab])
  if (!seen.includes(tab)) setSeen([...seen, tab])
  const asked = useLists((all) => homeOf(all, only).asks.length > 0)
  const host = useHosts((s) => s.hosts.find((h) => h.id === only))
  const ground = tab === 'home' ? 'bg' : 'page'
  const title = {
    home: host ? nameOf(host) : undefined,
    library: say('Library'),
    computers: <ComputerTitle />,
  }[tab]
  return (
    <View style={{ flex: 1, backgroundColor: t[ground] }}>
      <GlassSource>
        {TABS.filter((name) => seen.includes(name)).map((name) => {
          const Page = pages[name]
          return (
            <Animated.View
              key={name}
              style={[
                StyleSheet.absoluteFill,
                name === tab
                  ? { animationName: appear, animationDuration: 180 }
                  : { display: 'none' },
              ]}
            >
              <Page />
            </Animated.View>
          )
        })}
        <Head ground={ground} />
      </GlassSource>
      <Dock ground={ground} asked={asked} />
      <Top
        left={[
          {
            icon: 'menu-two-line',
            name: 'Menu',
            onPress: () => pull(true),
            dot: asked && tab !== 'home',
          },
        ]}
        title={title}
        right={[
          { icon: 'search', name: 'Search', onPress: () => navigation.navigate('Search') },
          { icon: 'new-session', name: 'New session', onPress: () => navigation.navigate('New') },
        ]}
      />
    </View>
  )
}
