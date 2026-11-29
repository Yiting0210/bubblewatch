/**
 * Private saved research configurations.
 *
 * Ownership is the record envelope's `createdBy`, which the RecordRoom sets
 * from the verified session — clients cannot supply or change it. Every
 * read/update/delete is evaluated server-side against it ('own'), for admins
 * too, so no account (including the app owner) can see another user's studies.
 * Signed-out visitors (viewer / '*') get nothing.
 */

import type { CollectionSchema, RolePermissions } from 'deepspace/schema'

const closed: RolePermissions = { read: false, create: false, update: false, delete: false }
const ownOnly = (): RolePermissions => ({
  read: 'own',
  create: true,
  update: 'own',
  delete: 'own',
  writableFields: ['name', 'config'],
})

export const RESEARCH_NAME_MAX = 80

export const researchSchema: CollectionSchema = {
  name: 'research',
  columns: [
    { name: 'name', storage: 'text', interpretation: 'plain', required: true, maxLength: RESEARCH_NAME_MAX },
    // JSON of ResearchConfig (seriesId, targetEpisodeId, episodeIds, cutoff, windows, threshold).
    // maxLength is not applied: the platform checks it against the raw value, and a JSON column holds an object.
    { name: 'config', storage: 'text', interpretation: { kind: 'json' }, required: true },
  ],
  permissions: {
    '*': closed,
    viewer: closed,
    member: ownOnly(),
    admin: ownOnly(),
  },
}
