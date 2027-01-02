# Kettu for phones and tablets

The next Kettu mobile app: one codebase in React Native for **iOS, Android and HarmonyOS**. It connects to [Kettu](https://github.com/KettuAI/Kettu) on your own computers, end-to-end encrypted, so you can follow sessions, answer questions and start work from your phone.

> [!NOTE]
> This branch is under construction and has no release. The apps you can install today are built from [KettuAI/ios](https://github.com/KettuAI/ios/tree/main), [KettuAI/android](https://github.com/KettuAI/android) and [KettuAI/harmonyos](https://github.com/KettuAI/harmonyos).

## Requirements

iOS 16.4, Android 8 or HarmonyOS 6.1, or later.

## Build

Node 24 and pnpm 10, with Xcode for iOS or the Android SDK and JDK 17 for Android.

```bash
pnpm install
pnpm prebuild
```

Then open `ios/` in Xcode or `android/` in Android Studio, and run `pnpm start` for a development build. HarmonyOS has [its own steps](./harmony/README.md).

`pnpm check` runs the format, type and test checks.

## License

[AGPL-3.0](./LICENSE) with an [exception for app stores and platform services](./LICENSE-EXCEPTION). Report security problems as [SECURITY.md](./SECURITY.md) says.
