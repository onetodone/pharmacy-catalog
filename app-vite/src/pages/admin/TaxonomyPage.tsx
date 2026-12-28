import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { MoreVertical, Plus } from 'lucide-react'
import { api, apiError } from '@/lib/api'
import type { Category } from '@/lib/types'
import { PageHeader } from '@/components/PageHeader'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Card, CardContent } from '@/components/ui/card'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useConfirm } from '@/context/confirm'
import { SearchInput } from '@/components/SearchInput'
import { Skeleton } from '@/components/ui/skeleton'
import { toast } from '@/components/ui/sonner'

export function TaxonomyPage({
  resource,
  title,
  singular,
}: {
  resource: 'categories' | 'manufacturers'
  title: string
  singular: string
}) {
  const qc = useQueryClient()
  const [editing, setEditing] = useState<Category | null>(null)
  const [creating, setCreating] = useState(false)
  const [name, setName] = useState('')
  const [search, setSearch] = useState('')
  const confirm = useConfirm()

  const { data, isPending } = useQuery({
    queryKey: [resource],
    queryFn: async () => (await api.get<Category[]>(`/${resource}`)).data,
  })

  const rows = data?.filter((row) =>
    row.name.toLowerCase().includes(search.trim().toLowerCase()),
  )

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: [resource] })
    qc.invalidateQueries({ queryKey: ['categories'] })
    qc.invalidateQueries({ queryKey: ['manufacturers'] })
  }

  const create = useMutation({
    mutationFn: () => api.post(`/${resource}`, { name }),
    onSuccess: () => {
      invalidate()
      setCreating(false)
      setName('')
      toast.success(`${singular} created`)
    },
    onError: (err) => toast.error(apiError(err)),
  })

  const update = useMutation({
    mutationFn: () => api.patch(`/${resource}/${editing!.id}`, { name }),
    onSuccess: () => {
      invalidate()
      setEditing(null)
      toast.success(`${singular} updated`)
    },
    onError: (err) => toast.error(apiError(err)),
  })

  const remove = useMutation({
    mutationFn: (id: number) => api.delete(`/${resource}/${id}`),
    onSuccess: () => {
      invalidate()
      toast.success(`${singular} deleted`)
    },
    onError: (err) => toast.error(apiError(err)),
  })

  return (
    <div>
      <PageHeader
        title={title}
        description={`${singular} names used to group and filter products.`}
        actions={
          <Button
            onClick={() => {
              setName('')
              setCreating(true)
            }}
          >
            <Plus /> Add {singular.toLowerCase()}
          </Button>
        }
      />

      <div className="mb-4">
        <SearchInput
          className="w-full sm:w-64"
          placeholder="Search by name"
          value={search}
          onChange={setSearch}
        />
      </div>

      <Card>
        <CardContent className="p-0">
          <Table className="table-fixed">
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead className="w-28 text-right">Products</TableHead>
                <TableHead className="w-16" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {isPending &&
                Array.from({ length: 5 }).map((_, i) => (
                  <TableRow key={i}>
                    <TableCell colSpan={3}>
                      <Skeleton className="h-6 w-full" />
                    </TableCell>
                  </TableRow>
                ))}
              {rows?.map((row) => (
                <TableRow key={row.id}>
                  <TableCell className="truncate font-medium" title={row.name}>
                    {row.name}
                  </TableCell>
                  <TableCell className="text-right text-muted-foreground">
                    {row._count?.products ?? 0}
                  </TableCell>
                  <TableCell className="text-right">
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={`Actions for ${row.name}`}
                        >
                          <MoreVertical />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem
                          onClick={() => {
                            setEditing(row)
                            setName(row.name)
                          }}
                        >
                          Rename
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          className="text-destructive"
                          disabled={!!row._count?.products}
                          onClick={async () => {
                            if (
                              await confirm({
                                title: `Delete ${row.name}?`,
                                description: `The ${singular.toLowerCase()} will be permanently removed.`,
                                confirmText: 'Delete',
                                destructive: true,
                              })
                            )
                              remove.mutate(row.id)
                          }}
                        >
                          Delete
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableCell>
                </TableRow>
              ))}
              {rows?.length === 0 && (
                <TableRow>
                  <TableCell
                    colSpan={3}
                    className="py-12 text-center text-muted-foreground"
                  >
                    {search
                      ? 'Nothing matches your search.'
                      : 'Nothing here yet.'}
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Dialog
        open={creating || !!editing}
        onOpenChange={(o) => {
          if (!o) {
            setCreating(false)
            setEditing(null)
          }
        }}
      >
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>
              {editing
                ? `Rename ${singular.toLowerCase()}`
                : `New ${singular.toLowerCase()}`}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="tax-name">Name</Label>
            <Input
              id="tax-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              autoFocus
            />
          </div>
          <DialogFooter>
            <Button
              onClick={() => (editing ? update.mutate() : create.mutate())}
              disabled={!name.trim() || create.isPending || update.isPending}
            >
              Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
