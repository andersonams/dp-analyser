export function stable(value: any): string {
  if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`
  if (value && typeof value === 'object') return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${stable(value[key])}`).join(',')}}`
  return JSON.stringify(value)
}
export function readerSourceKeys(payload: any): Set<string> {
  const keys = new Set<string>()
  const time = (value: string) => { const [h, m] = value.split(':').map(Number); return h! * 60 + m! }
  const date = (value: string) => value.split('/').reverse().join('-')
  for (const person of payload.people ?? []) {
    for (const row of person.rows ?? []) {
      if (row.issue || !/^\d{2}\/\d{2}\/\d{4}$/.test(row.date)) continue
      keys.add(stable([row.page, 'journey', date(row.date), { punches: row.punches.map(time), observation: row.observation, schedule: row.schedule?.map(time) ?? null }]))
    }
    if (person.periodEnd && person.balance) {
      const sign = person.balance.startsWith('-') ? -1 : 1
      const minutes = sign * time(person.balance.replace(/^-/, ''))
      const opening = person.openingBalance
      const signed = (value: string) => (value.startsWith('-') ? -1 : 1) * time(value.replace(/^-/, ''))
      keys.add(stable([person.page, 'balance', date(person.periodEnd), { minutes, sign, ...(opening ? { openingBalance: { date: date(opening.date), minutes: signed(opening.value), periodStart: date(opening.periodStart), periodTotal: opening.periodTotal === null ? null : signed(opening.periodTotal) } } : {}) }]))
    }
  }
  return keys
}
