import 'dotenv/config';

const required = [
  'TWITTER_BEARER_TOKEN',
  'OPENAI_API_KEY',
  'TELEGRAM_BOT_TOKEN',
  'TELEGRAM_CHAT_ID',
];

const missing = required.filter((key) => !process.env[key]);
if (missing.length > 0) {
  console.error(`Missing required env vars: ${missing.join(', ')}`);
  console.error('Copy .env.example to .env and fill in your credentials.');
  process.exit(1);
}

const config = Object.freeze({
  twitter: {
    bearerToken: process.env.TWITTER_BEARER_TOKEN,
  },
  openai: {
    apiKey: process.env.OPENAI_API_KEY,
    model: process.env.OPENAI_MODEL || 'gpt-6-luna',
  },
  telegram: {
    botToken: process.env.TELEGRAM_BOT_TOKEN,
    chatId: process.env.TELEGRAM_CHAT_ID,
  },
  contextDev: {
    // Optional: without it the LinkedIn lookup only uses links on the X profile
    apiKey: process.env.CONTEXT_DEV_API_KEY || '',
  },
  monid: {
    // Optional: without it the daily Reddit scan is off
    apiKey: process.env.MONID_API_KEY || '',
  },
  // Where the daily Reddit digest goes; the scan stays off until it is set, so a
  // digest never lands in the alert group by default
  redditDigestChatId: process.env.REDDIT_DIGEST_CHAT_ID || '',
  // Hour (America/New_York) the daily Reddit scan and digest run
  redditScanHour: parseInt(process.env.REDDIT_SCAN_HOUR || '9', 10),
  // Keys from reddit-searches.js to scan; empty scans all
  redditGroups: (process.env.REDDIT_GROUPS || '')
    .split(',')
    .map((group) => group.trim())
    .filter(Boolean),
  // Our own and teammates' handles, so our replies never come back as leads
  excludeAuthors: (process.env.EXCLUDE_AUTHORS ?? 'kvnc99peltek,CleoPayments')
    .split(',')
    .map((handle) => handle.trim().replace(/^@/, ''))
    .filter(Boolean),
  // Keys from competitors.js to search on X; empty searches all. Each tweet read costs money.
  searchBuckets: (process.env.SEARCH_BUCKETS || '')
    .split(',')
    .map((bucket) => bucket.trim())
    .filter(Boolean),
  // X bills per tweet returned. The cost is measured: $5.11 bought 378 tweets on 2026-12-12.
  xMonthlyBudgetUsd: parseFloat(process.env.X_MONTHLY_BUDGET_USD || '5'),
  xCostPerTweetUsd: parseFloat(process.env.X_COST_PER_TWEET_USD || '0.0135'),
  pollIntervalMinutes: parseInt(process.env.POLL_INTERVAL_MINUTES || '30', 10),
  minSeverity: process.env.MIN_SEVERITY || 'medium',
  // An author alerted this recently updates that alert instead of pinging again; 0 turns it off
  authorCooldownHours: parseFloat(process.env.AUTHOR_COOLDOWN_HOURS || '24'),
  dbPath: process.env.DB_PATH || './data/complain-finder.db',
  logLevel: process.env.LOG_LEVEL || 'info',
});

export default config;
