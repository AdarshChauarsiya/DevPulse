import { ZodError } from 'zod';
import multer from 'multer';

// eslint-disable-next-line no-unused-vars
export function errorHandler(err, _req, res, _next) {
  let status = err.status || 500;
  let message = err.message || 'Internal server error';

  if (err instanceof ZodError) {
    status = 400;
    message = err.issues[0]?.message || 'Invalid input';
  } else if (err instanceof multer.MulterError) {
    status = 400;
  } else if (err.name === 'CastError') {
    status = 400;
    message = `Invalid ${err.path}`;
  } else if (err.name === 'ValidationError') {
    status = 400;
    message = Object.values(err.errors)[0]?.message || message;
  } else if (err.code === 11000) {
    status = 409;
    const field = Object.keys(err.keyValue || {}).pop();
    message = `${field || 'Value'} already exists`;
  } else if (err.message === 'This file type is not allowed' || err.message?.startsWith('Only PNG')) {
    status = 400;
  }

  if (status >= 500) console.error(err);
  res.status(status).json({ message, details: status < 500 ? err.details : undefined });
}
