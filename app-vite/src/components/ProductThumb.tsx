import { Package } from 'lucide-react'
import { assetUrl } from '@/lib/api'

export function ProductThumb({ cover }: { cover?: string | null }) {
  return (
    <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded border bg-white">
      {cover ? (
        <img
          src={assetUrl(cover)}
          alt=""
          loading="lazy"
          className="h-full w-full object-contain"
        />
      ) : (
        <Package className="h-4 w-4 text-slate-300" />
      )}
    </div>
  )
}
