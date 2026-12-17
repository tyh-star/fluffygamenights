import type { Address } from '../api'
import { PROVINCE_NAMES, type Province } from '../schemas'

export function AddressBlock({ address }: { address: Address }) {
  return (
    <address className="not-italic leading-relaxed">
      {address.street}
      <br />
      {address.city}, {PROVINCE_NAMES[address.province as Province] ?? address.province}{' '}
      {address.postal}
      {address.phone && (
        <>
          <br />
          {address.phone}
        </>
      )}
    </address>
  )
}
