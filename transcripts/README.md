# Unified transcript search

Published UI: `https://diegozc.com/transcripts/`. The legacy
`/youtube-transcripts/` UI redirects here; its API, patches and stats are kept.
No dependency on the Mac or its mounted drives after publication.

## Collections and boundaries

Jonathan Blow uses the normal channel selector. Old creator bookmarks redirect
to the same filter. Game passages open the shared Audiobooks reader with a
chapter and playback time, or a quote anchor for the text appendix. Interviews
and talks stay on the originating service. A source link without captions can
be found by title only. The optional offline copy contains no media.

The Jonathan Blow release appends the approved collection to the pinned base
snapshot. Preserve this collection when refreshing the base. Use the local
Jonathan-Blow/continuation merge and validation scripts before switching
current.sqlite3. Publish matching interview metadata and offline packs together.

`build_snapshot.py` opens the canonical YouTube database and the mrgirl,
Yarvin/Moldbug and Barry Harris databases **read-only**, in source transactions.
It copies complete preferred, nonempty transcripts from the individual
archives, and all nonempty YouTube transcripts. The manifest records omitted
catalogued entries rather than claiming missing/restricted work is complete.
Namespaced keys intentionally retain cross-collection overlaps.

Only text, source-page URLs, channel/title/provenance and timestamp anchors are
exported. No audio, worker metadata, local-source paths, credentials, cookies,
signed media URLs, or private archive notes are copied. Production SQLite lives
outside `public_html` at `domains/diegozc.com/transcript-data/current.sqlite3`.
The PHP connection is read-only. Existing archive DBs are never modified.

All segment anchors are retained (including fractional seconds); compressed
per-recording anchor arrays use Unicode character offsets, not byte offsets.
External-content FTS avoids storing a second full copy of the transcript text.
Scope filtering uses a compact covering metadata index before fetching large
transcript rows. Keep the documented unary `+f.rowid` in the search query: a
plain rowid `IN` can make SQLite rerun FTS for every selected recording.

The November 5 publication contains 25,030 nonempty transcripts: 23,464 YouTube,
920 mrgirl, 359 Yarvin and 287 Barry Harris, across 1,039 YouTube channels plus
three creator channels. Six empty completed mrgirl transcripts and eight empty
Barry Harris transcripts are not searchable; other untranscribed catalogued
entries remain accounted for in the manifest. All 1,042 channels share one picker;
the backend corpus field only records provenance and supports old API links.
This is a publication snapshot,
not a claim that the download/transcription queues are finished.

## Refresh / publish

Run the builder under the shared `heavy-run`, with collision key equal to the
external archive's `publication` directory. Use a new output filename; existing
snapshots are never overwritten. The real `mybook 2tb` mount is required. A
successful build checks SQLite and FTS integrity and writes a SHA-256 manifest.

Upload the new artifact into the existing private `transcript-data` directory,
verify SHA-256 and SQLite integrity on the host, then atomically repoint
`current.sqlite3`. Keep the previous version for rollback. Never upload any of
the original corpus databases or replace the old YouTube production database.
Build `interviews.json` with `build_interviews.py` under `heavy-run`, using the
disjoint `publication/interview-groups` collision key, the verified snapshot,
and external `--audit` and `--offline-out` paths. The group file is bound to the snapshot's
build timestamp and record count; a stale file is ignored rather than applied
to newer records. Deploy the new group file with each new snapshot.

Deploy only this route and the legacy UI redirect from an isolated worktree;
leave unrelated website changes alone. No new recurring automation is added.
`finalize_search_index.py` records the one-time addition of the filter index
to the initial verified snapshot; future builds include that index directly.
Maintenance scripts, Markdown and database/archive file extensions are denied
by the route's `.htaccess`, in addition to keeping the data outside webroot.

For local preview set `TRANSCRIPTS_DB` to the publication snapshot and run PHP
bound to localhost. All browser assets and requests are same-origin, so the
normal authenticated DevHub preview proxy can serve the page without API URL
rewriting. This task uses a disposable development preview and verifies the
actual public HTTPS route; it does not register or change a DevHub service.

## Search

- A literal phrase searches the transcript, case-insensitively.
- Join alternatives with `OR` or `|`; double quotes around phrases are optional.
- The title box is a separate substring filter (accent-insensitive).
- The single channel/category picker restricts scope. mrgirl, Curtis Yarvin /
  Moldbug and Barry Harris are normal channels alongside Steve Mould and others,
  independent of which platform hosts the source recording.
- Timestamp links use each source platform's supported URL convention. A
  source without a known timestamp convention is labelled for manual seeking.
