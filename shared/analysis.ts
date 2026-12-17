export interface Item { str: string; transform: number[]; width: number }
export interface Row { name: string; registration: string; page: number; date: string; punches: string[]; observation: string; issue?: string }
export interface Diagnostic { page: number; reason: string }
export type Category = 'less' | 'equal' | 'more' | 'review' | 'empty' | 'failure'
export function classify(row: Row): { category: Category; minutes: number | null; reason: string } {
  if (row.issue) return { category: 'failure', minutes: null, reason: row.issue }
  if (!row.punches.length) return { category: 'empty', minutes: null, reason: 'Sem batidas registradas' }
  if (row.punches.length !== 4) return { category: 'review', minutes: null, reason: `${row.punches.length} batida(s)` }
  if (row.observation) return { category: 'review', minutes: null, reason: `Observação: ${row.observation}` }
  const times = row.punches.map(t => { const [h, m] = t.split(':').map(Number); return h! < 24 && m! < 60 ? h! * 60 + m! : NaN })
  if (times.some((t, i) => !Number.isFinite(t) || t >= 1440 || (i > 0 && t <= times[i - 1]!))) return { category: 'review', minutes: null, reason: 'Batidas fora de ordem ou inválidas' }
  const minutes = times[2]! - times[1]!
  return { category: minutes < 60 ? 'less' : minutes === 60 ? 'equal' : 'more', minutes, reason: '' }
}
const pos = (i: Item) => i.transform[4]!
const y = (i: Item) => i.transform[5]!
const near = (a: Item, b: Item) => Math.abs(y(a) - y(b)) < 3
const datePattern = /^(\d{2})\/(\d{2})\s+(Seg|Ter|Qua|Qui|Sex|Sab|Sáb|Dom|Fer)/i
function parseDate(s: string): Date | null { const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(s); if (!m) return null; const d = new Date(Date.UTC(+m[3]!, +m[2]! - 1, +m[1]!)); return d.getUTCDate() === +m[1]! && d.getUTCMonth() === +m[2]! - 1 ? d : null }
export function parsePage(items: Item[], page: number): { rows: Row[]; diagnostics: Diagnostic[] } {
  const diagnostics: Diagnostic[] = []
  const fail = (reason: string) => ({ rows: [] as Row[], diagnostics: [{ page, reason }] })
  if (!items.some(i => i.str.trim())) return fail('Página sem texto extraível')
  const find = (s: string) => items.find(i => i.str.trim() === s)
  const nameLabel = find('Nome:'), periodLabel = find('Período:'), regLabel = find('Matrícula:')
  const data = find('Data'), points = find('Pontos'), fa = find('FA')
  if (!nameLabel || !periodLabel || !data || !points || !fa || !near(data, points) || !near(data, fa)) return fail('Layout ou coluna Pontos não reconhecido')
  if (['Nome:', 'Período:', 'Data', 'Pontos', 'FA'].some(label => items.filter(item => item.str.trim() === label).length !== 1)) return fail('Cabeçalho ambíguo; confira a página')
  const dateGap = pos(points) - pos(data), nextGap = pos(fa) - pos(points)
  if (dateGap <= 0 || nextGap <= 0 || dateGap > nextGap * 1.25 || [data, points, fa].some(header => items.filter(i => i.str.trim() === header.str.trim() && near(i, header)).length !== 1)) return fail('Layout ou coluna Pontos não reconhecido')
  const pointsStart = pos(data) + dateGap / 2
  const pointsEnd = Math.min(pos(points) + dateGap / 2, pos(fa))
  const dateLimit = pointsStart
  const name = items.filter(i => near(i, nameLabel) && pos(i) > pos(nameLabel) + 20 && pos(i) < 350).map(i => i.str.trim()).join(' ').trim()
  const periodItems = items.filter(i => near(i, periodLabel) && pos(i) > pos(periodLabel) + 20 && /(\d{2}\/\d{2}\/\d{4})\s+a\s+(\d{2}\/\d{2}\/\d{4})/.test(i.str))
  if (periodItems.length !== 1) return fail('Período ausente ou ambíguo')
  const period = periodItems[0]!.str.match(/(\d{2}\/\d{2}\/\d{4})\s+a\s+(\d{2}\/\d{2}\/\d{4})/)
  const start = period && parseDate(period[1]!), end = period && parseDate(period[2]!)
  if (!start || !end || end < start || end.getTime() - start.getTime() > 370 * 86400000) return fail('Período ausente ou inválido')
  const registration = regLabel ? items.filter(i => near(i, regLabel) && pos(i) > pos(regLabel) + 35 && pos(i) < 60).map(i => i.str.trim()).join(' ') : ''
  const dates = items.filter(i => pos(i) < dateLimit && y(i) < y(data) && datePattern.test(i.str.trim()))
  const expected: string[] = []
  for (let d = new Date(start); d <= end; d.setUTCDate(d.getUTCDate() + 1)) expected.push(`${String(d.getUTCDate()).padStart(2, '0')}/${String(d.getUTCMonth() + 1).padStart(2, '0')}/${d.getUTCFullYear()}`)
  const counts = new Map<string, number>()
  const rows: Row[] = dates.map(dateItem => {
    const match = dateItem.str.trim().match(datePattern)!
    const candidates = expected.filter(d => d.startsWith(`${match[1]}/${match[2]}/`))
    const date = candidates.length === 1 ? candidates[0]! : `${match[1]}/${match[2]}`
    counts.set(date, (counts.get(date) ?? 0) + 1)
    const cell = items.filter(i => near(i, dateItem) && pos(i) >= pointsStart && pos(i) < pointsEnd).sort((a, b) => pos(a) - pos(b))
    const raw = cell.map(i => i.str.trim()).join(' ').trim()
    const punches = raw.match(/\b\d{2}:\d{2}\b/g) ?? []
    const observation = items.filter(i => near(i, dateItem) && pos(i) >= pointsEnd && pos(i) < pos(fa) - 5).map(i => i.str.trim()).filter(Boolean).join(' ')
    let issue = !name ? 'Identificação do funcionário ausente ou incerta' : candidates.length !== 1 ? 'Data fora do período ou incerta' : undefined
    if (raw.replace(/\b\d{2}:\d{2}\b/g, '').trim() || /[\uFFFD\u0000]/.test(name + observation)) issue = 'Texto ilegível ou conteúdo inesperado na linha'
    if (/\b\d{2}:\d{2}\b/.test(observation)) issue = 'Horário fora da coluna Pontos; confira o layout'
    return { name, registration, page, date, punches, observation, issue }
  })
  for (const row of rows) if ((counts.get(row.date) ?? 0) > 1) row.issue = 'Data duplicada'
  const missing = expected.filter(d => !counts.has(d))
  if (missing.length) diagnostics.push({ page, reason: `Datas ausentes: ${missing.join(', ')}` })
  if ([...counts.values()].some(n => n > 1)) diagnostics.push({ page, reason: 'Datas duplicadas' })
  if (!name) diagnostics.push({ page, reason: 'Identificação do funcionário ausente ou incerta' })
  if (!dates.length) return fail('Nenhuma linha de data reconhecida')
  return { rows, diagnostics }
}

export function checkIdentities(rows: Row[]): Diagnostic[] {
  const namesByRegistration = new Map<string, Set<string>>()
  for (const row of rows) if (row.registration) {
    const names = namesByRegistration.get(row.registration) ?? new Set<string>()
    names.add(row.name); namesByRegistration.set(row.registration, names)
  }
  const pages = new Set<number>()
  for (const row of rows) if (row.registration && (namesByRegistration.get(row.registration)?.size ?? 0) > 1) {
    row.issue = 'Matrícula associada a nomes conflitantes'; pages.add(row.page)
  }
  return [...pages].map(page => ({ page, reason: 'Matrícula associada a nomes conflitantes' }))
}
