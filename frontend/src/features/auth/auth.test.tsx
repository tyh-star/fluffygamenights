import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '../../test/render'
import { DEMO_EMAIL, DEMO_PASSWORD, ADMIN_EMAIL, ADMIN_PASSWORD } from '../../mocks/authDb'

const DEMO_TOKEN = 'mock-token-1'
const ADMIN_TOKEN = 'mock-token-2'

type User = ReturnType<typeof userEvent.setup>

async function signIn(user: User, email: string, password: string) {
  await user.type(await screen.findByLabelText('Email'), email)
  await user.type(screen.getByLabelText('Password'), password)
  await user.click(screen.getByRole('button', { name: 'Sign in' }))
}

async function fillAddress(user: User, legend: string) {
  const group = within(screen.getByRole('group', { name: legend }))
  await user.type(group.getByLabelText('Street address'), '1 Test Rd')
  await user.type(group.getByLabelText('City'), 'Ottawa')
  await user.selectOptions(group.getByLabelText('Province'), 'ON')
  await user.type(group.getByLabelText('Postal code'), 'k1a0b1')
}

async function fillRegister(user: User, email: string) {
  await user.type(screen.getByLabelText('First name'), 'Test')
  await user.type(screen.getByLabelText('Last name'), 'Person')
  await user.type(screen.getByLabelText('Email'), email)
  await user.type(screen.getByLabelText('Password'), 'password123')
  await user.type(screen.getByLabelText('Confirm password'), 'password123')
  await fillAddress(user, 'Shipping address')
}

describe('login', () => {
  it('signs in and shows the first name in the header', async () => {
    const user = userEvent.setup()
    const { router } = renderWithProviders({ route: '/login' })
    await signIn(user, DEMO_EMAIL, DEMO_PASSWORD)
    expect(await screen.findByText('Hi, Demo')).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/')
    expect(localStorage.getItem('fgn.token')).toBe(DEMO_TOKEN)
    // The guest cart is closed at login; the token addresses the user's cart from here on.
    expect(localStorage.getItem('fgn.cartId')).toBeNull()
  })

  it('shows a banner on wrong credentials', async () => {
    const user = userEvent.setup()
    renderWithProviders({ route: '/login' })
    await signIn(user, DEMO_EMAIL, 'nope-nope')
    expect(await screen.findByRole('alert')).toHaveTextContent('Wrong email or password.')
    expect(localStorage.getItem('fgn.token')).toBeNull()
  })

  it('validates empty fields and focuses the first invalid one', async () => {
    const user = userEvent.setup()
    renderWithProviders({ route: '/login' })
    await user.click(await screen.findByRole('button', { name: 'Sign in' }))
    const email = screen.getByLabelText('Email')
    expect(email).toHaveAccessibleDescription('Enter a valid email address')
    expect(email).toHaveFocus()
  })
})

