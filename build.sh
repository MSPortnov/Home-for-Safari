#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
app="build/Home for Safari.app"
ext="$app/Contents/PlugIns/HomeExtension.appex"
mkdir -p "$app/Contents/MacOS" "$app/Contents/Resources/web" "$ext/Contents/MacOS" "$ext/Contents/Resources" build/Home.iconset
export CLANG_MODULE_CACHE_PATH="${CLANG_MODULE_CACHE_PATH:-${TMPDIR:-/tmp}/hfs-swift-cache}"
target="$(uname -m)-apple-macos15.0"
swiftc -target "$target" native/Home.swift native/Aerial.swift native/Gallery.swift -o "$app/Contents/MacOS/Home"
swiftc -target "$target" -parse-as-library -application-extension native/Handler.swift native/SiteAssets.swift -Xlinker -e -Xlinker _NSExtensionMain -framework Foundation -o "$ext/Contents/MacOS/HomeExtension"
swift native/Icon.swift build/Home.iconset
iconutil -c icns build/Home.iconset -o "$app/Contents/Resources/Home.icns"
cp web/{index.html,style.css,app.js,defaults.js,logos.js,desktop.js} "$app/Contents/Resources/web/"
cp web/* "$ext/Contents/Resources/"
cp build/Home.iconset/icon_128x128.png "$ext/Contents/Resources/icon.png"
info(){
cat <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
<key>CFBundleName</key><string>Home for Safari</string>
<key>CFBundleDisplayName</key><string>Home for Safari</string>
<key>CFBundleExecutable</key><string>$1</string>
<key>CFBundleIdentifier</key><string>ru.mportnov.HomeForSafari$2</string>
<key>CFBundlePackageType</key><string>$3</string>
<key>CFBundleVersion</key><string>16</string>
<key>CFBundleShortVersionString</key><string>0.1.15</string>
<key>LSMinimumSystemVersion</key><string>15.0</string>
$4
</dict></plist>
PLIST
}
info Home "" APPL '<key>CFBundleURLTypes</key><array><dict><key>CFBundleURLName</key><string>ru.mportnov.HomeForSafari</string><key>CFBundleURLSchemes</key><array><string>homeforsafari</string></array></dict></array><key>CFBundleIconFile</key><string>Home.icns</string><key>NSPrincipalClass</key><string>NSApplication</string>' > "$app/Contents/Info.plist"
info HomeExtension .Extension 'XPC!' '<key>NSExtension</key><dict><key>NSExtensionPointIdentifier</key><string>com.apple.Safari.web-extension</string><key>NSExtensionPrincipalClass</key><string>Handler</string></dict>' > "$ext/Contents/Info.plist"
codesign --force --sign - --entitlements native/Extension.entitlements "$ext"
codesign --force --sign - "$app"
codesign --verify --deep --strict "$app"
ditto -c -k --keepParent "$app" build/Home-for-Safari-0.1.15-macOS-$(uname -m).zip
