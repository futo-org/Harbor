import { isIdentityKey } from './isIdentityKey';

// The server mirrors the mention rules below in
// `packages/rust/rs-common/src/mentions.rs` (to notify mentioned users). Keep the
// two in sync. Alias mentions are only links for older posts: new ones are
// posted in the curly form and the server never notifies for them.
type SegmentBody =
  | { type: 'text'; value: string }
  | { type: 'link'; value: string; url: string }
  | { type: 'alias'; value: string; alias: string }
  | { type: 'identity'; value: string; identity: string }
  | { type: 'hashtag'; value: string; tag: string };

// `start`/`end` are raw offsets into the source text ([start, end)). Note
// `value` is the *rendered* text, which for curly mentions differs from the
// raw slice — use the offsets, not value lengths, to map back to the source.
export type TextSegment = SegmentBody & { start: number; end: number };

// Common TLDs accepted for bare (scheme-less, non-www) domains. Keeping
// this curated avoids turning things like "node.js" or "e.g." into links.
const TLD =
  '(?:com|org|net|edu|gov|mil|io|dev|app|co|me|gg|xyz|info|biz|tv|news|social|link|so|ai|sh|to|fm|fyi|page|site|blog|uk|us|ca|de|fr|nl|eu|es|it|jp|au|in|br|ru|ch|se|no|pl)';

// A dotted hostname whose final label is a known TLD. It must not be glued to
// a word on either side (`foo_bar.com`, `america.jpeg`), or start right after a
// `.` (`café.co.uk`, and keeps `a.a.a.a…` from backtracking quadratically). An
// `@` after it means it's an email's local part (`john.co@gmail.com`). A label
// is alphanumeric runs joined by hyphens, so it parses only one way: an
// ambiguous form like `[a-z0-9](?:[a-z0-9-]*[a-z0-9])?` makes Hermes (not V8)
// backtrack for seconds over dotted code (`foo.bar.baz`), then throw
// "Maximum regex stack depth reached".
const DOMAIN = `(?<![\\p{L}\\p{N}_.-])(?:[a-z0-9]+(?:-+[a-z0-9]+)*\\.)+${TLD}(?![\\p{L}\\p{N}_@-])`;

// Matches, in order: curly mentions (`@{identity,displayName}` — braces so the
// display name may contain spaces), any other `@…` run (classified as
// identity/alias or rejected in code below; it stops before an `@{`, so a curly
// mention glued to it is still found), hashtags (word chars only, so
// `#foo.bar` matches just `#foo`), http(s) URLs, `www.` domains, and bare
// domains that end in a known TLD (optionally followed by a path/query). The
// `@` alternatives come first so a mention is taken whole instead of the bare
// domain inside it.
const LINK_REGEX = new RegExp(
  [
    '@\\{[^}]+\\}',
    '@(?:[^\\s@]|@[^\\s{])+',
    '#[\\p{L}\\p{N}_]+',
    'https?:\\/\\/[^\\s]+',
    'www\\.(?=[\\p{L}\\p{N}])[^\\s]+',
    `${DOMAIN}(?::\\d+)?(?:[/?#][^\\s]*)?`,
  ].join('|'),
  'giu',
);

