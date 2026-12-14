import { test, expect } from '@playwright/test'
import { PDFDocument, StandardFonts } from 'pdf-lib'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { readFile } from 'node:fs/promises'
import ExcelJS from 'exceljs'
import { parsePage, type Item } from '../src/lib/analysis'
import { parseBankPage } from '../src/lib/bank'

test('relatório completo, faixas e leitura local', async ({ page }) => {
  const reference = await getDocument({ data: new Uint8Array(await readFile('artefacts/ALMOÇO.pdf')) }).promise
  const content = await (await reference.getPage(1)).getTextContent()
  const name = parsePage(content.items.filter((item): item is typeof item & Item => 'str' in item), 1).rows[0]!.name
  const requests: string[] = []
  page.on('request', req => { if (req.method() !== 'GET' || !req.url().startsWith('http://127.0.0.1:4173/')) requests.push(`${req.method()} ${req.url()}`) })
  await page.goto('/')
  await expect(page.locator('h1')).toHaveCSS('font-weight', '700')
  await page.getByLabel('Espelho de ponto em PDF').setInputFiles('artefacts/ALMOÇO.pdf')
  await expect(page.getByTestId('counts')).toBeVisible({timeout:30000})
  const table = page.locator('tbody tr')
  for (const [date, minutes, label] of [['16/11/2026','59 min','Menos de 1h'],['25/11/2026','60 min','Exatamente 1h'],['17/11/2026','114 min','Mais de 1h']]) {
    await expect(table.filter({hasText:name}).filter({hasText:date!})).toContainText(`${minutes}`)
    await expect(table.filter({hasText:name}).filter({hasText:date!})).toContainText(label!)
  }
  await page.getByLabel('Classificação').selectOption('less')
  await expect(table.filter({hasText:name}).filter({hasText:'16/11/2026'})).toBeVisible()
  await expect(table.filter({hasText:name}).filter({hasText:'25/11/2026'})).toHaveCount(0)
  expect(requests).toEqual([])
})

test('página ilegível e arquivo incompatível', async ({ page }) => {
  const original = await PDFDocument.load(await readFile('artefacts/ALMOÇO.pdf'))
  const pdf = await PDFDocument.create()
  const [first, third] = await pdf.copyPages(original,[0,1])
  pdf.addPage(first!); pdf.addPage(); pdf.addPage(third!)
  await page.goto('/')
  await page.getByLabel('Espelho de ponto em PDF').setInputFiles({name:'parcial.pdf',mimeType:'application/pdf',buffer:Buffer.from(await pdf.save())})
  await expect(page.getByRole('alert')).toContainText('Análise parcial')
  await expect(page.getByRole('alert')).toContainText('Página 2: Página sem texto extraível')
  await page.getByLabel('Classificação').selectOption('less')
  await expect(page.getByRole('alert')).toContainText('Análise parcial')
  const blank = await PDFDocument.create(); blank.addPage()
  await page.getByLabel('Espelho de ponto em PDF').setInputFiles({name:'incompativel.pdf',mimeType:'application/pdf',buffer:Buffer.from(await blank.save())})
  await expect(page.getByText('Falha de leitura do arquivo: nenhuma página foi reconhecida.')).toBeVisible()
  await expect(page.getByTestId('counts')).toHaveCount(0)
})

test('revisão e geração do banco de horas', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Banco de horas' }).click()
  await page.locator('#bank-pdf').setInputFiles('artefacts/INCORPORAÇÃO.pdf')
  await expect(page.getByText(/pendência\(s\) em aberto/)).toBeVisible({ timeout: 30000 })
  await expect(page.getByRole('alert')).toHaveCount(0)
  const confirmations = page.getByRole('button', { name: 'Manter saldo original' })
  while (await confirmations.count()) await confirmations.first().click()
  const generate = page.getByRole('button', { name: 'Gerar planilha' })
  await expect(generate).toBeEnabled()
  const download = page.waitForEvent('download')
  await generate.click()
  await (await download).saveAs('/tmp/dp-banco-result.xlsx')
})

test('confirmação individual e troca de arquivo', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Banco de horas' }).click()
  const input = page.locator('#bank-pdf')
  await input.setInputFiles('artefacts/INCORPORAÇÃO.pdf')
  const buttons = page.getByRole('button', { name: 'Manter saldo original' })
  await expect(buttons.first()).toBeVisible({ timeout: 30000 })
  const count = await buttons.count()
  const ok = page.locator('.metric-success strong')
  const initialOk = Number(await ok.textContent())
  expect(initialOk + count).toBe(225)
  await expect(page.getByRole('button', { name: 'Gerar planilha' })).toBeDisabled()
  await buttons.first().click()
  await expect(buttons).toHaveCount(count - 1)
  await expect(ok).toHaveText(String(initialOk + 1))
  await expect(page.getByText('Confirmada', { exact: true })).toHaveCount(1)
  await input.setInputFiles('artefacts/ALMOÇO.pdf')
  await expect(page.getByText('Confirmada', { exact: true })).toHaveCount(0)
  await expect(page.getByText(/pendência\(s\) em aberto/)).toBeVisible({ timeout: 30000 })
})

