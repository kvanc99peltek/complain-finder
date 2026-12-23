import { searchReddit } from '../services/monid.js';
import { classifyRedditPost } from '../services/openai.js';
import { sendDigest } from '../services/telegram.js';
import config from '../config.js';
import {
  hasSeenRedditPost,
  saveRedditPost,
  getPendingRedditPosts,
  updateRedditClassification,
  recordRedditFailure,
  getUndigestedRedditLeads,
  markRedditDigested,
} from '../db/queries.js';
import REDDIT_SEARCHES from '../reddit-searches.js';
import logger from '../utils/logger.js';

const MAX_ATTEMPTS = 3;
const DIGEST_FITS = ['high', 'medium'];
const GROUP_ORDER = Object.keys(REDDIT_SEARCHES);
const FIT_ORDER = { high: 0, medium: 1 };
const TOPIC_TAGS = { 1099: '1099', competitor: 'Competitor', shopping: 'Shopping', unpaid_vendor: 'Unpaid vendor' };

// Search, classify, then send every lead not yet sent in one digest. search,
// classify and send are swappable for tests.
export async function runRedditScan({
  search = searchReddit,
  classify = classifyRedditPost,
  send = (heading, items) => sendDigest(heading, items, config.redditDigestChatId),
  date = new Date(),
  groups = config.redditGroups,
} = {}) {
  const unknown = groups.filter((group) => !REDDIT_SEARCHES[group]);
  if (unknown.length > 0) logger.warn({ unknown }, 'Unknown Reddit groups in REDDIT_GROUPS');
  let found = 0;
  for (const [group, queries] of Object.entries(REDDIT_SEARCHES)) {
    if (groups.length > 0 && !groups.includes(group)) continue;
    for (const query of queries) {
      try {
        for (const post of await search(query)) {
          if (hasSeenRedditPost(post.id)) continue;
          saveRedditPost({
            id: post.id,
            url: post.url,
            subreddit: post.subreddit,
            author: post.author?.handle ?? null,
            title: post.title,
            text: post.text ?? null,
            postedAt: post.postedAt ?? null,
            searchGroup: group,
            searchQuery: query,
          });
          found++;
        }
      } catch (err) {
        logger.error({ query, err: err.message }, 'Reddit search failed');
      }
    }
  }
  logger.info({ found }, 'Reddit scan saved new posts');

  for (const row of getPendingRedditPosts(MAX_ATTEMPTS)) {
    try {
      updateRedditClassification(row.id, await classify(row));
    } catch (err) {
      recordRedditFailure(row.id);
      logger.error({ postId: row.id, err: err.message }, 'Failed to classify Reddit post');
    }
  }

  const leads = getUndigestedRedditLeads(DIGEST_FITS).sort(
    (a, b) =>
      GROUP_ORDER.indexOf(a.search_group) - GROUP_ORDER.indexOf(b.search_group) ||
      FIT_ORDER[a.fit] - FIT_ORDER[b.fit]
  );
  if (leads.length === 0) {
    logger.info('No new Reddit leads');
    return;
  }

  const day = date.toLocaleDateString('en-US', { timeZone: 'America/New_York', month: 'short', day: 'numeric' });
  await send(
    `📋 Reddit leads · ${day} · ${leads.length}`,
    leads.map((row) => ({
      tag: `${TOPIC_TAGS[row.topic] || 'Other'} · r/${row.subreddit}`,
      fit: row.fit,
      title: row.title,
      lead: row.lead,
      url: row.url,
    }))
  );
  markRedditDigested(leads.map((row) => row.id));
  logger.info({ leads: leads.length }, 'Reddit digest sent');
}
