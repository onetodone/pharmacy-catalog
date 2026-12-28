import { useEffect, useRef, useState } from 'react'
import { Search } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Input } from '@/components/ui/input'

const DEBOUNCE_MS = 300

/** Search box that reports the text once typing pauses. */
export function SearchInput({
  value,
  onChange,
  placeholder,
  className,
}: {
  value: string
  onChange: (value: string) => void
  placeholder: string
  className?: string
}) {
  const [text, setText] = useState(value)
  const [applied, setApplied] = useState(value)
  const timer = useRef<number>(undefined)

  // Follow outside changes: reset button, browser back and forward.
  if (value !== applied) {
    setApplied(value)
    setText(value)
  }

  useEffect(() => () => window.clearTimeout(timer.current), [value])

  return (
    <div className={cn('relative', className)}>
      <Search className="absolute top-1/2 left-2.5 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
      <Input
        type="search"
        className="h-8 bg-background pl-8"
        placeholder={placeholder}
        aria-label={placeholder}
        value={text}
        onChange={(e) => {
          const next = e.target.value
          setText(next)
          window.clearTimeout(timer.current)
          timer.current = window.setTimeout(() => onChange(next), DEBOUNCE_MS)
        }}
      />
    </div>
  )
}
