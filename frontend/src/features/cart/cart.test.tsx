import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { apiUrl } from '../../api/client'
import { seedBundle } from '../../mocks/cartDb'
import { findProduct } from '../../mocks/db'
import { server } from '../../mocks/server'
import { renderWithProviders } from '../../test/render'

const TOKEN = 'mock-token-1' // demo@fgn.local / password123: saved ON address and Visa 4242

type User = ReturnType<typeof userEvent.setup>

/** Sign in without going through the form. */
const signedIn = () => localStorage.setItem('fgn.token', TOKEN)

/** Put units straight into the demo user's server-side cart. */
async function seedUserCart(productId: number, qty: number) {
  const res = await fetch(apiUrl('/cart/items'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${TOKEN}` },
    body: JSON.stringify({ productId, qty }),
  })
  expect(res.status).toBe(200)
}

const lineOf = (name: string) => {
  const li = screen.getByRole('link', { name }).closest('li')
  if (!li) throw new Error(`no cart line for ${name}`)
  return within(li)
}

const summary = () => within(screen.getByRole('complementary', { name: 'Order summary' }))

async function fillNewCard(user: User, number: string) {
  await user.click(screen.getByRole('radio', { name: 'Use a different card this time' }))
  await user.type(screen.getByLabelText('Name on card'), 'Demo Customer')
  await user.type(screen.getByLabelText('Card number'), number)
  await user.type(screen.getByLabelText('Expiry month (MM)'), '12')
  await user.type(screen.getByLabelText('Expiry year (YY)'), '31')
  await user.type(screen.getByLabelText('CVV'), '123')
}

async function signInOnPage(user: User) {
  await user.type(await screen.findByLabelText('Email'), 'demo@fgn.local')
  await user.type(screen.getByLabelText('Password'), 'password123')
  await user.click(within(screen.getByRole('main')).getByRole('button', { name: 'Sign in' }))
}

describe('cart badge and add to cart', () => {
  it('starts at 0 and counts units after a guest adds from the product page', async () => {
    const user = userEvent.setup()
    renderWithProviders({ route: '/products/1' })
    expect(await screen.findByRole('link', { name: 'Cart, 0 items' })).toBeInTheDocument()
    await user.click(await screen.findByRole('button', { name: 'Increase quantity' }))
    await user.click(screen.getByRole('button', { name: 'Add to cart' }))
    expect(await screen.findByText('Added 2 × Catan to cart')).toBeInTheDocument()
    expect(await screen.findByRole('link', { name: 'Cart, 2 items' })).toBeInTheDocument()
    expect(localStorage.getItem('fgn.cartId')).toMatch(/^[0-9a-f-]{36}$/)
  })

  it('replaces a stale guest cart id with a fresh cart and still adds', async () => {
    const stale = crypto.randomUUID()
    localStorage.setItem('fgn.cartId', stale)
    const user = userEvent.setup()
    renderWithProviders({ route: '/products/1' })
    await user.click(await screen.findByRole('button', { name: 'Add to cart' }))
    expect(await screen.findByRole('link', { name: 'Cart, 1 items' })).toBeInTheDocument()
    const now = localStorage.getItem('fgn.cartId')
    expect(now).toMatch(/^[0-9a-f-]{36}$/)
    expect(now).not.toBe(stale)
  })

  it('forgets a stale guest cart id when opening the cart page', async () => {
    localStorage.setItem('fgn.cartId', crypto.randomUUID())
    renderWithProviders({ route: '/cart' })
    expect(await screen.findByText('Your cart is empty')).toBeInTheDocument()
    await waitFor(() => expect(localStorage.getItem('fgn.cartId')).toBeNull())
  })
})

describe('cart page', () => {
  it('shows the empty state with a way back to browsing', async () => {
    renderWithProviders({ route: '/cart' })
    expect(await screen.findByText('Your cart is empty')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Browse games' })).toHaveAttribute('href', '/catalog')
  })

  it('re-renders totals from each server response (13% ON tax, half-up)', async () => {
    signedIn()
    await seedUserCart(1, 1) // Catan $54.99
    const user = userEvent.setup()
    renderWithProviders({ route: '/cart' })
    expect(await screen.findByRole('link', { name: 'Catan' })).toBeInTheDocument()
    expect(summary().getByText('Est. tax (ON)').nextSibling).toHaveTextContent('$7.15')
    expect(summary().getByText('Total').nextSibling).toHaveTextContent('$62.14')

    await user.click(lineOf('Catan').getByRole('button', { name: 'Increase quantity' }))
    // 2 x 5499 = 10998; tax 1429.74 -> 1430; total 12428
    await waitFor(() =>
      expect(summary().getByText('Subtotal').nextSibling).toHaveTextContent('$109.98'),
    )
    expect(summary().getByText('Est. tax (ON)').nextSibling).toHaveTextContent('$14.30')
    expect(summary().getByText('Total').nextSibling).toHaveTextContent('$124.28')
    expect(screen.getByRole('link', { name: 'Cart, 2 items' })).toBeInTheDocument()
    expect(lineOf('Catan').getByRole('spinbutton')).toHaveValue(2)
  })

  it('keeps the old quantity and says "Only N left" when the server refuses', async () => {
    signedIn()
    await seedUserCart(19, 1) // Gloomhaven: stock 3
    const user = userEvent.setup()
    renderWithProviders({ route: '/cart' })
    await screen.findByRole('link', { name: 'Gloomhaven: Jaws of the Lion' })
    findProduct(19)!.stock = 1 // sells down after the page loaded
    const line = lineOf('Gloomhaven: Jaws of the Lion')
    await user.click(line.getByRole('button', { name: 'Increase quantity' }))
    expect(await line.findByText('Only 1 left')).toBeInTheDocument()
    expect(line.getByRole('spinbutton')).toHaveValue(1)
    expect(summary().getByText('Subtotal').nextSibling).toHaveTextContent('$69.99')
  })

  it('removes a line and falls back to the empty state', async () => {
    signedIn()
    await seedUserCart(1, 1)
    const user = userEvent.setup()
    renderWithProviders({ route: '/cart' })
    await screen.findByRole('link', { name: 'Catan' })
    await user.click(screen.getByRole('button', { name: 'Remove Catan' }))
    expect(await screen.findByText('Your cart is empty')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Cart, 0 items' })).toBeInTheDocument()
  })

  it('greys out unavailable lines and blocks checkout until they are removed', async () => {
    signedIn()
    await seedUserCart(1, 1)
    await seedUserCart(2, 1)
    findProduct(2)!.active = false
    const user = userEvent.setup()
    renderWithProviders({ route: '/cart' })
    await screen.findByRole('link', { name: 'Ticket to Ride' })
    expect(screen.getByText('No longer available — remove to continue')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Checkout' })).toBeDisabled()
    // Unavailable lines are not charged for.
    expect(summary().getByText('Subtotal').nextSibling).toHaveTextContent('$54.99')

    await user.click(screen.getByRole('button', { name: 'Remove Ticket to Ride' }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Checkout' })).toBeEnabled())
  })

  it('groups bundle lines under a "Bundle −$X" heading', async () => {
    signedIn()
    seedBundle({ userId: 1 }, 'b1', [
      [5, 1],
      [6, 2],
    ])
    renderWithProviders({ route: '/cart' })
    const group = await screen.findByRole('group', { name: 'Bundle' })
    expect(within(group).getByText('Bundle −$17.99')).toBeInTheDocument()
    expect(within(group).getByRole('link', { name: 'Wingspan' })).toBeInTheDocument()
    expect(within(group).getByRole('link', { name: 'Azul' })).toBeInTheDocument()
    expect(summary().getByText('Discount').nextSibling).toHaveTextContent('$17.99')
  })

  it('"Continue shopping" returns to the last catalog view', async () => {
    const user = userEvent.setup()
    renderWithProviders({ route: '/catalog?category=family' })
    await user.click(await screen.findByRole('link', { name: 'Cart, 0 items' }))
    await screen.findByText('Your cart is empty')
    expect(screen.getByRole('link', { name: 'Browse games' })).toHaveAttribute(
      'href',
      '/catalog?category=family',
    )
  })
})

describe('checkout gate and cart merge', () => {
  it('guest signs in at the gate and arrives at checkout with the merged cart', async () => {
    const user = userEvent.setup()
    const { router } = renderWithProviders({ route: '/products/1' })
    await user.click(await screen.findByRole('button', { name: 'Add to cart' }))
    await screen.findByRole('link', { name: 'Cart, 1 items' })

    await router.navigate('/checkout')
    const main = within(await screen.findByRole('main'))
    expect(await main.findByRole('link', { name: 'Sign in' })).toHaveAttribute(
      'href',
      '/login?next=/checkout',
    )
    expect(main.getByRole('link', { name: 'Create account' })).toHaveAttribute(
      'href',
      '/register?next=/checkout',
    )
    await user.click(main.getByRole('link', { name: 'Sign in' }))
    await signInOnPage(user)

    expect(await screen.findByRole('button', { name: 'Confirm order' })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/checkout')
    const review = within(screen.getByRole('complementary', { name: 'Order review' }))
    expect(review.getByText(/Catan/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Cart, 1 items' })).toBeInTheDocument()
    expect(localStorage.getItem('fgn.cartId')).toBeNull()
  })

  it('tells the user what changed when the merge capped a quantity', async () => {
    await seedUserCart(19, 2) // account already holds 2 of 3 in stock
    const user = userEvent.setup()
    const { router } = renderWithProviders({ route: '/products/19' })
    await user.click(await screen.findByRole('button', { name: 'Increase quantity' }))
    await user.click(screen.getByRole('button', { name: 'Increase quantity' }))
    await user.click(screen.getByRole('button', { name: 'Add to cart' })) // guest cart: 3
    await screen.findByRole('link', { name: 'Cart, 3 items' })

    await router.navigate('/login')
    await signInOnPage(user)
    expect(
      await screen.findByText('Gloomhaven: Jaws of the Lion: quantity reduced to 3 (stock)'),
    ).toBeInTheDocument()
    expect(await screen.findByRole('link', { name: 'Cart, 3 items' })).toBeInTheDocument()
  })

  it('sends an empty cart back to /cart', async () => {
    signedIn()
    const { router } = renderWithProviders({ route: '/checkout' })
    await waitFor(() => expect(router.state.location.pathname).toBe('/cart'))
    expect(await screen.findByText('Your cart is empty')).toBeInTheDocument()
  })
})

describe('checkout', () => {
  it('places an order with the saved address and card', async () => {
    signedIn()
    await seedUserCart(1, 2)
    const user = userEvent.setup()
    const { router } = renderWithProviders({ route: '/checkout' })

    expect(await screen.findByText('Visa •••• 4242 exp 08/28')).toBeInTheDocument()
    expect(screen.getByText(/100 Queen St W/)).toBeInTheDocument()
    expect(
      screen.getByText('Final tax is calculated for your shipping province.'),
    ).toBeInTheDocument()
    expect(screen.queryByLabelText('Save these as my defaults')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Confirm order' }))

    expect(
      await screen.findByRole('heading', { name: 'Thanks, Demo! Order FGN-100043 is placed' }),
    ).toBeInTheDocument()
    expect(router.state.location.pathname).toMatch(/^\/checkout\/confirmation\/\d+$/)
    expect(screen.getByText('Visa •••• 4242')).toBeInTheDocument()
    expect(screen.getByText(/Toronto, Ontario/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Cart, 0 items' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Continue shopping' })).toHaveAttribute(
      'href',
      '/catalog',
    )

    // In order history, and the product page shows the reduced stock (34 - 2).
    await user.click(screen.getByRole('link', { name: 'View order in your account' }))
    expect(await screen.findByRole('heading', { name: /FGN-100043/ })).toBeInTheDocument()
    await router.navigate('/account?tab=orders')
    expect(await screen.findByRole('link', { name: /FGN-100043/ })).toBeInTheDocument()
    await router.navigate('/products/1')
    expect(await screen.findByText('32 left')).toBeInTheDocument()
  })

  it('offers "save as defaults" only for temporary details and saves a new card', async () => {
    signedIn()
    await seedUserCart(1, 1)
    const user = userEvent.setup()
    renderWithProviders({ route: '/checkout' })
    await screen.findByRole('button', { name: 'Confirm order' })
    await fillNewCard(user, '5555555555554444')
    await user.click(screen.getByLabelText('Save these as my defaults'))
    await user.click(screen.getByRole('button', { name: 'Confirm order' }))
    expect(await screen.findByText('Mastercard •••• 4444')).toBeInTheDocument()
    const me = await (
      await fetch(apiUrl('/me'), { headers: { Authorization: `Bearer ${TOKEN}` } })
    ).json()
    expect(me.card).toMatchObject({ brand: 'MASTERCARD', last4: '4444' })
  })

  it('validates a different shipping address before sending anything', async () => {
    signedIn()
    await seedUserCart(1, 1)
    const user = userEvent.setup()
    renderWithProviders({ route: '/checkout' })
    await user.click(
      await screen.findByRole('radio', { name: 'Use a different address this time' }),
    )
    await user.click(screen.getByRole('button', { name: 'Confirm order' }))
    expect(await screen.findByText('Street address is required')).toBeInTheDocument()
    expect(await screen.findByText('Choose a province')).toBeInTheDocument()
  })

  it('declined card: shows the alert, Try again reopens payment, a good card succeeds', async () => {
    signedIn()
    await seedUserCart(1, 1)
    const user = userEvent.setup()
    renderWithProviders({ route: '/checkout' })
    await screen.findByRole('button', { name: 'Confirm order' })
    await fillNewCard(user, '4000000000000002')
    await user.click(screen.getByRole('button', { name: 'Confirm order' }))

    const alert = await screen.findByRole('alert', { name: '' })
    expect(alert).toHaveTextContent('Credit Card Authorization Failed.')
    expect(findProduct(1)!.stock).toBe(34) // nothing charged or sold

    await user.click(within(alert).getByRole('button', { name: 'Try again' }))
    expect(screen.queryByText('Credit Card Authorization Failed.')).not.toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Payment' })).toHaveFocus()
    const number = screen.getByLabelText('Card number')
    await user.clear(number)
    await user.type(number, '4242424242424242')
    await user.click(screen.getByRole('button', { name: 'Confirm order' }))
    expect(await screen.findByRole('heading', { name: /is placed/ })).toBeInTheDocument()
    expect(findProduct(1)!.stock).toBe(33)
  })

  it('declined with the saved card switches to a new-card form on Try again; Quit goes to the cart', async () => {
    signedIn()
    await seedUserCart(1, 1)
    // A saved card that always declines.
    await fetch(apiUrl('/me'), {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${TOKEN}` },
      body: JSON.stringify({
        firstName: 'Demo',
        lastName: 'Customer',
        shippingAddress: {
          street: '100 Queen St W',
          city: 'Toronto',
          province: 'ON',
          postal: 'M5H 2N2',
        },
        billingSameAsShipping: true,
        card: { number: '4000000000000002', expMonth: 12, expYear: 2031, cvv: '123' },
      }),
    })
    const user = userEvent.setup()
    const { router } = renderWithProviders({ route: '/checkout' })
    await user.click(await screen.findByRole('button', { name: 'Confirm order' }))
    const alert = await screen.findByRole('alert', { name: '' })
    expect(alert).toHaveTextContent('Credit Card Authorization Failed.')

    await user.click(within(alert).getByRole('button', { name: 'Try again' }))
    expect(await screen.findByLabelText('Card number')).toBeInTheDocument()

    await user.type(screen.getByLabelText('Name on card'), 'Demo')
    await user.type(screen.getByLabelText('Card number'), '4000000000000002')
    await user.type(screen.getByLabelText('Expiry month (MM)'), '12')
    await user.type(screen.getByLabelText('Expiry year (YY)'), '31')
    await user.type(screen.getByLabelText('CVV'), '123')
    await user.click(screen.getByRole('button', { name: 'Confirm order' }))
    const again = await screen.findByRole('alert', { name: '' })
    await user.click(within(again).getByRole('button', { name: 'Quit' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/cart'))
    expect(await screen.findByRole('link', { name: 'Catan' })).toBeInTheDocument() // cart kept
  })

  it('PRICE_CHANGED: shows the new total and a second confirm succeeds', async () => {
    signedIn()
    await seedUserCart(1, 1)
    const user = userEvent.setup()
    renderWithProviders({ route: '/checkout' })
    await screen.findByRole('button', { name: 'Confirm order' })
    findProduct(1)!.priceCents = 5999 // changes after the page loaded

    await user.click(screen.getByRole('button', { name: 'Confirm order' }))
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Prices changed. Your total is now $67.79 (was $62.14).')
    const review = within(screen.getByRole('complementary', { name: 'Order review' }))
    expect(review.getByText('Total').nextSibling).toHaveTextContent('$67.79')

    await user.click(screen.getByRole('button', { name: 'Confirm order' }))
    expect(await screen.findByRole('heading', { name: /is placed/ })).toBeInTheDocument()
    expect(await screen.findByText('$67.79')).toBeInTheDocument()
  })

  it('INSUFFICIENT_STOCK: lists the product and links back to the cart', async () => {
    signedIn()
    await seedUserCart(19, 3)
    const user = userEvent.setup()
    renderWithProviders({ route: '/checkout' })
    await screen.findByRole('button', { name: 'Confirm order' })
    findProduct(19)!.stock = 1
    await user.click(screen.getByRole('button', { name: 'Confirm order' }))
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Gloomhaven: Jaws of the Lion: only 1 available')
    expect(within(alert).getByRole('link', { name: 'Back to cart' })).toHaveAttribute(
      'href',
      '/cart',
    )
    expect(findProduct(19)!.stock).toBe(1) // nothing sold
  })

  it('reuses the Idempotency-Key for an identical retry after a network error', async () => {
    signedIn()
    await seedUserCart(1, 1)
    const keys: string[] = []
    let first = true
    server.use(
      http.post('/api/checkout', ({ request }) => {
        keys.push(request.headers.get('Idempotency-Key') ?? '')
        if (first) {
          first = false
          return HttpResponse.error()
        }
        return undefined // fall through to the default handler
      }),
    )
    const user = userEvent.setup()
    renderWithProviders({ route: '/checkout' })
    await user.click(await screen.findByRole('button', { name: 'Confirm order' }))
    expect(await screen.findByText(/couldn't reach the server/i)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Confirm order' }))
    expect(await screen.findByRole('heading', { name: /is placed/ })).toBeInTheDocument()
    expect(keys).toHaveLength(2)
    expect(keys[0]).toMatch(/^[0-9a-f-]{36}$/)
    expect(keys[1]).toBe(keys[0])
  })

  it('uses a new Idempotency-Key once the payment details are edited', async () => {
    signedIn()
    await seedUserCart(1, 1)
    const keys: string[] = []
    server.use(
      http.post('/api/checkout', ({ request }) => {
        keys.push(request.headers.get('Idempotency-Key') ?? '')
        return undefined
      }),
    )
    const user = userEvent.setup()
    renderWithProviders({ route: '/checkout' })
    await screen.findByRole('button', { name: 'Confirm order' })
    await fillNewCard(user, '4000000000000002')
    await user.click(screen.getByRole('button', { name: 'Confirm order' }))
    await user.click(await screen.findByRole('button', { name: 'Try again' }))
    const number = screen.getByLabelText('Card number')
    await user.clear(number)
    await user.type(number, '4242424242424242')
    await user.click(screen.getByRole('button', { name: 'Confirm order' }))
    await screen.findByRole('heading', { name: /is placed/ })
    expect(keys).toHaveLength(2)
    expect(keys[1]).not.toBe(keys[0])
  })
})
