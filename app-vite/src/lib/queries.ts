import { useQuery } from '@tanstack/react-query'
import { api } from '@/lib/api'
import type { Category, Manufacturer, Paginated, User } from '@/lib/types'

export function useCategories() {
  return useQuery({
    queryKey: ['categories'],
    queryFn: async () => (await api.get<Category[]>('/categories')).data,
  })
}

export function useManufacturers() {
  return useQuery({
    queryKey: ['manufacturers'],
    queryFn: async () => (await api.get<Manufacturer[]>('/manufacturers')).data,
  })
}

/** Suppliers for pickers. The endpoint is admin-only, so gate it with `enabled`. */
export function useSuppliers(enabled: boolean) {
  return useQuery({
    queryKey: ['users', 'suppliers'],
    enabled,
    queryFn: async () =>
      (
        await api.get<Paginated<User>>('/users', {
          params: { role: 'SUPPLIER', pageSize: 100 },
        })
      ).data.data,
  })
}
