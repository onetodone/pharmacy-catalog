import { useEffect, useState } from 'react'
import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import { Check, MoreVertical, Plus, RotateCcw } from 'lucide-react'
import { api, apiError } from '@/lib/api'
import { date } from '@/lib/format'
import { useListParams } from '@/lib/list-params'
import type { Paginated, Role, User } from '@/lib/types'
import { PageHeader } from '@/components/PageHeader'
import { FilterSelect } from '@/components/FilterSelect'
import { PageSizeSelect, Pagination } from '@/components/Pagination'
import { SearchInput } from '@/components/SearchInput'
import { RoleBadge, UserStatusBadge } from '@/components/badges'
import { useConfirm } from '@/context/confirm'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Skeleton } from '@/components/ui/skeleton'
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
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
import { toast } from '@/components/ui/sonner'

const PAGE_SIZES = [10, 25, 50] as const
const ROLES: Role[] = ['ADMIN', 'SUPPLIER', 'CUSTOMER']

interface UserForm {
  login: string
  password: string
  name: string
  email: string
  role: Role
  phone: string
  taxId: string
  managerName: string
  address: string
}

const emptyForm: UserForm = {
  login: '',
  password: '',
  name: '',
  email: '',
  role: 'CUSTOMER',
  phone: '',
  taxId: '',
  managerName: '',
  address: '',
}

