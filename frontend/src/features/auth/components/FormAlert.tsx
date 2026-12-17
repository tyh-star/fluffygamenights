/** Form-level error banner (announced to screen readers). */
export function FormAlert({ message }: { message?: string | null }) {
  if (!message) return null
  return (
    <p
      role="alert"
      className="rounded-xl border border-accent/40 bg-accent-soft px-3 py-2 text-sm font-medium text-accent-dark"
    >
      {message}
    </p>
  )
}
