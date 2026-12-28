# Automatic public game-tag search aggregates

See [A25](USAGE-A25.md) for per-period rankings, missing-data handling and the dashboard contract.

## Scope and privacy
On successfully loading a player profile (`GET /api/player`) the production
server **automatically** increments a private hourly counter for the normalized
public game tag, recording the latest search time. No optional consent control.

The new `analytics_private.search_tag_hourly` table stores only
`hour_bucket`, `player_tag`, `search_count`, `last_searched_at`.
Migration `drizzle/0015_search_tag_country_hourly.sql` adds
`analytics_private.search_tag_country_hourly`, containing only
`hour_bucket`, `player_tag`, ISO-style two-letter `country_code`, and
`search_count`. The host estimates the *visitor connection* country. Netlify
supplies it in the [Functions request context](https://docs.netlify.com/build/functions/api/#geo).
Vercel deployments use the provider's `x-vercel-ip-country` header.
When unavailable/invalid or off-platform, record `ZZ` (unknown). No raw IP,
IP-derived hash, account, device, session, cookie, User-Agent or individual
request row is written by this feature. Country + tag combinations can still
be sensitive for rare searches; don't expose the owner dashboard publicly.
The host's geolocation can reflect a VPN exit location.

The success, tag and country counters increment in **one atomic SQL statement**.
The owner report limits recent per-tag country details to the newest 200 tags.
Ranking and overall country counts cover all eligible tags. Country counts
start at migration/deployment time: legacy searches cannot be geo-backfilled,
so the dashboard shows `이전 기록·미분류` for any remaining historic searches.
The existing analytics opt-out prevents all three writes. Identified crawlers and deployment checks do not populate the tag counters.
**Do not add requester IPs, accounts, sessions, cookies, User-Agent, referrers,
or device identifiers**. The request is consulted for the existing
`brawl_analytics_opt_out` cookie and, on Vercel, the host's country code. Existing production rate
limiting and authentication continue to operate independently: this change
does not promise that the infrastructure never temporarily processes IPs.

Administrators see up to 200 latest searched tags with aggregate search counts
from seven KST calendar days including today and their last searched time,
and country-by-country counts, but not the person who made the searches.
A search does not establish ownership
of the searched game tag. The owner-only endpoint continues to require a
valid session plus the private admin allowlist.

`src/components/SearchTagNotice.tsx` replaces the checkbox with a concise
multilingual notice. The privacy policy describes purpose, fields, retention,
privacy questions, and opt-out/delete requests. Before treating a no-consent
processing model as legally compliant, the operator should check the relevant
personal-information processing basis for the particular service and audience.
Even public game tags may be personal information when relatable to people.

## Retention / legacy
Supabase migration `drizzle/0010_search_tag_hourly.sql` installs an hourly
`pg_cron` job `brawl-search-tag-expire-hourly` running at minute 11. Migration
`0015` updates that *same job* to purge both the base aggregate and country
aggregate older than the 7-day hourly threshold. The owner-facing query never
includes expired buckets. Exact per-search timestamps are not stored; the
newest search timestamp is updated with each aggregate.

The previous `analytics_private.consented_search_details` table is no
longer read or written by the application. Its independent existing 7-day
cron job continues expiring historic opted-in rows; do not migrate its
IP or account fields into the new statistics. Legacy history is never backfilled.
Do not drop account or battle-related schemas as part of this rollout.

## Verification and safety
1. Migrate before merging code. Verify postgres's `anon` and `authenticated`
   roles cannot access the analytics schema/table.
2. Run full GitHub CI lint/unit/Next build/Playwright regression. The unit
   tests assert only a single tag appears in INSERT arguments and no visitor
   identity is persisted.
3. Merge and verify Netlify Production Ready, public status, and an unauthenticated
   `/api/admin/usage` still returning 404. Test authorized results in a
   real signed-in session, never by bypassing auth.
4. No fabricated real visitor entries. Cron is considered operational after
   verifying an actual successful scheduled run, not just job registration.
