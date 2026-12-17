import { useFormContext } from 'react-hook-form'
import { Input } from '../../../ui'
import type { CardFormValues } from '../schemas'

interface Values {
  card: CardFormValues
}

/** Card inputs bound to `card.*`. CVV is write-only: it is sent once and never stored. */
export function CardFields({ withHolder = false }: { withHolder?: boolean }) {
  const { register, formState } = useFormContext<Values>()
  const errors = formState.errors.card
  return (
    <fieldset className="grid gap-4 sm:grid-cols-3">
      <legend className="sr-only">Card details</legend>
      {withHolder && (
        <Input
          className="sm:col-span-3"
          label="Name on card"
          autoComplete="cc-name"
          error={errors?.holder?.message}
          {...register('card.holder')}
        />
      )}
      <Input
        className="sm:col-span-3"
        label="Card number"
        inputMode="numeric"
        autoComplete="cc-number"
        placeholder="4242 4242 4242 4242"
        error={errors?.number?.message}
        {...register('card.number')}
      />
      <Input
        label="Expiry month (MM)"
        inputMode="numeric"
        autoComplete="cc-exp-month"
        maxLength={2}
        placeholder="MM"
        error={errors?.expMonth?.message}
        {...register('card.expMonth')}
      />
      <Input
        label="Expiry year (YY)"
        inputMode="numeric"
        autoComplete="cc-exp-year"
        maxLength={4}
        placeholder="YY"
        error={errors?.expYear?.message}
        {...register('card.expYear')}
      />
      <Input
        label="CVV"
        inputMode="numeric"
        autoComplete="cc-csc"
        maxLength={4}
        error={errors?.cvv?.message}
        {...register('card.cvv')}
      />
      <p className="text-sm text-ink-soft sm:col-span-3">
        {withHolder
          ? 'We never store your CVV.'
          : 'Saved securely as a token; we never store your CVV.'}
      </p>
    </fieldset>
  )
}
