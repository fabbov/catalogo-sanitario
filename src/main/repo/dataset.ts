import type { DatasetInit } from '@shared/schemas'
import { datasetInitSchema } from '@shared/schemas'
import type { LocalDataset } from '@shared/types'
import type { Store } from '../db/store'

export function getLocalDataset(store: Store): LocalDataset | null {
  return store.localDataset()
}

/** Primo avvio: crea l'unica riga `is_local = 1`. Non si può rieseguire. */
export function initLocalDataset(store: Store, input: DatasetInit): LocalDataset {
  const data = datasetInitSchema.parse(input)
  return store.transaction(() => {
    if (store.localDataset()) throw new Error('Installazione già configurata')
    const id = store.newId()
    store.run(
      'INSERT INTO dataset (dataset_id, operator_name, zone, is_local, restore_epoch, revision) VALUES (?, ?, ?, 1, 0, 0)',
      id,
      data.operatorName,
      data.zone
    )
    const created = store.requireLocalDataset()
    store.audit(created, 'dataset.init', 'dataset', id, null, { operatorName: data.operatorName, zone: data.zone })
    return created
  })
}
