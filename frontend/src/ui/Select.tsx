import { forwardRef, useId, type SelectHTMLAttributes } from 'react'
import { cx } from './cx'

export interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  label: string
  hideLabel?: boolean
  error?: string
}

/** Native <select> with theme styling; pass <option> children. */
export const Select = forwardRef<HTMLSelectElement, SelectProps>(function Select(
  { label, hideLabel, error, className, id, children, ...rest },
  ref,
) {
  const autoId = useId()
  const selectId = id ?? autoId
  const errorId = `${selectId}-error`
  return (
    <div className={className}>
      <label
        htmlFor={selectId}
        className={cx('mb-1 block text-sm font-medium', hideLabel && 'sr-only')}
      >
        {label}
      </label>
      <select
        ref={ref}
        id={selectId}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
        className={cx(
          'h-10 w-full rounded-xl border bg-paper px-3 text-base',
          error ? 'border-accent' : 'border-line',
        )}
        {...rest}
      >
        {children}
      </select>
      {error && (
        <p id={errorId} role="alert" className="mt-1 text-sm font-medium text-accent-dark">
          {error}
        </p>
      )}
    </div>
  )
})