describe('register', () => {
  it('shows validation errors and focuses the first invalid field', async () => {
    const user = userEvent.setup()
    renderWithProviders({ route: '/register' })
    await user.click(await screen.findByRole('button', { name: 'Create account' }))
    const first = screen.getByLabelText('First name')
    expect(first).toHaveAccessibleDescription('First name is required')
    expect(first).toHaveAttribute('aria-invalid', 'true')
    expect(first).toHaveFocus()
    expect(screen.getByLabelText('Email')).toHaveAccessibleDescription(
      'Enter a valid email address',
    )
    const shipping = within(screen.getByRole('group', { name: 'Shipping address' }))
    expect(shipping.getByLabelText('Province')).toHaveAccessibleDescription('Choose a province')
    expect(shipping.getByLabelText('Postal code')).toHaveAccessibleDescription(
      'Enter a valid postal code, like M5H 2N2',
    )
  })

  it('reveals billing fields and validates a partially filled card', async () => {
    const user = userEvent.setup()
    renderWithProviders({ route: '/register' })
    expect(screen.queryByRole('group', { name: 'Billing address' })).not.toBeInTheDocument()
    await user.click(await screen.findByLabelText('Billing same as shipping'))
    expect(screen.getByRole('group', { name: 'Billing address' })).toBeInTheDocument()
    expect(screen.getByText('Saved securely as a token; we never store your CVV.')).toBeVisible()

    await user.type(screen.getByLabelText('Card number'), '4242424242424241')
    await user.click(screen.getByRole('button', { name: 'Create account' }))
    expect(screen.getByLabelText('Card number')).toHaveAccessibleDescription(
      'That card number is not valid',
    )
    const billing = within(screen.getByRole('group', { name: 'Billing address' }))
    expect(billing.getByLabelText('Street address')).toHaveAccessibleDescription(
      'Street address is required',
    )
  })

  it('flags mismatched passwords', async () => {
    const user = userEvent.setup()
    renderWithProviders({ route: '/register' })
    await user.type(await screen.findByLabelText('Password'), 'password123')
    await user.type(screen.getByLabelText('Confirm password'), 'different1')
    await user.click(screen.getByRole('button', { name: 'Create account' }))
    expect(screen.getByLabelText('Confirm password')).toHaveAccessibleDescription(
      'Passwords do not match',
    )
  })

  it('shows EMAIL_TAKEN on the email field and focuses it', async () => {
    const user = userEvent.setup()
    renderWithProviders({ route: '/register' })
    await screen.findByLabelText('First name')
    await fillRegister(user, DEMO_EMAIL)
    await user.click(screen.getByRole('button', { name: 'Create account' }))
    const email = screen.getByLabelText('Email')
    await waitFor(() =>
      expect(email).toHaveAccessibleDescription('An account with that email already exists.'),
    )
    expect(email).toHaveFocus()
  })

  it('creates the account, welcomes the user and honours ?next', async () => {
    const user = userEvent.setup()
    const { router } = renderWithProviders({ route: '/register?next=%2Fcatalog' })
    await screen.findByLabelText('First name')
    await fillRegister(user, 'new@example.com')
    await user.type(screen.getByLabelText('Card number'), '5555 5555 5555 4444')
    await user.type(screen.getByLabelText('Expiry month (MM)'), '12')
    await user.type(screen.getByLabelText('Expiry year (YY)'), '30')
    await user.type(screen.getByLabelText('CVV'), '123')
    await user.click(screen.getByRole('button', { name: 'Create account' }))
    expect(await screen.findByText('Welcome, Test!')).toBeInTheDocument()
    expect(await screen.findByText('Hi, Test')).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/catalog')
  })

  it('ignores an off-site ?next', async () => {
    const user = userEvent.setup()
    const { router } = renderWithProviders({ route: '/login?next=%2F%2Fevil.example' })
    await signIn(user, DEMO_EMAIL, DEMO_PASSWORD)
    await screen.findByText('Hi, Demo')
    expect(router.state.location.pathname).toBe('/')
  })
})

