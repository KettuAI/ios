#!/usr/bin/env bash
# Builds an unsigned iOS 17.0 Release app, fake-signs it with ldid for TrollStore,
# and packages a TrollStore IPA. Requires Xcode and `ldid` (brew install ldid).
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"

VERSION="$(git describe --tags --abbrev=0 --match 'v*' 2>/dev/null || true)"
VERSION="${VERSION#v}"
VERSION="${VERSION:-0.0.10}"

OUTPUT="${1:-$ROOT/build/Kettu-${VERSION}-iOS17.0-TrollStore.ipa}"
DERIVED_DATA="${DERIVED_DATA:-$ROOT/build/DerivedData-ios17}"
STAGING="$ROOT/build/ipa-staging"
ENTITLEMENTS="$ROOT/tools/ios17-port/entitlements"

if ! command -v ldid >/dev/null 2>&1; then
  echo "ldid not found. Install it with: brew install ldid" >&2
  exit 1
fi

echo "==> Building Release (iOS 17.0, unsigned)"
xcodebuild -project Kettu.xcodeproj -scheme Kettu -configuration Release \
  -destination 'generic/platform=iOS' -derivedDataPath "$DERIVED_DATA" \
  CODE_SIGNING_ALLOWED=NO CODE_SIGNING_REQUIRED=NO CODE_SIGN_IDENTITY="" \
  build

APP="$DERIVED_DATA/Build/Products/Release-iphoneos/Kettu.app"
if [[ ! -d "$APP" ]]; then
  echo "Build product not found: $APP" >&2
  exit 1
fi

echo "==> Staging app bundle"
rm -rf "$STAGING"
mkdir -p "$STAGING/Payload"
ditto "$APP" "$STAGING/Payload/Kettu.app"
A="$STAGING/Payload/Kettu.app"

echo "==> Stripping symbols from app and extension binaries"
for bin in \
  "$A/Kettu" \
  "$A/PlugIns/KettuWidgets.appex/KettuWidgets" \
  "$A/PlugIns/KettuShare.appex/KettuShare" \
  "$A/PlugIns/KettuNotifications.appex/KettuNotifications"
do
  xcrun strip -rSTx "$bin"
done

echo "==> Fake-signing binaries with ldid"
ldid -S"$ENTITLEMENTS/app.plist" "$A/Kettu"
ldid -S"$ENTITLEMENTS/widgets.plist" "$A/PlugIns/KettuWidgets.appex/KettuWidgets"
ldid -S"$ENTITLEMENTS/share.plist" "$A/PlugIns/KettuShare.appex/KettuShare"
ldid -S"$ENTITLEMENTS/notifications.plist" "$A/PlugIns/KettuNotifications.appex/KettuNotifications"
# The embedded OpenSSL framework carries a stale Apple code signature after headers are removed.
rm -rf "$A/Frameworks/OpenSSL.framework/_CodeSignature"
ldid -S "$A/Frameworks/OpenSSL.framework/OpenSSL"

echo "==> Packaging IPA"
mkdir -p "$(dirname "$OUTPUT")"
rm -f "$OUTPUT"
(cd "$STAGING" && zip -qry -6 "$OUTPUT" Payload)

echo "==> Verifying IPA"
unzip -tq "$OUTPUT" >/dev/null
SIZE="$(du -h "$OUTPUT" | awk '{print $1}')"
SHA="$(shasum -a 256 "$OUTPUT" | awk '{print $1}')"
echo "IPA: $OUTPUT"
echo "Size: $SIZE"
echo "SHA-256: $SHA"
