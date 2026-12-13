import cron from 'node-cron';
import config from './config.js';
import logger from './utils/logger.js';
import { initDatabase, closeDatabase } from './db/database.js';
import { startBot, stopBot } from './services/telegram.js';
import { runPollCycle } from './jobs/poll.js';
import { runRedditScan } from './jobs/reddit.js';

async function main() {
  logger.info('Starting Complain Finder v0');

  initDatabase();
  await startBot();

  // Run first poll immediately
  await runPollCycle();

  // Recurring polls 8am to midnight ET, Monday to Saturday. Quiet hours and
  // Sundays pile up into the next poll, which pages through them.
  cron.schedule(
    `*/${config.pollIntervalMinutes} 8-23 * * 1-6`,
    () => {
      runPollCycle().catch((err) => {
        logger.error({ err: err.message }, 'Scheduled poll failed');
      });
    },
    { timezone: 'America/New_York' }
  );

  logger.info({ intervalMinutes: config.pollIntervalMinutes }, 'Poll cron scheduled');

  if (config.monid.apiKey && config.redditDigestChatId) {
    cron.schedule(
      `0 ${config.redditScanHour} * * *`,
      () => {
        runRedditScan().catch((err) => {
          logger.error({ err: err.message }, 'Reddit scan failed');
        });
      },
      { timezone: 'America/New_York' }
    );
    logger.info({ hour: config.redditScanHour }, 'Daily Reddit scan scheduled');
  } else {
    logger.warn('MONID_API_KEY or REDDIT_DIGEST_CHAT_ID is not set; the daily Reddit scan is off');
  }
}

function shutdown(signal) {
  logger.info({ signal }, 'Shutting down');
  stopBot();
  closeDatabase();
  process.exit(0);
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

main().catch((err) => {
  logger.fatal({ err: err.message }, 'Failed to start');
  process.exit(1);
});
