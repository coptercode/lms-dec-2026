const { AppError } = require('../utils/errors');

function errorHandler(err, req, res, next) {
  if (err instanceof AppError) {
    return res.status(err.statusCode).json({
      success: false,
      error: err.message,
      ...(err.details ? { details: err.details } : {}),
    });
  }

  if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
    return res.status(400).json({
      success: false,
      error: 'Invalid JSON payload',
    });
  }

  if (err.status === 413 || err.type === 'entity.too.large') {
    return res.status(413).json({
      success: false,
      error: 'Request payload too large',
    });
  }

  // Prisma known request errors
  if (err.code === 'P2002') {
    return res.status(409).json({
      success: false,
      error: 'Duplicate record violates unique constraint',
      details: err.meta?.target || null,
    });
  }
  if (err.code === 'P2025') {
    return res.status(404).json({
      success: false,
      error: 'Requested record not found',
    });
  }
  if (err.code === 'P2003') {
    return res.status(400).json({
      success: false,
      error: 'Invalid foreign key reference',
    });
  }

  console.error(err);
  return res.status(500).json({
    success: false,
    error: 'Internal server error',
  });
}

module.exports = errorHandler;
