import { parsePage, type Item, type Row, type Diagnostic } from './analysis.js'
import { normalizeCpf } from './cpf.js'

export interface BankPerson { company: string; cpf: string | null; role: string; admission: string; name: string; page: number; periodEnd: string; balance: string; rows: BankRow[]; openingBalance?: { date: string, value: string, periodStart: string, periodTotal: string | null } | null }
export interface BankRow extends Row { reason: string; schedule: string[] | null }
const x = (item: Item) => item.transform[4]!
const y = (item: Item) => item.transform[5]!
const sameLine = (a: Item, b: Item) => Math.abs(y(a) - y(b)) < 3

export function parseBankPage(items: Item[], page: number): { person: BankPerson | null; diagnostics: Diagnostic[] } {
  const parsed = parsePage(items, page)
  if (!parsed.rows.length) return { person: null, diagnostics: parsed.diagnostics }
  const companyLabel = items.find(item => item.str.trim() === 'Empresa:')
  const company = companyLabel ? items.filter(item => sameLine(item, companyLabel) && x(item) > x(companyLabel) + 45 && x(item) < 325).map(item => item.str.trim()).join(' ').trim() : ''
  const cpfLabel = items.find(item => item.str.trim() === 'CPF:')
  const cpfText = cpfLabel ? items.filter(item => sameLine(item, cpfLabel) && x(item) > x(cpfLabel) && x(item) < 350).map(item => item.str).join(' ').match(/\d{3}\.?\d{3}\.?\d{3}[-.]?\d{2}/)?.[0] ?? '' : ''
  const cpf = normalizeCpf(cpfText)
  const roleLabel = items.find(item => item.str.trim() === 'Cargo:')
  const departmentLabel = items.find(item => item.str.trim() === 'Depart.:')
  const role = roleLabel ? items.filter(item => sameLine(item, roleLabel) && x(item) > x(roleLabel) + 30 && x(item) < (departmentLabel && sameLine(departmentLabel, roleLabel) ? x(departmentLabel) : 350)).map(item => item.str.trim()).filter(Boolean).join(' ') : ''
  const admissionLabel = items.find(item => item.str.trim() === 'Data de Admissão:')
  const admission = admissionLabel ? items.filter(item => sameLine(item, admissionLabel) && x(item) > x(admissionLabel) + 80 && x(item) < 150).map(item => item.str).join(' ').match(/\d{2}\/\d{2}\/\d{4}/)?.[0] ?? '' : ''
  const footers = items.filter(item => item.str.trim() === 'Banco de Horas (BH)')
  const footer = footers.length === 1 ? footers[0] : undefined
  const balanceText = footer && items.filter(item => sameLine(item, footer) && x(item) >= x(footer) + footer.width - 2 && x(item) < x(footer) + footer.width + 80).map(item => item.str).join(' ').trim()
  const balance = balanceText?.match(/^:\s*(-?\d{1,6}:[0-5]\d)\s*$/)?.[1] ?? ''
  const periodLabel = items.find(item => item.str.trim() === 'Período:')
  const periodText = periodLabel && items.find(item => sameLine(item, periodLabel) && x(item) > x(periodLabel) + 20 && /\d{2}\/\d{2}\/\d{4}\s+a\s+\d{2}\/\d{2}\/\d{4}/.test(item.str))?.str
  const periodMatch = periodText?.match(/(\d{2}\/\d{2}\/\d{4})\s+a\s+(\d{2}\/\d{2}\/\d{4})/)
  const period = periodMatch?.[2] ?? ''
  const initials = items.filter(item => /Saldo Inicial BH\s*\(/i.test(item.str))
  const initial = initials.length === 1 ? initials[0] : undefined
  const initialDate = initial?.str.match(/a\s+(\d{2}\/\d{2}\/\d{4})\)/)?.[1]
  const initialCandidates = initial ? items.filter(item => sameLine(item, initial) && x(item) >= x(initial) + initial.width - 2 && x(item) <= x(initial) + initial.width + 32 && /^-?\d{1,6}:[0-5]\d$/.test(item.str.trim())) : []
  const initialValue = initialCandidates.length === 1 ? initialCandidates[0]!.str.trim() : undefined
  const periodStart = periodMatch?.[1]
  const totalLabels = items.filter(item => item.str.trim() === 'TOTAIS')
  const bhHeaders = items.filter(item => item.str.trim() === 'BH')
  const totals = totalLabels.length === 1 ? totalLabels[0] : undefined
  const bhHeader = bhHeaders.length === 1 ? bhHeaders[0] : undefined
  const totalCandidates = totals && bhHeader ? items.filter(item => sameLine(item, totals) && Math.abs(x(item) - x(bhHeader)) < 12 && /^-?\d{1,6}:[0-5]\d$/.test(item.str.trim())) : []
  const periodTotal = totalCandidates.length === 1 ? totalCandidates[0]!.str.trim() : null
  const openingBalance = initialDate && initialValue && periodStart ? { date: initialDate, value: initialValue, periodStart, periodTotal } : null
  if (initials.length > 1 || (initials.length === 1 && !openingBalance)) parsed.diagnostics.push({ page, reason: 'Saldo inicial ausente ou ambíguo; confira o espelho' })
  if (footers.length > 1) parsed.diagnostics.push({ page, reason: 'Mais de um saldo de banco de horas encontrado no rodapé' })
  if (totalLabels.length > 1 || bhHeaders.length > 1 || totalCandidates.length > 1) parsed.diagnostics.push({ page, reason: 'Total de banco de horas ambíguo; confira o espelho' })
  if (!company) parsed.diagnostics.push({ page, reason: 'Empresa não identificada no espelho' })
  if (!period) parsed.diagnostics.push({ page, reason: 'Data de corte não identificada no espelho' })
  if (!balance) parsed.diagnostics.push({ page, reason: 'Saldo de banco de horas não encontrado no rodapé do espelho' })
  const schedules = items.filter(item => /\(CH\)/.test(item.str) && y(item) > 700 && x(item) > 300)
  const dateHeader = items.find(item => item.str.trim() === 'Data')
  const pointsHeader = items.find(item => item.str.trim() === 'Pontos')
  const chargeHeader = dateHeader && items.find(item => item.str.trim() === 'CH' && sameLine(item, dateHeader))
  const weekdays = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sab']
  const rows = parsed.rows.map(row => {
    const dateItem = dateHeader && pointsHeader && items.find(item => item.str.startsWith(`${row.date.slice(0, 5)} `) && /^\d{2}\/\d{2}\s+(Seg|Ter|Qua|Qui|Sex|Sab|Sáb|Dom|Fer)/i.test(item.str.trim()) && x(item) < (x(dateHeader) + x(pointsHeader)) / 2 && y(item) < y(dateHeader))
    const charge = dateItem && chargeHeader && items.find(item => sameLine(item, dateItem) && Math.abs(x(item) - x(chargeHeader)) < 16 && /^\d{2}:\d{2}$/.test(item.str.trim()))
    const [day, month, year] = row.date.split('/').map(Number)
    const weekday = weekdays[new Date(Date.UTC(year!, month! - 1, day!)).getUTCDay()]
    const schedule = schedules.find(item => item.str.includes(weekday!))
    const scheduleText = schedule && items.filter(item => sameLine(item, schedule) && x(item) > x(schedule)).map(item => item.str).join(' ')
    const scheduleStrings = scheduleText?.match(/\d{2}:\d{2}/g) ?? []
    const scheduleTimes = scheduleStrings.map(value => { const [h, m] = value.split(':').map(Number); return h! * 60 + m! })
    const invalidSchedule = scheduleTimes.length > 0 && (scheduleTimes.length % 2 !== 0 || scheduleStrings.some(value => Number(value.slice(0, 2)) >= 24 || Number(value.slice(3)) >= 60) || scheduleTimes.some((value, index) => index > 0 && value <= scheduleTimes[index - 1]!))
    const times = row.punches.map(value => { const [h, m] = value.split(':').map(Number); return h! * 60 + m! })
    let reason = row.issue ?? ''
    if (!reason && invalidSchedule) reason = 'Escala com horários inválidos ou fora de ordem'
    if (!reason && (times.some((value, index) => value >= 1440 || Number(row.punches[index]!.slice(3)) >= 60 || (index > 0 && value <= times[index - 1]!)))) reason = 'Batidas inválidas ou fora de ordem'
    if (!reason && row.punches.length === 3 && (scheduleTimes.length < 4 || times[1]! < scheduleTimes[1]! - 120 || times[1]! > scheduleTimes[2]! + 120)) reason = 'Papel da batida intermediária incerto'
    if (!reason && (row.punches.length === 1 || row.punches.length === 2 || row.punches.length > 4)) reason = `${row.punches.length} batida(s), conferir jornada`
    if (!reason && row.punches.length === 0 && !row.observation && (charge || schedule)) reason = 'Dia de trabalho sem batidas ou justificativa'
    if (!reason && row.punches.length === 0 && !row.observation && !charge && !schedules.length) reason = 'Escala indisponível para identificar folga'
    if (!reason && row.punches.length === 0 && row.observation && !/home office|confraterniza|feriado|férias|atestado|abonad/i.test(row.observation)) reason = 'Justificativa requer conferência'
    return { ...row, reason, schedule: scheduleTimes.length && !invalidSchedule ? scheduleStrings : null }
  })
  return { person: { company, cpf, role, admission, name: parsed.rows[0]!.name, page, periodEnd: period, balance, rows, openingBalance }, diagnostics: parsed.diagnostics }
}

export const normalizeName = (name: string) => name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim().toUpperCase()
