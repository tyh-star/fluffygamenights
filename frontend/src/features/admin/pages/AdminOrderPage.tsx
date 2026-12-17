import { Link, useParams } from 'react-router'
import { useDocumentTitle } from '../../../lib/useDocumentTitle'
import { OrderView } from '../../auth/pages/OrderDetailPage'
import { useAdminOrder, useCustomer } from '../api'
import { DetailState } from '../components/DetailState'
import { toId } from '../toId'

export function AdminOrderPage() {
  const id = toId(useParams().id)
  const order = useAdminOrder(id)
  const customer = useCustomer(order.data?.userId ?? NaN).data
  useDocumentTitle(order.data ? `Order ${order.data.orderNumber}` : 'Order')

  if (!order.data) return <DetailState id={id} query={order} />
  return (
    <OrderView order={order.data} backTo="/admin">
      {customer && (
        <p>
          Customer:{' '}
          <Link to={`/admin/customers/${customer.id}`} className="text-primary underline">
            {customer.firstName} {customer.lastName}
          </Link>{' '}
          ({customer.email})
        </p>
      )}
    </OrderView>
  )
}
