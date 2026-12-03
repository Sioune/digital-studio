'use strict';

// Prints the first upstream URL the topic reader builds. The parent test runs
// this in a child process so STUDIO_READ_BASE is read the way a deployment
// reads it: once, at module load.

const { createReplitReader } = require('../../replit-read.cjs');

const reader = createReplitReader({
  token: 'sr_' + 'a'.repeat(20),
  getPage: async (url) => {
    console.log(String(url));
    throw Object.assign(new Error('stop_after_url'), { code: 'stop_after_url' });
  },
  getCover: async () => { throw new Error('no_cover'); },
  getTopicThumbnail: async () => { throw new Error('no_thumbnail'); },
  askModel: async () => { throw new Error('no_model'); },
});

Promise.resolve()
  .then(() => reader())
  .catch(() => {})
  .finally(() => setTimeout(() => process.exit(0), 50));
