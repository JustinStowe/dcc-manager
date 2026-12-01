# Map & Minimap with GM co-pilot (028)

This adapts the supplied mockup's interactions to the existing campaign HUD,
character sheets, dialogs and Light/Dark modes. It extends the radar tables;
there is no second game model, fake role switch, CDN styling or demo AI in the app.

## Install

1. Apply any missing migrations in order: **026**, **027**, then
   `supabase/migrations/202611290028_dual_scale_maps.sql`. Never rerun applied
   migrations. Restart the app after updating its code. Manual tools need no AI key.
2. For co-pilot generation, add `GROQ_API_KEY` in your Supabase project's Edge
   Function secrets. Optionally add `GROQ_FLOOR_MODEL` (otherwise `GROQ_MODEL`,
   then `openai/gpt-oss-20b`). These are separate from Next's `.env.local`.
   Never create a `NEXT_PUBLIC_` Groq secret. Existing Race/Class AI keeps using
   the Next server's configuration.
3. Deploy from the project root, retaining the shared TypeScript files:

   ```powershell
   supabase functions deploy ai-map-copilot --project-ref YOUR_PROJECT_REF
   ```

   The committed function configuration delegates JWT verification to
   `auth.getUser(token)` in the handler, then checks the campaign's actual GM.
   All database calls retain that user's session and row permissions; no service
   key is used. Invalid JWTs and players are rejected before any AI request.
   `deno.json` pins the function's dependencies. The optional Edge secret
   `MAP_COPILOT_ALLOWED_ORIGINS` accepts comma-separated app origins, including
   the local origin if needed. See Supabase's official
   [deployment](https://supabase.com/docs/guides/functions/deploy),
   [secrets](https://supabase.com/docs/guides/functions/secrets) and
   [JWT verification](https://supabase.com/docs/guides/functions/auth) guides.

No hosted migration, Edge deployment, secret update or live Groq request was
performed during implementation. Supabase CLI/Deno runtime deployment and real
multi-account Realtime acceptance remain checks for the configured environment.

## Use at the table

- Open **Map** in the HUD, click the live minimap, or press **M**. The shortcut
  ignores text entry, modifiers and other dialogs. The sheet remains the workspace.
- New sectors default to **16×16**, with configurable width/height **8–32**.
  Each tile is **330 feet**; a 16-tile side is one mile. Expansion preserves
  cells; shrinking is disabled. Existing 8×8/12×12 maps retain their dimensions.
- The minimap is a centered **9×9** crop with radius **4 tiles = ¼ mile**,
  compass directions, nearby-pin toggle and colored party/entity pips. It can
  collapse to a HUD pill and starts collapsed on phones. The full map marks its
  window with a dashed frame. Near sector edges, out-of-bounds crop spaces stay
  blank; the party remains at the center.
- GM: create the floor, choose **Move party** or use the 330-foot step buttons.
  Movement reveals a square radius, initially **2 tiles**, configurable **0–4**.
  **Fog** toggles a tile. **Terrain** sets type and public notes; only Safe Room
  and Stairwell references may be explicitly published through fog.
- **Entity** places crawlers, NPCs or mobs. **Entities & stealth** opens an
  existing entity for movement, notes or hiding. Notes become public when an
  entity becomes visible. Hidden entities are dimmed for the GM and withheld
  from players. Unhidden entities also require an explored tile; mobs additionally
  require the party's 9×9 window, including on the full map.
- Everyone can drop a categorized pin on explored terrain. The server records
  author and timestamp. Anyone can clear/reopen a pin; only its author or the GM
  can edit/delete it. **Undo GM map edit** restores up to 20 recent world edits
  without reverting pins. Notes do not award resources, access or game benefits.
  Undoing an expansion is blocked while pins would fall outside the restored map.

## Co-pilot workflow and limits

Create a map first. Open **GM AI Map Co-Pilot**, optionally select a target tile,
choose a mode and provide brief guidance. Only the authoritative local 9×9 sector
is supplied; client map snapshots and role flags are rejected.

**Generate unexplored sector** stages at most 16 tiles and four entities.
**Natural-language map command** stages requested movement/entity changes.
**Describe selected place** stages copy without changing terrain. All three
require **Approve & Publish** or **Discard**. Tiles, entity positions and party
destinations have dashed GM-only previews. A changed map invalidates approval;
discard stale drafts and generate from the current map. Pending drafts are
limited to ten per floor. Generated terrain starts hidden; explicit landmark
publication can expose just that reference. New tiles respect explored terrain
unless the GM explicitly checks permission for that draft. Pins are never writable
by the co-pilot, including approval and Undo.

Exact commands such as `Move party 660ft east and reveal fog` and
`Spawn 2 hidden mobs north of the party` are parsed on the Edge server without
calling Groq or consuming its allowance. Choose Natural-language mode. Other
requests use one strict-schema call, at most 1,600 output tokens, no automatic
retry and a 25-second timeout. Compact context/schema/guidance must fit the
conservative 6,000-token reservation. Overlarge requests ask for shorter input.
The shared 027 ledger provides 24-hour cache, one fresh floor request/minute,
20/day, coordinated crawler-AI cooldowns and the shared 160,000-token day envelope.
Failures count toward reservations; 429 cooldowns persist and preserve prompts.
Other apps using the Groq organization remain outside this ledger, so available
provider quota is never guaranteed. See the earlier radar guide for budgeting.

## Preservation and privacy

028 preserves old map size/version, coordinates and revealed state. Existing
Party markers supply the authoritative party position and remain room annotations.
Existing NPC/Mob markers move to live entities with their notes and visibility;
original marker rows are archived privately, including longer original names.
New entity names are capped at 60 characters. Safe Room/Stairwell terrain is
recognized without publishing it through fog. No discoveries are invented.
Explicit future terrain replacement replaces that tile's legacy annotation;
Undo can restore it. Existing crawler/advancement/selection/reward/chat rows and
versions remain unchanged.

Terrain stays normalized in `dcc_radar_cells` so players cannot fetch a whole
hidden floor JSON document. Snapshots and direct SELECT policies both filter fog,
hidden entities, distant mobs and staging. Safe metadata/entities/pins are added
to the existing publication when available. `useFloorMap` reuses CampaignLive's
private payload-free invalidation, plus focus/online recovery and visible-page
15-second polling. Invalidation removes entities moving out of visibility, which
a filtered row-update subscription alone would miss. Optimistic writes roll back
on rejection; older reads and responses from another floor cannot replace saves.

## GM/player acceptance

1. In separate GM and player sessions, open Map on the same floor. Create a
   sector. Move east once: both maps should show the party one tile east and
   reveal the configured area. Minimize/reopen; refresh and reconnect both.
2. Prepare a hidden mob and hidden terrain. Neither its name nor notes should
   reach player reads. Unhide the mob on explored terrain, then move the party
   beyond four tiles: it must disappear even from the player's full map.
3. Publish a Safe Room reference through fog; verify surrounding terrain stays
   unknown and the crawler receives no actual saferoom access or benefits.
4. As player, add a pin. Verify immediate GM visibility, canonical author/time,
   shared clearing, owner/GM editing/deletion, and denial of another player's edits.
   Move the party, edit a pin, then Undo: the pin edit must survive.
5. Stage an AI sector. Confirm no live/player changes before approval, dashed
   GM preview, approval/discard behavior and stale approval rejection. Try an
   explored target without permission, then with explicit permission. Pins must
   survive every operation. Description-only approval must not alter terrain.
6. Run an exact movement command; no Groq call should appear. Make one small
   configured generation request. Verify missing-key/429 feedback preserves the
   prompt and manual tools. Use synthetic tests rather than exhausting live quota.
7. Check both themes, phone layout, keyboard navigation/M, pending-save dismissal
   guards, existing saved maps and existing character/reward/chat workflows.

Local verification: `npm run check` includes app tests, lint, Next/TypeScript,
portable Edge TypeScript and production build. The database regression run has
26 suites, including `dual_map_permissions.sql`, `shared_map_pins.sql` and
`map_copilot_staging.sql`. A disposable 027 upgrade clone uses
`dual_map_upgrade_before.sql`, migration 028, then `dual_map_upgrade_after.sql`.
Fixtures must only run in isolated test databases. Browser checks use real app
components/hooks with synthetic storage/provider responses, not hosted auth or
Realtime. Detailed final counts are recorded in PROJECT_PLAN.md.
