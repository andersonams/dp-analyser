import { describe, expect, it } from 'vitest'
import { companyIndicators, employmentIndicators } from '../server/dashboard-calculations'

describe('indicadores mensais publicados', () => {
  it('usa o saldo inicial do espelho e identifica bases incompatíveis', () => {
    const openingBalance = { date: '2026-11-30', minutes: 4180, periodStart: '2026-12-01', periodTotal: 479 }
    const current = { date: '2026-12-15', minutes: 4659, openingBalance }
    expect(employmentIndicators('2026-12', [current], [])).toMatchObject({ monthlyBase: 4180, monthlyChange: 479, monthlyBaseDate: '2026-11-30' })
    expect(employmentIndicators('2026-12', [{ date: '2026-11-30', minutes: 4000 }, current], [])).toMatchObject({ monthlyChange: null, monthlyUnavailableReason: 'O saldo inicial diverge do fechamento publicado do mês anterior' })
    expect(employmentIndicators('2026-12', [{ ...current, openingBalance: { ...openingBalance, periodTotal: 1 } }], [])).toMatchObject({ monthlyChange: null, monthlyUnavailableReason: 'O total do período diverge da variação entre saldos' })
  })
  it('distingue variação mensal da variação desde o corte anterior', () => {
    const result = employmentIndicators('2026-12', [
      { date: '2026-11-30', minutes: 360 },
      { date: '2026-12-05', minutes: 480 },
      { date: '2026-12-12', minutes: 660 }
    ], Array.from({ length: 12 }, (_, i) => ({ date: `2026-12-${String(i + 1).padStart(2, '0')}`, schedule: i === 0 ? [480, 720, 780, 1020] : [] })))
    expect(result).toMatchObject({ balance: 660, monthlyChange: 300, previousChange: 180, scheduledMinutes: 480, workloadPercent: 62.5 })
  })

  it('não inventa fechamento ou taxa para base zero e carga desconhecida', () => {
    const missing = employmentIndicators('2026-12', [{ date: '2026-11-29', minutes: 100 }, { date: '2026-12-05', minutes: -60 }], [])
    expect(missing).toMatchObject({ monthlyChange: null, growthPercent: null, workloadPercent: null })
    const zero = employmentIndicators('2026-12', [{ date: '2026-11-30', minutes: 0 }, { date: '2026-12-05', minutes: -60 }], [])
    expect(zero).toMatchObject({ monthlyChange: -60, growthPercent: null, workloadPercent: null })
  })

  it('trata saldos negativos e troca de sinal sem percentual de crescimento', () => {
    const negative = employmentIndicators('2027-01', [{ date: '2026-12-31', minutes: -60 }, { date: '2027-01-05', minutes: 30 }], [])
    expect(negative).toMatchObject({ monthlyChange: 90, growthPercent: null, previousChange: 90 })
    const changedSign = employmentIndicators('2027-01', [{ date: '2026-12-31', minutes: 60 }, { date: '2027-01-05', minutes: -30 }], [])
    expect(changedSign).toMatchObject({ monthlyChange: -90, growthPercent: null })
  })

  it('não calcula carga com uma escala fora de ordem', () => {
    const result = employmentIndicators('2026-12', [{ date: '2026-11-30', minutes: 60 }, { date: '2026-12-02', minutes: 120 }], [{ date: '2026-12-01', schedule: [480, 1080] }, { date: '2026-12-02', schedule: [1020, 540] }])
    expect(result).toMatchObject({ scheduledMinutes: null, workloadPercent: null })
  })

  it('persiste população e denominadores elegíveis no consolidado', () => {
    const result = companyIndicators([
      { employmentId: 'a', cutoff: '2026-12-12', balance: 660, monthlyBase: 360, monthlyChange: 300, scheduledMinutes: 480 },
      { employmentId: 'b', cutoff: '2026-12-12', balance: -30, monthlyBase: 0, monthlyChange: -30, scheduledMinutes: null },
      { employmentId: 'c', cutoff: '2026-12-05', balance: 60, monthlyBase: 30, monthlyChange: 30, scheduledMinutes: 60 }
    ])
    expect(result).toMatchObject({ positive: 720, negative: -30, monthlyChange: 270, lagging: ['c'], growth: { numerator: 300, denominator: 360, population: ['a'], excluded: ['b', 'c'] }, workload: { numerator: 300, denominator: 480, population: ['a'] } })
  })
})
