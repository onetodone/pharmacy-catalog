import { Link, useNavigate } from 'react-router-dom'
import { Trash2 } from 'lucide-react'
import { useCart } from '@/lib/cart'
import { money } from '@/lib/format'
import { PageHeader } from '@/components/PageHeader'
import { ProductThumb } from '@/components/ProductThumb'
import { QuantityInput } from '@/components/QuantityInput'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'

export function CartPage() {
  const { lines, setQuantity, remove, totalPrice } = useCart()
  const navigate = useNavigate()

  if (lines.length === 0) {
    return (
      <div>
        <PageHeader title="Your cart" />
        <Card>
          <CardContent className="py-16 text-center text-muted-foreground">
            Your cart is empty.{' '}
            <Link to="/" className="text-primary hover:underline">
              Browse the catalog
            </Link>
            .
          </CardContent>
        </Card>
      </div>
    )
  }

  return (
    <div>
      <PageHeader
        title="Your cart"
        description="Check quantities before you place the order."
      />
      <div className="sticky top-14 z-30 -mx-2 mb-4 flex items-center gap-4 rounded-b-lg border bg-background p-2 pl-4 shadow-sm">
        <span className="text-sm text-muted-foreground">
          {lines.length} product{lines.length === 1 ? '' : 's'}
        </span>
        <span className="ml-auto text-lg font-semibold">
          {money(totalPrice())}
        </span>
        <Button size="sm" onClick={() => navigate('/checkout')}>
          Checkout
        </Button>
      </div>
      <Card>
        <CardContent className="p-0">
          <Table className="min-w-[44rem] table-fixed">
            <TableHeader>
              <TableRow>
                <TableHead>Product</TableHead>
                <TableHead className="w-32">Price</TableHead>
                <TableHead className="w-36">Quantity</TableHead>
                <TableHead className="w-36 text-right">Total</TableHead>
                <TableHead className="w-16" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {lines.map((l) => (
                <TableRow key={l.productId}>
                  <TableCell>
                    <div className="flex items-center gap-3">
                      <ProductThumb cover={l.cover} />
                      <div>
                        <div className="font-medium">{l.name}</div>
                        <div className="text-xs text-muted-foreground">
                          {l.code}
                        </div>
                      </div>
                    </div>
                  </TableCell>
                  <TableCell>{money(l.price)}</TableCell>
                  <TableCell>
                    <QuantityInput
                      className="w-fit"
                      value={l.quantity}
                      max={l.maxQuantity}
                      onChange={(q) => setQuantity(l.productId, q)}
                    />
                  </TableCell>
                  <TableCell className="text-right font-medium">
                    {money(l.price * l.quantity)}
                  </TableCell>
                  <TableCell>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={`Remove ${l.name}`}
                      onClick={() => remove(l.productId)}
                    >
                      <Trash2 className="text-destructive" />
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  )
}
