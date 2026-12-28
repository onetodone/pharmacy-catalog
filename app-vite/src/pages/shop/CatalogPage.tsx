import { useState } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Filter, PackageSearch, RotateCcw, X } from 'lucide-react'
import { api, assetUrl } from '@/lib/api'
import { money } from '@/lib/format'
import { useListParams } from '@/lib/list-params'
import { useCategories, useManufacturers } from '@/lib/queries'
import type { CatalogProduct, Category, Paginated } from '@/lib/types'
import { cn } from '@/lib/utils'
import { AddToCart } from '@/components/AddToCart'
import { PageHeader } from '@/components/PageHeader'
import { PageNav, PageSizeSelect } from '@/components/Pagination'
import { SearchInput } from '@/components/SearchInput'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Label } from '@/components/ui/label'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'

const ALL = 'all'
const PAGE_SIZES = [12, 24, 48, 96] as const
const GRID = 'grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4'

function ProductCover({
  product,
  className,
}: {
  product: CatalogProduct
  className?: string
}) {
  return (
    <div
      className={cn(
        'relative flex w-full items-center justify-center overflow-hidden bg-white',
        className,
      )}
    >
      {product.cover ? (
        <img
          src={assetUrl(product.cover)}
          alt={product.name}
          loading="lazy"
          className="h-full w-full object-contain p-3"
        />
      ) : (
        <PackageSearch className="h-10 w-10 text-slate-300" />
      )}
      <div className="absolute right-3 bottom-2 flex gap-1.5 text-xs font-medium text-white">
        <span className="rounded bg-slate-800 px-2 py-0.5">{product.code}</span>
        <span className="rounded bg-slate-500 px-2 py-0.5">
          {product.manufacturer.name}
        </span>
      </div>
    </div>
  )
}