// Punctuation that commonly trails a URL in prose but isn't part of it,
// including a possessive `'s` (`google.com's`).
const TRAILING_PUNCT = /(?:['’]s)?[.,!?;:'’")\]}>”]*$/i;

// A char that glues an `@`/`#` to the preceding word — an email's local part
// (`a@b.com`, in any script), `foo#bar`, another `@` — disqualifying it as a
// mention or hashtag. Curly mentions are exempt: only clients write them, so
// one is never prose.
export const TOKEN_PRECEDER = /[\p{L}\p{N}_@]/u;

// A hashtag needs at least one non-digit, so prose like "we're #1" (and HTML
// entities like `&#39;`) stays plain text.
const DIGITS_ONLY = /^[0-9]+$/;

const HAS_SCHEME = /^https?:\/\//i;

/**
 * Splits `text` into plain-text, link, mention, and hashtag segments.
 *
 * A standalone `#` followed by word characters (at least one non-digit) is a
 * hashtag.
 *
 * A standalone `@` (not preceded by a word character, so an email's `@` never
 * starts one) begins a mention:
 * - `@{identity,displayName}` / `@{identity}` — identity mention rendered as
 *   `@displayName`; identity must be 64 hex chars. The default form, and the
 *   only one that may be glued to what precedes it (`hi@{…}`, `@@{…}`).
 * - `@<64-hex>` — identity mention.
 * - anything else containing a dot (`@user@domain.com`, `@domain.com`) — alias
 *   mention, from posts made before aliases were posted in the curly form.
 * - otherwise it's left as plain text.
 *
 * Links are http(s) URLs, `www.` domains, and bare domains with a known TLD.
 * Trailing sentence punctuation is excluded.
 */
export function parseTextLinks(text: string): TextSegment[] {
  const segments: TextSegment[] = [];
  let lastIndex = 0;

  LINK_REGEX.lastIndex = 0;
  for (
    let match = LINK_REGEX.exec(text);
    match !== null;
    match = LINK_REGEX.exec(text)
  ) {
    const start = match.index;
    let raw = match[0];
    const isToken = raw[0] === '@' || raw[0] === '#';
    const isCurlyMention =
      raw[0] === '@' && raw[1] === '{' && raw.endsWith('}');

    // Other mentions and hashtags must be standalone: skip an email's `@`
    // (`a@b.com`, which also keeps its domain part from being linkified — the
    // skip consumes the run) and `foo#bar`.
    if (
      isToken &&
      !isCurlyMention &&
      start > 0 &&
      TOKEN_PRECEDER.test(text[start - 1])
    ) {
      continue;
    }

    // A curly mention ends at its `}`; don't strip that as punctuation.

    if (!isCurlyMention) {
      let trail = raw.match(TRAILING_PUNCT)?.[0] ?? '';
      const rawWithoutTrail = raw.slice(0, raw.length - trail.length);
      // A `)` closing a `(` inside the link (`wiki/Foo_(bar)`) is part of it.
      if (
        trail[0] === ')' &&
        rawWithoutTrail.split('(').length > rawWithoutTrail.split(')').length
      ) {
        trail = trail.slice(1);
      }
      if (trail) raw = raw.slice(0, raw.length - trail.length);
      if (!raw) continue;
    }

    const segment = parseSegment(raw, isCurlyMention);
    if (!segment) continue;

    if (start > lastIndex) {
      segments.push({
        type: 'text',
        value: text.slice(lastIndex, start),
        start: lastIndex,
        end: start,
      });
    }

    segments.push({ ...segment, start, end: start + raw.length });

    // Resume scanning after the match, leaving any trailing punctuation
    // to be picked up as plain text.
    lastIndex = start + raw.length;
    LINK_REGEX.lastIndex = lastIndex;
  }

  if (lastIndex < text.length) {
    segments.push({
      type: 'text',
      value: text.slice(lastIndex),
      start: lastIndex,
      end: text.length,
    });
  }

  return segments;
}

function parseSegment(raw: string, isCurly: boolean): SegmentBody | null {
  if (isCurly) {
    const content = raw.slice(2, -1);
    const separatorIndex = content.indexOf(',');
    const identity = ~separatorIndex
      ? content.slice(0, separatorIndex)
      : content;

    if (!isIdentityKey(identity)) return null;

    // Falls back to the identity when the name is empty: `@{id,}`.
    const name = ~separatorIndex ? content.slice(separatorIndex + 1) : '';
    return { type: 'identity', value: `@${name || identity}`, identity };
  }

  if (raw[0] === '@') {
    const body = raw.slice(1);

    if (isIdentityKey(body))
      return { type: 'identity', value: raw, identity: body };

    if (body.includes('.')) return { type: 'alias', value: raw, alias: body };

    return null;
  }

  if (raw[0] === '#') {
    const tag = raw.slice(1);
    return DIGITS_ONLY.test(tag) ? null : { type: 'hashtag', value: raw, tag };
  }

  return {
    type: 'link',
    value: raw,
    url: HAS_SCHEME.test(raw) ? raw : `https://${raw}`,
  };
}

/**
 * The leading `segments` whose rendered text fits in `limit` characters. Plain
 * text is cut mid-way; a mention, link, or hashtag that doesn't fit is dropped
 * whole along with everything after it, so a curly mention never renders half
 * parsed. Counts rendered `value`s, not raw text — slice segments, not the
 * raw string, when capping post text. With `maxLines`, the text also ends
 * before the line break that would start one line too many. `truncated` says
 * whether anything was cut.
 */
export function truncateSegments(
  segments: TextSegment[],
  limit: number,
  maxLines = Number.POSITIVE_INFINITY,
): { segments: TextSegment[]; truncated: boolean } {
  const kept: TextSegment[] = [];
  let remaining = limit;
  let breaksLeft = maxLines - 1;
  for (const segment of segments) {
    let fits = Math.min(segment.value.length, remaining);
    for (let i = 0; i < fits; i++) {
      if (segment.value[i] !== '\n') continue;
      if (breaksLeft === 0) {
        fits = i;
        break;
      }
      breaksLeft--;
    }
    if (fits === segment.value.length) {
      kept.push(segment);
      remaining -= fits;
      continue;
    }
    if (segment.type === 'text' && fits > 0) {
      kept.push({
        ...segment,
        value: segment.value.slice(0, fits),
        end: segment.start + fits,
      });
    }
    return { segments: kept, truncated: true };
  }
  return { segments: kept, truncated: false };
}

/**
 * `text` as it reads once rendered: curly mentions become `@displayName`,
 * everything else stays as typed. For plain-text surfaces that don't render
 * segments (previews, page titles) — slice this, not the raw text.
 */
export function mentionsToPlainText(text: string): string {
  return parseTextLinks(text)
    .map((s) => s.value)
    .join('');
}
