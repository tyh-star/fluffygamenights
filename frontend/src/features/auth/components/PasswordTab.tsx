import { zodResolver } from '@hookform/resolvers/zod'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { Button, Card, Input } from '../../../ui'
import { useChangePassword } from '../api'
import { changePasswordSchema, type ChangePasswordFormValues } from '../schemas'
import { applyApiError } from '../serverErrors'
import { FormAlert } from './FormAlert'

const EMPTY: ChangePasswordFormValues = {
  currentPassword: '',
  newPassword: '',
  confirmPassword: '',
}

export function PasswordTab() {
  const changePassword = useChangePassword()
  const [formError, setFormError] = useState<string | null>(null)
  const {
    register,
    handleSubmit,
    setError,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<ChangePasswordFormValues>({
    resolver: zodResolver(changePasswordSchema),
    defaultValues: EMPTY,
  })

  async function onSubmit({ currentPassword, newPassword }: ChangePasswordFormValues) {
    setFormError(null)
    try {
      await changePassword.mutateAsync({ currentPassword, newPassword })
      toast.success('Password updated')
      reset(EMPTY)
    } catch (e) {
      setFormError(
        applyApiError(e, setError, {
          messages: { currentPassword: 'Current password is incorrect.' },
        }),
      )
    }
  }

  return (
    <Card className="max-w-md">
      <h2 className="text-xl font-semibold">Change password</h2>
      <form onSubmit={handleSubmit(onSubmit)} noValidate className="mt-5 space-y-4">
        <FormAlert message={formError} />
        <Input
          label="Current password"
          type="password"
          autoComplete="current-password"
          error={errors.currentPassword?.message}
          {...register('currentPassword')}
        />
        <Input
          label="New password"
          type="password"
          autoComplete="new-password"
          hint="At least 8 characters."
          error={errors.newPassword?.message}
          {...register('newPassword')}
        />
        <Input
          label="Confirm new password"
          type="password"
          autoComplete="new-password"
          error={errors.confirmPassword?.message}
          {...register('confirmPassword')}
        />
        <Button type="submit" loading={isSubmitting}>
          Update password
        </Button>
      </form>
    </Card>
  )
}
