'use strict';

// The read-only workflow sources used to live on Replit. They can move to a
// self-hosted origin without touching the payload contract, so the origin is
// configuration, not a constant. The default keeps the historical host for
// machines that still reach it; a deployment sets STUDIO_READ_BASE.
//
// Only an origin is accepted (no path, query, credentials or hash). Plain HTTP
// is limited to loopback so a typo cannot downgrade production traffic.

const DEFAULT_ORIGIN = 'https://topicv.replit.app';
const LOOPBACK = new Set(['127.0.0.1', 'localhost', '[::1]']);

function resolveOrigin(value) {
  if (value === undefined || value === null || String(value).trim() === '') return DEFAULT_ORIGIN;
  let url;
  try {
    url = new URL(String(value).trim());
  } catch {
    throw new Error('invalid_studio_read_base');
  }
  const loopback = LOOPBACK.has(url.hostname);
  if ((url.protocol !== 'https:' && !(url.protocol === 'http:' && loopback)) ||
      url.username || url.password || url.search || url.hash ||
      (url.pathname !== '/' && url.pathname !== '')) {
    throw new Error('invalid_studio_read_base');
  }
  return url.origin;
}

module.exports = {
  DEFAULT_ORIGIN,
  origin: resolveOrigin(process.env.STUDIO_READ_BASE),
  resolveOrigin,
};