- Query URLs preserve title and channel/category filters. Old creator-collection
  bookmarks and browser history migrate to the equivalent channel filter.
- Search history stays in the browser, not on the server.
- Results are bounded (up to 200); the UI indicates when to narrow a search.
- Word timestamps and automatic speaker identity labels are not part of this
  public snapshot. Recognition errors and inaccessible source links may remain.

## One result card per interview

The November 6 grouping pass groups 181 redundant entries into 169 multi-source
groups: 25,030 source transcripts remain intact, presented as 24,849 recording
groups. New Founding #71 (YouTube `nMu3gu8NXX8` and its Podbean episode) is one
group with both source links. This does not delete or deduplicate archive audio.

Same canonical source URLs are grouped. Other candidates require substantial
whole-transcript overlap in both directions plus compatible title metadata;
titles alone, short-clip containment, mismatched dates/episode numbers and
ambiguous titles do not establish identity. Identical captions can themselves
be bad source data: the audit retains these conflicts for review instead of
hiding a possibly different episode. Unknown duplicates can still remain.

Title searches return one row per group. Text results share one card and merge
matching passages across editions, while retaining distinct occurrences and
unique alternate-edition matches. Each hit keeps its own source timestamps;
YouTube is preferred only when that edition actually matched the query and
scope. The API retains per-edition `matched_sources` and `source_versions`.
The card's expandable Sources control exposes alternate original pages.
Grouping precedes result limits. Browser history is preserved, but cached
pre-grouping payloads are refetched so old duplicate cards cannot reappear.

## Mobile behavior

Channel selection closes after a choice. There is a persistent, large Done
button, an open/close toggle, outside-pointer dismissal, focus-away dismissal
and Escape. Option selection uses `click`, not `pointerdown`, so scrolling the
list does not select a channel accidentally. History uses a bounded mobile
panel with a sticky Done header. Search blurs inputs; mobile also has an
explicit “Done editing · hide keyboard” control. Inputs are at least 16px.

## Tests

`python3 -B -m unittest -v test_search.py test_interviews.py` uses disposable
fixtures and PHP. It checks scope, title search, OR, Unicode timestamp mapping,
apostrophes, limits, literal/injection handling, duplicate editions, distinct
episodes, alternate passages and source-native timestamps. `node test_ui.cjs`
checks history migration, cache invalidation and card grouping without touching
browser storage. `preview_fixture.py` is a
temporary fixture-only local server; do not confuse its four records with live
coverage. Stop it after browser QA. Recheck the deployed API, all collections,
timestamp links, search and mobile dismissal after every publication.
`verify_publication.py` checks all four backend sources against the exact snapshot,
including source timestamp anchors, title/OR filters, bounded query latency,
unified channel entries and the New Founding grouping with native timestamps.
Publication receipts are retained in the external archive's `publication/`
directory and the host's private `transcript-data/` directory.

## Offline text releases

The opt-in covers complete transcript text, source links, timestamp offsets,
the channel and title catalog, and a word-to-document index. No recordings,
account information, server databases or ingestion data. The owner confirmed
public sharing of all 25,030 full transcripts in this snapshot. Verify the
same scope for additions. Regular visitors do not fetch any text pack.

For **every** new or corrected search snapshot, prepare its matching offline
catalog in the same release. Give the grouping CLI `--offline-out NEW_PACK`
or, for a snapshot with its matching interviews.json already built, use
`python3 -B build_offline.py SNAPSHOT NEW_PACK`. Use the same supervisor and
external output rules as the snapshot builder. Validate with
`python3 -B test_offline.py SNAPSHOT NEW_PACK` and, under heavy-run with
Playwright, `node test_offline.cjs NEW_PACK full`. Run `python3 -B test_offline.py`
without arguments for isolated Firefox and Chromium update tests.

Upload only the digest-named .bin files to `transcripts/offline-text/`
using rsync --ignore-existing. Verify each SHA-256 against the filename
before updating `transcripts/offline-catalog.json` from NEW_PACK/manifest.json
in the same scoped website commit as interviews.json. Do not upload the
build directory, overwrite existing parts, or delete older hashes needed
for interrupted downloads or rollback. Verify the deployed snapshot, then
run `node test_offline.cjs live` in a supervised disposable profile.

After opt-in the app stores only compressed data and its own shell. It
compares the catalog on open, reconnect and return to the tab, with backoff
on failed transfers. Only missing parts are fetched. The active manifest
changes after verification, then old parts are pruned. Pausing retains the
copy and disables automatic updates; removal is scoped to these caches.
Offline search uses the existing filters and phrase/OR controls with literal
verification, not server FTS ranking. Video playback still needs a connection.
