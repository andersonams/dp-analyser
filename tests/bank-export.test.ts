import { expect, it } from 'vitest'
import { buildPublishedBankWorkbook } from '../src/lib/bank-export'
import type { BankPerson } from '../src/lib/bank'

it('exporta abas por tipo e variações sem sessões de bases', async () => {
  const person = { page: 1, company: 'Origem', name: 'Pessoa A', cpf: '52998224725', role: 'Cargo', admission: '01/01/2020', periodEnd: '15/12/2026', balance: '77:39', rows: [] } satisfies BankPerson
  const other = { ...person, page: 2, name: 'Pessoa B', balance: '-01:00' }
  const data = { cutoff: '2026-12-15', previousChange: -40, previousCutoff: '2026-12-14', monthlyChange: 479, monthlyBaseDate: '2026-11-30', monthlyBase: 4180, monthlyBaseSource: 'saldo inicial do espelho', monthlyUnavailableReason: null }
  const workbook = buildPublishedBankWorkbook([{ ...person, category: 'incorporacao' }, { ...other, category: 'obra' }], [{ page: 1, cutoff: '15/12/2026', minutes: '4659', data }])
  expect(workbook.worksheets).toHaveLength(2)
  const first = workbook.getWorksheet('Incorporação')!, second = workbook.getWorksheet('Obra')!
  expect(first.getRow(2).values).toEqual([, 'Apelido Empregador', 'Nome', 'Setor', 'Gestor', 'Cargo Atual', 'BH', 'Variação desde coleta anterior', 'Variação no mês', 'CPF', 'Admissão'])
  expect(first.getCell('F3').value).toBe('77:39')
  expect(first.getCell('G3').value).toBe('-00:40')
  expect(first.getCell('H3').value).toBe('+07:59')
  expect(second.getCell('G3').value).toBe('Indisponível')
  expect(first.rowCount).toBe(3)
  expect((await workbook.xlsx.writeBuffer()).byteLength).toBeGreaterThan(0)
})
