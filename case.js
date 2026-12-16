const toCamel = (s) => s.replace(/_([a-z])/g, (_, c) => c.toUpperCase());

function camelize(row) {
  if (!row) return row;
  const out = {};
  for (const [key, value] of Object.entries(row)) out[toCamel(key)] = value;
  return out;
}

module.exports = { camelize, camelizeRows: (rows) => rows.map(camelize) };
