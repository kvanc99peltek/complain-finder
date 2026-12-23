// Daily Reddit scan through Monid's free search. A post matches only when it has
// every word of the query, so keep each query to two or three words. The whole
// list runs once a day and must stay under the free tier's 50 calls an hour.
//
// Groups run in this order and the digest lists them in this order: 1099 first
// through filing season. REDDIT_GROUPS picks which ones run.
const REDDIT_SEARCHES = {
  '1099': [
    'filing 1099s',
    '1099 filing',
    '1099-NEC',
    '1099 deadline',
    '1099 threshold',
    'send 1099s',
    '1099 vendors',
    '1099 contractors business',
    'collect W-9',
    'W-9 vendors',
    '1099 software',
  ],
  billcom: [
    'bill.com',
    'billcom',
    'bill.com support',
    'bill.com payment',
    'bill.com ACH',
  ],
  // "ramp" alone is mostly card games, airports and job posts
  ramp: [
    'ramp card',
    'ramp bill pay',
    'ramp fee',
    'ramp renewal',
    'ramp support',
    'ramp alternatives',
    'ramp expensify',
    'ramp brex',
  ],
  competitor: [
    'quickbooks bill pay',
    'quickbooks payments hold',
    'melio',
    'tipalti',
  ],
  shopping: [
    'accounts payable software',
    'AP automation',
    'pay vendors',
    'vendor payments',
    'pay contractors',
  ],
  unpaid: [
    'vendors not paid',
    'vendor never paid',
    'never paid invoice',
    'festival vendors paid',
    'contractor not paid',
    'promoter paid',
    'venue paid',
  ],
};

export default REDDIT_SEARCHES;
