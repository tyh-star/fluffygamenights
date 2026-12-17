import { useFormContext } from 'react-hook-form'
import { Input, Select } from '../../../ui'
import { PROVINCES, PROVINCE_NAMES, type AddressFormValues } from '../schemas'

type Prefix = 'shippingAddress' | 'billingAddress'

interface Values {
  shippingAddress: AddressFormValues
  billingAddress: AddressFormValues
}

/** Address inputs bound to `${prefix}.*` in the surrounding react-hook-form context. */
export function AddressFields({ prefix, legend }: { prefix: Prefix; legend: string }) {
  const { register, formState } = useFormContext<Values>()
  const errors = formState.errors[prefix]
  const section = prefix === 'shippingAddress' ? 'shipping' : 'billing'
  return (
    <fieldset className="grid gap-4 sm:grid-cols-2">
      <legend className="mb-2 text-lg font-semibold">{legend}</legend>
      <Input
        className="sm:col-span-2"
        label="Street address"
        autoComplete={`${section} street-address`}
        error={errors?.street?.message}
        {...register(`${prefix}.street`)}
      />
      <Input
        label="City"
        autoComplete={`${section} address-level2`}
        error={errors?.city?.message}
        {...register(`${prefix}.city`)}
      />
      <Select
        label="Province"
        autoComplete={`${section} address-level1`}
        error={errors?.province?.message}
        {...register(`${prefix}.province`)}
      >
        <option value="">Select…</option>
        {PROVINCES.map((code) => (
          <option key={code} value={code}>
            {PROVINCE_NAMES[code]} ({code})
          </option>
        ))}
      </Select>
      <Input
        label="Postal code"
        autoComplete={`${section} postal-code`}
        placeholder="M5H 2N2"
        error={errors?.postal?.message}
        {...register(`${prefix}.postal`)}
      />
      <Input
        label="Phone (optional)"
        type="tel"
        autoComplete={`${section} tel`}
        error={errors?.phone?.message}
        {...register(`${prefix}.phone`)}
      />
    </fieldset>
  )
}
