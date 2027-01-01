# TMC-Chatz 💬

A group chat for hanging out. It looks and feels like the chat apps you already know
(dark theme, channels on the left, members on the right), without the corporate stuff.
It runs entirely on **Cloudflare Workers** with a **Durable Object + SQLite** backend.
No servers to manage, and it fits in the free plan.

## Features

**Accounts**
- Sign up with a username and password (stored hashed with PBKDF2, never in plain text).
- Optional **2FA** with any authenticator app (Google Authenticator, Authy, 1Password, Microsoft Authenticator…)
  using a QR code, plus 8 one-time **recovery codes** in case you lose your phone.
- Change your password (this logs you out everywhere else).
- Optional invite code so only your friends can sign up (see below).

**Profiles**
- Display name, pronouns, an "About Me" bio and a custom status.
- Presence: Online, Idle, Do Not Disturb or Invisible.
- Upload a profile picture and a profile banner.
- Click anyone's name or avatar to see their profile card.

**⚡ TMC Turbo** (paid subscription, but **free for now**: one click to activate)
- Custom banner colour
- Animated GIF avatar and banner
- ⚡ badge and a glowing profile card
- Longer messages (4,000 characters instead of 2,000)

**Chat**
- **🌍 Globals:** one shared channel, **#globals**, that everyone is in.
- **Servers:** anyone can create one and invite people with a link. The owner can create, rename and delete
  channels, rename the server, reset the invite link, kick people and delete the server.
- **Group chats** with up to 10 friends: rename them, add people, leave.
- **Voice & video calls:** voice channels in servers, plus 📞 / 📹 calls in DMs and group chats (with ringing).
  Mute, deafen, camera, screen share (computers), speaking indicators, and a grid of tiles you can focus. Up to 10 people.
- **Friends:** everyone starts with none. Add people by username, accept or decline requests, and remove friends.
- **Direct messages** between friends (only the two of you can see them), with unread counts.
- Unread markers and @mention badges.
- Realtime messages, edit (✏️ or press ↑) and delete, emoji reactions, typing indicator.
- **Send images and GIFs:** up to 4 per message, by ➕, paste or drag & drop. Photos are shrunk before upload and
  GIFs keep animating. 8 MB per file (50 MB with TMC Turbo). Videos play in the chat and any other file (except programs and scripts) is a download. Only people who can see the chat can open its files.
- `**bold**`, `_italic_`, `` `code` ``, links, inline image/GIF links, `@username` mentions.
- Fun commands: `/roll [sides]`, `/flip`, `/me`, `/shrug`, `/tableflip`, `/unflip`, `/lenny`, `/party` 🎉
- Infinite scroll back through history.
- Works on phones too.

## Versions and releases

- **Android app** (`android/version.properties`), **TMC Chatz Lite** (`android-lite/version.properties`), **TMC Chatz Classic**
  (`android-classic/version.properties`) and **Windows app** (`desktop/package.json`) each have their own
  version, which only changes when that app changes: **minor** x.x.(x+1), **major** x.(x+1).0, **max** (x+1).0.0.
- **General updates** (the website and server, for everyone) have no number of their own: they count as the next
  **feature version**, which the server adds 1 to on every deploy by itself.
- Settings → About shows both: `v<app version>-<feature version>`.
- Write each release with `scripts/release.py "Name" [--android minor|major|max] [--windows minor|major|max] "what's new" …`.
  It adds the What's New entry (which the TMC Updates bot posts in #globals) and bumps only the apps you name.
- Only touch `android/` or `desktop/` when that app really changes: any change there makes GitHub build a new app.

## Run it locally

```bash
npm install
npm run dev
```

Open http://localhost:8787, register two accounts in two different browsers (or one normal and one
incognito window), and chat with yourself.

## Put it on Cloudflare

1. Make a free Cloudflare account at https://dash.cloudflare.com/sign-up
2. Log in from the terminal: `npx wrangler login`
3. Deploy: `npm run deploy`

