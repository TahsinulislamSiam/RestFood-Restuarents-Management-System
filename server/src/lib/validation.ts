import { z } from 'zod';

/**
 * Money as a string with at most two decimals, stored as numeric(10,2).
 * Numbers are accepted from JSON but converted to a fixed-scale string first, so
 * no floating point value ever reaches the database.
 */
export const moneySchema = z.preprocess(
  (value) => (typeof value === 'number' ? String(value) : value),
  z
    .string()
    .trim()
    .regex(/^\d{1,7}(\.\d{1,2})?$/, 'Enter a price like 120 or 120.50')
    .refine((value) => Number(value) > 0, 'Price must be greater than 0')
    .transform((value) => Number(value).toFixed(2)),
);
