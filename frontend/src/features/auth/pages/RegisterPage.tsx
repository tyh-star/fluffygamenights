import { zodResolver } from '@hookform/resolvers/zod'
import { useState } from 'react'
import { FormProvider, useForm, type Resolver } from 'react-hook-form'
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router'
import { toast } from 'sonner'
import { useDocumentTitle } from '../../../lib/useDocumentTitle'
import { Button, Card, Input } from '../../../ui'
import { useAuth } from '../useAuth'
import { AddressFields } from '../components/AddressFields'
import { BillingFields } from '../components/BillingFields'
import { CardFields } from '../components/CardFields'
import { FormAlert } from '../components/FormAlert'
import { safeNext } from '../redirect'
import {
  emptyAddress,
  emptyCard,
  registerSchema,
  type RegisterFormValues,
  type RegisterInput,
} from '../schemas'
import { applyApiError } from '../serverErrors'

export function RegisterPage() {
  useDocumentTitle('Create account')
  const { register: registerAccount, isAuthenticated } = useAuth()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const nextParam = params.get('next')
  const next = safeNext(nextParam)
  const [formError, setFormError] = useState<string | null>(null)

  const form = useForm<RegisterFormValues, unknown, RegisterInput>({
    // The schema is a discriminated union on billingSameAsShipping; the resolver's
    // generics can't express that against the flat form type, hence the cast.
    resolver: zodResolver(registerSchema) as unknown as Resolver<
      RegisterFormValues,
      unknown,
      RegisterInput
    >,
    defaultValues: {
      firstName: '',
      lastName: '',
      email: '',
      password: '',
      confirmPassword: '',
      shippingAddress: emptyAddress(),
      billingSameAsShipping: true,
      billingAddress: emptyAddress(),
      card: emptyCard(),
    },
  })
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = form

  if (isAuthenticated) return <Navigate to={next} replace />

  async function onSubmit(values: RegisterInput) {
    setFormError(null)
    // confirmPassword is client-only.
    const { confirmPassword: _confirm, ...body } = values
    try {
      const res = await registerAccount(body)
      toast.success(`Welcome, ${res.user.firstName}!`)
      navigate(next, { replace: true })
    } catch (e) {
      setFormError(applyApiError(e, setError, { fieldFor: { EMAIL_TAKEN: 'email' } }))
    }
  }

  const loginHref = nextParam ? `/login?next=${encodeURIComponent(next)}` : '/login'

  return (
    <Card className="mx-auto max-w-2xl">
      <h1 className="text-2xl font-bold">Create account</h1>
      <FormProvider {...form}>
        <form onSubmit={handleSubmit(onSubmit)} noValidate className="mt-5 space-y-6">
          <FormAlert message={formError} />
          <fieldset className="grid gap-4 sm:grid-cols-2">
            <legend className="mb-2 text-lg font-semibold">About you</legend>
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
            <Input
              className="sm:col-span-2"
              label="Email"
              type="email"
              autoComplete="email"
              error={errors.email?.message}
              {...register('email')}
            />
            <Input
              label="Password"
              type="password"
              autoComplete="new-password"
              hint="At least 8 characters."
              error={errors.password?.message}
              {...register('password')}
            />
            <Input
              label="Confirm password"
              type="password"
              autoComplete="new-password"
              error={errors.confirmPassword?.message}
              {...register('confirmPassword')}
            />
          </fieldset>

          <AddressFields prefix="shippingAddress" legend="Shipping address" />
          <BillingFields />

          <section aria-labelledby="card-heading" className="space-y-3">
            <h2 id="card-heading" className="text-lg font-semibold">
              Payment card <span className="text-sm font-normal text-ink-soft">(optional)</span>
            </h2>
            <CardFields />
          </section>

          <Button type="submit" size="lg" className="w-full" loading={isSubmitting}>
            Create account
          </Button>
        </form>
      </FormProvider>
      <p className="mt-4 text-center text-sm text-ink-soft">
        Already have an account?{' '}
        <Link to={loginHref} className="font-semibold text-primary hover:underline">
          Sign in
        </Link>
      </p>
    </Card>
  )
}
