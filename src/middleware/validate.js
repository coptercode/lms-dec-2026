const { z } = require('zod');
const { AppError } = require('../utils/errors');

const uuidSchema = z.string().uuid();

function validate(schema, source = 'body') {
  return (req, res, next) => {
    const rawSchoolId =
      source === 'body' && req.body && typeof req.body === 'object' ? req.body.schoolId : undefined;
    const parsed = schema.safeParse(req[source]);
    if (!parsed.success) {
      return next(
        new AppError(400, 'Validation failed', parsed.error.flatten().fieldErrors)
      );
    }
    // Preserve optional schoolId scope for platform Admin (super_admin) requests
    // without relaxing strict schema stripping on req.body or affecting tenant-bound roles.
    if (rawSchoolId !== undefined && rawSchoolId !== null && rawSchoolId !== '') {
      const schoolCheck = uuidSchema.safeParse(rawSchoolId);
      if (!schoolCheck.success) {
        return next(new AppError(400, 'Validation failed', { schoolId: ['Invalid uuid'] }));
      }
      req.scopedSchoolId = schoolCheck.data;
    }
    req[source] = parsed.data;
    return next();
  };
}

module.exports = validate;
