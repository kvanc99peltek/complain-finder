import { TwitterApi } from 'twitter-api-v2';
import config from '../config.js';
import logger from '../utils/logger.js';
import { getLastSinceId, addMetric, getMonthTotal } from '../db/queries.js';
import COMPETITORS from '../competitors.js';

const client = new TwitterApi(config.twitter.bearerToken).readOnly.v2;

const excludeOurs = config.excludeAuthors.map((handle) => ` -from:${handle}`).join('');
const BUCKETS = Object.fromEntries(
  Object.entries(COMPETITORS)
    .filter(([bucket]) => !config.searchBuckets.length || config.searchBuckets.includes(bucket))
    .map(([bucket, c]) => [bucket, `${c.search} -is:retweet lang:en${excludeOurs}`])
);

// Expanded links from the profile's website field and bio
function profileLinks(author) {
  const urls = [...(author.entities?.url?.urls || []), ...(author.entities?.description?.urls || [])];
  return urls.map((u) => u.expanded_url || u.url).filter(Boolean);
}

function normalizeTweet(tweet, includes, bucket) {
  const author = includes?.users?.find((u) => u.id === tweet.author_id) || {};
  return {
    id: tweet.id,
    authorId: tweet.author_id,
    authorUsername: author.username || 'unknown',
    authorName: author.name || 'Unknown',
    authorDescription: author.description || '',
    authorLinks: profileLinks(author),
    followersCount: author.public_metrics?.followers_count || 0,
    text: tweet.text,
    createdAt: tweet.created_at,
    conversationId: tweet.conversation_id || tweet.id,
    searchBucket: bucket,
  };
}

const MAX_PAGES = 5;
// X refuses max_results below 10
const MIN_PAGE = 10;

// Tweets the monthly budget still allows
export function tweetsLeftThisMonth() {
  const allowed = Math.floor(config.xMonthlyBudgetUsd / config.xCostPerTweetUsd);
  return Math.max(0, allowed - getMonthTotal('tweets_read'));
}

// Recent search rejects a since_id older than 7 days, which is what a long outage
// leaves behind. Such a search starts over from now; scripts/backfill.js fills the gap.
const RECENT_SEARCH_DAYS = 7;
const X_EPOCH_MS = 1288834974657;
const tweetTime = (id) => Number(BigInt(id) >> 22n) + X_EPOCH_MS;

function usableSinceId(sinceId, bucket) {
  if (!sinceId) return undefined;
  const ageMs = Date.now() - tweetTime(sinceId);
  // An hour of margin so a poll never sends one that expires in flight
  if (ageMs < RECENT_SEARCH_DAYS * 24 * 3600 * 1000 - 3600 * 1000) return sinceId;
  logger.warn({ bucket, since: new Date(tweetTime(sinceId)).toISOString() }, 'Last seen tweet is too old for recent search; starting from now');
  return undefined;
}

const TWEET_PARAMS = {
  'tweet.fields': 'author_id,created_at,text,conversation_id',
  'user.fields': 'username,name,description,public_metrics,url,entities',
  expansions: 'author_id',
};

export async function searchQuery(query, bucket, lastSeenId, cap = 100 * MAX_PAGES) {
  const sinceId = usableSinceId(lastSeenId, bucket);
  const params = { max_results: Math.min(100, cap), ...TWEET_PARAMS };
  if (sinceId) params.since_id = sinceId;

  const result = await client.search(query, params);

  // Busy searches pile up past 100 during the overnight pause, so page through
  // them. Without a since_id (first run) one page is enough of the backlog.
  if (sinceId) {
    for (let page = 1; page < MAX_PAGES && !result.done; page++) {
      const left = cap - result.tweets.length;
      if (left < MIN_PAGE) break;
      await result.fetchNext(Math.min(100, left));
    }
  }
  addMetric('tweets_read', result.tweets.length);
  if (sinceId && !result.done) {
    logger.warn({ bucket }, 'More new tweets than one poll fetches; older ones were not fetched');
  }

  return result.tweets.map((tweet) => normalizeTweet(tweet, result.includes, bucket));
}

// Full-archive search for backfills, from startTime to now, newest first
export async function searchArchive(query, bucket, startTime, maxTweets) {
  const result = await client.searchAll(query, { max_results: 100, start_time: startTime, ...TWEET_PARAMS });
  while (!result.done && result.tweets.length < maxTweets) {
    await result.fetchNext();
  }
  addMetric('tweets_read', result.tweets.length);
  if (!result.done) {
    logger.warn({ bucket, maxTweets }, 'Archive search hit the cap; older tweets were not fetched');
  }
  return result.tweets.slice(0, maxTweets).map((tweet) => normalizeTweet(tweet, result.includes, bucket));
}

export async function searchByBucket() {
  const allTweets = [];
  const seenIds = new Set();

  for (const [bucket, query] of Object.entries(BUCKETS)) {
    const left = tweetsLeftThisMonth();
    if (left < MIN_PAGE) {
      logger.warn({ budgetUsd: config.xMonthlyBudgetUsd }, 'Monthly X budget used up; searches resume next month');
      break;
    }
    try {
      const tweets = await searchQuery(query, bucket, getLastSinceId(bucket), Math.min(left, 100 * MAX_PAGES));

      for (const tweet of tweets) {
        if (seenIds.has(tweet.id)) continue;
        seenIds.add(tweet.id);
        allTweets.push(tweet);
      }

      logger.info({ bucket, count: tweets.length }, 'Search completed');
    } catch (err) {
      logger.error({ bucket, err: err.message }, 'Search failed');
    }
  }

  return allTweets;
}

export { BUCKETS };
