import { FileDown } from 'lucide-react'
import { useDownloadInvoice } from '@/lib/invoices'
import type { Purchase } from '@/lib/types'
import { Button } from '@/components/ui/button'

export function InvoiceButton({
  purchase,
}: {
  purchase: Pick<Purchase, 'id' | 'code'>
}) {
  const download = useDownloadInvoice()
  const label = `Download the invoice for order ${purchase.code}`

  return (
    <Button
      variant="ghost"
      size="icon"
      className="size-8"
      aria-label={label}
      title={label}
      disabled={download.isPending}
      onClick={() => download.mutate(purchase)}
    >
      <FileDown />
    </Button>
  )
}
