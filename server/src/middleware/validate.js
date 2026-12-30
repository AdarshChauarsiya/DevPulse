import { ApiError } from '../utils/ApiError.js';

export const validate = (schema) => (req, _res, next) => {
  const result = schema.safeParse(req.body ?? {});
  if (!result.success) {
    const first = result.error.issues[0];
    const field = first.path.join('.');
    return next(new ApiError(400, field ? `${field}: ${first.message}` : first.message, result.error.issues));
  }
  req.body = result.data;
  next();
};
