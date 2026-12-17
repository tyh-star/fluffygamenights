const dateFormat = new Intl.DateTimeFormat('en-CA', {
  dateStyle: 'medium',
  timeZone: 'America/Toronto',
})

/** Format an ISO timestamp as a date in the store's time zone (America/Toronto), en-CA. */
export function formatDate(iso: string): string {
  return dateFormat.format(new Date(iso))
}
