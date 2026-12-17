import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { FormProvider, useForm, useWatch } from 'react-hook-form'
import { Link, Navigate, useNavigate } from 'react-router'
import { toast } from 'sonner'
import { ApiError, messageForError } from '../../../api/errors'
import type { components } from '../../../api/schema'
import { maskedCard } from '../../../lib/card'
import { formatCents } from '../../../lib/money'
import { useDocumentTitle } from '../../../lib/useDocumentTitle'
import { Button, buttonClasses, Card, ErrorState, Skeleton } from '../../../ui'
import type { Me } from '../../auth/api'
import { AddressBlock } from '../../auth/components/AddressBlock'
import { AddressFields } from '../../auth/components/AddressFields'
import { CardFields } from '../../auth/components/CardFields'
import { FormAlert } from '../../auth/components/FormAlert'
import {
  addressSchema,
  cardSchema,
  emptyAddress,
  emptyCard,
  type AddressFormValues,
  type CardFormValues,
} from '../../auth/schemas'
import { useAuth } from '../../auth/useAuth'
import { CART_KEY, useCart, type Cart } from '../api'
import { useCheckout, type CheckoutRequest } from '../checkoutApi'
import { OrderReview } from '../components/OrderReview'

type ErrorDetail = components['schemas']['ErrorDetail']

type ShippingChoice = 'saved' | 'new'
type BillingChoice = 'same' | 'saved' | 'new'
type PaymentChoice = 'saved' | 'new'

interface CheckoutFormValues {
  shippingChoice: ShippingChoice
  billingChoice: BillingChoice
  paymentChoice: PaymentChoice
  shippingAddress: AddressFormValues
  billingAddress: AddressFormValues
  card: CardFormValues
  saveAsDefault: boolean
}

/** What the page shows above the form after a failed attempt. */
type Problem =
  | { kind: 'declined' }
  | { kind: 'stock'; details: ErrorDetail[] }
  | { kind: 'unavailable' }
  | { kind: 'priceChanged'; from: number; to: number }
  | { kind: 'message'; text: string }

// ---------------------------------------------------------------- auth gate

function AuthGate() {
  return (
    <Card className="mx-auto max-w-lg space-y-4 text-center">
      <h1 className="text-2xl font-bold">Sign in to check out</h1>
      <p className="text-ink-soft">
        Your cart is saved. Sign in or create an account and it comes with you.
      </p>
      <div className="flex flex-wrap justify-center gap-3">
        <Link to="/login?next=/checkout" className={buttonClasses('primary', 'lg')}>
          Sign in
        </Link>
        <Link to="/register?next=/checkout" className={buttonClasses('secondary', 'lg')}>
          Create account
        </Link>
      </div>
    </Card>
  )
}

// ---------------------------------------------------------------- helpers

/** Server field names -> form field names. */
function formField(field: string): string | null {
  let m = /^shipping\.address\.(.+)$/.exec(field)
  if (m) return `shippingAddress.${m[1]}`
  m = /^billing\.address\.(.+)$/.exec(field)
  if (m) return `billingAddress.${m[1]}`
  m = /^payment\.card\.(.+)$/.exec(field)
  if (m) return `card.${m[1]}`
  return null
}

function ChoiceRadio({
  name,
  value,
  children,
  register,
}: {
  name: string
  value: string
  children: React.ReactNode
  register: ReturnType<ReturnType<typeof useForm<CheckoutFormValues>>['register']>
}) {
  return (
    <label className="flex cursor-pointer items-start gap-2">
      <input type="radio" value={value} className="mt-1 size-4 accent-primary" {...register} />
      <span data-name={name}>{children}</span>
    </label>
  )
}

function SectionCard({
  title,
  children,
  innerRef,
}: {
  title: string
  children: React.ReactNode
  innerRef?: React.Ref<HTMLElement>
}) {
  return (
    <Card>
      <section ref={innerRef} tabIndex={-1} aria-label={title} className="space-y-3 outline-none">
        <h2 className="text-xl font-semibold">{title}</h2>
        {children}
      </section>
    </Card>
  )
}

// ---------------------------------------------------------------- the form

interface Attempt {
  key: string
  fingerprint: string
  /** The outcome is unknown (network / 503): a retry of the same request reuses the key. */
  ambiguous: boolean
}