Wrangler prints your URL (like `https://tmc-chatz.<your-subdomain>.workers.dev`). Send it to your friends.

**Or deploy from GitHub:** in the Cloudflare dashboard go to **Workers & Pages → Create → Import a repository**,
pick this repo and keep the default settings. Every push to `main` then redeploys automatically.

**Custom domain:** open the `tmc-chatz` worker in the dashboard → **Settings → Domains & Routes → Add → Custom domain**.

### Only let your friends sign up

Set an invite code and the sign-up form will ask for it:

```bash
npx wrangler secret put INVITE_CODE
```

To run it locally with an invite code, put `INVITE_CODE=whatever` in a `.dev.vars` file.

## Android app (auto-updating APK)

The `android/` folder holds a small native Android app that wraps your live chat site.

- **Chat updates are instant.** The app loads the site itself, so anything you deploy to Cloudflare
  shows up in the app straight away. No new APK needed.
- **The app updates itself too.** When something in `android/` changes on `main`, GitHub Actions builds
  a signed APK and publishes it as a GitHub Release. The app checks for a new release when it opens
  (at most every 3 hours) and offers to download and install it. Android asks once for permission to
  "install unknown apps".
- Picture uploads, the back button (closes menus and settings first), log-in cookies and outside links
  (open in your browser) all work.

### One-time setup

1. **Signing key:** add these 4 repository secrets under **Settings → Secrets and variables → Actions → Secrets**:
   `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_PASSWORD`, `ANDROID_KEY_ALIAS`.
   Every update must be signed with the same key, so keep a backup of it somewhere safe.
   To make your own key instead:
   ```bash
   keytool -genkeypair -keystore release.jks -storetype PKCS12 -alias tmcchatz -keyalg RSA -keysize 4096 -validity 36500
   base64 -w0 release.jks   # paste this into ANDROID_KEYSTORE_BASE64
   ```
2. **Chat address:** the app opens `https://chats.tmclauncher.co.uk/` by default. To point it somewhere else,
   add a repository *variable* (same page, **Variables** tab) named `CHAT_URL`.
3. Run the **Android APK** workflow from the **Actions** tab (or push a change to `android/`).
   The APK appears under **Releases**. Download `tmc-chatz.apk` on your phone and install it.

To build it yourself, you need Android Studio or the Android SDK: `cd android && ./gradlew assembleRelease`.

**Passkeys in the app** use Android's Credential Manager (Android 9+). Android only allows it because the
site serves `/.well-known/assetlinks.json`, naming the app and its signing certificate. The certificate of the
current release key is built in. If you ever sign the app with a different key, put its SHA-256
fingerprint (`keytool -list -v -keystore release.jks`, the `AB:CD:…` line) in a Cloudflare setting called
`ANDROID_CERT_SHA256`, or passkeys in the app will stop working. It's a public value, not a secret.

## TMC Chatz Lite (Android)

A separate, lighter Android app in `android-lite/`: app ID `com.tmcchatz.lite`, so it installs next to the
full app. It opens the same chat, which switches to its light mode: **data saver** (pictures, GIFs, stickers
and link previews load when tapped), glass effects and animations off to start with, and Tunes, video calls,
screen share, Watch Together and Listen Along left out. Passkeys, the Tunes background player and the home
screen widget aren't in it either, and its code is shrunk, so the download is smaller.

