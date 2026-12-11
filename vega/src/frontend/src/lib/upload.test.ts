import { describe, expect, it } from 'vitest'
import { MAX_BATCH_BYTES, MAX_FILE_BYTES, MAX_FILES_PER_REQUEST, extensionOf, planUpload } from './upload'

const MIB = 1024 * 1024

function files(count: number, size = 1000, ext = '.gpx') {
  return Array.from({ length: count }, (_, i) => ({ name: `run-${i}${ext}`, size }))
}

describe('planUpload', () => {
  it('sends at most 50 files in one request', () => {
    const plan = planUpload(files(120))
    expect(plan.batches.map((b) => b.length)).toEqual([50, 50, 20])
    expect(plan.rejected).toEqual([])
  })

  it('starts a new request before the total would pass 190 MiB', () => {
    const plan = planUpload(files(5, 45 * MIB))
    expect(plan.batches.map((b) => b.length)).toEqual([4, 1])
    for (const batch of plan.batches) {
      expect(batch.reduce((sum, f) => sum + f.size, 0)).toBeLessThanOrEqual(MAX_BATCH_BYTES)
    }
  })

  it('refuses a file over 50 MiB before uploading it, and keeps the others', () => {
    const big = { name: 'huge.fit', size: MAX_FILE_BYTES + 1 }
    const plan = planUpload([big, ...files(2)])
    expect(plan.rejected).toEqual([{ file: big, reason: 'The file is larger than 50 MB.' }])
    expect(plan.batches).toHaveLength(1)
    expect(plan.batches[0]).toHaveLength(2)
  })

  it('accepts exactly 50 MiB', () => {
    expect(planUpload([{ name: 'ok.fit', size: MAX_FILE_BYTES }]).rejected).toEqual([])
  })

  it('refuses other file types, whatever the case of the extension', () => {
    const plan = planUpload([
      { name: 'notes.txt', size: 10 },
      { name: 'RIDE.TCX', size: 10 },
      { name: 'noext', size: 10 },
    ])
    expect(plan.rejected.map((r) => r.file.name)).toEqual(['notes.txt', 'noext'])
    expect(plan.batches).toEqual([[{ name: 'RIDE.TCX', size: 10 }]])
  })

  it('returns no request for an empty selection', () => {
    expect(planUpload([])).toEqual({ batches: [], rejected: [] })
  })

  it('agrees with the backend limits', () => {
    expect(MAX_FILES_PER_REQUEST).toBe(50)
    expect(MAX_BATCH_BYTES).toBeLessThan(200 * MIB)
  })
})

describe('extensionOf', () => {
  it('reads the last extension in lower case', () => {
    expect(extensionOf('a.b.GPX')).toBe('.gpx')
    expect(extensionOf('file')).toBe('')
  })
})