function ProductCard({
  product,
  onOpen,
}: {
  product: CatalogProduct
  onOpen: () => void
}) {
  return (
    <Card className="flex flex-col overflow-hidden">
      <ProductCover product={product} className="h-44" />
      <CardContent className="flex flex-1 flex-col p-4 pt-3">
        <h2 className="leading-snug font-medium">{product.name}</h2>
        <p className="mt-0.5 mb-3 text-xs text-muted-foreground">
          {product.category.name}
        </p>
        <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t pt-3">
          <span className="font-semibold whitespace-nowrap">
            {money(product.price)}
          </span>
          <AddToCart product={product} />
        </div>
        <div className="mt-2 flex items-center justify-between gap-2">
          <span className="text-xs text-muted-foreground">
            {product.quantity > 0 && `${product.quantity} in stock`}
          </span>
          <Button variant="outline" size="sm" onClick={onOpen}>
            Details
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}

function FilterSelect({
  id,
  label,
  allLabel,
  value,
  options,
  onChange,
}: {
  id: string
  label: string
  allLabel: string
  value: string | null
  options: Category[] | undefined
  onChange: (value: string | undefined) => void
}) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Select
        value={value ?? ALL}
        onValueChange={(v) => onChange(v === ALL ? undefined : v)}
      >
        <SelectTrigger id={id} className="w-full sm:w-56">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ALL}>{allLabel}</SelectItem>
          {options?.map((o) => (
            <SelectItem key={o.id} value={String(o.id)}>
              {o.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}

export function CatalogPage() {
  const { params, page, pageSize, update, setPage, setPageSize } =
    useListParams(PAGE_SIZES, 24)
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [detail, setDetail] = useState<CatalogProduct | null>(null)

  const search = params.get('q') ?? ''
  const category = params.get('category')
  const manufacturer = params.get('manufacturer')
  const activeFilters = [category, manufacturer].filter(Boolean).length

  const categories = useCategories()
  const manufacturers = useManufacturers()

  const query = {
    page,
    pageSize,
    search: search || undefined,
    categoryId: Number(category) || undefined,
    manufacturerId: Number(manufacturer) || undefined,
  }

  const { data, isPending, isError, isPlaceholderData } = useQuery({
    queryKey: ['catalog', query],
    queryFn: async () =>
      (
        await api.get<Paginated<CatalogProduct>>('/products', {
          params: query,
        })
      ).data,
    placeholderData: keepPreviousData,
  })

  const nav = (className?: string) => (
    <PageNav
      page={page}
      pageCount={data?.pageCount ?? 1}
      onPage={setPage}
      className={className}
    />
  )
  const first = data && data.data.length > 0 ? (page - 1) * pageSize + 1 : 0

  return (
    <div>
      <PageHeader
        title="Catalog"
        description="Browse products, add them to your cart and place an order."
      />

      <div className="sticky top-14 z-30 -mx-2 mb-4 rounded-b-lg border bg-background p-2 shadow-sm">
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant={filtersOpen || activeFilters ? 'default' : 'outline'}
            size="sm"
            aria-expanded={filtersOpen}
            aria-controls="catalog-filters"
            onClick={() => setFiltersOpen((open) => !open)}
          >
            {filtersOpen ? <X /> : <Filter />}
            Filters{activeFilters > 0 && ` (${activeFilters})`}
          </Button>
          <SearchInput
            className="min-w-0 flex-1 sm:max-w-xs"
            placeholder="Search by name or code"
            value={search}
            onChange={(q) => update({ q }, { replace: true })}
          />
          <div className="flex items-center gap-2 sm:ml-auto">
            <PageSizeSelect
              value={pageSize}
              options={PAGE_SIZES}
              onChange={setPageSize}
            />
          </div>
          {nav('w-full justify-center md:w-auto')}
        </div>

        {filtersOpen && (
          <div
            id="catalog-filters"
            className="absolute top-full left-0 mt-1 flex w-full flex-wrap items-end gap-3 rounded-lg border bg-background p-4 shadow-lg sm:w-auto"
          >
            <FilterSelect
              id="filter-category"
              label="Category"
              allLabel="All categories"
              value={category}
              options={categories.data}
              onChange={(v) => update({ category: v })}
            />
            <FilterSelect
              id="filter-manufacturer"
              label="Manufacturer"
              allLabel="All manufacturers"
              value={manufacturer}
              options={manufacturers.data}
              onChange={(v) => update({ manufacturer: v })}
            />
            <Button
              variant="outline"
              disabled={!activeFilters && !search}
              onClick={() =>
                update({
                  q: undefined,
                  category: undefined,
                  manufacturer: undefined,
                })
              }
            >
              <RotateCcw /> Reset
            </Button>
          </div>
        )}
      </div>

      {isPending ? (
        <div className={GRID}>
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className="h-80" />
          ))}
        </div>
      ) : isError ? (
        <p className="py-16 text-center text-muted-foreground">
          Could not load the catalog. Please try again.
        </p>
      ) : data.data.length > 0 ? (
        <>
          <p className="mb-4 text-sm text-muted-foreground">
            Showing {first.toLocaleString('en-US')}–
            {(first + data.data.length - 1).toLocaleString('en-US')} of{' '}
            {data.total.toLocaleString('en-US')}
          </p>
          <div
            className={cn(
              GRID,
              'transition-opacity',
              isPlaceholderData && 'opacity-60',
            )}
          >
            {data.data.map((p) => (
              <ProductCard key={p.id} product={p} onOpen={() => setDetail(p)} />
            ))}
          </div>
          {nav('mt-6 justify-center md:justify-end')}
        </>
      ) : (
        <p className="py-16 text-center text-muted-foreground">
          No products match your filters.
        </p>
      )}

      <Dialog open={!!detail} onOpenChange={(open) => !open && setDetail(null)}>
        <DialogContent>
          {detail && (
            <>
              <DialogHeader className="pr-6">
                <DialogTitle className="leading-snug">
                  {detail.name}
                </DialogTitle>
                <DialogDescription>{detail.category.name}</DialogDescription>
              </DialogHeader>
              <ProductCover product={detail} className="h-64 rounded-md" />
              <p className="text-sm whitespace-pre-line">
                {detail.description}
              </p>
              <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-4">
                <div>
                  <div className="text-lg font-semibold">
                    {money(detail.price)}
                  </div>
                  {detail.quantity > 0 && (
                    <div className="text-xs text-muted-foreground">
                      {detail.quantity} in stock
                    </div>
                  )}
                </div>
                <AddToCart product={detail} />
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}
