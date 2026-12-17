import type { FieldValues, Path, UseFormSetError } from 'react-hook-form'
import { ApiError, messageForError } from '../../api/errors'

interface ApplyOptions<T extends FieldValues> {
  /** Redirect an error code to a field, e.g. `{ EMAIL_TAKEN: 'email' }`. */
  fieldFor?: Partial<Record<string, Path<T>>>
  /** Friendlier text for specific server-reported fields. */
  messages?: Partial<Record<string, string>>
}

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/**
 * Maps an API error onto form fields (server detail `field` uses the same dotted
 * paths as the form). Focuses the first affected field. Returns the text for a
 * form-level banner, or null when everything was attached to a field.
 */
export function applyApiError<T extends FieldValues>(
  error: unknown,
  setError: UseFormSetError<T>,
  { fieldFor = {}, messages = {} }: ApplyOptions<T> = {},
): string | null {
  if (!(error instanceof ApiError)) return messageForError(error)

  const targets = new Map<string, string>()
  const direct = fieldFor[error.code]
  if (direct) targets.set(direct, messageForError(error))
  for (const d of error.details) {
    if (d.field && !targets.has(d.field)) {
      targets.set(d.field, messages[d.field] ?? capitalize(d.issue))
    }
  }
  if (targets.size === 0) return messageForError(error)

  let first = true
  for (const [field, message] of targets) {
    setError(field as Path<T>, { type: 'server', message }, { shouldFocus: first })
    first = false
  }
  return null
}
