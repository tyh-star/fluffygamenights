import { zodResolver } from '@hookform/resolvers/zod'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { z } from 'zod'
import { Button, Card, Input, Select } from '../../../ui'
import { FormAlert } from '../../auth/components/FormAlert'
import { applyApiError } from '../../auth/serverErrors'
import { useAddProduct } from '../api'

/** The shop's categories (the backend rejects any other). */
const CATEGORIES = {
  classics: 'Classics',
  strategy: 'Strategy',
  party: 'Party',
  family: 'Family',
  cooperative: 'Cooperative',
  'two-player': 'Two-Player',
  'card-games': 'Card Games',
}

const required = (label: string) => z.string().trim().min(1, `${label} is required`)

const schema = z.object({
  name: required('Name'),
  sku: required('SKU'),
  brand: required('Brand'),
  category: required('Category'),
  description: required('Description'),
  price: z
    .string()
    .trim()
    .regex(/^\d{1,4}(\.\d{1,2})?$/, 'Enter a price, like 24.99'),
  stock: z
    .string()
    .trim()
    .regex(/^\d{1,6}$/, 'Enter a whole number, 0 or more'),
})
type Values = z.infer<typeof schema>

export function NewProductForm({ onDone }: { onDone: () => void }) {
  const addProduct = useAddProduct()
  const [formError, setFormError] = useState<string | null>(null)
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      name: '',
      sku: '',
      brand: '',
      category: '',
      description: '',
      price: '',
      stock: '',
    },
  })

  async function onSubmit({ price, stock, ...rest }: Values) {
    setFormError(null)
    try {
      const product = await addProduct.mutateAsync({
        ...rest,
        priceCents: Math.round(Number(price) * 100),
        stock: Number(stock),
      })
      toast.success(`${product.name} added`)
      onDone()
    } catch (e) {
      setFormError(applyApiError(e, setError, { fieldFor: { SKU_TAKEN: 'sku' } }))
    }
  }

  return (
    <Card>
      <h2 className="text-xl font-semibold">Add a product</h2>
      <form onSubmit={handleSubmit(onSubmit)} noValidate className="mt-4 space-y-4">
        <FormAlert message={formError} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Input label="Name" error={errors.name?.message} {...register('name')} />
          <Input
            label="SKU"
            hint="A unique code, like g041"
            error={errors.sku?.message}
            {...register('sku')}
          />
          <Input label="Brand" error={errors.brand?.message} {...register('brand')} />
          <Select label="Category" error={errors.category?.message} {...register('category')}>
            <option value="">Choose a category</option>
            {Object.entries(CATEGORIES).map(([slug, name]) => (
              <option key={slug} value={slug}>
                {name}
              </option>
            ))}
          </Select>
          <Input
            label="Price (CAD)"
            inputMode="decimal"
            error={errors.price?.message}
            {...register('price')}
          />
          <Input
            label="Quantity in stock"
            inputMode="numeric"
            error={errors.stock?.message}
            {...register('stock')}
          />
        </div>
        <Input
          label="Description"
          error={errors.description?.message}
          {...register('description')}
        />
        <div className="flex gap-3">
          <Button type="submit" loading={isSubmitting}>
            Add product
          </Button>
          <Button variant="secondary" onClick={onDone}>
            Cancel
          </Button>
        </div>
      </form>
    </Card>
  )
}
