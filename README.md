# PinChat

Hyper-local, ephemeral, anonymous chat rooms ("Pins") placed on real-world coordinates, plus private and group chats between people who meet there. Everything disappears in 24 hours. See [ARCHITECTURE.md](ARCHITECTURE.md) for the product vision.

One Next.js app serves the web, the **Telegram Mini App**, and later the native app's API. All of them share one **Supabase** database.

## Run it locally

```bash
npm install
npm run dev        # http://localhost:3000
```

With no `.env.local`, PinChat uses an in-memory store. That's fine for trying it out, but data resets when the server restarts. Empty areas get demo pins. If location is denied, the app uses a demo location.

## Connect Supabase

1. Create a project at [supabase.com](https://supabase.com).
2. In **SQL Editor**, run [`supabase/migrations/0001_init.sql`](supabase/migrations/0001_init.sql). It creates the tables, indexes and helper functions, plus a `pg_cron` job that deletes expired rows every 5 minutes. If the `pg_cron` line fails, enable the extension under **Database → Extensions** and run that line again.
3. Copy `.env.example` to `.env.local` and set `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` (from **Project Settings → API**).
4. Restart `npm run dev`. The server log should say `[pinchat] storage: supabase`.

**Security model.** Row-level security is on with no public policies, so browsers can't touch the tables. Only the server, using the service-role key, can read or write, and only after its own checks (session secret, proximity, rate limits, moderation). Keep the service-role key server-side: never put it in a `NEXT_PUBLIC_` variable.

## Google Maps

1. In [Google Cloud Console](https://console.cloud.google.com/), create a project (billing must be enabled) and enable **Maps JavaScript API**.
2. Under **APIs & Services → Credentials**, create an API key. Restrict it to **HTTP referrers** (your domains and `localhost:3000`) and to the Maps JavaScript API. The key is visible in the browser, so the restriction is what protects it.
3. Optional for development, needed for production: in **Map Management**, create a Map ID (JavaScript, Vector).
4. Set `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` (and `NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID`) in `.env.local` and restart `npm run dev`.

Without a key, PinChat falls back to free OpenStreetMap tiles (Leaflet). The map code lives in `components/GoogleMapView.tsx` and `components/MapView.tsx`, and `AppMap.tsx` picks between them.

## Launch as a Telegram Mini App

1. Message [@BotFather](https://t.me/BotFather) and send `/newbot`. Put the token in `TELEGRAM_BOT_TOKEN`.
2. Deploy PinChat to an **HTTPS** URL (Telegram requires HTTPS). For local testing, a tunnel like `cloudflared tunnel --url http://localhost:3000` works.
3. In BotFather, use `/newapp` (or **Bot Settings → Menu Button**) and set the Mini App URL to your deployment.
4. Open the bot in Telegram and tap the menu button.

Inside Telegram, PinChat:

- verifies Telegram's signed `initData` on the server, and stores only a keyed hash of the Telegram user ID, so users stay anonymous to other users and to the database;
- limits each Telegram account to 5 personas per day, so people can't keep making fresh identities to get around blocks;
- gets location from Telegram's LocationManager (Bot API 8.0+) and falls back to the browser's location;
- uses Telegram's back button, theme colors and haptic feedback.

Set `TELEGRAM_REQUIRED=1` to allow sessions only from inside Telegram.

## Features

| Feature | Where |
| --- | --- |
| 24h anonymous persona, client-generated, registered with a secret (only its hash is stored) | `lib/identity.ts`, `lib/server/auth.ts`, `POST /api/session` |
| Live map with 100m / 500m / 2km rings; pins pulse by activity | `components/MapView.tsx` |
| Pins: create at your (coarsened) position, real-time room, must be within 2km to post | `lib/server/service.ts`, `/api/pins`, `/api/channels/[id]/*` |
| **Private chats:** request, then the other person accepts; a pending invitee can't read or post | `startDirect`, `respondToInvite`, `/api/conversations` |
| **Group chats:** create, invite people seen in pins, accept or decline, leave | `createGroup`, `inviteToGroup`, `components/InboxPanel.tsx`, `InvitePicker.tsx` |
| Tap a name or long-press a message → Private chat / Invite to group / Block / Report | `components/ChatRoom.tsx` |
| **Drop identity:** deletes every message and photo you posted, everywhere, and leaves your chats. Pins you created stay until they expire | `deleteIdentity` in `service.ts`, `DELETE /api/session` |
| Photos: EXIF stripped on device, server rejects any with EXIF | `lib/image.ts`, `checkImage()` |
| 500 chars, 5 msgs / 10s (client + server), toxicity filter, 3 reports hide a message | `useRateLimit.ts`, `moderation.ts`, `reportMessage` |
| Hard 24h TTL on sessions, pins, chats, messages | `pg_cron` job and janitor in `service.ts` |

## Architecture notes

- **Storage** goes through the `Repo` interface (`lib/server/repo/`), with a `MemoryRepo` and a `SupabaseRepo`. Business rules live only in `lib/server/service.ts`.
- **Real-time** uses Server-Sent Events from `/api/channels/[id]/stream`. With Supabase configured, each server instance relays events over a Supabase Realtime broadcast channel, so it works across instances. Host on a platform that allows long-lived responses (Fly.io, Railway, Render, a VPS). On short-timeout serverless hosts, streams reconnect every time the function times out.
- **Native app later:** an Expo app can call the same `/api/*` endpoints with the same `x-pc-session` / `x-pc-secret` headers.

## Known limits

- The "here now" presence count only covers people connected to the same server instance.
- Photos are stored inline in the database (each up to about 600 KB). Move them to Supabase Storage before scaling up.
- Stream credentials go in the query string, because EventSource can't send headers. Keep HTTPS on, and keep request logging of query strings off.
- Location is reported by the client, so GPS can be spoofed. Telegram's location is better, but it isn't proof.
- The toxicity filter is heuristic. Swap `moderate()` for a hosted classifier.
- Demo pins and bot chatter: set `PINCHAT_DEMO=0` before launch.
