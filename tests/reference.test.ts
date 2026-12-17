import { expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { parsePage, type Item } from '../src/lib/analysis'

it('compara todas as linhas com Poppler', async () => {
  const pdf = await getDocument({data: new Uint8Array(readFileSync('artefacts/ALMOÇO.pdf'))}).promise
  expect(pdf.numPages).toBe(52)
  const text = execFileSync('pdftotext',['-layout','artefacts/ALMOÇO.pdf','-'],{encoding:'utf8'})
  const pages = text.split('\f')
  const counts = [0,0,0,0,0]
  let total = 0
  for (let p = 1; p <= pdf.numPages; p++) {
    const content = await (await pdf.getPage(p)).getTextContent()
    const parsed = parsePage(content.items.filter((i): i is typeof i & Item => 'str' in i),p)
    expect(parsed.diagnostics, `página ${p}`).toEqual([])
    const lines = pages[p-1]!.split('\n')
    const name = lines.find(l => l.startsWith('Nome:'))!.slice(5).trim().split(/\s{2,}/)[0]!
    const source = lines.filter(l => /^\s*\d\d\/\d\d\s+(Seg|Ter|Qua|Qui|Sex|Sab|Dom|Fer)/.test(l))
    expect(parsed.rows.length, `página ${p}`).toBe(source.length)
    for (let i = 0; i < source.length; i++) {
      const line = source[i]!, row = parsed.rows[i]!
      const punches = line.slice(20, 52).match(/\b\d\d:\d\d\b/g) ?? []
      expect([row.name,row.date.slice(0,5),row.punches], `página ${p} linha ${i+1}`).toEqual([name,line.trim().slice(0,5),punches])
      counts[punches.length] = (counts[punches.length] ?? 0) + 1; total++
    }
  }
  expect(total).toBe(1300)
  expect(counts).toEqual([727,27,22,8,516])
}, 30000)

it('confere todas as páginas do espelho com colunas variáveis', async () => {
  const path = 'artefacts/Espelho de ponto20261216_142634.pdf'
  const pdf = await getDocument({ data: new Uint8Array(readFileSync(path)) }).promise
  const pages = execFileSync('pdftotext', ['-layout', path, '-'], { encoding: 'utf8' }).split('\f')
  for (let p = 1; p <= pdf.numPages; p++) {
    const content = await (await pdf.getPage(p)).getTextContent()
    const parsed = parsePage(content.items.filter((i): i is typeof i & Item => 'str' in i), p)
    expect(parsed.diagnostics, `página ${p}`).toEqual([])
    const rows = pages[p - 1]!.split('\n').filter(line => /^\s*\d\d\/\d\d\s+(Seg|Ter|Qua|Qui|Sex|Sab|Dom|Fer)/.test(line))
    expect(parsed.rows.length, `página ${p}`).toBe(rows.length)
    for (let i = 0; i < rows.length; i++) {
      const punches = rows[i]!.slice(18, 52).match(/\b\d\d:\d\d\b/g) ?? []
      expect(parsed.rows[i]!.punches, `página ${p} linha ${i + 1}`).toEqual(punches)
    }
  }
}, 30000)
