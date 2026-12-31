const { z } = require('zod');

function isValidTimeZone(tz) {
  try {
    Intl.DateTimeFormat(undefined, { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

const updatePreferencesSchema = z
  .object({
    inAppEnabled: z.boolean().optional(),
    emailEnabled: z.boolean().optional(),
    smsEnabled: z.boolean().optional(),
    quietHoursStartMinute: z.number().int().min(0).max(1439).optional().nullable(),
    quietHoursEndMinute: z.number().int().min(0).max(1439).optional().nullable(),
    timezone: z
      .string()
      .min(2)
      .max(64)
      .refine((v) => isValidTimeZone(v), { message: 'Invalid IANA timezone' })
      .optional(),
  })
  .refine(
    (d) =>
      d.inAppEnabled !== undefined ||
      d.emailEnabled !== undefined ||
      d.smsEnabled !== undefined ||
      d.quietHoursStartMinute !== undefined ||
      d.quietHoursEndMinute !== undefined ||
      d.timezone !== undefined,
    { message: 'At least one notification preference must be provided' }
  );

module.exports = {
  updatePreferencesSchema,
};
