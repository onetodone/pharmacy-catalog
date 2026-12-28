import { useSearchParams } from 'react-router-dom'

type Patch = Record<string, string | number | undefined>

/**
 * List state (page, page size, filters) kept in the URL, so it survives a
 * reload and can be shared. Any change other than `page` returns to page 1.
 */
export function useListParams(
  pageSizes: readonly number[],
  defaultPageSize: number,
) {
  const [params, setParams] = useSearchParams()

  const page = Math.max(1, Math.trunc(Number(params.get('page'))) || 1)
  const requestedSize = Number(params.get('size'))
  const pageSize = pageSizes.includes(requestedSize)
    ? requestedSize
    : defaultPageSize

  /** Empty and undefined values remove the parameter. */
  const update = (patch: Patch, options?: { replace?: boolean }) => {
    setParams((prev) => {
      const next = new URLSearchParams(prev)
      if (!('page' in patch)) next.delete('page')
      for (const [key, value] of Object.entries(patch)) {
        if (value === undefined || value === '') next.delete(key)
        else next.set(key, String(value))
      }
      return next
    }, options)
  }

  const setPage = (next: number) => {
    update({ page: next > 1 ? next : undefined })
    window.scrollTo({ top: 0 })
  }

  const setPageSize = (size: number) =>
    update({ size: size === defaultPageSize ? undefined : size })

  return { params, page, pageSize, update, setPage, setPageSize }
}
