import { useMutation } from '@tanstack/react-query'
import { AxiosError } from 'axios'
import { api, apiError } from '@/lib/api'
import type { Purchase } from '@/lib/types'
import { toast } from '@/components/ui/sonner'

/** An order cancelled before payment was never billed, so it has no invoice. */
export const hasInvoice = (purchase: Purchase) =>
  purchase.status !== 'CANCELLED' || Number(purchase.refundedTotal) > 0

/** Downloads the invoice of a whole order. A plain link would not carry the access token. */
export function useDownloadInvoice() {
  return useMutation({
    mutationFn: async ({ id, code }: Pick<Purchase, 'id' | 'code'>) => {
      const { data } = await api.get<Blob>(`/purchases/${id}/invoice`, {
        responseType: 'blob',
      })
      const url = URL.createObjectURL(data)
      const link = document.createElement('a')
      link.href = url
      link.download = `${code.replace(/^ORD-/, 'INV-')}.pdf`
      link.click()
      // Some browsers start the download after the click handler has returned.
      setTimeout(() => URL.revokeObjectURL(url), 60_000)
    },
    onError: async (err) => {
      // With a blob response type the error body arrives as a blob too.
      if (
        err instanceof AxiosError &&
        err.response?.data instanceof Blob &&
        err.response.data.type.includes('json')
      ) {
        err.response.data = JSON.parse(await err.response.data.text())
      }
      toast.error(apiError(err, 'Could not download the invoice'))
    },
  })
}
