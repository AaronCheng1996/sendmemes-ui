# sendmemes-ui

Vue 3 + Vite + TypeScript admin console for
[`sendmemes-discord-bot`](https://github.com/AaronCheng1996/sendmemes-discord-bot).
Pulled into the bot repo as a git submodule under `ui/`.

The console talks to the bot's `/v1/admin/*` REST API. Auth is a static
`X-Admin-Key` header: the sign-in page collects it and keeps it only in
`sessionStorage`, so it is dropped when the tab closes. The API base URL is
remembered in `localStorage`.

## Pages

| Route | Page | What it is for |
|---|---|---|
| `/` | Overview | Library totals, the next scheduled posts, recent library changes |
| `/albums`, `/images` | Albums, Images | Browse and edit the library; per-album send mode and message config; send-test; the text read off each picture, searchable and correctable |
| `/schedule` | Schedule | Every delivery rule, grouped by what triggers it, with enable switches and test sends |
| `/schedule/new`, `/schedule/:id` | Rule editor | One rule on its own page: trigger (scheduled, digest, new album, new files), channel, interval with its next runs, weighted or uniform draw with the next draw's odds, folder scope, message style with placeholders |
| `/stats` | Stats | Daily charts of new media, scheduled sends, syncs and failures; folder sizes; top-rated and longest-waiting albums |
| `/activity` | Activity | Sync events: albums and files added, removed, renamed |
| `/logs` | Runs | `task_runs`: every sync, scheduled send, digest, backup and ingest-client run, with its detail |
| `/audit` | Audit log | Who changed what through the admin API, filterable by action and target |
| `/settings` | Settings | Connection, sync interval, the OCR reader's progress with retry and re-read, failure alerts, the ingest key for run reports, message defaults, the session key |

Long-running actions (sync now, schedule now) run as jobs on the bot; the
**Jobs** menu in the header follows them. The header's status dot tracks
`/healthz`.

## Stack

- Vue 3 (`<script setup>`, Composition API), Vue Router 4 (history mode)
- Vite + TypeScript (`vue-tsc` runs as part of the build)
- Plain CSS in one `src/style.css`, built on tokens: type scale (`--fs-*`), a
  4px spacing scale (`--sp-*`), colours, radii and shadows, each redefined
  for the light theme. Components use the tokens, never literal sizes or hex
  values, so they follow the theme.
- No state library and no component library — small composables and shared
  components instead.

## Project layout

```
src/
  App.vue                 # shell: header navigation, jobs menu, theme toggle
  router/index.ts         # routes + sign-in guard
  services/adminApi.ts    # fetch wrapper and every admin endpoint
  types/admin.ts          # API DTO types
  views/                  # one file per page (table above)
  components/             # PageHeader, StateBlock, ColumnChart, SegmentedControl,
                          # ToggleSwitch, ModalDialog, ConfirmDialog, ActionMenu,
                          # Pagination, RelTime, ThumbPreview, MediaStrip, ...
  composables/            # useConnection, useJobs, useAsyncTask, useConfirm,
                          # useToast, useNow, useDebounced, page/preview size
  utils/                  # formatting, relative time, rule helpers, placeholders
  style.css               # tokens and shared styles
```

## Run

```bash
npm install
npm run dev        # http://localhost:5173
```

Sign in with the bot's address (e.g. `http://localhost:8080`) and its
`ADMIN_API_KEY`. The bot allows any origin (`AllowOrigins: "*"`), which is
what lets a console served from another port reach it.

## Build

```bash
npm run build      # type-checks, then writes dist/
npm run preview
```

The bot repo's compose files build this into an nginx image (see
`Dockerfile` and `nginx.conf`).

## Ideas

- Server-side filter and sort for albums and images (the table controls
  refine only the loaded page).
- Bulk tools for images: move between albums, delete several at once.
- A same-origin deployment with an HTTP-only session cookie, so the admin key
  no longer has to live in the browser.
