import { useSearchParams } from 'react-router'
import { useDocumentTitle } from '../../../lib/useDocumentTitle'
import { Tabs, type TabItem } from '../../../ui'
import { CustomersTab } from '../components/CustomersTab'
import { InventoryTab } from '../components/InventoryTab'
import { SalesTab } from '../components/SalesTab'

const TABS: TabItem[] = [
  { id: 'sales', label: 'Sales', panel: <SalesTab /> },
  { id: 'customers', label: 'Customers', panel: <CustomersTab /> },
  { id: 'inventory', label: 'Inventory', panel: <InventoryTab /> },
]

export function AdminPage() {
  useDocumentTitle('Admin')
  const [params, setParams] = useSearchParams()
  return (
    <div>
      <h1 className="mb-6 text-3xl font-bold">Admin</h1>
      <Tabs
        label="Admin sections"
        tabs={TABS}
        value={params.get('tab') ?? 'sales'}
        onChange={(id) => setParams(id === 'sales' ? {} : { tab: id }, { replace: true })}
      />
    </div>
  )
}
