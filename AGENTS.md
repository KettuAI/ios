# AGENTS.md

Guidance for coding agents working in this repository. `CLAUDE.md` imports this file, so edit this one.

## Project

The next Kettu for phones and tablets: one React Native app for iOS, Android and HarmonyOS, which connects to [Kettu](https://github.com/KettuAI/Kettu) on your own computers. This branch is being built and does not replace the released apps yet.

| Path                   | What it holds                                                                                                                          |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `src/app`              | The app's frame, its pages and how they open                                                                                           |
| `src/design`           | Colors, type, icons, glass and the shared controls                                                                                     |
| `src/core`             | What needs no screen: connections, lists, threads, and turning a thread into rows                                                      |
| `src/i18n`             | `t()` and the Chinese texts                                                                                                            |
| `src/dev`              | A session made up for trying and measuring the list                                                                                    |
| `shared`               | Kettu's own protocol and model code, copied by `tools/sync-shared.mjs`. Never edit it here                                             |
| `modules/kettu-native` | The native parts for iOS (Swift) and Android (Kotlin)                                                                                  |
| `harmony`              | The HarmonyOS app around the same `src`: its own library versions, `shims` for libraries it does not have, and the native parts in C++ |
| `patches`              | Fixes to libraries, applied by pnpm                                                                                                    |

`ios/` and `android/` are generated from `app.config.ts` by `pnpm prebuild` and are not committed.

## Commands

- `pnpm install`, then `pnpm prebuild` and open the project in `ios/` or `android/`. Development builds install beside the released app as “Kettu Next”.
- `pnpm check` runs the format, type and test checks. CI runs the same.
- HarmonyOS: see [harmony/README.md](./harmony/README.md).

## Rules

- **The three apps look and work the same.** A page is written once in `src`. A file ending in `.android.tsx` or `.harmony.tsx` is only for what the system cannot do the common way.
- **Lowest systems**: iOS 16.4, Android 8 (API 26), HarmonyOS 6.1 (API 23). Opening the app with `-check` shows `SelfCheck`, which tries every native part; run it on the lowest systems after changing one.
- **Libraries**: HarmonyOS runs older versions of several libraries than iOS and Android. Before adding or updating one, make sure HarmonyOS has it, or add a shim. New dependencies need the maintainer's approval and a permissive license.
- **Smooth by construction**: a long session draws only the rows on screen. Keep a row's object the same while its content is the same, keep animation on the UI thread with Reanimated, and do no parsing while rendering.
- **Texts**: write `t('English text')` and add the Chinese to `src/i18n/zh-Hans.json`. Never put a text in the code directly.
- **Colors and sizes** come from `src/design/theme.ts`. Check light and dark.
- **Security**: keys and sign-ins are kept in the system's key store only. Nothing that came from a computer or an agent is run as code; web pages it makes are shown apart from the app.
- **Tests** cover the core only: protocol, stored data, thread rows, texts. Layout and styling get none.
- **Language**: code, comments, commits (Conventional Commits) and pull requests are in English.
- **License**: [AGPL-3.0](./LICENSE) with the exception in [LICENSE-EXCEPTION](./LICENSE-EXCEPTION). Do not copy code under an incompatible license.
- **Never commit** certificates, provisioning profiles, keystores, store keys or Apple Team IDs.
