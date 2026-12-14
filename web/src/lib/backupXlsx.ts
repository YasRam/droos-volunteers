/**
 * The site backup as one Excel file: a sheet per table, row 1 the column names, one row per record.
 * Sheet «_info» holds what the JSON file holds around the tables, and which columns hold JSON
 * (arrays, objects) so they come back as JSON and not as text. Restores like the .json.gz file.
 */
export type BackupFile = { app: string; exported_at: string; exported_by?: string; schema?: number; rows: number; counts: Record<string, number>; tables: Record<string, unknown[]> }

const INFO = '_info'

export async function backupToXlsx(file: BackupFile): Promise<Blob> {
  const ExcelJS = (await import('exceljs')).default
  const wb = new ExcelJS.Workbook()
  const info = wb.addWorksheet(INFO)
  info.addRow(['app', file.app])
  info.addRow(['schema', file.schema ?? null])
  info.addRow(['exported_at', file.exported_at])
  info.addRow(['exported_by', file.exported_by ?? null])
  info.addRow([])
  info.addRow(['table', 'rows', 'json columns', 'sheet'])
  Object.keys(file.tables).forEach((t, i) => {
    const rows = file.tables[t] as Record<string, unknown>[]
    const cols = [...new Set(rows.flatMap((r) => Object.keys(r)))]
    const json = cols.filter((c) => rows.some((r) => r[c] !== null && typeof r[c] === 'object'))
    // A sheet name is at most 31 characters; the table's real name stays in _info.
    const sheet = `t${i + 1} ${t}`.slice(0, 31)
    info.addRow([t, rows.length, json.join(','), sheet])
    const ws = wb.addWorksheet(sheet)
    ws.addRow(cols)
    for (const r of rows) ws.addRow(cols.map((c) => (r[c] === null || r[c] === undefined ? null : json.includes(c) ? JSON.stringify(r[c]) : r[c])))
  })
  return new Blob([await wb.xlsx.writeBuffer()], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
}

export async function xlsxToBackup(buf: ArrayBuffer): Promise<BackupFile> {
  const ExcelJS = (await import('exceljs')).default
  const wb = new ExcelJS.Workbook()
  await wb.xlsx.load(buf)
  const info = wb.getWorksheet(INFO)
  if (!info) throw { message: 'الملف ده مش نسخة احتياطية من الموقع' }
  const meta: Record<string, unknown> = {}
  const tables: Record<string, unknown[]> = {}
  const counts: Record<string, number> = {}
  let inTables = false
  info.eachRow((row) => {
    const v = (row.values as unknown[]).slice(1)
    if (v[0] === 'table') return void (inTables = true)
    if (!inTables) return void (v[0] && (meta[String(v[0])] = v[1] ?? null))
    const [t, , jsonCols, sheet] = v as [string, number, string | null, string]
    const ws = wb.getWorksheet(sheet)
    if (!ws) throw { message: `الشيت ${sheet} مش موجود في الملف` }
    const json = new Set(String(jsonCols ?? '').split(',').filter(Boolean))
    const cols = ((ws.getRow(1).values as unknown[]) ?? []).slice(1).map(String)
    const rows: Record<string, unknown>[] = []
    ws.eachRow((r, n) => {
      if (n === 1) return
      const vals = (r.values as unknown[]).slice(1)
      const rec: Record<string, unknown> = {}
      cols.forEach((c, i) => {
        let x = vals[i] ?? null
        if (x && typeof x === 'object' && 'richText' in (x as object)) x = (x as { richText: { text: string }[] }).richText.map((p) => p.text).join('')
        if (x && typeof x === 'object' && 'text' in (x as object)) x = (x as { text: string }).text
        if (x instanceof Date) x = x.toISOString()
        rec[c] = x !== null && json.has(c) ? JSON.parse(String(x)) : x
      })
      rows.push(rec)
    })
    tables[t] = rows
    counts[t] = rows.length
  })
  if (meta.app !== 'droos-volunteers') throw { message: 'الملف ده مش نسخة احتياطية من الموقع' }
  return {
    app: 'droos-volunteers',
    schema: meta.schema ? Number(meta.schema) : undefined,
    exported_at: String(meta.exported_at ?? ''),
    exported_by: meta.exported_by ? String(meta.exported_by) : undefined,
    counts,
    rows: Object.values(counts).reduce((a, b) => a + b, 0),
    tables,
  }
}
