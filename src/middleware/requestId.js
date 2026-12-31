const crypto = require('crypto');

const SAFE_ID_REGEX = /^[A-Za-z0-9._-]{8,128}$/;

function requestId(req, res, next) {
  const incoming = req.get('x-request-id');
  const id = incoming && SAFE_ID_REGEX.test(incoming) ? incoming : crypto.randomUUID();
  req.id = id;
  res.setHeader('X-Request-Id', id);
  next();
}

module.exports = requestId;
