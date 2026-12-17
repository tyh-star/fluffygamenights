/** Luhn checksum over a string of digits. */
export function luhnValid(digits: string): boolean {
  if (!/^\d+$/.test(digits)) return false
  let sum = 0
  let double = false
  for (let i = digits.length - 1; i >= 0; i--) {
    let d = Number(digits[i])
    if (double) {
      d *= 2
      if (d > 9) d -= 9
    }
    sum += d
    double = !double
  }
  return sum % 10 === 0
}

/** Brand from the leading digit (4 Visa, 5 Mastercard, 3 Amex); null when unsupported. */
export function detectCardBrand(number: string): 'VISA' | 'MASTERCARD' | 'AMEX' | null {
  switch (number[0]) {
    case '4':
      return 'VISA'
    case '5':
      return 'MASTERCARD'
    case '3':
      return 'AMEX'
    default:
      return null
  }
}

const BRAND_LABELS: Record<string, string> = {
  VISA: 'Visa',
  MASTERCARD: 'Mastercard',
  AMEX: 'Amex',
}

/** "VISA" -> "Visa"; unknown brands are title-cased. */
export function cardBrandLabel(brand: string): string {
  return BRAND_LABELS[brand] ?? brand.charAt(0).toUpperCase() + brand.slice(1).toLowerCase()
}

/** True when the card's last valid month is before `now`'s month. */
export function isCardExpired(expMonth: number, expYear: number, now = new Date()): boolean {
  return expYear * 12 + expMonth < now.getFullYear() * 12 + now.getMonth() + 1
}

const pad2 = (n: number) => String(n).padStart(2, '0')

/** "Visa •••• 4242 exp 08/28" */
export function maskedCard(card: {
  brand: string
  last4: string
  expMonth: number
  expYear: number
}): string {
  return `${cardBrandLabel(card.brand)} •••• ${card.last4} exp ${pad2(card.expMonth)}/${pad2(card.expYear % 100)}`
}
