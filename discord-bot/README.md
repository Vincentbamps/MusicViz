# MusicViz Discord Bot

Companion Discord bot for [MusicViz](../README.md). One `/setup` command provisions a complete, MusicViz-themed community server: roles, categories, channels, permission overwrites and onboarding posts — matching the extension's dashboard colors and vocabulary.

## What `/setup` builds

**Roles** (created in hierarchy order, colors from the dashboard genre palette):

| Role | Color | Notes |
| --- | --- | --- |
| 👑 MusicViz Team | `#ffce56` | Staff — moderation & management permissions |
| 🛠️ Moderator | `#56a8ff` | Manage messages, kick, timeout |
| 🔇 Muted | `#5a5a5a` | Denied send/speak in all MusicViz channels |
| 🎨 Contributor | `#d877ff` | For code/design/docs contributors |
| 🧪 Beta Tester | `#46c9b5` | Self-assignable |
| 🎧 Now Playing | `#b9f24c` | Self-assignable, hoisted (own sidebar section) |
| 📊 Stats Master | `#6968ff` | Self-assignable |
| 🎵 Track Hunter | `#ff8a5b` | Self-assignable |
| 💿 Playlist Curator | `#ff6b6b` | Self-assignable |

**Channels**:

- **📌 MUSICVIZ HQ** — `welcome`, `announcements`, `releases`, `roadmap`, `faq`, `roles` (read-only, bot-posted)
- **📊 NOW PLAYING** — `now-playing`, `share-your-stats`, `top-tracks`, `playlists`
- **💬 COMMUNITY** — `general`, `off-topic`
- **🆘 SUPPORT** — `help`, `bug-reports` (10s slowmode), `feature-requests` (15s slowmode)
- **🛠️ DEVELOPMENT** — `dev-log`, `github-activity` (read-only)
- **🔊 LISTENING ROOMS** — 🎧 Listening Room, 🌙 Focus Lounge, 😴 AFK Island (set as server AFK channel, 5 min)

Onboarding posts (welcome card + download buttons, install guide, FAQ, role menu, channel intros) are posted once — re-running `/setup` never spams duplicates.

## Commands

| Command | Who | What |
| --- | --- | --- |
| `/setup` | Manage Server | Provision everything above (idempotent — fills gaps only) |
| `/setup dry_run: true` | Manage Server | Preview the plan without changing anything |
| `/setup reset: true` | Manage Server | Delete the MusicViz blueprint items and rebuild (confirmation button) |
| `/nowplaying` | everyone | Share the current track — styled card in `#now-playing`, genre picks the dashboard color |
| `/stats` | everyone | Explains every KPI card on the MusicViz dashboard + how to export/share |
| `/download` | everyone | Extension install steps + release link |
| `/privacy` | everyone | The permission table from the README |
| `/changelog` | everyone | Recent release highlights |
| `/links` | everyone | Repo, releases, issues, docs |
| `/roles` | everyone | (Re)post the self-service role menu |
| `/help` | everyone | Command overview + server map |
| `/ping` | everyone | Health check |

The role menu buttons toggle the five self-assignable roles. Because MusicViz analytics never leave the browser, there is no account linking — the bot themes the community around the extension instead of reading your data.

## Setup

```bash
cd discord-bot
npm install
cp .env.example .env   # fill in DISCORD_TOKEN and CLIENT_ID
npm run deploy         # register slash commands (set GUILD_ID for instant availability)
npm start
```

1. Create an application at the [Discord Developer Portal](https://discord.com/developers/applications) → **Bot** → copy the token into `.env`.
2. Copy the **Application ID** from *General Information* into `CLIENT_ID`.
3. Invite the bot using the URL printed at startup (also `npm run check`), which requests exactly the permissions below.
4. Run `/setup` in your server.

Required bot permissions: View Channels, Send Messages (+ in threads), Embed Links, Attach Files, Add Reactions, Read Message History, Use External Emojis, Manage Messages, Manage Channels, Manage Roles, Moderate Members, Connect, Speak. No privileged gateway intents are needed.

## Customising

Everything the bot creates is defined in two files:

- `src/blueprint.js` — roles and channels (order = role hierarchy)
- `src/theme.js` — brand links, version and the dashboard color palette

After editing, run `npm run deploy` if you changed commands. `/setup` re-runs are safe: existing items are reused, only missing ones are created.

## Branding

`assets/icon.png` (1024×1024 avatar) and `assets/banner.png` (1500×600, 5:2) continue the extension icon's design language: dark navy background with lime-green `#b9f24c` equalizer bars and genre-palette accents. Apply them to the bot in one command:

```bash
npm run set-assets          # sets avatar + banner via the API
```

(Or upload manually: Developer Portal → your app → App Icon, and the banner on the bot's profile.)

## GitHub activity channel

To mirror commits, issues and releases into `#github-activity`:

1. In Discord: **#github-activity** → Edit Channel → Integrations → **Webhooks** → New Webhook → copy the URL.
2. On GitHub: repo → **Settings → Webhooks → Add webhook** → paste the URL **and append `/github` to it** (`https://discord.com/api/webhooks/ID/TOKEN/github`) — without that suffix Discord rejects GitHub payloads with `50006 Cannot send an empty message`. Set *Content type* to **`application/json`**, and select the **Pushes / Issues / Release** events.
3. The initial **ping** delivery may still show red with `400 Cannot send an empty message` (code 50006) — that is expected: Discord does not render GitHub's ping event. Real events (pushes, issues, releases) do render.

## Storage

- `data/state.json` (gitignored) remembers created role/channel ids per guild, so the role buttons survive restarts and renames.
- `reset: true` only ever deletes items matching the blueprint — everything else in your server is untouched.
