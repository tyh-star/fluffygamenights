/** A route id as a number, or NaN when it is not a whole number. */
export const toId = (raw: string | undefined) => (/^\d+$/.test(raw ?? '') ? Number(raw) : NaN)
