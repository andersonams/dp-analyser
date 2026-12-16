import { parsePage, type Item, type Row, type Diagnostic } from './analysis'
import { normalizeCpf } from '../../shared/cpf'

export interface BankPerson { company: string; cpf: string | null; role: string; admission: string; name: string; page: number; periodEnd: string; balance: string; rows: BankRow[] }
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
  const footer = items.find(item => item.str.trim() === 'Banco de Horas (BH)')
  const balanceText = footer && items.filter(item => sameLine(item, footer) && x(item) > x(footer) && x(item) < 420).map(item => item.str).join(' ')
  const balance = balanceText?.match(/:\s*(-?\d+:\d{2})/)?.[1] ?? ''
  const period = items.find(item => /\d{2}\/\d{2}\/\d{4}\s+a\s+\d{2}\/\d{2}\/\d{4}/.test(item.str))?.str.match(/a\s+(\d{2}\/\d{2}\/\d{4})/)?.[1] ?? ''
  if (!balance || !period || !company) parsed.diagnostics.push({ page, reason: 'Empresa, saldo do rodapé ou período ausente' })
  const schedules = items.filter(item => /\(CH\)/.test(item.str) && y(item) > 700 && x(item) > 300)
  const weekdays = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sab']
  const rows = parsed.rows.map(row => {
    const dateItem = items.find(item => item.str.startsWith(row.date.slice(0, 5)) && x(item) < 55)
    const charge = dateItem && items.find(item => sameLine(item, dateItem) && x(item) >= 370 && x(item) < 400 && /^\d{2}:\d{2}$/.test(item.str.trim()))
    const [day, month, year] = row.date.split('/').map(Number)
    const weekday = weekdays[new Date(Date.UTC(year!, month! - 1, day!)).getUTCDay()]
    const schedule = schedules.find(item => item.str.includes(weekday!))
    const scheduleText = schedule && items.filter(item => sameLine(item, schedule) && x(item) > x(schedule)).map(item => item.str).join(' ')
    const scheduleTimes = scheduleText?.match(/\d{2}:\d{2}/g)?.map(value => { const [h, m] = value.split(':').map(Number); return h! * 60 + m! }) ?? []
    const times = row.punches.map(value => { const [h, m] = value.split(':').map(Number); return h! * 60 + m! })
    let reason = row.issue ?? ''
    if (!reason && (times.some((value, index) => value >= 1440 || Number(row.punches[index]!.slice(3)) >= 60 || (index > 0 && value <= times[index - 1]!)))) reason = 'Batidas inválidas ou fora de ordem'
    if (!reason && row.punches.length === 3 && (scheduleTimes.length < 4 || times[1]! < scheduleTimes[1]! - 120 || times[1]! > scheduleTimes[2]! + 120)) reason = 'Papel da batida intermediária incerto'
    if (!reason && (row.punches.length === 1 || row.punches.length === 2 || row.punches.length > 4)) reason = `${row.punches.length} batida(s), conferir jornada`
    if (!reason && row.punches.length === 0 && !row.observation && (charge || schedule)) reason = 'Dia de trabalho sem batidas ou justificativa'
    if (!reason && row.punches.length === 0 && !row.observation && !charge && !schedules.length) reason = 'Escala indisponível para identificar folga'
    if (!reason && row.punches.length === 0 && row.observation && !/home office|confraterniza|feriado|férias|atestado|abonad/i.test(row.observation)) reason = 'Justificativa requer conferência'
    return { ...row, reason, schedule: scheduleTimes.length ? (scheduleText?.match(/\d{2}:\d{2}/g) ?? []) : null }
  })
  return { person: { company, cpf, role, admission, name: parsed.rows[0]!.name, page, periodEnd: period, balance, rows }, diagnostics: parsed.diagnostics }
}

export const normalizeName = (name: string) => name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim().toUpperCase()
