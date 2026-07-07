import { logger } from '../utils/logger.js';

/**
 * Global Express Error Handler.
 * Ensures every API returns `{ success: false, error: "..." }`.
 */
export function globalErrorHandler(err, req, res, next) {
  const status = err.status || err.statusCode || 500;
  
  // Log the error
  logger.error({
    route: req.path,
    method: req.method,
    userId: req.user?.id,
    action: 'error_handler',
    duration: 0
  }, err.message || err);

  // If we are in development, we might want to send the stack trace, but the requirement
  // specifies a consistent response format for production hardening.
  res.status(status).json({
    success: false,
    error: err.message || 'Internal Server Error'
  });
}

/**
 * Middleware to catch async route errors and forward to global error handler
 * (Useful if using older Express versions where async errors crash the process)
 */
export const asyncHandler = (fn) => (req, res, next) => {
  Promise.resolve(fn(req, res, next)).catch(next);
};
