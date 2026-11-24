'use strict';
const SAFE_CODES = new Set(['upstream_unauthorized','upstream_forbidden','upstream_rate_limited','upstream_http_error','upstream_not_found','upstream_timeout','upstream_network','invalid_schema','pagination_error','response_too_large','not_configured','unavailable']);
class StudioReadError extends Error {
  constructor(code) {
    super(SAFE_CODES.has(code) ? code : 'unavailable');
    this.code = SAFE_CODES.has(code) ? code : 'unavailable';
  }
}
module.exports = { StudioReadError, SAFE_CODES };
