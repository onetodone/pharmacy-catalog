import { Link } from 'react-router-dom'
import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import { MoreVertical, Plus, RotateCcw } from 'lucide-react'
import { api, apiError } from '@/lib/api'
import { money } from '@/lib/format'
import { useAuth } from '@/context/auth'
import { useListParams } from '@/lib/list-params'
import { useCategories, useManufacturers, useSuppliers } from '@/lib/queries'
import { cn } from '@/lib/utils'
import type { Paginated, Product } from '@/lib/types'
import { FilterSelect } from '@/components/FilterSelect'
import { PageHeader } from '@/components/PageHeader'
import { PageSizeSelect, Pagination } from '@/components/Pagination'
import { ProductThumb } from '@/components/ProductThumb'
import { SearchInput } from '@/components/SearchInput'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { toast } from '@/components/ui/sonner'

const PAGE_SIZES = [10, 25, 50] as const
const LOW_STOCK = 5

const toOptions = (items: { id: number; name: string }[] | undefined) =>
  (items ?? []).map((i) => ({ value: String(i.id), label: i.name }))

export function AdminProductsPage() {
  const { user } = useAuth()
  const isAdmin = user?.role === 'ADMIN'
  const qc = useQueryClient()
  const categories = useCategories()
  const manufacturers = useManufacturers()
  const suppliers = useSuppliers(isAdmin)

  const { params, page, pageSize, update, setPage, setPageSize } =
    useListParams(PAGE_SIZES, 10)

  const idParam = (key: string) => {
    const id = Number(params.get(key))
    return Number.isInteger(id) && id > 0 ? id : undefined
  }
  const search = params.get('q') ?? ''
  const categoryId = idParam('category')
  const manufacturerId = idParam('manufacturer')
  const ownerId = isAdmin ? idParam('supplier') : undefined
  const lowStock = params.get('stock') === 'low'
  const filtered = !!(
    search ||
    categoryId ||
    manufacturerId ||
    ownerId ||
    lowStock
  )
  const columns = isAdmin ? 7 : 6

  const query = {
    page,
    pageSize,
    search: search || undefined,
    categoryId,
    manufacturerId,
    ownerId,
    lowStock: lowStock || undefined,
    // Archived products do not count as low stock on the dashboard.
    includeArchived: lowStock ? undefined : true,
  }

  const { data, isPending } = useQuery({
    queryKey: ['admin-products', query],
    queryFn: async () =>
      (await api.get<Paginated<Product>>('/products', { params: query })).data,
    placeholderData: keepPreviousData,
  })

  const archive = useMutation({
    mutationFn: (id: number) => api.delete(`/products/${id}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin-products'] })
      toast.success('Product archived')
    },
    onError: (err) => toast.error(apiError(err)),
  })

  const restore = useMutation({
    mutationFn: (id: number) =>
      api.patch(`/products/${id}`, { archived: false }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin-products'] })
      toast.success('Product restored')
    },
    onError: (err) => toast.error(apiError(err)),
  })

  return (
    <div>
      <PageHeader
        title="Products"
        description={isAdmin ? 'All catalog products.' : 'Products you supply.'}
        actions={
          <Button asChild>
            <Link to="/admin/products/new">
              <Plus /> Add product
            </Link>
          </Button>
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <SearchInput
          className="w-full sm:w-56"
          placeholder="Search by name or code"
          value={search}
          onChange={(q) => update({ q }, { replace: true })}
        />
        <FilterSelect
          label="Category"
          allLabel="All categories"
          className="w-40"
          value={categoryId?.toString()}
          options={toOptions(categories.data)}
          onChange={(v) => update({ category: v })}
        />
        <FilterSelect
          label="Manufacturer"
          allLabel="All manufacturers"
          className="w-44"
          value={manufacturerId?.toString()}
          options={toOptions(manufacturers.data)}
          onChange={(v) => update({ manufacturer: v })}
        />
        {isAdmin && (
          <FilterSelect
            label="Supplier"
            allLabel="All suppliers"
            className="w-44"
            value={ownerId?.toString()}
            options={toOptions(suppliers.data)}
            onChange={(v) => update({ supplier: v })}
          />
        )}
        <FilterSelect
          label="Stock"
          allLabel="Any stock"
          className="w-28"
          value={lowStock ? 'low' : undefined}
          options={[{ value: 'low', label: 'Low stock' }]}
          onChange={(v) => update({ stock: v })}
        />
        {filtered && (
          <Button
            variant="outline"
            size="sm"
            onClick={() =>
              update({
                q: undefined,
                category: undefined,
                manufacturer: undefined,
                supplier: undefined,
                stock: undefined,
              })
            }
          >
            <RotateCcw /> Reset
          </Button>
        )}
        <div className="ml-auto">
          <PageSizeSelect
            value={pageSize}
            options={PAGE_SIZES}
            onChange={setPageSize}
          />
        </div>
      </div>

      <Card>
        <CardContent className="p-0">
          <Table
            className={cn(
              'table-fixed',
              isAdmin ? 'min-w-[64rem]' : 'min-w-[52rem]',
            )}
          >
            <TableHeader>
              <TableRow>
                <TableHead>Product</TableHead>
                <TableHead className="w-44">Category</TableHead>
                <TableHead className="w-28">Code</TableHead>
                {isAdmin && <TableHead className="w-52">Supplier</TableHead>}
                <TableHead className="w-28 text-right">Price</TableHead>
                <TableHead className="w-20 text-right">Stock</TableHead>
                <TableHead className="w-16" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {isPending &&
                Array.from({ length: 5 }).map((_, i) => (
                  <TableRow key={i}>
                    <TableCell colSpan={columns}>
                      <Skeleton className="h-6 w-full" />
                    </TableCell>
                  </TableRow>
                ))}
              {data?.data.map((p) => (
                <TableRow key={p.id} className={p.archived ? 'opacity-50' : ''}>
                  <TableCell>
                    <div className="flex items-center gap-3">
                      <ProductThumb cover={p.cover} />
                      <Link
                        to={`/admin/products/${p.id}`}
                        className="line-clamp-2 font-medium hover:underline"
                        title={p.name}
                      >
                        {p.name}
                      </Link>
                      {p.archived && (
                        <Badge variant="secondary">Archived</Badge>
                      )}
                    </div>
                  </TableCell>
                  <TableCell className="truncate" title={p.category.name}>
                    {p.category.name}
                  </TableCell>
                  <TableCell
                    className="truncate text-sm text-muted-foreground"
                    title={p.code}
                  >
                    {p.code}
                  </TableCell>
                  {isAdmin && (
                    <TableCell
                      className="truncate text-sm"
                      title={p.owner.name}
                    >
                      {p.owner.name}
                    </TableCell>
                  )}
                  <TableCell className="text-right">{money(p.price)}</TableCell>
                  <TableCell
                    className={cn(
                      'text-right',
                      p.quantity <= LOW_STOCK && 'font-medium text-destructive',
                    )}
                  >
                    {p.quantity}
                  </TableCell>
                  <TableCell className="text-right">
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={`Actions for ${p.name}`}
                        >
                          <MoreVertical />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem asChild>
                          <Link to={`/admin/products/${p.id}`}>Edit</Link>
                        </DropdownMenuItem>
                        {p.archived ? (
                          <DropdownMenuItem
                            onClick={() => restore.mutate(p.id)}
                          >
                            Restore
                          </DropdownMenuItem>
                        ) : (
                          <DropdownMenuItem
                            className="text-destructive"
                            onClick={() => archive.mutate(p.id)}
                          >
                            Archive
                          </DropdownMenuItem>
                        )}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableCell>
                </TableRow>
              ))}
              {data && data.data.length === 0 && (
                <TableRow>
                  <TableCell
                    colSpan={columns}
                    className="py-12 text-center text-muted-foreground"
                  >
                    {filtered
                      ? 'No products match your filters.'
                      : 'No products yet.'}
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
      {data && (
        <Pagination
          page={page}
          pageCount={data.pageCount}
          total={data.total}
          onPage={setPage}
        />
      )}
    </div>
  )
}
