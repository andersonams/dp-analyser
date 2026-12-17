import { test, expect } from '@playwright/test'
import { PDFDocument } from 'pdf-lib'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { readFile } from 'node:fs/promises'
import { parsePage, type Item } from '../src/lib/analysis'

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
