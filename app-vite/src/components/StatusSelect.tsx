import type { ReactNode } from 'react'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'

/** Status badge that opens a list of the statuses it can change to. */
export function StatusSelect<T extends string>({
  label,
  value,
  options,
  renderBadge,
  onChange,
  disabled,
}: {
  label: string
  value: T
  options: T[]
  renderBadge: (status: T) => ReactNode
  onChange: (status: T) => void
  disabled?: boolean
}) {
  return (
    <Select
      value={value}
      onValueChange={(v) => onChange(v as T)}
      disabled={disabled}
    >
      <SelectTrigger className="h-8 bg-background px-1.5" aria-label={label}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {options.map((s) => (
          <SelectItem key={s} value={s}>
            {renderBadge(s)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
