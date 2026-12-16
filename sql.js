// Builds "column = $n" fragments for a partial UPDATE from a whitelist of body keys → columns.
function buildUpdate(body, columnMap, startIndex = 1) {
  const sets = [];
  const values = [];
  for (const [key, column] of Object.entries(columnMap)) {
    if (body[key] !== undefined) {
      values.push(body[key]);
      sets.push(`${column} = $${startIndex + values.length - 1}`);
    }
  }
  return { sets, values };
}
module.exports = { buildUpdate };
