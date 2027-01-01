# iOS 17.0 port and TrollStore packaging

This branch (`ios17-port`, fork `MrLsss/ios`) keeps Kettu buildable and runnable on iOS 17.0, and
packages it as an unsigned/ldid-signed IPA for TrollStore. Upstream targets iOS 18; this branch
follows upstream **released tags** (currently `v0.0.10+68`) rather than `dev`.

## What changed for iOS 17

- Deployment target: `IPHONEOS_DEPLOYMENT_TARGET = 17.0` in `Kettu.xcodeproj/project.pbxproj`
  and `.iOS(.v17)` in `Packages/KettuKit/Package.swift`.
- `Packages/KettuKit/Sources/KettuKit/KettuMutex.swift`: an `OSAllocatedUnfairLock`-backed
  `KettuMutex` replacing `Synchronization.Mutex` / `Atomic` (iOS 18+) across app, extensions,
  KettuKit, KettuHighlight and KettuP2P.
- `Kettu/Common/CompatLegacy.swift`: iOS 17 compatibility layer:
  - scroll geometry / phase / visibility observers backed by `UIScrollView` KVO and pan gestures,
  - `KettuScrollController` replacing `ScrollPosition`,
  - two-value `onGeometryChange`, `defaultScrollAnchor(_:for:)`, `kettuLabelsHidden`,
    navigation container background and `isScrollAnimating` fallbacks,
  - `_VariadicView`-based `kettuRows` replacing `Group(subviews:)` row containers and form
    container-value markers.
- `FormParts`: iOS 17 uses the system grouped `Form` style; iOS 18+ keeps the original custom
  card style. All `formPage` / `deskForm` call sites are unchanged.
- `RootTabs`: iOS 17 uses five regular tabs (`.tag` + `.tabItem`); iOS 18+ keeps the new `Tab`
  API.
- Availability guards/fallbacks: `toolbarVisibility` -> `toolbar`, `toolbarBackgroundVisibility`
  -> `toolbarBackground`, `ControlWidget` APIs hidden on iOS 17, `ControlCenter` calls guarded,
  `Color.mix` replacement, `String(validating:)`, `UIGestureRecognizerRepresentable` SwiftUI
  gesture fallbacks, `TextRenderer` chips, media zoom transitions, `containerBackground` for
  navigation, iOS 17.2 `pushToStartToken` and iOS 17.4 `WebAuthenticationSession` /
  `UIScrollView.isScrollAnimating` fallbacks.

Re-run a simulator build and `swift test --package-path Packages/KettuKit` after merging upstream.

## Known limits on iOS 17 / TrollStore

- Control Center widgets are unavailable (iOS 18+ only).
- APNs remote push and remote Live Activity updates are expected to be unavailable without a
  provisioning profile that grants push entitlements.
- Universal Links (`applinks:kettu.sh`) do not open the app because the signature/team does not
  match `apple-app-site-association`; pair by QR code or pasted pairing link. The custom scheme
  `sh.kettu.ios://` used for account sign-in continues to work.
- App Group `group.sh.kettu.ios` and a concrete keychain group `KETTU00000.sh.kettu.ios` are
  injected via `ldid` entitlements (see below).

## Fork and upstream sync

Remotes used by this checkout:

- `origin`: `https://github.com/MrLsss/ios.git` (fork)
- `upstream`: `https://github.com/KettuAI/ios.git` (original repository)

Keep `main` identical to `upstream/main`; all iOS 17 changes live on `ios17-port`:

```bash
git fetch upstream --tags

git switch main
git merge --ff-only upstream/main
git push origin main

git switch ios17-port
git merge upstream/v0.0.10+68   # or the newest released tag / upstream/main
# resolve conflicts, then build and test
git push origin ios17-port
```

Useful backup of the port as patches:

```bash
mkdir -p build/patches
git format-patch upstream/main..ios17-port -o build/patches
```

## Packaging a TrollStore IPA

Requirements: Xcode (with iOS SDK), `ldid` (`brew install ldid`).

```bash
./tools/ios17-port/package-ipa.sh
```

The script runs a Release `generic/platform=iOS` build with code signing disabled, copies
`Kettu.app` into `build/ipa-staging/Payload`, strips symbols from the app and extension binaries
with `strip -rSTx`, fake-signs them with `ldid -S<entitlements>` (`tools/ios17-port/entitlements`),
re-signs `OpenSSL.framework` after removing its stale `_CodeSignature`, and writes:

```
build/Kettu-<tag>-iOS17.0-TrollStore.ipa
```

The output path is printed together with its size and SHA-256. `build/` is git-ignored.

## Entitlements

`tools/ios17-port/entitlements/*.plist` replace `$(AppIdentifierPrefix)` with the concrete team
identifier `KETTU00000` and keep the upstream bundle IDs:

| Target | Bundle ID | Entitlements file |
| --- | --- | --- |
| Kettu | `sh.kettu.ios` | `app.plist` |
| KettuWidgets | `sh.kettu.ios.widgets` | `widgets.plist` |
| KettuShare | `sh.kettu.ios.share` | `share.plist` |
| KettuNotifications | `sh.kettu.ios.notifications` | `notifications.plist` |

All targets declare `group.sh.kettu.ios`; app, widgets and notifications declare the shared
keychain group `KETTU00000.sh.kettu.ios`.

## Sync checklist

1. `git fetch upstream --tags`; pick the newest released tag (not `dev`).
2. Fast-forward `main` to `upstream/main` and push `origin main`.
3. Merge the release into `ios17-port`; resolve conflicts.
4. Build for the iOS 17.0 simulator and run `swift test --package-path Packages/KettuKit`.
5. Add fallbacks for any new iOS 18-only API (prefer `CompatLegacy.swift` / `KettuMutex.swift`).
6. Run `./tools/ios17-port/package-ipa.sh`, install the IPA with TrollStore, and verify pairing,
   a session, settings, widgets/share extension and local Live Activity.
