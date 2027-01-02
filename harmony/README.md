# Kettu for HarmonyOS

The HarmonyOS app draws the pages in `../src`. This folder holds what differs: the versions of the libraries that HarmonyOS has, `shims` for the ones it does not have, and the DevEco project in `native`.

## Build

DevEco Studio with the HarmonyOS SDK, and its `ohpm` and `hvigorw` on the `PATH`.

```bash
pnpm install
pnpm bundle
cd native && ohpm install --all
hvigorw assembleHap --mode module -p product=default -p buildMode=release
```

The HAP is unsigned. An emulator takes it as it is; a phone needs your own signing configuration, which stays out of Git.

## What is different here

- **React Native** follows [React Native for OpenHarmony](https://gitcode.com/openharmony-sig/ohos_react_native), which trails the version the other two apps use.
- **Native parts** are one C++ module in `native/entry/src/main/cpp/kettu`: random numbers, AES-GCM, deflate, direct connections and the key store. It has the same calls as `../modules/kettu-native`.
- **Markdown** is drawn by `shims/react-native-enriched-markdown.tsx`, since the library has no HarmonyOS side. Formulas show as their source for now.
- **Glass** is a nearly solid surface.
- There is no `Intl`, so nothing shared may depend on it.
