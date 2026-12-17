import { readFile } from 'node:fs/promises'
import { expect, it } from 'vitest'
import { readBankPdf } from '../server/pdf-reader'

it('lê o espelho de referência em memória e distingue o corte da base inicial', async () => {
  const bytes = await readFile('artefacts/INCORPORAÇÃO.pdf')
  const result = await readBankPdf(bytes)
  expect(result.fileHash).toMatch(/^[a-f0-9]{64}$/)
  expect(result.people).toHaveLength(45)
  expect(result.diagnostics).toEqual([])
  expect(result.people[0]).toMatchObject({ periodEnd: '05/12/2026', openingBalance: { date: '30/11/2026', periodStart: '01/12/2026' } })
})
