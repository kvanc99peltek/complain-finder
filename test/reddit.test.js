import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// config.js exits without these; nothing here reaches Monid, OpenAI or Telegram
const dir = mkdtempSync(join(tmpdir(), 'complain-finder-reddit-test-'));
Object.assign(process.env, {
  TWITTER_BEARER_TOKEN: 'test',
  OPENAI_API_KEY: 'test',
  TELEGRAM_BOT_TOKEN: '123:test',
  TELEGRAM_CHAT_ID: '-100',
  DB_PATH: join(dir, 'test.db'),
  LOG_LEVEL: 'silent',
});

const { initDatabase, closeDatabase } = await import('../src/db/database.js');
const { runRedditScan } = await import('../src/jobs/reddit.js');
const { buildDigest } = await import('../src/services/telegram.js');

before(() => initDatabase());
after(() => {
  closeDatabase();
  rmSync(dir, { recursive: true, force: true });
});

const post = (id, title) => ({ id, url: `https://www.reddit.com/r/x/${id}`, subreddit: 'smallbusiness', author: { handle: 'u' }, title });

// Every query returns the same posts; the classifier decides by title
function fakes(posts) {
  const digests = [];
  return {
    digests,
    search: async () => posts,
    classify: async (row) =>
      row.title.includes('lead')
        ? { isLead: true, topic: '1099', fit: row.title.includes('weak') ? 'low' : 'high', lead: 'the poster', reasoning: '' }
        : { isLead: false, topic: 'other', fit: 'low', lead: '', reasoning: '' },
    send: async (heading, items) => digests.push({ heading, items }),
  };
}

test('sends medium and high leads once, in one digest', async () => {
  const f = fakes([post('a', 'lead: W-9 chasing'), post('b', 'my own taxes'), post('c', 'weak lead')]);
  await runRedditScan(f);
  assert.equal(f.digests.length, 1);
  assert.deepEqual(f.digests[0].items.map((i) => i.url), ['https://www.reddit.com/r/x/a']);

  // The next day finds the same posts plus one new lead: only the new one goes out
  const next = fakes([post('a', 'lead: W-9 chasing'), post('d', 'lead: 1099 deadline')]);
  await runRedditScan(next);
  assert.deepEqual(next.digests[0].items.map((i) => i.url), ['https://www.reddit.com/r/x/d']);

  const quiet = fakes([post('a', 'lead: W-9 chasing')]);
  await runRedditScan(quiet);
  assert.equal(quiet.digests.length, 0);
});

test('scans only the chosen groups', async () => {
  const queries = [];
  await runRedditScan({ ...fakes([]), groups: ['ramp'], search: async (query) => { queries.push(query); return []; } });
  assert.ok(queries.length > 0);
  assert.ok(queries.every((query) => query.startsWith('ramp ')));
});

test('a failed send keeps the leads for the next digest', async () => {
  const failing = { ...fakes([post('e', 'lead: 1099-NEC')]), send: async () => { throw new Error('Telegram down'); } };
  await assert.rejects(runRedditScan(failing));
  const retry = fakes([]);
  await runRedditScan(retry);
  assert.deepEqual(retry.digests[0].items.map((i) => i.url), ['https://www.reddit.com/r/x/e']);
});

test('a long digest splits between items under the Telegram limit', () => {
  const items = Array.from({ length: 40 }, (_, i) => ({ tag: '1099', fit: 'high', title: 'x'.repeat(300), lead: 'y'.repeat(150), url: `https://r/${i}` }));
  const messages = buildDigest('Reddit leads', items);
  assert.ok(messages.length > 1);
  assert.ok(messages.every((m) => m.length <= 4096));
  assert.equal(messages.join('\n').match(/https:\/\/r\/\d+/g).length, 40);
});