test('bloqueia páginas ausentes, duplicadas e ilegíveis', async ({ page }) => {
  const source = await PDFDocument.load(await readFile('artefacts/INCORPORAÇÃO.pdf'))
  const altered = await PDFDocument.create()
  const indexes = Array.from({ length: 44 }, (_, i) => 44 - i)
  const pages = await altered.copyPages(source, indexes)
  for (const p of pages) altered.addPage(p)
  altered.addPage((await altered.copyPages(source, [1]))[0]!)
  altered.addPage()
  await page.goto('/')
  await page.getByRole('button', { name: 'Banco de horas' }).click()
  await page.locator('#bank-pdf').setInputFiles({ name: 'alterado.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await altered.save()) })
  await expect(page.getByRole('alert')).toContainText('Funcionário duplicado ou ambíguo', { timeout: 30000 })
  await expect(page.getByRole('alert')).toContainText('Página sem texto extraível')
  await expect(page.getByRole('button', { name: 'Gerar planilha' })).toBeDisabled()
})


test('arquivo válido sem pendências libera a planilha', async ({ page }) => {
  const original = await getDocument({ data: new Uint8Array(await readFile('artefacts/INCORPORAÇÃO.pdf')) }).promise
  const fixture = await PDFDocument.create()
  const font = await fixture.embedFont(StandardFonts.Helvetica)
  for (let number = 1; number <= original.numPages; number++) {
    const sourcePage = await original.getPage(number)
    const content = await sourcePage.getTextContent()
    const items = content.items.filter(item => 'str' in item)
    const dates = items.filter(item => /^\d{2}\/\d{2}\s/.test(item.str) && item.transform[4]! < 55)
    const target = fixture.addPage([595.28, 841.89])
    for (const item of items) {
      if (!item.str.trim()) continue
      const x = item.transform[4]!, y = item.transform[5]!
      if (x >= 70 && x < 160 && dates.some(date => Math.abs(date.transform[5]! - y) < 3)) continue
      target.drawText(item.str, { x, y, size: 7, font })
    }
    for (const date of dates) target.drawText('08:00 12:00 13:00 18:00', { x: 85, y: date.transform[5]!, size: 7, font })
  }
  await page.goto('/')
  await page.getByRole('button', { name: 'Banco de horas' }).click()
  await page.locator('#bank-pdf').setInputFiles({ name: 'sem-pendencias.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await fixture.save()) })
  await expect(page.getByText('0 pendência(s) em aberto')).toBeVisible({ timeout: 30000 })
  await expect(page.getByRole('alert')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Gerar planilha' })).toBeEnabled()
})

test('concilia funcionários com páginas em ordem inversa', async ({ page }) => {
  const source = await PDFDocument.load(await readFile('artefacts/INCORPORAÇÃO.pdf'))
  const reversed = await PDFDocument.create()
  const pages = await reversed.copyPages(source, Array.from({ length: source.getPageCount() }, (_, i) => source.getPageCount() - i - 1))
  for (const item of pages) reversed.addPage(item)
  await page.goto('/')
  await page.getByRole('button', { name: 'Banco de horas' }).click()
  await page.locator('#bank-pdf').setInputFiles({ name: 'inverso.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await reversed.save()) })
  await expect(page.getByText(/pendência\(s\) em aberto/)).toBeVisible({ timeout: 30000 })
  await expect(page.getByRole('alert')).toHaveCount(0)
})


test('exporta somente dados do espelho enviado', async ({ page }) => {
  const reference = await getDocument({ data: new Uint8Array(await readFile('artefacts/INCORPORAÇÃO.pdf')) }).promise
  const content = await (await reference.getPage(1)).getTextContent()
  const expected = parseBankPage(content.items.filter((item): item is typeof item & Item => 'str' in item), 1).person!
  const original = await PDFDocument.load(await readFile('artefacts/INCORPORAÇÃO.pdf'))
  const subset = await PDFDocument.create()
  subset.addPage((await subset.copyPages(original, [0]))[0]!)
  await page.goto('/')
  await page.getByRole('button', { name: 'Banco de horas' }).click()
  await page.locator('#bank-pdf').setInputFiles({ name: 'um-funcionario.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await subset.save()) })
  await expect(page.getByRole('button', { name: 'Gerar planilha' })).toBeEnabled({ timeout: 30000 })
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Gerar planilha' }).click()
  const path = await (await download).path()
  const workbook = new ExcelJS.Workbook()
  await workbook.xlsx.readFile(path!)
  const sheet = workbook.getWorksheet('Banco de horas')!
  expect(sheet.rowCount).toBe(3)
  expect(sheet.getRow(3).values).toEqual([, expected.company, expected.name, expected.role, expected.balance, expected.admission])
})
