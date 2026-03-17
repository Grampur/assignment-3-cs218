'use strict';

function log(level, requestId, message, extra = {}) {
  console.log(JSON.stringify({
    timestamp: new Date().toISOString(),
    level,
    request_id: requestId,
    message,
    ...extra,
  }));
}

module.exports = log;
