// Splits the athlete's file selection into requests that POST /activities/import
// accepts: at most 50 files and 200 MiB a request, each file at most 50 MiB
// (src/backend/app/routers/activities.py and app/middleware.py). Files the
// backend would refuse anyway are reported at once instead of being uploaded.

const MIB = 1024 * 1024

export const MAX_FILE_BYTES = 50 * MIB
export const MAX_FILES_PER_REQUEST = 50
/** Under the 200 MiB request limit, leaving room for the multipart headers. */
export const MAX_BATCH_BYTES = 190 * MIB
export const ACCEPTED_EXTENSIONS = ['.fit', '.gpx', '.tcx'] as const

type FileLike = { name: string; size: number }

export type UploadPlan<F extends FileLike> = {
  batches: F[][]
  rejected: { file: F; reason: string }[]
}

export function extensionOf(name: string): string {
  const dot = name.lastIndexOf('.')
  return dot === -1 ? '' : name.slice(dot).toLowerCase()
}

export function planUpload<F extends FileLike>(files: readonly F[]): UploadPlan<F> {
  const batches: F[][] = []
  const rejected: { file: F; reason: string }[] = []
  let current: F[] = []
  let currentBytes = 0

  for (const file of files) {
    if (!(ACCEPTED_EXTENSIONS as readonly string[]).includes(extensionOf(file.name))) {
      rejected.push({ file, reason: 'Only .fit, .gpx and .tcx files can be imported.' })
      continue
    }
    if (file.size > MAX_FILE_BYTES) {
      rejected.push({ file, reason: 'The file is larger than 50 MB.' })
      continue
    }
    if (
      current.length > 0 &&
      (current.length >= MAX_FILES_PER_REQUEST || currentBytes + file.size > MAX_BATCH_BYTES)
    ) {
      batches.push(current)
      current = []
      currentBytes = 0
    }
    current.push(file)
    currentBytes += file.size
  }
  if (current.length > 0) batches.push(current)
  return { batches, rejected }
}