export function UsersPage() {
  const qc = useQueryClient()
  const confirm = useConfirm()
  const { params, page, pageSize, update, setPage, setPageSize } =
    useListParams(PAGE_SIZES, 10)
  const [dialog, setDialog] = useState<
    { mode: 'create' } | { mode: 'edit'; user: User } | null
  >(null)
  const [form, setForm] = useState<UserForm>(emptyForm)

  const search = params.get('q') ?? ''
  const role = ROLES.find((r) => r === params.get('role'))

  const query = { page, pageSize, search: search || undefined, role }

  const { data, isPending } = useQuery({
    queryKey: ['users', query],
    queryFn: async () =>
      (await api.get<Paginated<User>>('/users', { params: query })).data,
    placeholderData: keepPreviousData,
  })

  useEffect(() => {
    // Seed the form fields from the user being edited when the dialog opens.
    /* eslint-disable react-hooks/set-state-in-effect */
    if (dialog?.mode === 'edit') {
      const u = dialog.user
      setForm({
        login: u.login,
        password: '',
        name: u.name,
        email: u.email,
        role: u.role,
        phone: u.phone ?? '',
        taxId: u.taxId ?? '',
        managerName: u.managerName ?? '',
        address: u.address ?? '',
      })
    } else if (dialog?.mode === 'create') {
      setForm(emptyForm)
    }
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [dialog])

  const invalidate = () => qc.invalidateQueries({ queryKey: ['users'] })

  const save = useMutation({
    mutationFn: async () => {
      if (dialog?.mode === 'edit') {
        const payload: Record<string, unknown> = {
          login: form.login,
          name: form.name,
          email: form.email,
          role: form.role,
          phone: form.phone,
          taxId: form.taxId,
          managerName: form.managerName,
          address: form.address,
        }
        if (form.password) payload.password = form.password
        return api.patch(`/users/${dialog.user.id}`, payload)
      }
      return api.post('/users', {
        login: form.login,
        password: form.password,
        name: form.name,
        email: form.email,
        role: form.role,
        phone: form.phone || undefined,
        taxId: form.taxId || undefined,
        managerName: form.managerName || undefined,
        address: form.address || undefined,
      })
    },
    onSuccess: () => {
      invalidate()
      setDialog(null)
      toast.success('Saved')
    },
    onError: (err) => toast.error(apiError(err)),
  })

  const approve = useMutation({
    mutationFn: (id: number) => api.patch(`/users/${id}/approve`),
    onSuccess: () => {
      invalidate()
      toast.success('User approved')
    },
    onError: (err) => toast.error(apiError(err)),
  })

  const ban = useMutation({
    mutationFn: ({ id, banned }: { id: number; banned: boolean }) =>
      api.patch(`/users/${id}/ban`, { banned }),
    onSuccess: () => {
      invalidate()
      toast.success('Updated')
    },
    onError: (err) => toast.error(apiError(err)),
  })

  const remove = useMutation({
    mutationFn: (id: number) => api.delete(`/users/${id}`),
    onSuccess: () => {
      invalidate()
      toast.success('User deleted')
    },
    onError: (err) => toast.error(apiError(err)),
  })

  const isCustomerForm = form.role === 'CUSTOMER'

  return (
    <div>
      <PageHeader
        title="Users"
        description="Manage admins, suppliers and customers."
        actions={
          <Button onClick={() => setDialog({ mode: 'create' })}>
            <Plus /> Add user
          </Button>
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <SearchInput
          className="w-full sm:w-64"
          placeholder="Search name, email, login"
          value={search}
          onChange={(q) => update({ q }, { replace: true })}
        />
        <FilterSelect
          label="Role"
          allLabel="All roles"
          value={role}
          options={ROLES.map((r) => ({ value: r, label: r }))}
          onChange={(v) => update({ role: v })}
        />
        {(search || role) && (
          <Button
            variant="outline"
            size="sm"
            onClick={() => update({ q: undefined, role: undefined })}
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
          <Table className="min-w-[64rem] table-fixed">
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead className="w-32">Login</TableHead>
                <TableHead className="w-60">Email</TableHead>
                <TableHead className="w-28">Role</TableHead>
                <TableHead className="w-24">Status</TableHead>
                <TableHead className="w-32">Joined</TableHead>
                <TableHead className="w-40" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {isPending &&
                Array.from({ length: 5 }).map((_, i) => (
                  <TableRow key={i}>
                    <TableCell colSpan={7}>
                      <Skeleton className="h-6 w-full" />
                    </TableCell>
                  </TableRow>
                ))}
              {data?.data.map((u) => (
                <TableRow key={u.id}>
                  <TableCell className="truncate font-medium" title={u.name}>
                    {u.name}
                  </TableCell>
                  <TableCell
                    className="truncate text-sm text-muted-foreground"
                    title={u.login}
                  >
                    {u.login}
                  </TableCell>
                  <TableCell className="truncate text-sm" title={u.email}>
                    {u.email}
                  </TableCell>
                  <TableCell>
                    <RoleBadge role={u.role} />
                  </TableCell>
                  <TableCell>
                    <UserStatusBadge approved={u.approved} banned={u.banned} />
                  </TableCell>
                  <TableCell className="text-sm text-muted-foreground">
                    {date(u.createdAt)}
                  </TableCell>
                  <TableCell>
                    <div className="flex items-center justify-end gap-1">
                      {!u.approved && !u.banned && (
                        <Button
                          size="sm"
                          disabled={approve.isPending}
                          onClick={() => approve.mutate(u.id)}
                        >
                          <Check /> Approve
                        </Button>
                      )}
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label={`Actions for ${u.name}`}
                          >
                            <MoreVertical />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem
                            onClick={() => setDialog({ mode: 'edit', user: u })}
                          >
                            Edit
                          </DropdownMenuItem>
                          {!u.approved && (
                            <DropdownMenuItem
                              onClick={() => approve.mutate(u.id)}
                            >
                              Approve
                            </DropdownMenuItem>
                          )}
                          <DropdownMenuItem
                            onClick={() =>
                              ban.mutate({ id: u.id, banned: !u.banned })
                            }
                          >
                            {u.banned ? 'Unban' : 'Ban'}
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            className="text-destructive"
                            onClick={async () => {
                              if (
                                await confirm({
                                  title: `Delete ${u.name}?`,
                                  description:
                                    'The account is permanently removed. Ban it instead if it has related data.',
                                  confirmText: 'Delete',
                                  destructive: true,
                                })
                              )
                                remove.mutate(u.id)
                            }}
                          >
                            Delete
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
              {data && data.data.length === 0 && (
                <TableRow>
                  <TableCell
                    colSpan={7}
                    className="py-12 text-center text-muted-foreground"
                  >
                    No users match your filters.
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

      <Dialog open={!!dialog} onOpenChange={(o) => !o && setDialog(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {dialog?.mode === 'edit' ? 'Edit user' : 'New user'}
            </DialogTitle>
          </DialogHeader>
          <form
            className="grid grid-cols-2 gap-3"
            onSubmit={(e) => {
              e.preventDefault()
              save.mutate()
            }}
          >
            <TextField
              label="Login"
              value={form.login}
              onChange={(v) => setForm({ ...form, login: v })}
            />
            <TextField
              label={
                dialog?.mode === 'edit' ? 'New password (optional)' : 'Password'
              }
              type="password"
              value={form.password}
              onChange={(v) => setForm({ ...form, password: v })}
              required={dialog?.mode === 'create'}
            />
            <TextField
              label="Name"
              value={form.name}
              onChange={(v) => setForm({ ...form, name: v })}
            />
            <TextField
              label="Email"
              type="email"
              value={form.email}
              onChange={(v) => setForm({ ...form, email: v })}
            />
            <div className="space-y-1.5">
              <Label>Role</Label>
              <Select
                value={form.role}
                onValueChange={(v) => setForm({ ...form, role: v as Role })}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {ROLES.map((r) => (
                    <SelectItem key={r} value={r}>
                      {r}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {isCustomerForm && (
              <>
                <TextField
                  label="Phone"
                  value={form.phone}
                  onChange={(v) => setForm({ ...form, phone: v })}
                />
                <TextField
                  label="Tax ID"
                  value={form.taxId}
                  onChange={(v) => setForm({ ...form, taxId: v })}
                />
                <TextField
                  label="Manager name"
                  value={form.managerName}
                  onChange={(v) => setForm({ ...form, managerName: v })}
                />
                <TextField
                  label="Address"
                  value={form.address}
                  onChange={(v) => setForm({ ...form, address: v })}
                />
              </>
            )}
            <DialogFooter className="col-span-2">
              <Button type="submit" disabled={save.isPending}>
                Save
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}

function TextField({
  label,
  value,
  onChange,
  type = 'text',
  required = true,
}: {
  label: string
  value: string
  onChange: (v: string) => void
  type?: string
  required?: boolean
}) {
  return (
    <div className="space-y-1.5">
      <Label>{label}</Label>
      <Input
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        required={required}
      />
    </div>
  )
}
