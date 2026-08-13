import { useCallback, useEffect, useState } from 'react'
import { buildSnapshot } from '../collect/snapshot.js'
import type { Layout } from '../fs/paths.js'
import type { Snapshot } from '../domain/types.js'

export type SnapshotState = {
  readonly snapshot: Snapshot | null
  readonly error: string | null
  readonly loading: boolean
  readonly reload: () => void
}

export const useSnapshot = (layout: Layout): SnapshotState => {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [nonce, setNonce] = useState(0)

  const reload = useCallback(() => {
    setNonce((current) => current + 1)
  }, [])

  useEffect(() => {
    let cancelled = false
    setLoading(true)

    buildSnapshot(layout)
      .then((result) => {
        if (cancelled) return
        setSnapshot(result)
        setError(null)
      })
      .catch((cause: unknown) => {
        if (cancelled) return
        const message = cause instanceof Error ? cause.message : String(cause)
        setError(`Could not scan context sources: ${message}`)
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [layout, nonce])

  return { snapshot, error, loading, reload }
}
