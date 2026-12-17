import { createHash } from 'node:crypto'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { parseBankPage } from '../shared/bank.js'
import { parsePage, checkIdentities, classify } from '../shared/analysis.js'
import type { Item, Diagnostic, Row } from '../shared/analysis.js'

/** Processa o PDF em memória; o arquivo não é salvo em disco. */
export async function readBankPdf(bytes: Uint8Array) {
  const fileHash = createHash('sha256').update(bytes).digest('hex')
  const task = getDocument({ data: new Uint8Array(bytes) })
  const people = [], diagnostics: Diagnostic[] = []
  try {
    const pdf = await task.promise
    if (pdf.numPages > 2000) throw new Error('O PDF excede o limite de 2000 páginas')
    for (let page = 1; page <= pdf.numPages; page++) {
      try {
        const content = await (await pdf.getPage(page)).getTextContent()
        const result = parseBankPage(content.items.filter((item): item is typeof item & Item => 'str' in item), page)
        if (result.person) people.push(result.person)
        diagnostics.push(...result.diagnostics)
      } catch { diagnostics.push({ page, reason: 'Não foi possível ler o texto da página' }) }
    }
    return { fileHash, people, diagnostics }
  } finally { await task.destroy() }
}

export async function readLunchPdf(bytes: Uint8Array) {
  const task = getDocument({ data: new Uint8Array(bytes) })
  const rows: Row[] = [], diagnostics: Diagnostic[] = []
  try {
    const pdf = await task.promise
    if (pdf.numPages > 2000) throw new Error('O PDF excede o limite de 2000 páginas')
    for (let page = 1; page <= pdf.numPages; page++) {
      try {
        const content = await (await pdf.getPage(page)).getTextContent()
        const result = parsePage(content.items.filter((item): item is typeof item & Item => 'str' in item), page)
        rows.push(...result.rows); diagnostics.push(...result.diagnostics)
      } catch { diagnostics.push({ page, reason: 'Não foi possível ler o texto da página' }) }
    }
    diagnostics.push(...checkIdentities(rows))
    return { rows: rows.map(row => ({ ...row, ...classify(row) })), diagnostics }
  } finally { await task.destroy() }
}
