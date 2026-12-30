# Home for Safari

[Русский](README.md) · **English**

Make your favorite sites the first thing you see in a new Safari tab. Choose full site logos, rearrange widgets and use a Mac video wallpaper. The page runs locally and opens offline. Visiting websites and fetching new logos requires a network connection.

## Download 0.2.23

Both builds require **macOS 15 or later**. Choose ** → About This Mac** and check the chip or processor.

| Your Mac | Download |
| --- | --- |
| Apple silicon (M1 or later) | [Apple silicon ZIP (arm64)](https://github.com/MSPortnov/Home-for-Safari/releases/download/v0.2.23/Home-for-Safari-0.2.23-macOS-arm64.zip) |
| Intel | [Intel ZIP (x86_64)](https://github.com/MSPortnov/Home-for-Safari/releases/download/v0.2.23/Home-for-Safari-0.2.23-macOS-x86_64.zip) |

[Release notes and SHA-256 checksums](https://github.com/MSPortnov/Home-for-Safari/releases/tag/v0.2.23). Existing homepages without `index.html` redirect automatically when you open a new tab.

## Install

Standalone mode works without Xcode, a paid developer membership or a Safari extension.

1. Unzip the download, move **Home for Safari.app** to **Applications** and open it there.
2. Enable **Open at login**. Approve the login item in System Settings if prompted.
3. Click **Open in Safari** and wait for Favorites to load. Use this button the first time to pair Safari with the app.
4. Keep Favorites active and open **Safari → Settings → General** (⌘,). Click **Set to Current Page**. The homepage address should be `http://127.0.0.1:49173/index.html`.
5. Set both **New windows open with** and **New tabs open with** to **Homepage**. Temporarily disable the extension before setup. You can then enable it again and select Home for Safari for new windows and tabs. Safari falls back to the local homepage when the extension is disabled.
6. Close the app window with the red button. Press **⌘T** in Safari to check that Favorites opens. The app continues running in the background without a menu bar icon.

The builds are signed locally and have not been notarized by Apple. If macOS blocks launch, verify the download source and compare the checksum with the release notes. Follow [Apple’s instructions for opening apps](https://support.apple.com/en-us/guide/mac-help/mh40616/mac). Leave macOS security protections enabled.

When you open Favorites again in the same window, the new tab stays active and the previous one closes. Save any edits in the site editor first. In standalone mode, the app needs permission to automate Safari to close the previous tab.

## Update

Quit the app, replace it in the same folder, launch the new version and click **Open in Safari**. To use a backup from an older version, choose **Settings → Data → Restore from backup → Choose JSON file…**.

## Troubleshooting

- **Safari can’t connect to 127.0.0.1.** Launch Home for Safari from Applications and click **Open in Safari**. Check **Open at login**. Clicking **Quit** stops the local server.
- **Safari asks to pair again.** Click **Open in Safari** after clearing website data or switching Safari profiles.
- **Where are wallpapers and iCloud settings?** Open **Settings → App settings** in the bottom right of Favorites, or open Home for Safari from Finder.
- **How do I restore Safari’s start page?** Choose **Start Page** for new windows and tabs, restore your previous homepage and turn off **Open at login**.

## Tiles and bookmarks

Click **+** in the bottom right, enter a website address and save. Right-click a tile to edit it. Drag a site to the center of another tile to create a folder, or to the edge to reorder it. Deleting a folder returns its sites to the grid.

In Safari, choose **File → Export Browsing Data to File** and select only Bookmarks. Unzip the export if necessary. In Favorites, choose **Settings → Data → Import bookmarks from Safari** and select the HTML file. This is a one-time import. Nested folders are flattened to one level.

In **Edit site**, choose **Load from site** or **Custom icon**. Select a thumbnail, check the preview and click **Save**. For HTTPS sites, both modes search a temporary WebKit session without Safari data. In standalone mode, if that finds nothing or the address uses HTTP, the app opens a background Safari tab, reads the markup and closes the temporary tab. It checks page readiness and rendered logos with JavaScript only if Safari already allows JavaScript from Apple Events. Otherwise it waits for the markup to stabilize. You can leave Safari security settings unchanged.

## Settings and iCloud Drive

The app and extension share `~/Library/Application Support/Home for Safari/Sync/Local.json`.

Starting with 0.2.16, when sync is enabled, the app creates a backup 24 hours after the last change to settings, favorites or icons. Each edit restarts the countdown. If the Mac was off, the app checks again at launch. Up to three backups are stored in `iCloud Drive/Home for Safari/Backups.json`. Videos are excluded. Choose **Settings → Data → Restore from backup**, select a date and time and confirm. The restored settings sync to your other Macs.

To sync two Macs, enable iCloud Drive with the same Apple Account and turn on **Sync via iCloud Drive** in the app on both Macs. While running, the app checks `iCloud Drive/Home for Safari/Settings.json` about every 15 seconds. Transfer time depends on iCloud. The app uses its local copy while offline. Keep the sync folder private.

The file includes settings, widget order, names, full URLs, selected logos and page snapshots. Videos, the local pairing key, wallpaper paths and automatic caches stay on the Mac. If you edit both copies at once, the newer file wins as a whole. Individual tiles are not merged. The previous version is backed up locally as `BeforeCloud.json` or `PreviousCloud.json`. Turning off sync leaves the cloud file in place.

## Mac wallpapers

Download an Aerial in macOS System Settings, then enable **Follow desktop while this app is open** or click **Choose wallpaper…**. The gallery shows downloaded videos with localized names and thumbnails, or numbered frames if the system catalog is unavailable. Wait for processing to finish. The app stores one 1080p clip at 30 fps and a still image, leaving system files unchanged. Desktop matching checks every 30 seconds while the window is open and may be inaccurate with multiple displays. Without a downloaded Aerial, the previous background or a gradient remains.

The video loops silently while the tab is visible. If Safari blocks autoplay, click the background. A still image appears when playback is unavailable or when **Respect Reduce Motion** and the corresponding macOS setting are both enabled.

## Widget order

In **Settings → Widgets**, drag Search onto Clock to put search above the clock. You can also move Date. Hide a widget with its switch to keep its position. For keyboard control, focus the switch and press ⌥↑ or ⌥↓. JSON backups include the order.

## Site logos

Automatic discovery for new sites checks public homepage markup and linked stylesheets. It favors full logos, then large icons, then small icons. It can combine a separate overlay with an SVG wordmark. Results are stored locally. Automatic discovery omits cookies, bookmark paths and login details. The local HTML version is subject to CORS restrictions. You can disable automatic discovery in Settings.

## Optional Safari extension

Enable Home for Safari in Safari’s extension settings to add the current page with the toolbar button. The locally signed build requires [Safari developer mode](https://developer.apple.com/documentation/safariservices/running-your-safari-web-extension). You may need to allow unsigned extensions again after restarting Safari. **Local HTML** opens the legacy file-based version with its own separate data.

## Data access

The extension uses native messaging and limited sandbox exceptions to read prepared wallpapers and write to the Sync folder. The local server listens only on 127.0.0.1 and serves the page and prepared wallpapers. Settings and icon requests require the app’s local key.

## Build from source

On a Mac with Command Line Tools installed, run `bash build.sh`. The app and ZIP for the current Mac’s architecture appear in `build`.

## Tests

Run `node tests/test.cjs` with Playwright and Chromium installed. To test macOS WebKit, compile `swiftc -parse-as-library tests/WebKit.swift -o build/webtest` and run `build/webtest "$PWD/web"`. For a video test use a temporary copy of web and run the compiled tests/Check.swift with native/Aerial.swift against that copy first. Check.swift writes an aerial clip and poster, replacing any existing files of those names.

Test icons with `node tests/logos.cjs`. For an offline native check compile `swiftc native/SiteAssets.swift tests/CheckSite.swift -o build/sitecheck` and run `python3 tests/site_fixture.py ./build/sitecheck`. For WebKit run `swiftc -parse-as-library native/SiteAssets.swift native/RenderedHeader.swift tests/LogoWebKit.swift -o build/logotest`, then `python3 tests/site_fixture.py ./build/logotest`. Compile Handler.swift together with AppLink.swift, SiteAssets.swift, RenderedHeader.swift and SettingsStore.swift for the playback and bridge tests.

Test the standalone mode while the app is stopped with `swiftc -parse-as-library native/SiteAssets.swift native/LocalServer.swift native/AppLink.swift native/IconScan.swift native/RenderedHeader.swift native/SettingsStore.swift tests/Standalone.swift -o build/dualcheck` and `build/dualcheck`. The test uses two temporary profiles and a temporary folder instead of iCloud Drive.
