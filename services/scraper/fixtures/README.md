# Link preview sample

Use [urls-sample.jsonl](./urls-sample.jsonl) to compare preview quality and
performance across scraper versions. The sample contains 330 unique URLs from
public Harbor posts across 155 hostnames, with up to five examples per URL pattern.

Each line is a JSON object with three fields.

- `url` is the original link to send to `/scrape`.
- `metadata` lists the previews stored in posts that shared this URL.
- `baseline` records the HTTP status and preview or error returned by the
  scraper at [60e895389](https://code.futo.org/harbor/harbor/src/commit/60e895389ce829098a3676c063d82cf13ade539c) on 2026-12-23.

The baseline run used four concurrent requests to one scraper container.
Live pages and rate limits change, so review differences before treating them as regressions.
