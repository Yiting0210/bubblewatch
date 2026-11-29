/**
 * Per-user daily quota for paid AI research reports. Written only by the
 * `aiResearchReport` server action (which bypasses RBAC); no client role can
 * read or write it, so users cannot reset their own limit.
 *
 * Atomic reservation (review 2026-11-29, P1 #4): a report reserves one of the
 * slots 1..DAILY_REPORT_LIMIT for (userId, day). `uniqueOn` makes the RecordRoom
 * refuse a second row for the same slot, so concurrent requests cannot both take
 * it. Rows from before this change have no slot (SQL NULLs never collide) and are
 * simply not counted.
 */

import type { CollectionSchema, RolePermissions } from 'deepspace/schema'

const closed: RolePermissions = { read: false, create: false, update: false, delete: false }

export const aiUsageSchema: CollectionSchema = {
  name: 'aiUsage',
  columns: [
    { name: 'userId', storage: 'text', interpretation: 'plain', required: true },
    { name: 'day', storage: 'text', interpretation: 'plain', required: true },
    { name: 'slot', storage: 'number', interpretation: { kind: 'plain' } },
  ],
  uniqueOn: ['userId', 'day', 'slot'],
  permissions: { '*': closed, viewer: closed, member: closed, admin: closed },
}
