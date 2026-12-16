const HttpError = require('./httpError');

function intParam(req, name = 'id') {
  const value = Number(req.params[name]);
  if (!Number.isInteger(value) || value <= 0) throw new HttpError(404, 'Not found');
  return value;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function uuidParam(req, name) {
  const value = req.params[name];
  if (!UUID_RE.test(value)) throw new HttpError(404, 'Not found');
  return value;
}

module.exports = { intParam, uuidParam };