function CheckoutForm({ user, cart, onPlaced }: { user: Me; cart: Cart; onPlaced: () => void }) {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const checkout = useCheckout()
  const [problem, setProblem] = useState<Problem | null>(null)
  const lastAttempt = useRef<Attempt | null>(null)
  const paymentRef = useRef<HTMLElement>(null)
  const [focusPayment, setFocusPayment] = useState(0)

  const hasSavedBilling = !user.billingSameAsShipping && user.billingAddress !== null
  const methods = useForm<CheckoutFormValues>({
    defaultValues: {
      shippingChoice: user.shippingAddress ? 'saved' : 'new',
      billingChoice: 'same',
      paymentChoice: user.card ? 'saved' : 'new',
      shippingAddress: emptyAddress(),
      billingAddress: emptyAddress(),
      card: { ...emptyCard(), holder: '' },
      saveAsDefault: false,
    },
  })
  const { register, handleSubmit, setError, setValue, control } = methods
  const [shippingChoice, billingChoice, paymentChoice] = useWatch({
    control,
    name: ['shippingChoice', 'billingChoice', 'paymentChoice'],
  })
  const anyTemporary =
    shippingChoice === 'new' || billingChoice === 'new' || paymentChoice === 'new'

  useEffect(() => {
    if (focusPayment > 0) paymentRef.current?.focus()
  }, [focusPayment])

  const hasUnavailable = cart.lines.some((l) => !l.available)

  /** Validates the open sections and builds the request; null when something is invalid. */
  function buildRequest(values: CheckoutFormValues): CheckoutRequest | null {
    let ok = true
    const fail = (prefix: string, issues: { path: PropertyKey[]; message: string }[]) => {
      ok = false
      for (const i of issues) {
        setError(`${prefix}.${i.path.join('.')}` as never, { type: 'validate', message: i.message })
      }
    }
    const parseAddress = (prefix: 'shippingAddress' | 'billingAddress') => {
      const r = addressSchema.safeParse(values[prefix])
      if (r.success) return r.data
      fail(prefix, r.error.issues)
      return null
    }

    let shipping: CheckoutRequest['shipping'] = { useSaved: true }
    if (values.shippingChoice === 'new') {
      const address = parseAddress('shippingAddress')
      if (address) shipping = { useSaved: false, address }
    }

    let billing: CheckoutRequest['billing'] = { sameAsShipping: true }
    if (values.billingChoice === 'saved') billing = { useSaved: true }
    else if (values.billingChoice === 'new') {
      const address = parseAddress('billingAddress')
      if (address) billing = { address }
    }

    let payment: CheckoutRequest['payment'] = { useSaved: true }
    if (values.paymentChoice === 'new') {
      const { holder = '', ...raw } = values.card
      const r = cardSchema.safeParse(raw)
      if (!holder.trim())
        fail('card', [{ path: ['holder'], message: 'Enter the name on the card' }])
      if (!r.success) fail('card', r.error.issues)
      else if (holder.trim())
        payment = { useSaved: false, card: { ...r.data, holder: holder.trim() } }
    }
    if (!ok) return null
    return {
      expectedTotalCents: cart.totalCents,
      shipping,
      billing,
      payment,
      saveAsDefault: anyTemporary && values.saveAsDefault,
    }
  }

  function applyServerError(error: unknown) {
    if (!(error instanceof ApiError)) {
      setProblem({ kind: 'message', text: messageForError(error) })
      return
    }
    switch (error.code) {
      case 'PAYMENT_DECLINED':
        setProblem({ kind: 'declined' })
        break
      case 'INSUFFICIENT_STOCK':
        setProblem({ kind: 'stock', details: error.details })
        void queryClient.invalidateQueries({ queryKey: CART_KEY })
        break
      case 'PRODUCT_UNAVAILABLE':
        setProblem({ kind: 'unavailable' })
        void queryClient.invalidateQueries({ queryKey: CART_KEY })
        break
      case 'CART_EMPTY':
        toast.error(messageForError(error))
        void queryClient.invalidateQueries({ queryKey: CART_KEY })
        navigate('/cart', { replace: true })
        break
      case 'PRICE_CHANGED': {
        const newCart = (error.body as { cart?: Cart } | undefined)?.cart
        if (newCart) {
          setProblem({ kind: 'priceChanged', from: cart.totalCents, to: newCart.totalCents })
          queryClient.setQueryData(CART_KEY, newCart)
        } else setProblem({ kind: 'message', text: messageForError(error) })
        break
      }
      case 'VALIDATION_ERROR': {
        let unmapped = false
        for (const d of error.details) {
          const field = d.field ? formField(d.field) : null
          if (field) setError(field as never, { type: 'server', message: d.issue })
          else unmapped = true
        }
        setProblem(
          error.details.length === 0 || unmapped
            ? { kind: 'message', text: messageForError(error) }
            : { kind: 'message', text: 'Please check the highlighted fields.' },
        )
        break
      }
      default:
        setProblem({ kind: 'message', text: messageForError(error) })
    }
  }

  async function onSubmit(values: CheckoutFormValues) {
    setProblem(null)
    const body = buildRequest(values)
    if (!body) return

    // One key per attempt. Only an identical retry of an attempt whose outcome we never
    // learned (network failure / payment service down) reuses the key; any edit, including
    // to the payment details, changes the fingerprint and gets a fresh one.
    const fingerprint = JSON.stringify(body)
    const prev = lastAttempt.current
    const attempt: Attempt =
      prev && prev.ambiguous && prev.fingerprint === fingerprint
        ? prev
        : { key: crypto.randomUUID(), fingerprint, ambiguous: false }
    lastAttempt.current = attempt

    try {
      const order = await checkout.mutateAsync({ body, idempotencyKey: attempt.key })
      // Leave before the emptied cart makes this page redirect to /cart.
      onPlaced()
      navigate(`/checkout/confirmation/${order.id}`, { replace: true })
    } catch (e) {
      attempt.ambiguous =
        e instanceof ApiError && (e.code === 'NETWORK' || e.code === 'PAYMENT_UNAVAILABLE')
      applyServerError(e)
    }
  }

  function tryAgain() {
    setProblem(null)
    setValue('paymentChoice', 'new')
    setFocusPayment((n) => n + 1)
  }

  return (
    <FormProvider {...methods}>
      <form
        onSubmit={(e) => void handleSubmit(onSubmit)(e)}
        noValidate
        className="grid gap-8 lg:grid-cols-[1fr_24rem]"
      >
        <div className="space-y-6">
          <h1 className="text-3xl font-bold lg:col-span-2">Checkout</h1>
          <ProblemBanner
            problem={problem}
            cart={cart}
            onTryAgain={tryAgain}
            onQuit={() => navigate('/cart')}
          />

          <SectionCard title="Shipping">
            {user.shippingAddress && (
              <ChoiceRadio name="shipping" value="saved" register={register('shippingChoice')}>
                <span className="font-medium">Use my saved address</span>
                <span className="mt-1 block text-sm text-ink-soft">
                  <AddressBlock address={user.shippingAddress} />
                </span>
              </ChoiceRadio>
            )}
            <ChoiceRadio name="shipping" value="new" register={register('shippingChoice')}>
              <span className="font-medium">Use a different address this time</span>
            </ChoiceRadio>
            {shippingChoice === 'new' && (
              <AddressFields prefix="shippingAddress" legend="Shipping address" />
            )}
          </SectionCard>

          <SectionCard title="Billing">
            <ChoiceRadio name="billing" value="same" register={register('billingChoice')}>
              <span className="font-medium">Same as shipping</span>
            </ChoiceRadio>
            {hasSavedBilling && user.billingAddress && (
              <ChoiceRadio name="billing" value="saved" register={register('billingChoice')}>
                <span className="font-medium">Use my saved billing address</span>
                <span className="mt-1 block text-sm text-ink-soft">
                  <AddressBlock address={user.billingAddress} />
                </span>
              </ChoiceRadio>
            )}
            <ChoiceRadio name="billing" value="new" register={register('billingChoice')}>
              <span className="font-medium">Use a different billing address</span>
            </ChoiceRadio>
            {billingChoice === 'new' && (
              <AddressFields prefix="billingAddress" legend="Billing address" />
            )}
          </SectionCard>

          <SectionCard title="Payment" innerRef={paymentRef}>
            {user.card && (
              <ChoiceRadio name="payment" value="saved" register={register('paymentChoice')}>
                <span className="font-medium">{maskedCard(user.card)}</span>
              </ChoiceRadio>
            )}
            <ChoiceRadio name="payment" value="new" register={register('paymentChoice')}>
              <span className="font-medium">Use a different card this time</span>
            </ChoiceRadio>
            {paymentChoice === 'new' && <CardFields withHolder />}
          </SectionCard>

          {anyTemporary && (
            <label className="flex items-center gap-2 font-medium">
              <input
                type="checkbox"
                className="size-4 accent-primary"
                {...register('saveAsDefault')}
              />
              Save these as my defaults
            </label>
          )}
        </div>

        <aside aria-label="Order review">
          <Card className="space-y-4 lg:sticky lg:top-28">
            <h2 className="text-xl font-semibold">Your order</h2>
            <OrderReview cart={cart} />
            {hasUnavailable && (
              <p className="text-sm font-semibold text-accent-dark">
                Some items are no longer available.{' '}
                <Link to="/cart" className="underline">
                  Review your cart
                </Link>
              </p>
            )}
            <Button
              type="submit"
              size="lg"
              className="w-full"
              loading={checkout.isPending}
              disabled={hasUnavailable}
            >
              Confirm order
            </Button>
            <Link
              to="/cart"
              className="block text-center text-sm font-medium text-primary hover:underline"
            >
              Back to cart
            </Link>
          </Card>
        </aside>
      </form>
    </FormProvider>
  )
}

