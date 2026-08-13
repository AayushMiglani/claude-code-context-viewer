import { join } from 'node:path'
import { byteSize, classifyEntry, listDirectory } from '../fs/safe-read.js'

export type Footprint = {
  readonly bytes: number
  readonly fileCount: number
}

/** Guards against pathological trees and symlink loops in a plugin cache. */
const MAX_DEPTH = 6

/**
 * Total on-disk size of a skill or agent directory. This is the "iceberg" number: the
 * part of a skill that exists but is not in context, which is exactly what makes
 * progressive disclosure worth measuring.
 */
export const directoryFootprint = async (dir: string, depth = 0): Promise<Footprint> => {
  if (depth > MAX_DEPTH) return { bytes: 0, fileCount: 0 }

  const entries = await listDirectory(dir)
  if (entries.value === null) return { bytes: 0, fileCount: 0 }

  const parts = await Promise.all(
    entries.value.map(async (entry): Promise<Footprint> => {
      const path = join(dir, entry.name)
      const kind = await classifyEntry(dir, entry)
      if (kind === 'directory') return directoryFootprint(path, depth + 1)
      if (kind === 'file') return { bytes: await byteSize(path), fileCount: 1 }
      return { bytes: 0, fileCount: 0 }
    })
  )

  return parts.reduce<Footprint>(
    (total, part) => ({
      bytes: total.bytes + part.bytes,
      fileCount: total.fileCount + part.fileCount
    }),
    { bytes: 0, fileCount: 0 }
  )
}
