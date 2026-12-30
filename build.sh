#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
version=$(plutil -extract version raw web/manifest.json)
grep -Fq "const release='$version'" web/app.js || { echo "Version mismatch" >&2; exit 1; }
app="build/Home for Safari.app"
ext="$app/Contents/PlugIns/HomeExtension.appex"
mkdir -p "$app/Contents/MacOS" "$app/Contents/Resources/web" "$ext/Contents/MacOS" "$ext/Contents/Resources" build/Home.iconset
export CLANG_MODULE_CACHE_PATH="${CLANG_MODULE_CACHE_PATH:-${TMPDIR:-/tmp}/hfs-swift-cache}"
target="$(uname -m)-apple-macos15.0"
swiftc -target "$target" native/Home.swift native/Standalone.swift native/LocalServer.swift native/IconScan.swift native/SettingsStore.swift native/SiteAssets.swift native/RenderedHeader.swift native/AppLink.swift native/Aerial.swift native/Gallery.swift -o "$app/Contents/MacOS/Home"
swiftc -target "$target" -parse-as-library -application-extension native/Handler.swift native/SettingsStore.swift native/SiteAssets.swift native/RenderedHeader.swift native/AppLink.swift -Xlinker -e -Xlinker _NSExtensionMain -framework Foundation -o "$ext/Contents/MacOS/HomeExtension"
swift native/Icon.swift build/Home.iconset
iconutil -c icns build/Home.iconset -o "$app/Contents/Resources/Home.icns"
cp native/Header.js "$app/Contents/Resources/"
cp native/Header.js "$ext/Contents/Resources/"
cp web/{index.html,style.css,tabs.js,app.js,defaults.js,logos.js,desktop.js} "$app/Contents/Resources/web/"
cp web/* "$ext/Contents/Resources/"
for dest in "$app/Contents/Resources/web" "$ext/Contents/Resources"; do
    cp build/Home.iconset/icon_128x128.png "$dest/icon.png"
    cp build/Home.iconset/icon_32x32.png "$dest/home-32.png"
    cp build/{apple-touch-icon.png,favicon.ico} "$dest/"
done
info(){
cat <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
<key>CFBundleName</key><string>Home for Safari</string>
<key>CFBundleDisplayName</key><string>Home for Safari</string>
<key>CFBundleExecutable</key><string>$1</string>
<key>CFBundleIdentifier</key><string>ru.mportnov.HomeForSafari$2</string>
<key>CFBundlePackageType</key><string>$3</string>
<key>CFBundleVersion</key><string>41</string>
<key>CFBundleShortVersionString</key><string>$version</string>
<key>LSMinimumSystemVersion</key><string>15.0</string>
$4
</dict></plist>
PLIST
}
info Home "" APPL '<key>LSUIElement</key><true/><key>NSAppleEventsUsageDescription</key><string>When you choose Load from site, Home for Safari can open a temporary Safari tab and read its HTML locally to find icons.</string><key>CFBundleURLTypes</key><array><dict><key>CFBundleURLName</key><string>ru.mportnov.HomeForSafari</string><key>CFBundleURLSchemes</key><array><string>homeforsafari</string></array></dict></array><key>CFBundleIconFile</key><string>Home.icns</string><key>NSPrincipalClass</key><string>NSApplication</string>' > "$app/Contents/Info.plist"
info HomeExtension .Extension 'XPC!' '<key>NSExtension</key><dict><key>NSExtensionPointIdentifier</key><string>com.apple.Safari.web-extension</string><key>NSExtensionPrincipalClass</key><string>Handler</string></dict>' > "$ext/Contents/Info.plist"
codesign --force --sign - --entitlements native/Extension.entitlements "$ext"
codesign --force --sign - "$app"
codesign --verify --deep --strict "$app"
ditto -c -k --keepParent "$app" build/Home-for-Safari-$version-macOS-$(uname -m).zip
