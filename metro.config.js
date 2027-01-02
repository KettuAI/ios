const { getDefaultConfig } = require('expo/metro-config')
const path = require('path')

const config = getDefaultConfig(__dirname)
// The HarmonyOS app is installed and bundled on its own, with its own versions of the libraries.
config.resolver.blockList = [
  new RegExp(`^${path.join(__dirname, 'harmony').replace(/[/\\]/g, '[/\\\\]')}[/\\\\].*`),
]
// jsonc-parser's main entry asks for its parts through a require Metro cannot follow.
const jsonc = path.join(__dirname, 'node_modules/jsonc-parser/lib/esm/main.js')
config.resolver.resolveRequest = (context, name, platform) =>
  name === 'jsonc-parser'
    ? { type: 'sourceFile', filePath: jsonc }
    : context.resolveRequest(context, name, platform)
module.exports = config
