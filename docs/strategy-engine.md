# Lumora content strategy and trend engines

Lumora plans content like a social media strategist before the design engine makes it.

```
brand profile + goal + region + history
        │
        ├─ Goal playbook             lib/strategy/playbooks.ts
        ├─ Pattern shortlist         lib/strategy/patterns.ts (35 patterns) + select.ts  (deterministic)
        ├─ Seasonal moments          lib/trends/calendar.ts                              (deterministic)
        ├─ Verified live trends      lib/trends/sources/* → Supabase `trends`             (free, cached)
        ▼
   One Gemini call → candidate ideas → rank (lib/strategy/rank.ts) → top 5 with variety
        ▼
   Selected idea + strategy → creative director (lib/strategy/brief.ts) → design engine
```

## Goal playbooks

Each goal (sales, reach, engagement, trust) defines:

- the objective and the Instagram signals it optimises for;
- strategies, story structures and hook styles;
- caption-only next steps (designs never carry CTAs);
- preferred formats with the reason for each;
- what to avoid.

## Content patterns

There are 35 original patterns across ten categories: educational, storytelling, promotion, comparison, curiosity, problem-solution, social proof, behind the scenes, engagement and seasonal. Each pattern defines:

- suitable goals, industries and formats;
- hook structures, story instructions and CTA guidance;
- visual direction and suitable compositions.

Patterns marked `needsProof` are only used when the brand facts contain real proof. To add a pattern, append it to `PATTERNS`.

Patterns are scored without AI (goal, industry, format, proof, timeliness, recent use). Only a shortlist of 12 goes to Gemini.

## Ideas

Each idea has a title, hook, angle, objective, format, visual direction, caption CTA, why it is relevant now, its pattern and, optionally, the trend it is built on. The model returns 8 candidates with an honest relevance rating. Each candidate is then scored:

| Signal | Weight | How |
|---|---|---|
| Brand relevance | 35% | Model rating 1–5 |
| Goal alignment | 30% | Pattern goal fit and the playbook's format preference |
| Timeliness | 15% | Days until the seasonal moment vs its lead time, or the age of the live item |
| Originality | 20% | Token similarity against past ideas (`brands.idea_history`) and generated topics |

`pickRanked` keeps the best 5. It drops near-duplicates, allows at most two ideas per category and includes at least one reel, one carousel and one single post.

## Trend Intelligence Engine

The engine keeps three kinds of items, labelled separately in the UI:

- **Seasonal:** a curated calendar of about 40 festivals, holidays, shopping days, awareness days and seasons, filtered by region. Moon-dependent dates are flagged as approximate. Extend the per-year tables each year.
- **Live:** Google Trends "trending now" RSS per region (free, no key).
- **News:** Google News search RSS for the brand's industry, plus optional custom feeds in `TREND_RSS_FEEDS`.

Content patterns are shown as curated formats, never as trends.

Sources implement `TrendSource` (`lib/trends/sources/types.ts`) and are registered in `lib/trends/ingest.ts`. Ingestion is throttled per source and scope (`trend_ingestions`) and failures are recorded, never thrown. `GET /api/cron/trends` (Bearer `CRON_SECRET`) refreshes the shared sources on a schedule; brand-specific news refreshes lazily.

**Personalisation** (`lib/trends/personalize.ts`):

1. Stored trends are pre-scored by business-category match, region and timing.
2. A shortlist goes to one fast Gemini call, which turns only the genuinely relevant items into brand ideas. It skips sports, celebrities, politics and tragedies.
3. The results are cached on `brands.trend_picks` for 24 hours (`TREND_PICKS_TTL_MS`).

**Honesty:**

- Only a trend's title, date and source are known.
- The creative director may name a trend but not claim what it says.
- The proofreader checks copy against the trend's verified facts as well as the brand facts.
- No trend statistics, offers, testimonials or achievements are invented.

## API

- `POST /api/ideas` `{ patternId?, eventId? }`: refresh ideas, optionally focused on one pattern or seasonal event.
- `GET /api/trends`: personalised picks, upcoming moments and best-fit patterns.
- `POST /api/trends` `{ region?, refresh? }`: change the region or force a refresh.
- `POST /api/generate` `{ ideaId }`: accepts ideas from the idea list or from trend picks.
