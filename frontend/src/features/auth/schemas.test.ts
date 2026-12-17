import { isCardExpired, luhnValid, maskedCard } from '../../lib/card'
import { formatDate } from '../../lib/date'
import {
  addressSchema,
  cardSchema,
  changePasswordSchema,
  normalizePostal,
  optionalCardSchema,
  registerSchema,
} from './schemas'

const address = {
  street: '1 Main St',
  city: 'Toronto',
  province: 'ON',
  postal: 'M5H 2N2',
  phone: '',
}
const card = { number: '4242 4242 4242 4242', expMonth: '08', expYear: '28', cvv: '123' }

describe('postal code', () => {
  it('accepts Canadian formats and normalizes to "A1A 1A1"', () => {
    for (const raw of ['M5H 2N2', 'm5h2n2', 'M5H-2N2', ' m5h 2n2 ']) {
      const r = addressSchema.safeParse({ ...address, postal: raw })
      expect(r.success && r.data.postal).toBe('M5H 2N2')
    }
    expect(normalizePostal('k1a0b1')).toBe('K1A 0B1')
  })

  it('rejects US ZIPs and malformed codes', () => {
    for (const raw of ['90210', 'M5H 2N', '123 456', 'MMM MMM', '']) {
      const r = addressSchema.safeParse({ ...address, postal: raw })
      expect(r.success, raw).toBe(false)
    }
  })

  it('requires a real province and maps blank phone to null', () => {
    expect(addressSchema.safeParse({ ...address, province: 'XX' }).success).toBe(false)
    expect(addressSchema.safeParse({ ...address, province: '' }).success).toBe(false)
    const ok = addressSchema.parse(address)
    expect(ok.phone).toBeNull()
  })
})

describe('Luhn', () => {
  it('validates known numbers', () => {
    expect(luhnValid('4242424242424242')).toBe(true)
    expect(luhnValid('5555555555554444')).toBe(true)
    expect(luhnValid('378282246310005')).toBe(true)
    expect(luhnValid('4242424242424241')).toBe(false)
    expect(luhnValid('abcd')).toBe(false)
  })

  it('is enforced by the card schema (spaces allowed)', () => {
    expect(cardSchema.safeParse(card).success).toBe(true)
    const bad = cardSchema.safeParse({ ...card, number: '4242 4242 4242 4241' })
    expect(bad.success).toBe(false)
    expect(bad.error?.issues[0].path).toEqual(['number'])
  })
})

describe('card expiry and CVV', () => {
  it('computes expiry by month', () => {
    const now = new Date(2026, 11, 9) // Dec 2026
    expect(isCardExpired(11, 2026, now)).toBe(true)
    expect(isCardExpired(12, 2026, now)).toBe(false)
    expect(isCardExpired(1, 2027, now)).toBe(false)
  })

  it('rejects a card whose expiry is in the past', () => {
    const r = cardSchema.safeParse({ ...card, expMonth: '01', expYear: '20' })
    expect(r.success).toBe(false)
    expect(r.error?.issues.map((i) => i.path.join('.'))).toContain('expYear')
  })

  it('converts 2-digit years and validates month range and CVV', () => {
    const r = cardSchema.parse(card)
    expect(r).toMatchObject({ number: '4242424242424242', expMonth: 8, expYear: 2028, cvv: '123' })
    expect(cardSchema.safeParse({ ...card, expMonth: '13' }).success).toBe(false)
    expect(cardSchema.safeParse({ ...card, cvv: '12' }).success).toBe(false)
    expect(cardSchema.safeParse({ ...card, cvv: '12345' }).success).toBe(false)
  })

  it('treats an entirely blank optional card as null, a partial one as invalid', () => {
    const blank = { number: '', expMonth: '', expYear: '', cvv: '' }
    expect(optionalCardSchema.parse(blank)).toBeNull()
    const partial = optionalCardSchema.safeParse({ ...blank, number: '4242424242424242' })
    expect(partial.success).toBe(false)
    expect(partial.error?.issues.map((i) => i.path.join('.')).sort()).toEqual([
      'cvv',
      'expMonth',
      'expYear',
    ])
  })
})

describe('registerSchema', () => {
  const base = {
    firstName: 'Ada',
    lastName: 'L',
    email: 'ada@example.com',
    password: 'password123',
    confirmPassword: 'password123',
    shippingAddress: address,
    billingSameAsShipping: true,
    billingAddress: { ...address, street: '' },
    card: { number: '', expMonth: '', expYear: '', cvv: '' },
  }

  it('ignores billing fields when same as shipping', () => {
    const r = registerSchema.safeParse(base)
    expect(r.success && r.data.billingAddress).toBeNull()
  })

  it('validates billing when different, and checks password confirmation', () => {
    const r = registerSchema.safeParse({
      ...base,
      billingSameAsShipping: false,
      confirmPassword: 'nope',
    })
    expect(r.success).toBe(false)
    const paths = r.error?.issues.map((i) => i.path.join('.')) ?? []
    expect(paths).toContain('billingAddress.street')
    expect(paths).toContain('confirmPassword')
  })
})

describe('changePasswordSchema', () => {
  it('requires 8+ characters and a matching confirmation', () => {
    const r = changePasswordSchema.safeParse({
      currentPassword: 'x',
      newPassword: 'short',
      confirmPassword: 'other',
    })
    expect(r.success).toBe(false)
    const paths = r.error?.issues.map((i) => i.path.join('.')) ?? []
    expect(paths).toEqual(expect.arrayContaining(['newPassword', 'confirmPassword']))
  })
})

describe('formatting helpers', () => {
  it('masks a card', () => {
    expect(maskedCard({ brand: 'VISA', last4: '4242', expMonth: 8, expYear: 2028 })).toBe(
      'Visa •••• 4242 exp 08/28',
    )
  })

  it('formats dates in America/Toronto', () => {
    // 02:30Z on the 28th is still the evening of the 27th in Toronto.
    expect(formatDate('2026-11-28T02:30:00Z')).toMatch(/27/)
    expect(formatDate('2026-11-28T02:30:00Z')).toMatch(/2026/)
  })
})