function ProblemBanner({
  problem,
  cart,
  onTryAgain,
  onQuit,
}: {
  problem: Problem | null
  cart: Cart
  onTryAgain: () => void
  onQuit: () => void
}) {
  if (!problem) return null
  switch (problem.kind) {
    case 'declined':
      return (
        <div
          role="alert"
          className="space-y-3 rounded-2xl border-2 border-accent bg-accent-soft p-4 text-accent-dark"
        >
          <p className="text-lg font-bold">Credit Card Authorization Failed.</p>
          <div className="flex gap-3">
            <Button onClick={onTryAgain}>Try again</Button>
            <Button variant="secondary" onClick={onQuit}>
              Quit
            </Button>
          </div>
        </div>
      )
    case 'stock':
      return (
        <div
          role="alert"
          className="space-y-2 rounded-2xl border border-accent/40 bg-accent-soft p-4"
        >
          <p className="font-semibold text-accent-dark">
            Some items are no longer in stock in that quantity.
          </p>
          <ul className="list-disc pl-5">
            {problem.details.map((d) => {
              const name = cart.lines.find((l) => l.productId === d.productId)?.name ?? 'An item'
              return (
                <li key={d.productId}>
                  {name}: only {d.available ?? 0} available (you asked for {d.requested ?? '?'})
                </li>
              )
            })}
          </ul>
          <Link to="/cart" className="font-semibold text-primary underline">
            Back to cart
          </Link>
        </div>
      )
    case 'unavailable':
      return (
        <div
          role="alert"
          className="space-y-1 rounded-2xl border border-accent/40 bg-accent-soft p-4"
        >
          <p className="font-semibold text-accent-dark">Some items are no longer available.</p>
          <Link to="/cart" className="font-semibold text-primary underline">
            Back to cart
          </Link>
        </div>
      )
    case 'priceChanged':
      return (
        <div role="alert" className="rounded-2xl border border-meeple bg-meeple-soft p-4">
          <p className="font-semibold">
            Prices changed. Your total is now {formatCents(problem.to)} (was{' '}
            {formatCents(problem.from)}).
          </p>
          <p className="text-sm">Review your order and press Confirm order again to place it.</p>
        </div>
      )
    case 'message':
      return <FormAlert message={problem.text} />
  }
}

// ---------------------------------------------------------------- page

export function CheckoutPage() {
  useDocumentTitle('Checkout')
  const { user, isAuthenticated, isLoading } = useAuth()
  const cart = useCart()
  // Set once the order is in: the emptied cart must not bounce us to /cart on the way out.
  const [placed, setPlaced] = useState(false)

  if (placed) return null
  if (isLoading) return <CheckoutLoading />
  if (!isAuthenticated || !user) return <AuthGate />
  if (cart.isError && !cart.data) {
    return <ErrorState error={cart.error} onRetry={() => cart.refetch()} />
  }
  if (!cart.data) return <CheckoutLoading />
  if (cart.data.lines.length === 0) return <Navigate to="/cart" replace />
  return <CheckoutForm user={user} cart={cart.data} onPlaced={() => setPlaced(true)} />
}

function CheckoutLoading() {
  return (
    <div role="status" aria-label="Loading checkout" className="space-y-3">
      <Skeleton className="h-9 w-40" />
      <Skeleton className="h-40 w-full" />
      <Skeleton className="h-40 w-full" />
    </div>
  )
}
