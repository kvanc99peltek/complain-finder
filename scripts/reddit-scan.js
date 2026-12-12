// Runs the daily Reddit scan once and prints the digest instead of sending it.
// It records what it found, so the scheduled scan will not send these leads again.
// Usage: node scripts/reddit-scan.js
import { initDatabase, closeDatabase } from '../src/db/database.js';
import { runRedditScan } from '../src/jobs/reddit.js';
import { printDigest } from '../src/services/telegram.js';

initDatabase();
await runRedditScan({ send: printDigest });
closeDatabase();
process.exit(0);
