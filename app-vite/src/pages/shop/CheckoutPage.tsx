import { useState } from 'react'
import { Navigate } from 'react-router-dom'
import { useMutation } from '@tanstack/react-query'
import { api, apiError } from '@/lib/api'
import { useCart } from '@/lib/cart'
import { money } from '@/lib/format'
import type { CustomerOrder } from '@/lib/types'
import { PageHeader } from '@/components/PageHeader'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { Label } from '@/components/ui/label'
import { Card, CardContent } from '@/components/ui/card'
import { toast } from '@/components/ui/sonner'

export function CheckoutPage() {
  const { lines, totalPrice, clear } = useCart()
  const [note, setNote] = useState('')

  const checkout = useMutation({
    mutationFn: async () => {
      const { data } = await api.post<CustomerOrder[]>('/orders/checkout', {
        items: lines.map((l) => ({
          productId: l.productId,
          quantity: l.quantity,
        })),
        note: note || undefined,
      })
      return data
    },
    onSuccess: (orders) => {
      clear()
      toast.success(
        `${orders.length} order${orders.length === 1 ? '' : 's'} placed`,
      )
    },
    onError: (err) => toast.error(apiError(err, 'Checkout failed')),
  })

  // A successful checkout empties the cart, so an empty cart after submitting
  // means the order is placed.
  if (lines.length === 0) {
    return <Navigate to={checkout.isIdle ? '/cart' : '/orders'} replace />
  }

  return (
    <div>
      <PageHeader
        title="Checkout"
        description="Review the details and place your order. It may be split into several shipments, each with its own order number."
      />
      <Card>
        <CardContent className="space-y-2 p-6">
          {lines.map((l) => (
            <div
              key={l.productId}
              className="flex justify-between gap-4 text-sm"
            >
              <span>
                {l.name}{' '}
                <span className="text-muted-foreground">× {l.quantity}</span>
              </span>
              <span className="whitespace-nowrap">
                {money(l.price * l.quantity)}
              </span>
            </div>
          ))}
        </CardContent>
      </Card>

      <div className="mt-6 space-y-2">
        <Label htmlFor="note">Order note (optional)</Label>
        <Textarea
          id="note"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          rows={3}
          maxLength={1000}
        />
      </div>

      <div className="mt-6 flex items-center justify-end gap-6">
        <div className="text-right">
          <div className="text-sm text-muted-foreground">Order total</div>
          <div className="text-xl font-semibold">{money(totalPrice())}</div>
        </div>
        <Button disabled={checkout.isPending} onClick={() => checkout.mutate()}>
          {checkout.isPending ? 'Placing…' : 'Place order'}
        </Button>
      </div>
    </div>
  )
}
