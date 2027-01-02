import type { ExpoConfig } from 'expo/config'
import { AndroidConfig, withAndroidStyles, type ConfigPlugin } from 'expo/config-plugins'
import { version } from './package.json'

/**
 * A build from here installs beside the released Kettu, with an id and a name of its own. Only
 * `KETTU_RELEASE=1` takes the released app's ids, whose place it then takes on a phone.
 */
const release = process.env.KETTU_RELEASE === '1'
const id = release
  ? { ios: 'sh.kettu.ios', android: 'sh.kettu.android' }
  : { ios: 'sh.kettu.next', android: 'sh.kettu.next' }
const build = Number(process.env.KETTU_BUILD ?? 1)

/** The color of Android's own cursor and handles in a text field. */
const accent: ConfigPlugin = (app) =>
  withAndroidStyles(app, (styles) => {
    styles.modResults = AndroidConfig.Styles.assignStylesValue(styles.modResults, {
      add: true,
      name: 'colorAccent',
      value: '#3c85e9',
      parent: AndroidConfig.Styles.getAppThemeGroup(),
    })
    return styles
  })

const config: ExpoConfig = {
  name: release ? 'Kettu' : 'Kettu Next',
  slug: 'kettu',
  version,
  scheme: id.ios,
  orientation: 'default',
  icon: './assets/icon.png',
  userInterfaceStyle: 'automatic',
  ios: {
    bundleIdentifier: id.ios,
    buildNumber: String(build),
    supportsTablet: true,
    infoPlist: {
      CADisableMinimumFrameDurationOnPhone: true,
      CFBundleAllowMixedLocalizations: true,
      ITSAppUsesNonExemptEncryption: false,
      NSAppTransportSecurity: { NSAllowsArbitraryLoads: true, NSAllowsLocalNetworking: true },
      NSLocalNetworkUsageDescription: 'Connects straight to your computer on the same network',
      NSCameraUsageDescription: 'Scans the pairing code on your computer and takes photos to send',
      NSPhotoLibraryUsageDescription: 'Picks photos to send to an agent',
    },
  },
  android: {
    package: id.android,
    versionCode: build,
    adaptiveIcon: {
      foregroundImage: './assets/android/ic_launcher_foreground.png',
      backgroundImage: './assets/android/ic_launcher_background.png',
      monochromeImage: './assets/android/ic_launcher_monochrome.png',
    },
    blockedPermissions: [
      'android.permission.RECORD_AUDIO',
      'android.permission.SYSTEM_ALERT_WINDOW',
      'android.permission.READ_EXTERNAL_STORAGE',
      'android.permission.WRITE_EXTERNAL_STORAGE',
    ],
  },
  locales: { en: './src/i18n/native/en.json', 'zh-Hans': './src/i18n/native/zh-Hans.json' },
  plugins: [
    'expo-secure-store',
    'expo-web-browser',
    'expo-image',
    // Among the app's own files, so the first page waits for no font.
    [
      'expo-font',
      {
        fonts: ['KettuIcons', 'JetBrainsMono', 'SourceSerif4-Medium'].map(
          (name) => `./assets/fonts/${name}.ttf`,
        ),
      },
    ],
    // The oldest systems Kettu runs on.
    [
      'expo-build-properties',
      { ios: { deploymentTarget: '16.4' }, android: { minSdkVersion: 26 } },
    ],
    accent as never,
  ],
}
export default config
