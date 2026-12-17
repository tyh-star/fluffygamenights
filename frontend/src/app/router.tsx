import { createBrowserRouter, type RouteObject } from 'react-router'
import { CatalogPage } from '../features/catalog/pages/CatalogPage'
import { HomePage } from '../features/catalog/pages/HomePage'
import { ProductPage } from '../features/catalog/pages/ProductPage'
import { RequireAdmin } from '../features/auth/components/RequireAdmin'
import { RequireAuth } from '../features/auth/components/RequireAuth'
import { LoginPage } from '../features/auth/pages/LoginPage'
import { OrderDetailPage } from '../features/auth/pages/OrderDetailPage'
import { ProfilePage } from '../features/auth/pages/ProfilePage'
import { RegisterPage } from '../features/auth/pages/RegisterPage'
import { CartPage } from '../features/cart/pages/CartPage'
import { CheckoutPage } from '../features/cart/pages/CheckoutPage'
import { ConfirmationPage } from '../features/cart/pages/ConfirmationPage'
import { AdminCustomerPage } from '../features/admin/pages/AdminCustomerPage'
import { AdminOrderPage } from '../features/admin/pages/AdminOrderPage'
import { AdminPage } from '../features/admin/pages/AdminPage'
import { AppShell } from './AppShell'
import { NotFoundPage } from './NotFoundPage'

/** Route config, shared by the browser router and the memory router used in tests. */
export const routes: RouteObject[] = [
  {
    path: '/',
    element: <AppShell />,
    children: [
      { index: true, element: <HomePage /> },
      { path: 'catalog', element: <CatalogPage /> },
      { path: 'products/:id', element: <ProductPage /> },
      { path: 'cart', element: <CartPage /> },
      { path: 'checkout', element: <CheckoutPage /> },
      {
        path: 'checkout/confirmation/:orderId',
        element: (
          <RequireAuth>
            <ConfirmationPage />
          </RequireAuth>
        ),
      },
      { path: 'login', element: <LoginPage /> },
      { path: 'register', element: <RegisterPage /> },
      {
        path: 'account',
        element: (
          <RequireAuth>
            <ProfilePage />
          </RequireAuth>
        ),
      },
      {
        path: 'account/orders/:id',
        element: (
          <RequireAuth>
            <OrderDetailPage />
          </RequireAuth>
        ),
      },
      {
        path: 'admin',
        element: (
          <RequireAdmin>
            <AdminPage />
          </RequireAdmin>
        ),
      },
      {
        path: 'admin/orders/:id',
        element: (
          <RequireAdmin>
            <AdminOrderPage />
          </RequireAdmin>
        ),
      },
      {
        path: 'admin/customers/:id',
        element: (
          <RequireAdmin>
            <AdminCustomerPage />
          </RequireAdmin>
        ),
      },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
]

export const router = createBrowserRouter(routes)
