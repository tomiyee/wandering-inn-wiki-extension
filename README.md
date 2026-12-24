# Wandering Inn Wiki extension

A browser extension for reading [The Wandering Inn](https://wanderinginn.com),
built with TypeScript and [WXT](https://wxt.dev). One codebase produces a
Chromium build and a Safari build, both Manifest V3.

Character names in a chapter get a dotted underline. Hover over one, or tap it
on a phone, for a preview with their picture, species, gender, first chapter and
a link to their page on the [official wiki](https://wiki.wanderinginn.com). The
popup has a switch that turns previews on and off.

## Avoiding spoilers

- Previews never include wiki prose, status, aliases, occupation, classes or
  levels.
- A name is only marked from the chapter where the wiki says the character is
  first named. On pages that can't be placed in the reading order, such as the
  archived first draft of volume 1, nothing is marked.
- The preview shows the name as the chapter wrote it, not the full name.
- Species is left out when it may be a reveal, and Hobgoblins are shown as
  Goblins.
- Pictures are fan art chosen by the wiki, and can show later events. Known cases
  are listed in `SPOILER_PORTRAITS` in `scripts/update-characters.mjs`. Only
  characters from the start of the story have been checked, so add to it when you
  find another.

The wiki page itself has spoilers, and the preview says so next to the link.

## Character data

`data/characters.json` is generated from the wiki and bundled, so the extension
only contacts the wiki to load a picture. Run `pnpm update-characters` to pick up
new characters and chapters, and review the diff before committing.

## Setup

Requires Node 22 or later and [pnpm](https://pnpm.io) 9.

```sh
pnpm install
```

| Command | Result |
| --- | --- |
| `pnpm dev` | Opens Chrome with the extension loaded, reloading on changes |
| `pnpm build` | Builds `.output/chrome-mv3` and `.output/safari-mv3` |
| `pnpm zip:safari` | Creates the Safari ZIP in `.output/` |
| `pnpm zip:chrome` | Creates the Chrome Web Store ZIP in `.output/` |
| `pnpm typecheck` | Checks types |
| `pnpm test` | Tests name matching and the character data |
| `pnpm update-characters` | Regenerates `data/characters.json` from the wiki |

## Test in Chromium (Chrome, Brave, Edge)

1. Run `pnpm build:chrome`.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and choose `.output/chrome-mv3`.
4. Open [chapter 1.34](https://wanderinginn.com/2017/03/04/rw1-34/) and hover over
   an underlined name.

After rebuilding, click the reload icon on the extension's card, then refresh
the page.

## Test in Safari on iPhone or iPad

iOS Safari can't load an extension folder or ZIP directly. The extension has to
be installed inside an app, by one of the two routes below.

### Without a Mac: App Store Connect and TestFlight

Requires a paid [Apple Developer Program](https://developer.apple.com/programs/enroll/)
membership.

One-time setup:

1. In [App Store Connect](https://appstoreconnect.apple.com), go to **Apps**,
   click **+**, then **New App**.
2. Select **iOS**, then enter a name, a unique bundle ID (such as
   `com.example.wandering-inn-wiki`) and any SKU. Click **Create**.
3. Install [TestFlight](https://apps.apple.com/app/testflight/id899247664) on
   your iPhone.

For each build:

1. Increase `version` in `package.json`, so builds are easy to tell apart.
2. Run `pnpm zip:safari`.
3. In App Store Connect, go to **Users and Access** > **Xcode Cloud** >
   **Safari Web Extension Packager** and click **Upload**. Choose the
   `-safari.zip` file from `.output/`.
4. Wait for packaging to finish. Its status is shown on the same tab.
5. Open your app's **TestFlight** tab. Add yourself to an internal testing group
   and give that group the build.
6. On your iPhone, accept the invitation and install the app from TestFlight.
7. [Turn on the extension](#turn-on-the-extension).

Apple's guide:
[Packaging and distributing Safari Web Extensions with App Store Connect](https://developer.apple.com/documentation/safariservices/packaging-and-distributing-safari-web-extensions-with-app-store-connect).

### With a Mac: Xcode

This is faster for repeated testing, and Safari's Web Inspector can debug the
extension on the phone.

1. Run `pnpm build:safari`.
2. Generate the Xcode project (needed only once):

   ```sh
   xcrun safari-web-extension-packager .output/safari-mv3 \
     --bundle-identifier com.example.wandering-inn-wiki
   ```

   On older versions of Xcode, the tool is called
   `safari-web-extension-converter`.
3. In Xcode, choose your team under **Signing & Capabilities** for both the iOS
   app and its extension target.
4. Connect your iPhone, select it and the iOS scheme, and click **Run**. If
   prompted, turn on **Developer Mode** on the phone under **Settings** >
   **Privacy & Security**.
5. [Turn on the extension](#turn-on-the-extension).

### Turn on the extension

1. On the iPhone, open **Settings** > **Apps** > **Safari** > **Extensions**
   (**Settings** > **Safari** > **Extensions** before iOS 18).
2. Tap **Wandering Inn Wiki** and turn it on.
3. Under its permissions, set wanderinginn.com to **Allow**.
4. Open [chapter 1.34](https://wanderinginn.com/2017/03/04/rw1-34/) in Safari and
   tap an underlined name. If none are underlined, refresh the page and check the
   permission again.

The popup is in the page menu next to the address bar, under the extension's
name.

## Layout

- `entrypoints/content.ts`: marks names in chapters and opens previews
- `entrypoints/popup/`: the toolbar popup
- `utils/characters.ts`: name matching and spoiler rules
- `utils/preview-card.ts`: the preview popover and mobile sheet
- `scripts/update-characters.mjs`: builds `data/characters.json`
- `utils/settings.ts`: saved settings shared by the popup and pages
- `wxt.config.ts`: manifest settings
