import ExcelJS from 'exceljs'
import type { BankPerson } from './bank'

export type PublishedIndicator = { employment_id?: string, page: number, cutoff: string, minutes: string, data: { cutoff: string, previousChange: number | null, previousCutoff: string | null, monthlyChange: number | null, monthlyBaseDate: string | null, monthlyBase: number | null, monthlyBaseSource: string | null, monthlyUnavailableReason: string | null } }
const displayMinutes = (minutes: number | null | undefined) => minutes == null ? 'Indisponível' : `${minutes < 0 ? '-' : '+'}${String(Math.floor(Math.abs(minutes) / 60)).padStart(2, '0')}:${String(Math.abs(minutes) % 60).padStart(2, '0')}`
const balanceInMinutes = (value: string) => { if (!/^-?\d+:[0-5]\d$/.test(value)) return null; const [h, m] = value.replace(/^-/, '').split(':').map(Number); return (value.startsWith('-') ? -1 : 1) * (h! * 60 + m!) }

export type ClassifiedBankPerson = BankPerson & { employmentId?: string, category?: 'obra' | 'incorporacao' | null }
export function buildPublishedBankWorkbook(people: ClassifiedBankPerson[], indicators: PublishedIndicator[]) {
  const workbook = new ExcelJS.Workbook()
  const groups = [
    { key: 'incorporacao', label: 'Incorporação', headers: ['Apelido Empregador', 'Nome', 'Setor', 'Gestor', 'Cargo Atual', 'BH', 'Variação desde coleta anterior', 'Variação no mês', 'CPF', 'Admissão'] },
    { key: 'obra', label: 'Obra', headers: ['Apelido Empregador', 'Nome Empregador', 'Nome', 'Setor', 'Cargo Atual', 'BH', 'Variação desde coleta anterior', 'Variação no mês', 'Admissão', 'CPF'] },
    ...(people.some(person => !person.category) ? [{ key: 'unclassified', label: 'Não Classificado', headers: ['Apelido Empregador', 'Nome Empregador', 'Nome', 'Setor', 'Cargo Atual', 'BH', 'Variação desde coleta anterior', 'Variação no mês', 'Admissão', 'CPF'] }] : [])
  ]
  for (const group of groups) {
    const selected = people.filter(person => (person.category ?? 'unclassified') === group.key)
    const sheet = workbook.addWorksheet(group.label, { pageSetup: { paperSize: 9, orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 } })
    sheet.columns = group.headers.map((_, index) => ({ width: [28, 38, 34, 24, 35, 16, 24, 20, 18, 18][index] }))
    sheet.mergeCells(1, 1, 1, group.headers.length)
    sheet.getCell('A1').value = `${group.label.toUpperCase()}: SALDOS PUBLICADOS`
    sheet.getCell('A1').font = { bold: true }; sheet.getCell('A1').alignment = { horizontal: 'center' }
    sheet.addRow(group.headers).font = { bold: true }
    for (const person of selected) {
      const matches = indicators.filter(item => (person.employmentId ? item.employment_id === person.employmentId : item.page === person.page) && item.cutoff === person.periodEnd && Number(item.minutes) === balanceInMinutes(person.balance) && item.data.cutoff === person.periodEnd.split('/').reverse().join('-'))
      const data = matches.length === 1 ? matches[0]!.data : null
      const changes = [displayMinutes(data?.previousChange), displayMinutes(data?.monthlyChange)]
      sheet.addRow(group.key === 'incorporacao' ? ['', person.name, '', '', person.role, person.balance, ...changes, person.cpf || '', person.admission] : ['', person.company, person.name, '', person.role, person.balance, ...changes, person.admission, person.cpf || ''])
    }
  }
  return workbook
}

export async function exportPublishedBankHours(people: ClassifiedBankPerson[], indicators: PublishedIndicator[]) {
  const workbook = buildPublishedBankWorkbook(people, indicators)
  const bytes = await workbook.xlsx.writeBuffer()
  const url = URL.createObjectURL(new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }))
  const link = document.createElement('a'); link.href = url; link.download = 'banco-de-horas.xlsx'; link.click(); URL.revokeObjectURL(url)
}
