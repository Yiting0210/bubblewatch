/**
 * Per-user daily counter for paid AI research reports. Written only by the
 * `aiResearchReport` server action (which bypasses RBAC); no client role can
 * read or write it, so users cannot reset their own limit.
 */

import type { CollectionSchema, RolePermissions } from 'deepspace/schema'

const closed: RolePermissions = { read: false, create: false, update: false, delete: false }

export const aiUsageSchema: CollectionSchema = {
  name: 'aiUsage',
  columns: [
    { name: 'userId', storage: 'text', interpretation: 'plain', required: true },
    { name: 'day', storage: 'text', interpretation: 'plain', required: true },
  ],
  permissions: { '*': closed, viewer: closed, member: closed, admin: closed },
}