- **Android 5.0 and newer.** (Older Android can't run it: its built-in web viewer can't be updated and is too old for the chat.)
- **Builds** with `.github/workflows/android-lite.yml` on changes to `android-lite/`, using the same signing secrets as the
  full app, and publishes `android-lite-vN` releases. They're never the repo's "latest" (that stays the full app's).
- **Updates itself** from those releases. Downloads: `/download/lite` (APK) and `/download/tmc-chatz-lite.zip`; the /app page has both.
- **Version** in `android-lite/version.properties`, with its own numbers (same minor/major/max rules):
  `scripts/release.py "Name" --lite minor|major|max "what's new"`.
- **Notifications:** uses the same Firebase settings. For the most reliable notifications, add an Android app with package
  `com.tmcchatz.lite` to your Firebase project and put its App ID in the repository variable `FCM_LITE_APP_ID`.

## TMC Chatz Classic (Android 4.3 and newer)

`android-classic/` is a separate, basic app (`com.tmcchatz.classic`) for phones too old for the full app (Android 8) and
Lite (Android 5). Android 4's built-in browser can't run the website, so this one draws its own screens and talks to
the same server. It installs next to the other two.

- **It does:** log in (with 2FA) and sign up, #globals, hub text channels, DMs and group chats, unread badges,
  replies, reactions, editing and deleting, photos, typing, friends, and joining hubs by invite.
- **It doesn't:** calls, forums, threads, playing voice messages and videos, settings, or notifications when it's closed.
- **Secure connections:** phones that old don't know today's encryption or certificate authorities, so below Android 8
  the app uses its own: the Conscrypt library and Mozilla's list in `app/src/main/res/raw/ca_roots.pem`.
  Don't update OkHttp (3.12) or Conscrypt (2.5.2) in `app/build.gradle`: newer ones dropped Android 4.
- `.github/workflows/android-classic.yml` builds it when `android-classic/` changes on `main`, using the main app's signing
  key and `CHAT_URL`, and releases it as `android-classic-v<version>`. **To ship a new version, bump
  `android-classic/version.properties`.** It doesn't update itself: download the new APK from **Releases**.

## Windows app

`desktop/` is the Windows app: a small [Electron](https://www.electronjs.org/) window around the site, with a
tray icon (closing the window keeps it running), Windows notifications for DMs, @mentions, friend requests and
calls, a red dot on the taskbar for unread messages, "Start with Windows", screen sharing, and self-updates.

- GitHub Actions (`.github/workflows/windows.yml`) builds `TMC-Chatz-Setup.exe` on a Windows machine whenever
  `desktop/` changes on `main`, and publishes it as a release tagged `windows-v<version>`. These releases are never
  marked "latest", so the Android updater keeps finding the Android release.
- **To ship a new version, bump `"version"` in `desktop/package.json`** (a version that's already released is only
  built as a check, not published). The app checks for a newer `windows-v*` release when it opens and every 6 hours.
- People download it from `/app` (the button uses `/download/windows`, which always points at the newest installer).
- The chat address comes from `desktop/config.json`, or the `CHAT_URL` repository variable if you set one (same as
  the Android app).
- Until it's code-signed, Windows SmartScreen says "Windows protected your PC" the first time:
  **More info → Run anyway**. See "Code signing" below to get rid of that.
- Try it locally: `cd desktop && npm install && npm start` (set `TMC_CHAT_URL=http://localhost:8787/` to use
  `wrangler dev`).

### Code signing (optional, costs money)

Signing tells Windows who made the app. The build signs automatically once **one** of these is set up in GitHub
(**Settings → Secrets and variables → Actions**); otherwise it builds unsigned, as before.

- **Azure Trusted Signing** (Microsoft's signing service, about $10/month; it checks your identity first, so see
  whether you're eligible in your country). Create a Trusted Signing account and a certificate profile in Azure, and an
  app registration with the "Trusted Signing Certificate Profile Signer" role. Then add:
  - variables `AZURE_SIGNING_ENDPOINT` (e.g. `https://weu.codesigning.azure.net`), `AZURE_SIGNING_ACCOUNT`,
    `AZURE_SIGNING_PROFILE` and `AZURE_SIGNING_PUBLISHER` (the name on the certificate)
  - secrets `AZURE_TENANT_ID`, `AZURE_CLIENT_ID` and `AZURE_CLIENT_SECRET`
- **A .pfx certificate file** (only certificates whose key you can export; since 2023 new certificates from
  certificate authorities usually live on a hardware key or in the CA's cloud signing service instead):
  secrets `WINDOWS_CERT_PFX_BASE64` (the file, base64-encoded) and `WINDOWS_CERT_PASSWORD`.

The workflow checks the installer's signature before publishing. A brand-new certificate can still get a SmartScreen
warning until enough people have installed the app; Azure Trusted Signing builds that trust fastest.

## Site admins

Admins can ban accounts, delete any message they can see (including in #globals) and make other admins from
**Settings → Admin**. Set yourself as an admin by your username (several: separate them with commas):

```bash
npx wrangler secret put ADMIN_USERNAMES
```

Server owners can also make **moderators** in their own servers (from someone's profile → ⋯ → Make moderator), who
can kick, ban and delete messages there.

## Notifications when TMC Chatz is closed

**Browsers** (computers, and Chrome/Edge/Firefox on Android) work with no setup: Settings → Notifications →
Turn On. The server makes its own Web Push keys and encrypts every notification.

**The Android app** uses Firebase Cloud Messaging (free). One-time setup:

1. Go to <https://console.firebase.google.com> → **Add project** (Analytics not needed).
2. **Add app → Android**, package name `com.tmcchatz.app`. Skip downloading `google-services.json` and the SDK steps.
3. **Project settings → General**: under *Your apps*, note the **App ID** (`1:…:android:…`), and at the top the
   **Project ID**, **Project number** (that's the sender ID) and **Web API key**.
4. On GitHub: **Settings → Secrets and variables → Actions → Variables**, add `FCM_APP_ID`, `FCM_PROJECT_ID`,
   `FCM_SENDER_ID` and `FCM_API_KEY`, then re-run the **Android APK** workflow (or push a change to `android/`).
5. Firebase **Project settings → Service accounts → Generate new private key**. That downloads a JSON file.
   Give it to the chat server and then delete the file:
   ```bash
   npx wrangler secret put FCM_SERVICE_ACCOUNT < the-downloaded-file.json
   ```

Notifications go out for DMs, group chats, @mentions, replies, friend requests and calls, but not while you're
looking at the app, and not for muted chats (except mentions).

## File storage (R2)

Pictures, voice messages and files are kept in **R2** (Cloudflare's file storage), not in the chat database, as long
as a bucket is connected. With the BACKUPS bucket below already set up, nothing else is needed: files go into its
`media/` folder. To use a separate bucket instead, create one and add it to `wrangler.toml` as `MEDIA`:

```toml
[[r2_buckets]]
binding = "MEDIA"
bucket_name = "tmc-chatz-media"
```

New uploads move to R2 straight away; older files move over a few at a time and in bigger batches every night.
**Settings → Admin → File Storage** shows how far along it is (and has a "Move Some Now" button). If you switch from
the BACKUPS bucket to a MEDIA one later, files already moved stay where they are, so keep both connected.

## Backups

Site admins can **download a full backup** (accounts, messages, servers, pictures) and **restore** one from
Settings → Admin → Backups. Keep backup files private: they include password hashes.

**Automatic nightly backups** (optional) go to R2, Cloudflare's file storage, keeping the newest 14:

This is switched on: `wrangler.toml` connects the `tmc-chatz-backups` bucket (create it in the Cloudflare
dashboard under **R2 Object Storage** if you set up a new copy of TMC Chatz, or deploys will fail).

## TMC Turbo payments (optional, Stripe)

Without this, Turbo stays free and one-click. With it, Turbo becomes a Stripe subscription (people who already
had free Turbo keep it):

1. In the [Stripe dashboard](https://dashboard.stripe.com): **Product catalogue → Add product** "TMC Turbo" with a
   **recurring monthly price**. Copy its **Price ID** (`price_…`).
2. **Developers → API keys**: copy the **Secret key** (`sk_…`).
3. **Developers → Webhooks → Add endpoint**: `https://<your chat address>/api/stripe/webhook`, with the events
   `checkout.session.completed`, `customer.subscription.created`, `customer.subscription.updated` and
   `customer.subscription.deleted`. Copy its **Signing secret** (`whsec_…`).
4. **Settings → Billing → Customer portal**: turn it on (that's where people cancel or change their card).
5. Give the chat server the keys:
   ```bash
   npx wrangler secret put STRIPE_SECRET_KEY
   npx wrangler secret put STRIPE_PRICE_ID
   npx wrangler secret put STRIPE_WEBHOOK_SECRET
   npx wrangler secret put TURBO_PRICE_LABEL   # optional, shown on the button, e.g. £2.99/month
   ```

Use Stripe's **test mode** keys first to try it with a test card (4242 4242 4242 4242).

**Gift Turbo (optional):** add a second price to the same product: a **one-time** price for one month (e.g. £2.99).
Add it as a Runtime Secret named `STRIPE_GIFT_PRICE_ID` (and, optionally, `TURBO_GIFT_PRICE_LABEL`, e.g. £2.99).
A "Gift Turbo" button then appears on the Turbo page: people buy 1, 3 or 12 months and get a gift link to send a
friend. It uses the same webhook (`checkout.session.completed`). Gifted Turbo runs out by itself and doesn't renew.
Site admins can also make free gift links for giveaways in **Settings → Admin → Gift codes** (this works without
Stripe too).

## Bots

Server owners and mods can add up to 5 bots per server in **Server Settings → Bots**. There are two ways to program them:

- **TMC Script**: a small language written right in the app, with an **Insert** palette that writes common pieces for
  you (commands, auto-replies, welcomes, auto roles, word guards, dice, counters…), a **Test** box that shows what the bot
  would do without posting anything, and docs built in. It runs on the chat server inside strict limits (8 actions per
  message, a step limit, at most 60 runs a minute, and bots never set each other off). The language lives in `src/botscript.js`.

  ```
  on command "roll" {
    reply "🎲 {user.name} rolled " + random(1, 6)
  }
  on join {
    send #general "Welcome {user.mention}!"
    give role "Member"
  }
  ```

  Bots can also post **cards** and **buttons** (`reply card "Title" "Text" buttons "Yes", "No"` with `on button "Yes"`),
  send private notes (`tell "…"`), do **reaction roles** (`on reaction "🎮"` for reactions to the bot's messages), and
  run on a **schedule** (`on every day at 9:00`, `on every monday at 18:30`, `on every 2 hours`) in the bot's time zone.
  Commands show up as suggestions when people type `!` in the message box (a `// comment` above `on command` becomes
  its description), and each bot can have its own picture.

- **The Bot API**, for bots in any language: make a token in the bot's Developer section, then call
  `GET /api/bot/me`, `GET/POST /api/bot/messages` and `POST /api/bot/reactions` with `Authorization: Bot <token>`.
  Optionally set an **events URL**: every message and join in the server is POSTed there as JSON, signed with
  `X-TMC-Signature: sha256=<HMAC of the body>` using the bot's signing secret, and the reply can be `{"reply": "…"}`.

## Webhooks (let other apps post)

Server owners and mods can make webhooks in **Server Settings → Webhooks**. Each one is a secret URL that posts into one text channel, so GitHub actions, game servers, scripts and bots can send messages. It takes the same JSON as Discord webhooks (`content`, `username`, and simple `embeds`), so most tools made for Discord work:

```sh
curl -X POST -H "content-type: application/json" -d '{"content": "Build passed ✅"}' "https://your-site/api/webhooks/<id>/<token>"
```

The URL is shown once, when it's made. If it leaks, press **New URL** and the old one stops working. Each webhook can post 30 messages a minute. Add `?wait=true` to get the posted message back as JSON.

## Translating messages and voice-message text (Cloudflare AI)

**Translate** on a message (and **auto-translate** per chat) uses Cloudflare's built-in AI, connected by
the `[ai]` lines in `wrangler.toml`. It's included in the Workers free plan's daily allowance; each person
can translate up to 300 new messages a day, and a message translated once is kept, so asking again is free.
Messages go into your own app language. The same AI also turns voice messages into text (**Show text**,
up to 40 a day each, kept once made). To turn both off, delete the `[ai]` lines and redeploy.
Optional settings: `TRANSLATE_MODEL` (default `@cf/meta/llama-3.1-8b-instruct-fast`) and
`TRANSCRIBE_MODEL` (default `@cf/openai/whisper-large-v3-turbo`).

## Tunes and Spotify (optional)

Tunes (the music player) works with no setup: people add music files from their device (kept on that
device), or paste links to MP3s / radio streams, YouTube videos or Spotify songs (Spotify links play in
Spotify's own player: 30-second previews unless you're signed in to Spotify there).

To let people **connect their Spotify account** (see what's playing, play / pause / skip, search and play
songs; controlling needs Spotify Premium):

1. Go to [developer.spotify.com/dashboard](https://developer.spotify.com/dashboard) → **Create app**.
2. **Redirect URI**: your chat's address with a slash at the end, exactly, e.g. `https://chats.example.com/`.
   Tick **Web API**, then save.
3. Copy the app's **Client ID** (32 letters and numbers; it isn't a secret).
4. Cloudflare dashboard → your Worker → **Settings → Variables and Secrets** → add `SPOTIFY_CLIENT_ID`
   with that value, then deploy.
5. While the Spotify app is in "Development mode", add each person who'll connect under
   **User Management** in the Spotify dashboard (Spotify's rule, up to 25 people), or ask Spotify for an
   extension to open it to everyone.

Signing in to Spotify with Google or Facebook doesn't work inside the Android app (Google blocks sign-in
inside apps): use your Spotify email and password there.

## GIF search (optional)

The GIF tab in the emoji picker uses GIPHY (Google shut down Tenor's API in June 2026). Get a free key:
[developers.giphy.com](https://developers.giphy.com) → **Create an App** → **API** → copy the key. Then add it in
Cloudflare (**tmc-chatz → Settings → Variables and Secrets**, runtime **Secret** named `GIPHY_API_KEY`), or:

```bash
npx wrangler secret put GIPHY_API_KEY
```

A free key allows 100 searches an hour (results are cached for 5 minutes). Without a key the GIF tab is hidden;
pasting GIF links still works.

## Calls: optional relay server (TURN)

Calls connect people directly (WebRTC), so they don't cost anything to host. Some networks (often mobile data or
strict wifi) block direct connections. If someone gets stuck on "connecting…", add a TURN relay. Cloudflare has one
with a free monthly allowance:

1. In the Cloudflare dashboard: **Realtime → TURN Server → Create**. Note the **Turn Token ID** and **API Token**.
2. Add them as secrets:
   ```bash
   npx wrangler secret put TURN_KEY_ID
   npx wrangler secret put TURN_KEY_API_TOKEN
   ```

The app picks them up automatically. Without them, calls use STUN only, which works on most home networks.

## How it's built

```
public/            the frontend: plain HTML/CSS/JS, no build step
  vendor/qrcode.js   QR code generator (MIT, Kazuhiko Arase) for the 2FA setup
src/index.js       the Worker plus one Durable Object, "Hub", which holds everything in SQLite:
                   users, sessions, channels, messages and uploaded pictures, plus all live
                   WebSocket connections
wrangler.toml      Cloudflare config
android/           native Android shell (WebView + self-updater), built by .github/workflows/android.yml
```

Security notes:
- Sessions use an `HttpOnly`, `Secure`, `SameSite=Lax` cookie, and requests from other websites are rejected.
- Logins are rate-limited. 2FA codes can't be reused, and recovery codes are stored hashed.
- Uploaded pictures are checked by their actual bytes (only JPG, PNG, WebP or GIF) and are resized in the browser before upload.
- Messages are rendered as plain text nodes, never as HTML.

### Turbo payments

Turbo is free right now: activating it just flips a flag (`POST /api/turbo`). To charge for it later, put a
payment provider (for example Stripe Checkout) in front of that endpoint, and only set `turbo_since` from the
provider's webhook once a payment succeeds.
