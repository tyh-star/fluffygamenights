import { zodResolver } from '@hookform/resolvers/zod'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router'
import { messageForError } from '../../../api/errors'
import { useDocumentTitle } from '../../../lib/useDocumentTitle'
import { Button, Card, Input } from '../../../ui'
import { useAuth } from '../useAuth'
import { FormAlert } from '../components/FormAlert'
import { safeNext } from '../redirect'
import { loginSchema } from '../schemas'

interface LoginValues {
  email: string
  password: string
}

export function LoginPage() {
  useDocumentTitle('Sign in')
  const { login, isAuthenticated } = useAuth()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const nextParam = params.get('next')
  const next = safeNext(nextParam)
  const [formError, setFormError] = useState<string | null>(null)

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  })

  if (isAuthenticated) return <Navigate to={next} replace />

  async function onSubmit(values: LoginValues) {
    setFormError(null)
    try {
      await login(values)
      navigate(next, { replace: true })
    } catch (e) {
      setFormError(messageForError(e))
    }
  }

  const registerHref = nextParam ? `/register?next=${encodeURIComponent(next)}` : '/register'

  return (
    <Card className="mx-auto max-w-md">
      <h1 className="text-2xl font-bold">Sign in</h1>
      <form onSubmit={handleSubmit(onSubmit)} noValidate className="mt-5 space-y-4">
        <FormAlert message={formError} />
        <Input
          label="Email"
          type="email"
          autoComplete="email"
          error={errors.email?.message}
          {...register('email')}
        />
        <Input
          label="Password"
          type="password"
          autoComplete="current-password"
          error={errors.password?.message}
          {...register('password')}
        />
        <Button type="submit" className="w-full" loading={isSubmitting}>
          Sign in
        </Button>
      </form>
      <p className="mt-4 text-center text-sm text-ink-soft">
        New here?{' '}
        <Link to={registerHref} className="font-semibold text-primary hover:underline">
          Create an account
        </Link>
      </p>
    </Card>
  )
}
