// Fills a gap in one X search after an outage, from the given time to now, and
// prints the complaints that qualify as one digest. --send-to <chat id> sends it to
// that Telegram chat instead; it never goes to the alert group unless named.
// The tweets are saved already classified, so the running bot never alerts them.
// Full-archive search costs X credits per tweet read: check the count first with
// --count, which reads none.
// Usage: node scripts/backfill.js billcom 2026-10-21T16:00:00Z [--count | --send-to <chat id>]
import { searchArchive, BUCKETS } from '../src/services/twitter.js';
import { classifyTweet } from '../src/services/openai.js';
import { sendDigest, printDigest } from '../src/services/telegram.js';
import { meetsMinSeverity, meetsMinFit } from '../src/jobs/poll.js';
import { initDatabase, closeDatabase } from '../src/db/database.js';
import { hasSeenTweet, saveClassifiedTweet } from '../src/db/queries.js';
import COMPETITORS from '../src/competitors.js';
import config from '../src/config.js';

const MAX_TWEETS = 1000;
const [bucket, startTime, flag, sendTo] = process.argv.slice(2);
if (!BUCKETS[bucket]) throw new Error(`Unknown competitor "${bucket}". Use one of: ${Object.keys(BUCKETS).join(', ')}`);
if (!startTime || Number.isNaN(Date.parse(startTime))) throw new Error('Pass a start time, e.g. 2026-10-21T16:00:00Z');

if (flag === '--count') {
  let total = 0;
  let nextToken;
  do {
    const params = new URLSearchParams({ query: BUCKETS[bucket], start_time: startTime, granularity: 'day' });
    if (nextToken) params.set('next_token', nextToken);
    const res = await fetch(`https://api.x.com/2/tweets/counts/all?${params}`, {
      headers: { Authorization: `Bearer ${config.twitter.bearerToken}` },
    });
    const body = await res.json();
    if (!res.ok) throw new Error(`X counts failed: ${body.detail || res.status}`);
    total += body.meta.total_tweet_count;
    nextToken = body.meta.next_token;
  } while (nextToken);
  console.log(`${bucket}: ${total} tweets since ${startTime}`);
  process.exit(0);
}

initDatabase();
const tweets = (await searchArchive(BUCKETS[bucket], bucket, startTime, MAX_TWEETS)).filter((t) => !hasSeenTweet(t.id));
console.log(`${tweets.length} unseen tweets to classify`);

const qualified = [];
let failed = 0;
for (const tweet of tweets) {
  try {
    const c = await classifyTweet(tweet);
    const qualifies = c.isComplaint && meetsMinSeverity(c.severity) && meetsMinFit(tweet, c.fit);
    // Others are saved as classified, the state the live poll leaves non-alerts in
    saveClassifiedTweet(tweet, c, qualifies ? 'backfilled' : 'classified');
    if (qualifies) qualified.push({ ...tweet, ...c });
  } catch (err) {
    // Left unsaved: saving it as new would make the live poll alert it on its own
    failed++;
    console.error(`Could not classify ${tweet.id}: ${err.message}`);
  }
}

const day = (iso) => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
if (qualified.length > 0) {
  const fitRank = { high: 0, medium: 1, low: 2 };
  qualified.sort((a, b) => fitRank[a.fit] - fitRank[b.fit]);
  const deliver = flag === '--send-to' ? (heading, items) => sendDigest(heading, items, sendTo) : printDigest;
  await deliver(
    `📋 Missed ${COMPETITORS[bucket].name} complaints · ${day(startTime)} to ${day(new Date())} · ${qualified.length}`,
    qualified.map((t) => ({
      tag: `${day(t.createdAt)} · ${(t.severity || '').toUpperCase()}`,
      fit: t.fit,
      title: t.text,
      lead: `@${t.authorUsername}${t.fitReason ? ` · ${t.fitReason}` : ''}`,
      url: `https://twitter.com/${t.authorUsername}/status/${t.id}`,
    }))
  );
}
console.log(`${qualified.length} qualified; ${failed} failed to classify`);
closeDatabase();
process.exit(0);
