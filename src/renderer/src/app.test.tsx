import './test-dom'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { CHANNELS, type Api } from '@shared/api'
import { openDatabase } from '../../main/db/connection'
import { Store } from '../../main/db/store'
import { createHandlers, invoke } from '../../main/handlers'
import { App } from './App'

let store: Store

beforeEach(() => {
  store = new Store(openDatabase(':memory:'))
  const handlers = createHandlers(store)
  const api = new Proxy({}, {
    get: (_, name: string) => async (...args: unknown[]) => invoke(handlers, CHANNELS[name as keyof Api], args)
  })
  Object.assign(window, { api, confirm: () => true })
  invoke(handlers, CHANNELS.initDataset, [{ operatorName: 'Operatore Test', zone: 'Zona 1' }])
})
afterEach(cleanup)

describe('flusso persona → valutazione', () => {
  it('crea una persona, compila la valutazione con anteprima live, salva e riapre', async () => {
    const user = userEvent.setup()
    render(<App />)

    await user.click(await screen.findByRole('button', { name: 'Nuova persona' }))
    await user.type(screen.getByLabelText('Nome *'), 'Anna')
    await user.type(screen.getByLabelText('Cognome *'), 'Verdi')
    await user.type(screen.getByLabelText('oppure età dichiarata'), '60')
    await user.selectOptions(screen.getByLabelText('Sesso ai fini dei percorsi'), 'F')
    await user.click(screen.getByRole('button', { name: 'Salva' }))

    expect(await screen.findByRole('heading', { name: 'Verdi Anna' })).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Nuova valutazione' }))

    const side = (await screen.findByText('Raccomandazioni')).closest('section') as HTMLElement
    expect(within(side).getByText('Screening mammella')).toBeTruthy()
    expect(within(side).queryByText('Controllo della pressione')).toBeNull()

    await user.type(screen.getByLabelText('Pressione sistolica (mmHg)'), '150')
    expect(within(side).getByText('Controllo della pressione')).toBeTruthy()

    await user.selectOptions(screen.getByLabelText('1. Ha difficoltà a deglutire cibi o bevande?'), 'yes')
    expect(within(side).getByText('Valutazione della deglutizione')).toBeTruthy()

    await user.click(within(side).getByLabelText('Controllo della pressione'))
    await user.click(screen.getByRole('button', { name: 'Salva valutazione' }))

    await user.click(await screen.findByRole('button', { name: 'Apri / modifica' }))
    const side2 = (await screen.findByText('Raccomandazioni')).closest('section') as HTMLElement
    const bp = await within(side2).findByLabelText('Controllo della pressione')
    expect((bp as HTMLInputElement).checked).toBe(true)
    expect((within(side2).getByLabelText('Valutazione della deglutizione') as HTMLInputElement).checked).toBe(false)

    await waitFor(() => expect(store.get<{ n: number }>('SELECT COUNT(*) AS n FROM task')!.n).toBeGreaterThan(3))
  })
})
