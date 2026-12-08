/*
  NoSQL-injection guard. Recursively strips keys that Mongo would treat as
  query operators ($ prefix) or dotted paths from req.body, req.params and
  req.query, so a payload like {"email":{"$ne":null}} can never reach a
  Mongoose query as an operator.

  This is defence-in-depth behind Zod: every route should still validate
  its input. It exists for the case where a route forwards a value into a
  query before (or without) validation.

  Why not express-mongo-sanitize: that package reassigns req.query, which
  is a read-only getter in Express 5 and throws on every request. Here we
  mutate body/params in place and redefine req.query with a sanitised plain
  object via Object.defineProperty, which Express 5 allows.
*/

// A key is dangerous if it starts with "$" (a Mongo operator) or contains a
// "." (a nested-path selector).
const isForbiddenKey = (key) => key.startsWith("$") || key.includes(".");

function scrub(value) {
  if (Array.isArray(value)) {
    value.forEach(scrub);
    return value;
  }

  if (value && typeof value === "object") {
    for (const key of Object.keys(value)) {
      if (isForbiddenKey(key)) {
        delete value[key];
      } else {
        scrub(value[key]);
      }
    }
  }

  return value;
}

const sanitizeMongo = (req, _res, next) => {
  if (req.body) scrub(req.body);
  if (req.params) scrub(req.params);

  if (req.query) {
    // req.query has no setter in Express 5, so redefine it rather than
    // assign. The spread reads the getter once; scrub cleans the copy in
    // place (nested objects included).
    const cleaned = scrub({ ...req.query });
    Object.defineProperty(req, "query", {
      value: cleaned,
      writable: false,
      configurable: true,
      enumerable: true,
    });
  }

  next();
};

export default sanitizeMongo;
