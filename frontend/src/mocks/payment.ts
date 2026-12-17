/**
 * Mock payment authorization (dummy algorithm from the course spec).
 *
 * Declined when the card number ends in "0002", and on every 3rd authorization
 * attempt overall. Both rules are documented on POST /checkout in the contract.
 */

interface PaymentState {
  attempts: number
  periodicDecline: boolean
}

let state: PaymentState = { attempts: 0, periodicDecline: true }

/** Restore defaults: counter at zero, every-3rd rule on. Tests may turn the rule off. */
export function resetPayment({ periodicDecline = true }: { periodicDecline?: boolean } = {}) {
  state = { attempts: 0, periodicDecline }
}

/** Test helper: switch the every-3rd-attempt rule on or off (the "0002" rule always applies). */
export function setPeriodicDecline(enabled: boolean) {
  state.periodicDecline = enabled
}

/** Number of authorization attempts so far (for assertions). */
export const paymentAttempts = () => state.attempts

/** One authorization attempt. `last4` is the last four digits of the card used. */
export function authorize(last4: string): 'APPROVED' | 'DECLINED' {
  state.attempts += 1
  if (last4 === '0002') return 'DECLINED'
  if (state.periodicDecline && state.attempts % 3 === 0) return 'DECLINED'
  return 'APPROVED'
}
