import { expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { parseBankPage } from '../src/lib/bank'
import type { Item } from '../src/lib/analysis'

it('extrai todas as páginas e saldos do espelho de referência', async () => {
  const pdf = await getDocument({ data: new Uint8Array(readFileSync('artefacts/INCORPORAÇÃO.pdf')) }).promise
  expect(pdf.numPages).toBe(45)
  let rows = 0
  const cpfs = new Set<string>()
  for (let page = 1; page <= pdf.numPages; page++) {
    const content = await (await pdf.getPage(page)).getTextContent()
    const result = parseBankPage(content.items.filter((item): item is typeof item & Item => 'str' in item), page)
    expect(result.diagnostics, `página ${page}`).toEqual([])
    expect(result.person?.balance, `página ${page}`).toMatch(/^-?\d+:\d{2}$/)
    expect(result.person?.cpf, `página ${page}`).toMatch(/^\d{11}$/)
    cpfs.add(result.person!.cpf!)
    if (page === 1) {
      expect(result.person?.balance).toBe('-01:35')
      expect(result.person?.periodEnd).toBe('05/12/2026')
      expect(result.person?.openingBalance).toEqual({ date: '30/11/2026', value: '-01:35', periodStart: '01/12/2026', periodTotal: '00:00' })
    }
    rows += result.person?.rows.length ?? 0
  }
  expect(rows).toBe(225)
  expect(cpfs.size).toBe(45)
})

it('não confunde o período do saldo inicial com o corte do espelho', async () => {
  const pdf = await getDocument({ data: new Uint8Array(readFileSync('artefacts/INCORPORAÇÃO.pdf')) }).promise
  const content = await (await pdf.getPage(1)).getTextContent()
  const items = content.items.filter((item): item is typeof item & Item => 'str' in item)
  const initial = items.find(item => item.str.includes('Saldo Inicial BH'))!
  const reordered = [initial, ...items.filter(item => item !== initial)]
  const result = parseBankPage(reordered, 1)
  expect(result.person?.periodEnd).toBe('05/12/2026')
  expect(result.person?.openingBalance?.periodStart).toBe('01/12/2026')
  expect(result.person?.openingBalance?.date).toBe('30/11/2026')
})

it('classifica as situações diárias usando carga e justificativa', async () => {
  const pdf = await getDocument({ data: new Uint8Array(readFileSync('artefacts/INCORPORAÇÃO.pdf')) }).promise
  const content = await (await pdf.getPage(1)).getTextContent()
  const original = content.items.filter((item): item is typeof item & Item => 'str' in item)
  const rowY = original.find(item => item.str.startsWith('03/12'))!.transform[5]!
  function classify(punches: string, observation = '', charge = true) {
    const items = original.filter(item => Math.abs(item.transform[5]! - rowY) >= 3 || item.transform[4]! < 55)
    if (punches) items.push({ str: punches, transform: [1, 0, 0, 1, 85, rowY], width: 70 })
    if (observation) items.push({ str: observation, transform: [1, 0, 0, 1, 200, rowY], width: 50 })
    if (charge) items.push({ str: '09:00', transform: [1, 0, 0, 1, 378, rowY], width: 20 })
    return parseBankPage(items, 1).person!.rows.find(row => row.date === '03/12/2026')!.reason
  }
  expect(classify('08:00 12:00 13:00 18:00')).toBe('')
  expect(classify('08:00 12:30 18:00')).toBe('')
  expect(classify('08:00 18:00')).toBeTruthy()
  expect(classify('08:00')).toBeTruthy()
  expect(classify('')).toBeTruthy()
  expect(classify('', 'Home Office')).toBe('')
  const result = parseBankPage(original, 1).person!
  expect(result.rows.find(row => row.date === '05/12/2026')!.reason).toBe('')
})

it('diagnostica saldo de rodapé ausente', async () => {
  const pdf = await getDocument({ data: new Uint8Array(readFileSync('artefacts/INCORPORAÇÃO.pdf')) }).promise
  const content = await (await pdf.getPage(1)).getTextContent()
  const items = content.items.filter((item): item is typeof item & Item => 'str' in item && item.str !== 'Banco de Horas (BH)')
  expect(parseBankPage(items, 1).diagnostics.map(item => item.reason)).toContain('Saldo de banco de horas não encontrado no rodapé do espelho')
})
