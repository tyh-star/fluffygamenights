import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '../../test/render'

beforeEach(() => localStorage.setItem('fgn.token', 'mock-token-2'))

describe('admin sales', () => {
  it('lists orders and filters them by product', async () => {
    const user = userEvent.setup()
    renderWithProviders({ route: '/admin' })
    expect(await screen.findByRole('link', { name: 'FGN-100042' })).toBeInTheDocument()
    await screen.findByRole('option', { name: 'Catan' })
    await user.selectOptions(screen.getByLabelText('Product'), 'Catan')
    await waitFor(() =>
      expect(screen.queryByRole('link', { name: 'FGN-100042' })).not.toBeInTheDocument(),
    )
    expect(screen.getByRole('link', { name: 'FGN-100040' })).toBeInTheDocument()
  })

  it('shows an order with its customer', async () => {
    renderWithProviders({ route: '/admin/orders/1' })
    expect(await screen.findByRole('heading', { name: 'Order FGN-100040' })).toBeInTheDocument()
    expect(await screen.findByRole('link', { name: 'Demo Customer' })).toHaveAttribute(
      'href',
      '/admin/customers/1',
    )
  })
})

describe('admin customers', () => {
  it('edits a customer without changing the administrator', async () => {
    const user = userEvent.setup()
    renderWithProviders({ route: '/admin/customers/1' })
    await user.click(await screen.findByRole('button', { name: 'Edit details' }))
    await user.clear(screen.getByLabelText('First name'))
    await user.type(screen.getByLabelText('First name'), 'Edited')
    await user.click(screen.getByRole('button', { name: /save/i }))
    expect(await screen.findByRole('heading', { name: 'Edited Customer' })).toBeInTheDocument()
    expect(screen.getByText('Hi, Ada')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'FGN-100042' })).toBeInTheDocument()
  })
})

describe('admin inventory', () => {
  it('adds stock and refuses to remove more than there is', async () => {
    const user = userEvent.setup()
    renderWithProviders({ route: '/admin?tab=inventory' })
    await user.type(await screen.findByLabelText('Find a product'), 'g001')
    const products = () => screen.getByRole('table', { name: /^Products/ })
    await waitFor(() => expect(within(products()).getAllByRole('row')).toHaveLength(2))
    await user.type(screen.getByLabelText('Change stock of Catan'), '5{Enter}')
    await waitFor(() => expect(within(products()).getByText('39')).toBeInTheDocument())
    await user.type(screen.getByLabelText('Change stock of Catan'), '-100{Enter}')
    expect(await screen.findByText('Only 39 in stock')).toBeInTheDocument()
  })

  it('adds a product and reports a used SKU on its field', async () => {
    const user = userEvent.setup()
    renderWithProviders({ route: '/admin?tab=inventory' })
    await user.click(await screen.findByRole('button', { name: 'Add a product' }))
    await user.type(screen.getByLabelText('Name'), 'Test Game')
    await user.type(screen.getByLabelText('SKU'), 'g001')
    await user.type(screen.getByLabelText('Brand'), 'Test Brand')
    await user.selectOptions(screen.getByLabelText('Category'), 'Family')
    await user.type(screen.getByLabelText('Price (CAD)'), '19.99')
    await user.type(screen.getByLabelText('Quantity in stock'), '3')
    await user.type(screen.getByLabelText('Description'), 'A test.')
    await user.click(screen.getByRole('button', { name: 'Add product' }))
    expect(await screen.findByText('That SKU is already used.')).toBeInTheDocument()
    await user.clear(screen.getByLabelText('SKU'))
    await user.type(screen.getByLabelText('SKU'), 't001')
    await user.click(screen.getByRole('button', { name: 'Add product' }))
    expect(await screen.findByText('Test Game added')).toBeInTheDocument()
  })
})
