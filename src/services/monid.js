import config from '../config.js';

const API = 'https://api.monid.ai/v1';
const POLL_MS = 2000;
const TIMEOUT_MS = 90_000;

async function request(path, init = {}) {
  const res = await fetch(`${API}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${config.monid.apiKey}`, 'Content-Type': 'application/json' },
  });
  const body = await res.json().catch(() => ({}));
  // A finished run whose provider failed comes back with the provider's status
  // (404 for no match) and the run in the body; runEndpoint reads it from there
  if (!res.ok && !body.runId) throw Object.assign(new Error(`Monid ${res.status} on ${path}: ${body.message || 'request failed'}`), { status: res.status });
  return body;
}

// Runs a Monid endpoint and waits for it. Returns null when the provider found
// nothing (404), which the free Reddit search answers for any query without a match.
export async function runEndpoint(provider, endpoint, input) {
  let run = await request('/run', { method: 'POST', body: JSON.stringify({ provider, endpoint, input }) });
  const deadline = Date.now() + TIMEOUT_MS;
  while (run.status !== 'COMPLETED' && run.status !== 'FAILED') {
    if (Date.now() > deadline) throw new Error(`Monid run ${run.runId} timed out`);
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
    // A run can briefly 404 right after it is created
    run = await request(`/runs/${run.runId}`).catch((err) => {
      if (err.status === 404) return run;
      throw err;
    });
  }

  const httpStatus = run.providerResponse?.httpStatus;
  if (httpStatus === 404) return null;
  if (run.status === 'FAILED' || httpStatus >= 400) {
    const message = run.providerResponse?.error?.error?.message || run.error?.message || run.status;
    throw new Error(`Monid ${provider}${endpoint} failed: ${message}`);
  }
  return run.output;
}

export async function searchReddit(query) {
  const output = await runEndpoint('sft', '/free/reddit/search', { query, postedWithin: 'this-week' });
  return output?.posts || [];
}
