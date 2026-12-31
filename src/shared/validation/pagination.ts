import { z } from 'zod';

export const PaginationQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).default(0),
});

export function parsePagination(query: unknown): { limit: number; offset: number } {
  const parsed = PaginationQuerySchema.safeParse(query);
  if (!parsed.success) return { limit: 20, offset: 0 };
  return parsed.data;
}
