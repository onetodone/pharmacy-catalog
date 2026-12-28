import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import { api, apiError } from '@/lib/api'
import type {
  Paginated,
  Payout,
  PayoutStatus,
  PayoutSummary,
} from '@/lib/types'
import { toast } from '@/components/ui/sonner'

export const PAYOUT_STATUSES: PayoutStatus[] = ['DUE', 'PAID']

export function usePayouts(query: {
  page: number
  pageSize: number
  search?: string
  status?: PayoutStatus
  supplierId?: string
}) {
  return useQuery({
    queryKey: ['payouts', 'list', query],
    queryFn: async () =>
      (await api.get<Paginated<Payout>>('/payouts', { params: query })).data,
    placeholderData: keepPreviousData,
  })
}

/** Due and paid totals: one row per supplier for an admin, a single row for a supplier. */
export function usePayoutSummary() {
  return useQuery({
    queryKey: ['payouts', 'summary'],
    queryFn: async () =>
      (await api.get<PayoutSummary[]>('/payouts/summary')).data,
  })
}

/** Records payouts. Figures are refetched after a failure too, since it usually means they changed. */
export function usePayoutActions() {
  const qc = useQueryClient()
  const options = (success: string) => ({
    onSuccess: () => toast.success(success),
    onError: (err: unknown) =>
      toast.error(apiError(err, 'Could not update the payout')),
    onSettled: () => qc.invalidateQueries({ queryKey: ['payouts'] }),
  })

  const payOrder = useMutation({
    mutationFn: (orderId: number) => api.post(`/payouts/orders/${orderId}/pay`),
    ...options('Payout recorded'),
  })
  const undoOrder = useMutation({
    mutationFn: (orderId: number) =>
      api.post(`/payouts/orders/${orderId}/undo`),
    ...options('Payout withdrawn'),
  })
  const paySupplier = useMutation({
    mutationFn: ({ supplier, dueTotal }: PayoutSummary) =>
      api.post(`/payouts/suppliers/${supplier.id}/pay`, { amount: dueTotal }),
    ...options('Payout recorded'),
  })
  return { payOrder, undoOrder, paySupplier }
}
