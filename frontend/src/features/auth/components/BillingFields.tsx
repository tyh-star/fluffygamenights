import { useFormContext, useWatch } from 'react-hook-form'
import { AddressFields } from './AddressFields'

interface Values {
  billingSameAsShipping: boolean
}

/** "Billing same as shipping" checkbox that reveals the billing address when unchecked. */
export function BillingFields() {
  const { register, control } = useFormContext<Values>()
  const same = useWatch({ control, name: 'billingSameAsShipping' })
  return (
    <div className="space-y-4">
      <label className="flex items-center gap-2 font-medium">
        <input
          type="checkbox"
          className="size-4 accent-primary"
          {...register('billingSameAsShipping')}
        />
        Billing same as shipping
      </label>
      {!same && <AddressFields prefix="billingAddress" legend="Billing address" />}
    </div>
  )
}
