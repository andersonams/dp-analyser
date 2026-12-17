export type BalancePoint = { date: string, minutes: number, openingBalance?: { date: string, minutes: number, periodStart: string, periodTotal: number | null } }
export type JourneyPoint = { date: string, schedule: number[] | null }

/** Calculate one employment's monthly position from published facts only. */
export function employmentIndicators(month: string, balances: BalancePoint[], journeys: JourneyPoint[]) {
  const ordered = [...balances].sort((a, b) => a.date.localeCompare(b.date))
  const inMonth = ordered.filter(point => point.date.startsWith(`${month}-`))
  const current = inMonth.at(-1)
  if (!current) return null
  const previous = ordered.filter(point => point.date < current.date).at(-1)
  const [year, number] = month.split('-').map(Number)
  const previousMonthEnd = new Date(Date.UTC(year!, number! - 1, 0)).toISOString().slice(0, 10)
  const publishedBase = ordered.find(point => point.date === previousMonthEnd)
  const opening = current.openingBalance?.date === previousMonthEnd ? current.openingBalance : null
  const conflict = Boolean(publishedBase && opening && publishedBase.minutes !== opening.minutes)
  const totalConflict = Boolean(opening && opening.periodStart === `${month}-01` && opening.periodTotal !== null && current.minutes - opening.minutes !== opening.periodTotal)
  const monthlyBase = conflict || totalConflict ? null : publishedBase ?? (opening ? { date: opening.date, minutes: opening.minutes } : null)
  const priorPreview = ordered.filter(point => point.date < `${month}-01`).at(-1)
  const monthlyChange = monthlyBase ? current.minutes - monthlyBase.minutes : null
  const covered = journeys.filter(point => point.date.startsWith(`${month}-`) && point.date <= current.date)
  const cutoffDay = Number(current.date.slice(8, 10))
  const knownSchedule = new Set(covered.map(point => point.date)).size === cutoffDay && covered.every(point => point.schedule !== null && point.schedule.length % 2 === 0 && point.schedule.every((value, index, schedule) => Number.isInteger(value) && value >= 0 && value < 1440 && (index === 0 || value > schedule[index - 1]!)))
  const scheduled = knownSchedule ? covered.reduce((sum, point) => {
    const schedule = point.schedule!
    for (let i = 0; i < schedule.length; i += 2) sum += schedule[i + 1]! - schedule[i]!
    return sum
  }, 0) : null
  return {
    cutoff: current.date, balance: current.minutes,
    previousCutoff: previous?.date ?? null, previousChange: previous ? current.minutes - previous.minutes : null,
    monthlyBaseDate: monthlyBase?.date ?? null, monthlyBase: monthlyBase?.minutes ?? null, monthlyChange,
    monthlyBaseSource: monthlyBase ? (publishedBase ? 'fechamento publicado' : 'saldo inicial do espelho') : null,
    priorPreviewDate: !monthlyBase ? priorPreview?.date ?? null : null,
    monthlyUnavailableReason: conflict ? 'O saldo inicial diverge do fechamento publicado do mês anterior' : totalConflict ? 'O total do período diverge da variação entre saldos' : !monthlyBase ? (priorPreview ? 'O último corte do mês anterior não representa seu fechamento' : 'Não há fechamento do mês anterior') : null,
    growthPercent: monthlyChange !== null && monthlyBase!.minutes > 0 && current.minutes >= 0 ? monthlyChange / monthlyBase!.minutes * 100 : null,
    growthUnavailableReason: monthlyChange === null ? 'Variação mensal indisponível' : monthlyBase!.minutes <= 0 ? 'Saldo inicial zero ou negativo' : current.minutes < 0 ? 'O saldo mudou de positivo para negativo' : null,
    scheduledMinutes: scheduled, workloadUnavailableReason: scheduled === null ? 'Carga prevista incompleta ou desconhecida' : scheduled <= 0 ? 'Carga prevista igual a zero' : monthlyChange === null ? 'Variação mensal indisponível' : null,
    workloadPercent: monthlyChange !== null && scheduled !== null && scheduled > 0 ? monthlyChange / scheduled * 100 : null
  }
}

export function companyIndicators(rows: Array<{ employmentId: string, cutoff: string, balance: number, monthlyBase: number | null, monthlyChange: number | null, scheduledMinutes: number | null }>) {
  const cutoff = rows.map(row => row.cutoff).sort().at(-1) ?? null
  const comparable = rows.filter(row => row.cutoff === cutoff && row.monthlyChange !== null)
  const growth = comparable.filter(row => row.monthlyBase! > 0 && row.balance >= 0)
  const workload = comparable.filter(row => row.scheduledMinutes !== null && row.scheduledMinutes > 0)
  const sum = (items: typeof rows, field: 'monthlyChange' | 'monthlyBase' | 'scheduledMinutes') => items.reduce((total, row) => total + (row[field] ?? 0), 0)
  const ratio = (numerator: number, denominator: number) => denominator > 0 ? numerator / denominator * 100 : null
  const growthNumerator = sum(growth, 'monthlyChange'), growthDenominator = sum(growth, 'monthlyBase')
  const workloadNumerator = sum(workload, 'monthlyChange'), workloadDenominator = sum(workload, 'scheduledMinutes')
  return {
    cutoff, population: rows.length, lagging: rows.filter(row => row.cutoff !== cutoff).map(row => row.employmentId),
    positive: rows.reduce((total, row) => total + Math.max(row.balance, 0), 0),
    negative: rows.reduce((total, row) => total + Math.min(row.balance, 0), 0),
    monthlyChange: comparable.length ? sum(comparable, 'monthlyChange') : null,
    monthlyPopulation: comparable.map(row => row.employmentId),
    growth: { percent: ratio(growthNumerator, growthDenominator), numerator: growthNumerator, denominator: growthDenominator, population: growth.map(row => row.employmentId), excluded: rows.filter(row => !growth.includes(row)).map(row => row.employmentId) },
    workload: { percent: ratio(workloadNumerator, workloadDenominator), numerator: workloadNumerator, denominator: workloadDenominator, population: workload.map(row => row.employmentId), excluded: rows.filter(row => !workload.includes(row)).map(row => row.employmentId) }
  }
}
