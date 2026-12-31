const { z } = require('zod');

const createConsentSchema = z.object({
  guardianLinkId: z.string().uuid(),
  purpose: z.string().trim().min(2).max(120),
  policyVersion: z.string().trim().min(1).max(40),
  granted: z.boolean(),
  method: z.enum(['signed_paper', 'in_person', 'verified_email', 'phone_recorded']).optional().nullable(),
  evidenceRef: z.string().max(500).optional().nullable(),
});

const createDataRequestSchema = z.object({
  targetUserId: z.string().uuid().optional(),
  type: z.enum(['export', 'correction', 'deletion']),
  reason: z.string().trim().min(5).max(1500),
  correctionPayloadJson: z.record(z.any()).optional().nullable(),
});

const reviewDataRequestSchema = z.object({
  status: z.enum(['approved', 'rejected']),
  reviewNote: z.string().max(1000).optional().nullable(),
});

module.exports = {
  createConsentSchema,
  createDataRequestSchema,
  reviewDataRequestSchema,
};