describe('route guards', () => {
  it('redirects /account to login with ?next and returns after sign-in', async () => {
    const user = userEvent.setup()
    const { router } = renderWithProviders({ route: '/account' })
    await screen.findByRole('heading', { name: 'Sign in' })
    expect(router.state.location.pathname).toBe('/login')
    expect(router.state.location.search).toBe('?next=%2Faccount')

    await signIn(user, DEMO_EMAIL, DEMO_PASSWORD)
    expect(await screen.findByRole('heading', { name: 'My account' })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/account')
  })

  it('drops a dead token on 401 and sends the visitor to sign in', async () => {
    localStorage.setItem('fgn.token', 'garbage')
    const { router } = renderWithProviders({ route: '/account' })
    await waitFor(() => expect(router.state.location.pathname).toBe('/login'))
    expect(localStorage.getItem('fgn.token')).toBeNull()
    expect(screen.getByRole('link', { name: 'Sign in' })).toBeInTheDocument()
  })

  it('shows a 403-style page to non-admins on /admin', async () => {
    localStorage.setItem('fgn.token', DEMO_TOKEN)
    renderWithProviders({ route: '/admin' })
    expect(await screen.findByText("You don't have access to that page.")).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Admin' })).not.toBeInTheDocument()
  })

  it('lets admins into /admin and shows the header link', async () => {
    const user = userEvent.setup()
    renderWithProviders({ route: '/login?next=%2Fadmin' })
    await signIn(user, ADMIN_EMAIL, ADMIN_PASSWORD)
    expect(await screen.findByRole('heading', { name: 'Admin' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Admin' })).toHaveAttribute('href', '/admin')
  })
})

describe('profile', () => {
  beforeEach(() => localStorage.setItem('fgn.token', DEMO_TOKEN))

  it('shows details with a masked card', async () => {
    renderWithProviders({ route: '/account' })
    expect(await screen.findByText('Visa •••• 4242 exp 08/28')).toBeInTheDocument()
    expect(screen.getByText(/100 Queen St W/)).toBeInTheDocument()
    expect(screen.getByText('Same as shipping')).toBeInTheDocument()
  })

  it('saves an edited name and updates the header', async () => {
    const user = userEvent.setup()
    renderWithProviders({ route: '/account' })
    await user.click(await screen.findByRole('button', { name: 'Edit details' }))
    const first = screen.getByLabelText('First name')
    await user.clear(first)
    await user.type(first, 'Dana')
    await user.click(screen.getByRole('button', { name: 'Save changes' }))
    expect(await screen.findByText('Hi, Dana')).toBeInTheDocument()
    expect(await screen.findByRole('heading', { name: 'Dana Customer' })).toBeInTheDocument()
  })

  it('replaces the card and shows only the summary', async () => {
    const user = userEvent.setup()
    renderWithProviders({ route: '/account' })
    await user.click(await screen.findByRole('button', { name: 'Edit details' }))
    expect(screen.queryByLabelText('Card number')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Replace card' }))
    await user.type(screen.getByLabelText('Card number'), '5555555555554444')
    await user.type(screen.getByLabelText('Expiry month (MM)'), '11')
    await user.type(screen.getByLabelText('Expiry year (YY)'), '31')
    await user.type(screen.getByLabelText('CVV'), '999')
    await user.click(screen.getByRole('button', { name: 'Save changes' }))
    expect(await screen.findByText('Mastercard •••• 4444 exp 11/31')).toBeInTheDocument()
  })

  it('rejects an invalid edit with a focused field error', async () => {
    const user = userEvent.setup()
    renderWithProviders({ route: '/account' })
    await user.click(await screen.findByRole('button', { name: 'Edit details' }))
    const postal = within(screen.getByRole('group', { name: 'Shipping address' })).getByLabelText(
      'Postal code',
    )
    await user.clear(postal)
    await user.type(postal, '12345')
    await user.click(screen.getByRole('button', { name: 'Save changes' }))
    expect(postal).toHaveAccessibleDescription('Enter a valid postal code, like M5H 2N2')
    expect(postal).toHaveFocus()
  })

  it('moves between tabs with the arrow keys', async () => {
    const user = userEvent.setup()
    renderWithProviders({ route: '/account' })
    const details = await screen.findByRole('tab', { name: 'Details' })
    expect(details).toHaveAttribute('aria-selected', 'true')
    details.focus()
    await user.keyboard('{ArrowRight}')
    const password = screen.getByRole('tab', { name: 'Password' })
    expect(password).toHaveAttribute('aria-selected', 'true')
    expect(password).toHaveFocus()
    expect(screen.getByRole('tabpanel')).toHaveAccessibleName('Password')
  })

  it('shows the wishlist placeholder', async () => {
    const user = userEvent.setup()
    renderWithProviders({ route: '/account' })
    await user.click(await screen.findByRole('tab', { name: 'Wishlist' }))
    expect(screen.getByText('Coming soon')).toBeInTheDocument()
  })
})

describe('change password', () => {
  beforeEach(() => localStorage.setItem('fgn.token', DEMO_TOKEN))

  async function openPasswordTab(user: User) {
    renderWithProviders({ route: '/account?tab=password' })
    await screen.findByRole('heading', { name: 'Change password' })
    void user
  }

  it('shows a field error when the current password is wrong', async () => {
    const user = userEvent.setup()
    await openPasswordTab(user)
    await user.type(screen.getByLabelText('Current password'), 'wrong-wrong')
    await user.type(screen.getByLabelText('New password'), 'brandnew123')
    await user.type(screen.getByLabelText('Confirm new password'), 'brandnew123')
    await user.click(screen.getByRole('button', { name: 'Update password' }))
    const field = screen.getByLabelText('Current password')
    await waitFor(() => expect(field).toHaveAccessibleDescription('Current password is incorrect.'))
    expect(field).toHaveFocus()
  })

  it('changes the password so the new one works for login', async () => {
    const user = userEvent.setup()
    await openPasswordTab(user)
    await user.type(screen.getByLabelText('Current password'), DEMO_PASSWORD)
    await user.type(screen.getByLabelText('New password'), 'brandnew123')
    await user.type(screen.getByLabelText('Confirm new password'), 'brandnew123')
    await user.click(screen.getByRole('button', { name: 'Update password' }))
    expect(await screen.findByText('Password updated')).toBeInTheDocument()
    expect(screen.getByLabelText('Current password')).toHaveValue('')

    const res = await fetch(`${location.origin}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: DEMO_EMAIL, password: 'brandnew123' }),
    })
    expect(res.status).toBe(200)
  })
})

describe('orders', () => {
  beforeEach(() => localStorage.setItem('fgn.token', DEMO_TOKEN))

  it('lists the three seeded orders, newest first, and opens the detail', async () => {
    const user = userEvent.setup()
    const { router } = renderWithProviders({ route: '/account?tab=orders' })
    const links = await screen.findAllByRole('link', { name: /FGN-/ })
    expect(links).toHaveLength(3)
    expect(links.map((l) => l.textContent?.match(/FGN-\d+/)?.[0])).toEqual([
      'FGN-100042',
      'FGN-100041',
      'FGN-100040',
    ])
    const newest = links[0]
    expect(newest).toHaveAttribute('href', '/account/orders/3')
    expect(newest).toHaveTextContent('Placed')
    expect(newest).toHaveTextContent('1 item')
    expect(newest).toHaveTextContent('$67.79')
    // 02:30Z on Nov 28 is still the 27th in Toronto.
    expect(newest).toHaveTextContent(/27/)

    expect(links[1]).toHaveTextContent('Shipped')
    expect(links[1]).toHaveTextContent('3 items')
    expect(links[2]).toHaveTextContent('Delivered')

    await user.click(links[1])
    expect(await screen.findByRole('heading', { name: /FGN-100041/ })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/account/orders/2')
  })

  it('shows the full order: items, totals, addresses, payment', async () => {
    renderWithProviders({ route: '/account/orders/2' })
    expect(await screen.findByRole('heading', { name: /FGN-100041/ })).toBeInTheDocument()
    const table = screen.getByRole('table')
    expect(within(table).getByRole('rowheader', { name: /Wingspan/ })).toBeInTheDocument()
    expect(within(table).getByRole('rowheader', { name: /Azul/ })).toBeInTheDocument()
    // subtotal 7999 + 2*4999, discount 500, 13% tax on 17497
    expect(screen.getByText('Subtotal').nextSibling).toHaveTextContent('$179.97')
    expect(screen.getByText('Discount').nextSibling).toHaveTextContent('$5.00')
    expect(screen.getByText(/^Tax \(ON 13%\)/).nextSibling).toHaveTextContent('$22.75')
    expect(screen.getAllByText('Total').at(-1)?.nextSibling).toHaveTextContent('$197.72')
    expect(screen.getByRole('heading', { name: 'Shipping address' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Billing address' })).toBeInTheDocument()
    expect(screen.getByText('Visa ending 4242')).toBeInTheDocument()
    expect(screen.getByText('txn_mock_100041')).toBeInTheDocument()
    expect(screen.getByText('Shipped')).toBeInTheDocument()
  })

  it('shows not-found for an order that is not yours or does not exist', async () => {
    localStorage.setItem('fgn.token', ADMIN_TOKEN) // admin owns none of the seeded orders
    renderWithProviders({ route: '/account/orders/1' })
    expect(await screen.findByText('Page not found')).toBeInTheDocument()
  })
})

describe('sign out', () => {
  it('clears the token, user data and returns home', async () => {
    const user = userEvent.setup()
    localStorage.setItem('fgn.token', DEMO_TOKEN)
    localStorage.setItem('fgn.cartId', 'abc')
    const { router, queryClient } = renderWithProviders({ route: '/account?tab=orders' })
    await screen.findAllByRole('link', { name: /FGN-/ })

    await user.click(screen.getByRole('button', { name: 'Sign out' }))
    expect(await screen.findByText('Signed out')).toBeInTheDocument()
    expect(await screen.findByRole('link', { name: 'Sign in' })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/')
    expect(localStorage.getItem('fgn.token')).toBeNull()
    expect(localStorage.getItem('fgn.cartId')).toBeNull()
    expect(queryClient.getQueryData(['me'])).toBeUndefined()
    expect(queryClient.getQueryCache().findAll({ queryKey: ['me', 'orders'] })).toHaveLength(0)

    // Guarded pages are closed again.
    await router.navigate('/account')
    await waitFor(() => expect(router.state.location.pathname).toBe('/login'))
  })
})
