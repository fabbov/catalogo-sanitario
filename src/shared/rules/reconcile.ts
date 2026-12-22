import type { ComputedTask } from './engine'

export interface ExistingTask {
  id: string
  taskCode: string
  status: string
  completedAt: string | null
  completedBy: string | null
  recommendationOverride: string | null
}

export interface ReconciledTask extends ComputedTask {
  id: string | null
  status: 'open' | 'completed'
  completedAt: string | null
  completedBy: string | null
  recommendationOverride: string | null
  isNew: boolean
}

export interface ReconcileResult {
  tasks: ReconciledTask[]
  /** Codici di task aperti che non sono più dovuti dopo il ricalcolo (RF-RC-11). */
  noLongerDue: string[]
  /** Id dei task già completati ma non più dovuti: vanno conservati nello storico (RF-RC-05). */
  retainedCompletedIds: string[]
}

/**
 * Ricalcolo dopo la modifica di una valutazione: per i task con lo stesso codice si conservano id,
 * testo personalizzato e stato di completamento. Un task già completato che non è più dovuto resta
 * nello storico (`retainedCompletedIds`); uno ancora aperto che non è più dovuto sparisce ed è segnalato in `noLongerDue`.
 */
export function reconcileTasks(existing: ExistingTask[], computed: ComputedTask[]): ReconcileResult {
  const byCode = new Map(existing.map((t) => [t.taskCode, t]))
  const dueCodes = new Set(computed.map((t) => t.taskCode))

  const tasks: ReconciledTask[] = computed.map((c) => {
    const prev = byCode.get(c.taskCode)
    return {
      ...c,
      id: prev?.id ?? null,
      status: prev?.status === 'completed' ? 'completed' : 'open',
      completedAt: prev?.status === 'completed' ? prev.completedAt : null,
      completedBy: prev?.status === 'completed' ? prev.completedBy : null,
      recommendationOverride: prev?.recommendationOverride ?? null,
      isNew: !prev
    }
  })

  const noLongerDue = existing.filter((t) => t.status !== 'completed' && !dueCodes.has(t.taskCode)).map((t) => t.taskCode)
  const retainedCompletedIds = existing.filter((t) => t.status === 'completed' && !dueCodes.has(t.taskCode)).map((t) => t.id)
  return { tasks, noLongerDue, retainedCompletedIds }
}
