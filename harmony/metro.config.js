const { createHarmonyMetroConfig } = require('@react-native-oh/react-native-harmony/metro.config')
const { getDefaultConfig, mergeConfig } = require('@react-native/metro-config')
const fs = require('fs')
const path = require('path')

const root = path.join(__dirname, '..')
const harmony = createHarmonyMetroConfig({ reactNativeHarmonyPackageName: '@react-native-oh/react-native-harmony' })
const isFile = (file) => fs.existsSync(file) && fs.statSync(file).isFile()
const find = (base) => ['.harmony.tsx', '.harmony.ts', '.tsx', '.ts', '/index.ts', '.json', ''].map((end) => base + end).find(isFile)
const alias = { '@/': path.join(root, 'src'), '@shared/': path.join(root, 'shared') }

module.exports = mergeConfig(getDefaultConfig(__dirname), harmony, {
  watchFolders: [path.join(root, 'src'), path.join(root, 'shared'), path.join(root, 'assets')],
  resolver: {
    resolveRequest: (context, name, platform) => {
      for (const [prefix, folder] of Object.entries(alias)) {
        const file = name.startsWith(prefix) && find(path.join(folder, name.slice(prefix.length)))
        if (file) return { type: 'sourceFile', filePath: file }
      }
      // The version: this package carries the same one, and the app's own manifest lies outside of what Metro reads.
      if (name.endsWith('../package.json') && context.originModulePath.startsWith(alias['@/']))
        return { type: 'sourceFile', filePath: path.join(__dirname, 'package.json') }
      // jsonc-parser's main entry asks for its parts through a require Metro cannot follow.
      if (name === 'jsonc-parser')
        return { type: 'sourceFile', filePath: path.join(__dirname, 'node_modules/jsonc-parser/lib/esm/main.js') }
      const shim = /^(expo|react-native-enriched-markdown)/.test(name) && find(path.join(__dirname, 'shims', name))
      if (shim) return { type: 'sourceFile', filePath: shim }
      // The app's own files sit above this folder and would find the libraries of the iOS and Android app first.
      const outside = !name.startsWith('.') && !context.originModulePath.startsWith(__dirname + path.sep)
      const from = outside ? { ...context, originModulePath: path.join(__dirname, 'index.js') } : context
      return harmony.resolver.resolveRequest(from, name, platform)
    },
  },
})
