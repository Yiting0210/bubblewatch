/**
 * Private saved research (native DeepSpace auth + RecordRoom collection).
 * The server scopes every read/update/delete to the record creator; see
 * src/schemas/research-schema.ts. Signed-out visitors see a sign-in prompt.
 */

import { useState } from 'react'
import { AuthOverlay, useAuth, useMutations, useQuery } from 'deepspace'
import { RESEARCH_NAME_MAX } from '../../schemas/research-schema'
import type { AnalysisParams } from '../../lib/api'
import { useToast } from '@/components/ui'
import { buttonCls, primaryButtonCls, selectCls } from './ui'

interface ResearchRow {
  name: string
  config: AnalysisParams
}

export function SavedResearch({ current, onLoad }: { current: AnalysisParams | null; onLoad: (p: AnalysisParams) => void }) {
  const { isSignedIn } = useAuth()
  const [showAuth, setShowAuth] = useState(false)
  if (!isSignedIn) {
    return (
      <div className="text-sm text-muted-foreground">
        <p className="mb-2">Sign in to save private research configurations. Analysis works without an account; saved studies are visible only to you.</p>
        <button className={primaryButtonCls} onClick={() => setShowAuth(true)}>
          Sign in
        </button>
        {showAuth && <AuthOverlay onClose={() => setShowAuth(false)} />}
      </div>
    )
  }
  return <SavedList current={current} onLoad={onLoad} />
}

function validName(name: string): string | null {
  const n = name.trim()
  if (n.length < 1) return 'Name is required'
  if (n.length > RESEARCH_NAME_MAX) return `Name must be at most ${RESEARCH_NAME_MAX} characters`
  return null
}

function SavedList({ current, onLoad }: { current: AnalysisParams | null; onLoad: (p: AnalysisParams) => void }) {
  const { records, status, error } = useQuery<ResearchRow>('research', { orderBy: 'updatedAt', orderDir: 'desc' })
  const { ready, createConfirmed, putConfirmed, removeConfirmed } = useMutations<ResearchRow>('research')
  const toast = useToast()
  const [name, setName] = useState('')
  const [editing, setEditing] = useState<string | null>(null)
  const [editName, setEditName] = useState('')
  const [busy, setBusy] = useState(false)
  const nameError = name ? validName(name) : null

  async function run(fn: () => Promise<unknown>, ok: string) {
    setBusy(true)
    try {
      await fn()
      toast.success(ok)
    } catch (e) {
      toast.error('Request failed', e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-3 text-sm">
      <form
        className="flex flex-wrap items-start gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          if (!current || validName(name)) return
          void run(async () => {
            await createConfirmed({ name: name.trim(), config: current })
            setName('')
          }, 'Research saved')
        }}
      >
        <div className="flex-1 min-w-[12rem]">
          <label htmlFor="save-name" className="sr-only">Research name</label>
          <input
            id="save-name"
            className={`${selectCls} w-full`}
            placeholder="Name this configuration"
            value={name}
            maxLength={RESEARCH_NAME_MAX}
            onChange={(e) => setName(e.target.value)}
          />
          {nameError && <p className="mt-1 text-xs text-destructive">{nameError}</p>}
        </div>
        <button
          type="submit"
          disabled={!ready || busy || !current || !name.trim() || !!nameError}
          className={primaryButtonCls}
        >
          Save current
        </button>
      </form>

      {status === 'loading' && <p className="text-muted-foreground">Loading saved research…</p>}
      {status === 'error' && <p className="text-destructive">Could not load saved research: {error}</p>}
      {status === 'ready' && records.length === 0 && <p className="text-muted-foreground">No saved research yet.</p>}
      <ul className="max-h-80 divide-y divide-border overflow-y-auto">
        {records.map((r) => (
          <li key={r.recordId} className="flex flex-wrap items-center gap-2 py-2" data-testid="saved-research-item" data-record-id={r.recordId}>
            {editing === r.recordId ? (
              <form
                className="flex flex-1 gap-2"
                onSubmit={(e) => {
                  e.preventDefault()
                  if (validName(editName)) return
                  void run(async () => {
                    await putConfirmed(r.recordId, { name: editName.trim() })
                    setEditing(null)
                  }, 'Renamed')
                }}
              >
                <input
                  aria-label="New name"
                  className={`${selectCls} flex-1`}
                  value={editName}
                  maxLength={RESEARCH_NAME_MAX}
                  onChange={(e) => setEditName(e.target.value)}
                />
                <button type="submit" disabled={busy || !!validName(editName)} className={buttonCls}>
                  Save
                </button>
                <button type="button" className="h-8 px-2 text-xs text-muted-foreground hover:text-foreground" onClick={() => setEditing(null)}>
                  Cancel
                </button>
              </form>
            ) : (
              <>
                <div className="flex-1 min-w-0">
                  <div className="truncate font-medium">{r.data.name}</div>
                  <div className="text-xs text-muted-foreground">
                    {r.data.config.seriesId} · target {r.data.config.targetEpisodeId.split(':').slice(1).join(':')} · cutoff{' '}
                    {r.data.config.cutoff ?? 'latest'} · updated {new Date(r.updatedAt).toLocaleString()}
                  </div>
                </div>
                <button className={buttonCls} onClick={() => onLoad(r.data.config)}>
                  Restore
                </button>
                <button
                  className={buttonCls}
                  disabled={!ready || busy}
                  onClick={() => {
                    setEditing(r.recordId)
                    setEditName(r.data.name)
                  }}
                >
                  Rename
                </button>
                <button
                  className={`${buttonCls} border-negative/40 text-negative`}
                  disabled={!ready || busy}
                  onClick={() => {
                    if (window.confirm(`Delete "${r.data.name}"? This cannot be undone.`)) void run(() => removeConfirmed(r.recordId), 'Deleted')
                  }}
                >
                  Delete
                </button>
              </>
            )}
          </li>
        ))}
      </ul>
    </div>
  )
}
