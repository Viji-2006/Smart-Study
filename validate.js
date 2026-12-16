// validate(schema)          → replaces req.body with the parsed, sanitised body
// validate(schema, 'query') → puts parsed query params on req.valid.query
const validate = (schema, source = 'body') => (req, res, next) => {
  const result = schema.safeParse(req[source] ?? {});
  if (!result.success) return next(result.error);
  if (source === 'body') req.body = result.data;
  else req.valid = { ...(req.valid || {}), [source]: result.data };
  next();
};
module.exports = { validate };
