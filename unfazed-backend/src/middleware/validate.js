const { validationResult } = require('express-validator');

/** Put this after a list of express-validator rules; it returns a 400 with readable errors. */
module.exports = function validate(req, res, next) {
  const result = validationResult(req);
  if (result.isEmpty()) return next();
  const details = result.array().map((e) => ({ field: e.path, message: e.msg }));
  return res.status(400).json({ success: false, message: details[0].message, details });
};
