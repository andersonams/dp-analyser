import { createHash } from 'node:crypto'
export function bankReview(payload: any) {
  const people = payload.people ?? []
  const fingerprint = createHash('sha256').update(JSON.stringify(payload)).digest('hex')
  const normalize = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim().toUpperCase()
  const counts = new Map<string, number>()
  for (const person of people) { const name = normalize(person.name); counts.set(name, (counts.get(name) ?? 0) + 1) }
  const diagnostics = [...(payload.diagnostics ?? [])]
  for (const person of people) {
    if (person.periodEnd !== people[0]?.periodEnd) diagnostics.push({ page: person.page, reason: `Período de ${person.name} diverge das demais páginas` })
    if ((counts.get(normalize(person.name)) ?? 0) > 1) diagnostics.push({ page: person.page, reason: `Funcionário duplicado ou ambíguo: ${person.name}` })
    const opening = person.openingBalance
    if (opening && opening.periodTotal !== null && person.balance) {
      const iso = (value: string) => value.split('/').reverse().join('-')
      const start = iso(opening.periodStart), end = iso(person.periodEnd), base = iso(opening.date)
      const preceding = new Date(`${start}T00:00:00Z`); preceding.setUTCDate(preceding.getUTCDate() - 1)
      const minutes = (value: string) => { const sign = value.startsWith('-') ? -1 : 1; const [h, m] = value.replace(/^-/, '').split(':').map(Number); return sign * (h! * 60 + m!) }
      if (base === preceding.toISOString().slice(0, 10) && start.slice(0, 7) === end.slice(0, 7) && minutes(person.balance) - minutes(opening.value) !== minutes(opening.periodTotal)) diagnostics.push({ page: person.page, reason: 'O total de banco de horas do período diverge da diferença entre os saldos inicial e final' })
    }
  }
  const occurrences = people.flatMap((person: any) => (person.rows ?? []).filter((row: any) => row.reason).map((row: any) => ({ ...row, key: `${person.page}:${row.date}` })))
  return { fingerprint, diagnostics, occurrences, people }
}
