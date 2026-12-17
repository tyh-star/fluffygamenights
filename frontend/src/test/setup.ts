import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterAll, afterEach, beforeAll, beforeEach } from 'vitest'
import { resetAuthDb } from '../mocks/authDb'
import { resetCartDb } from '../mocks/cartDb'
import { resetCatalogDb } from '../mocks/db'
import { resetPayment } from '../mocks/payment'
import { server } from '../mocks/server'

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }))
// Deterministic by default: only the "0002" decline rule applies. Tests of the every-3rd
// rule opt in with setPeriodicDecline(true).
beforeEach(() => resetPayment({ periodicDecline: false }))
afterEach(() => {
  cleanup()
  server.resetHandlers()
  localStorage.clear()
  sessionStorage.clear()
  resetAuthDb()
  resetCartDb()
  resetCatalogDb()
  resetPayment({ periodicDecline: false })
})
afterAll(() => server.close())
