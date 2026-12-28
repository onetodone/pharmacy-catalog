import { useEffect, useRef, useState } from 'react'
import { Check, ShoppingCart } from 'lucide-react'
import { useCart } from '@/lib/cart'
import type { CatalogProduct } from '@/lib/types'
import { QuantityInput } from '@/components/QuantityInput'
import { Button } from '@/components/ui/button'
import { toast } from '@/components/ui/sonner'

const ADDED_MS = 1400

export function AddToCart({ product }: { product: CatalogProduct }) {
  const add = useCart((s) => s.add)
  const inCart = useCart(
    (s) => s.lines.find((l) => l.productId === product.id)?.quantity ?? 0,
  )
  const [quantity, setQuantity] = useState(1)
  const [added, setAdded] = useState(false)
  const timer = useRef<number>(undefined)

  useEffect(() => () => window.clearTimeout(timer.current), [])

  if (product.quantity <= 0) {
    return <span className="text-sm text-destructive">Out of stock</span>
  }

  const onAdd = () => {
    const available = product.quantity - inCart
    if (available < quantity) {
      toast.error(
        available > 0
          ? `Only ${available} more of this product can be added`
          : 'All available stock is already in your cart',
      )
      return
    }
    add(
      {
        productId: product.id,
        name: product.name,
        code: product.code,
        price: Number(product.price),
        cover: product.cover,
        maxQuantity: product.quantity,
      },
      quantity,
    )
    setQuantity(1)
    setAdded(true)
    timer.current = window.setTimeout(() => setAdded(false), ADDED_MS)
  }

  return (
    <div className="flex items-center gap-1.5">
      <QuantityInput
        value={quantity}
        onChange={setQuantity}
        max={product.quantity}
      />
      <Button
        size="sm"
        className="w-[4.75rem] px-0"
        disabled={added}
        onClick={onAdd}
      >
        {added ? <Check /> : <ShoppingCart />}
        <span aria-live="polite">{added ? 'Added' : 'Add'}</span>
      </Button>
    </div>
  )
}
