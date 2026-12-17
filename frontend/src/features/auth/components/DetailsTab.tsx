import { zodResolver } from '@hookform/resolvers/zod'
import { useState } from 'react'
import { FormProvider, useForm, type Resolver } from 'react-hook-form'
import { toast } from 'sonner'
import { maskedCard } from '../../../lib/card'
import { Button, Card, Input } from '../../../ui'
import { useUpdateMe, type Me } from '../api'
import {
  emptyAddress,
  emptyCard,
  profileSchema,
  type AddressFormValues,
  type ProfileFormValues,
  type ProfileInput,
} from '../schemas'
import { applyApiError } from '../serverErrors'
import { AddressBlock } from './AddressBlock'
import { AddressFields } from './AddressFields'
import { BillingFields } from './BillingFields'
import { CardFields } from './CardFields'
import { FormAlert } from './FormAlert'

function toAddressValues(a: Me['shippingAddress']): AddressFormValues {
  return a ? { ...a, phone: a.phone ?? '' } : emptyAddress()
}

function toFormValues(me: Me): ProfileFormValues {
  return {
    firstName: me.firstName,
    lastName: me.lastName,
    shippingAddress: toAddressValues(me.shippingAddress),
    billingSameAsShipping: me.billingSameAsShipping,
    billingAddress: toAddressValues(me.billingAddress),
    card: emptyCard(),
  }
}

function DetailsView({ me, onEdit }: { me: Me; onEdit: () => void }) {
  return (
    <Card>
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold">
            {me.firstName} {me.lastName}
          </h2>
          <p className="text-ink-soft">{me.email}</p>
        </div>
        <Button variant="secondary" onClick={onEdit}>
          Edit details
        </Button>
      </div>
      <dl className="mt-5 grid gap-5 sm:grid-cols-2">
        <div>
          <dt className="text-xs uppercase tracking-wide text-ink-soft">Shipping address</dt>
          <dd className="mt-1">
            {me.shippingAddress ? <AddressBlock address={me.shippingAddress} /> : 'Not set'}
          </dd>
        </div>
        <div>
          <dt className="text-xs uppercase tracking-wide text-ink-soft">Billing address</dt>
          <dd className="mt-1">
            {me.billingSameAsShipping ? (
              'Same as shipping'
            ) : me.billingAddress ? (
              <AddressBlock address={me.billingAddress} />
            ) : (
              'Not set'
            )}
          </dd>
        </div>
        <div>
          <dt className="text-xs uppercase tracking-wide text-ink-soft">Saved card</dt>
          <dd className="mt-1">{me.card ? maskedCard(me.card) : 'No card saved'}</dd>
        </div>
      </dl>
    </Card>
  )
}

type Save = (values: ProfileInput) => Promise<unknown>

function DetailsForm({ me, save, onDone }: { me: Me; save: Save; onDone: () => void }) {
  const [replaceCard, setReplaceCard] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)

  const form = useForm<ProfileFormValues, unknown, ProfileInput>({
    // See RegisterPage: the discriminated-union schema needs a cast to the flat form type.
    resolver: zodResolver(profileSchema) as unknown as Resolver<
      ProfileFormValues,
      unknown,
      ProfileInput
    >,
    defaultValues: toFormValues(me),
  })
  const {
    register,
    handleSubmit,
    setError,
    setValue,
    formState: { errors, isSubmitting },
  } = form

  function toggleCard() {
    if (replaceCard) setValue('card', emptyCard())
    setReplaceCard(!replaceCard)
  }

  async function onSubmit(values: ProfileInput) {
    setFormError(null)
    try {
      await save(values)
      toast.success('Profile updated')
      onDone()
    } catch (e) {
      setFormError(
        applyApiError(e, setError, {
          messages: { 'card.number': 'That card could not be saved. Check the number.' },
        }),
      )
    }
  }

  return (
    <Card>
      <h2 className="text-xl font-semibold">Edit details</h2>
      <FormProvider {...form}>
        <form onSubmit={handleSubmit(onSubmit)} noValidate className="mt-5 space-y-6">
          <FormAlert message={formError} />
          <fieldset className="grid gap-4 sm:grid-cols-2">
            <legend className="sr-only">Name</legend>
            <Input
              label="First name"
              autoComplete="given-name"
              error={errors.firstName?.message}
              {...register('firstName')}
            />
            <Input
              label="Last name"
              autoComplete="family-name"
              error={errors.lastName?.message}
              {...register('lastName')}
            />
          </fieldset>

          <AddressFields prefix="shippingAddress" legend="Shipping address" />
          <BillingFields />

          <section aria-labelledby="card-heading" className="space-y-3">
            <h3 id="card-heading" className="text-lg font-semibold">
              Payment card
            </h3>
            <div className="flex flex-wrap items-center gap-3">
              <p>{me.card ? maskedCard(me.card) : 'No card saved'}</p>
              <Button
                variant="secondary"
                size="sm"
                aria-expanded={replaceCard}
                onClick={toggleCard}
              >
                {replaceCard ? 'Keep current card' : me.card ? 'Replace card' : 'Add a card'}
              </Button>
            </div>
            {replaceCard && <CardFields />}
          </section>

          <div className="flex gap-3">
            <Button type="submit" loading={isSubmitting}>
              Save changes
            </Button>
            <Button variant="ghost" onClick={onDone}>
              Cancel
            </Button>
          </div>
        </form>
      </FormProvider>
    </Card>
  )
}

/** Views and edits a profile. Administrators pass `save` to edit a customer instead of themselves. */
export function DetailsTab({ me, save }: { me: Me; save?: Save }) {
  const [editing, setEditing] = useState(false)
  const updateMe = useUpdateMe()
  return editing ? (
    <DetailsForm me={me} save={save ?? updateMe.mutateAsync} onDone={() => setEditing(false)} />
  ) : (
    <DetailsView me={me} onEdit={() => setEditing(true)} />
  )
}
