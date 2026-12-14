<script setup lang="ts">
import { computed, ref } from 'vue'
import ExcelJS from 'exceljs'
import { readPdf } from '../lib/pdf'
import { normalizeName, parseBankPage, type BankPerson } from '../lib/bank'
import type { Diagnostic } from '../lib/analysis'

const people = ref<BankPerson[]>([])
const diagnostics = ref<Diagnostic[]>([])
const confirmed = ref<string[]>([])
let selection = 0
const busy = ref(false)
const loaded = ref(false)
const error = ref('')
const pending = computed(() => people.value.flatMap(person => person.rows.filter(row => row.reason).map(row => ({ ...row, key: `${row.page}:${row.date}` }))))
const open = computed(() => pending.value.filter(row => !confirmed.value.includes(row.key)))
const okCount = computed(() => people.value.reduce((total, person) => total + person.rows.length, 0) - open.value.length)
const canGenerate = computed(() => loaded.value && !busy.value && !error.value && !diagnostics.value.length && !open.value.length && people.value.length > 0)

async function selectFile(event: Event) {
  const file = (event.target as HTMLInputElement).files?.[0]
  if (!file) return
  const current = ++selection
  people.value = []; diagnostics.value = []; confirmed.value = []; loaded.value = false; error.value = ''; busy.value = true
  try {
    await readPdf(file, (items, page) => {
      if (current !== selection) return
      const result = parseBankPage(items, page)
      if (result.person) people.value.push(result.person)
      diagnostics.value.push(...result.diagnostics)
    }, page => { if (current === selection) diagnostics.value.push({ page, reason: 'Não foi possível ler o texto da página' }) })
    if (current !== selection) return
    const names = new Map<string, number>()
    for (const person of people.value) {
      const name = normalizeName(person.name)
      names.set(name, (names.get(name) ?? 0) + 1)
      if (person.periodEnd !== people.value[0]?.periodEnd) diagnostics.value.push({ page: person.page, reason: `Período de ${person.name} diverge das demais páginas` })
    }
    for (const person of people.value) {
      if ((names.get(normalizeName(person.name)) ?? 0) > 1) diagnostics.value.push({ page: person.page, reason: `Funcionário duplicado ou ambíguo: ${person.name}` })
    }
    if (!people.value.length) error.value = 'Nenhuma página reconhecida no espelho.'
    loaded.value = true
  } catch { if (current === selection) error.value = 'Não foi possível ler o PDF.' }
  finally { if (current === selection) busy.value = false }
}
async function generate() {
  if (!canGenerate.value) return
  try {
    const workbook = new ExcelJS.Workbook()
    const sheet = workbook.addWorksheet('Banco de horas', { pageSetup: { paperSize: 9, orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 1 } })
    sheet.columns = [{ width: 34 }, { width: 46 }, { width: 48 }, { width: 14 }, { width: 16 }]
    sheet.mergeCells('A1:E1')
    sheet.getCell('A1').value = `INCORPORAÇÃO: PERÍODO ATÉ ${people.value[0]!.periodEnd}`
    sheet.getCell('A1').font = { bold: true }
    sheet.getCell('A1').alignment = { horizontal: 'center' }
    sheet.addRow(['Apelido Empregador', 'Nome', 'Cargo Atual', 'BH', 'Admissão'])
    sheet.getRow(2).font = { bold: true }
    for (const person of people.value) {
      sheet.addRow([person.company, person.name, person.role, person.balance, person.admission])
    }
    const bytes = await workbook.xlsx.writeBuffer()
    const url = URL.createObjectURL(new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }))
    const link = document.createElement('a'); link.href = url; link.download = 'banco-de-horas.xlsx'; link.click(); URL.revokeObjectURL(url)
  } catch { error.value = 'Não foi possível gerar a planilha.' }
}
</script>
<template>
  <main class="page">
    <div class="page-heading"><div><p class="eyebrow">RELATÓRIOS / BANCO DE HORAS</p><h1>Banco de horas</h1><p class="page-description">Revise as ocorrências e gere a planilha de saldos.</p></div></div>
    <section class="upload-card">
      <div class="upload-icon" aria-hidden="true">⇧</div>
      <div class="upload-content"><label for="bank-pdf">Espelho de ponto em PDF</label><p>Selecione o arquivo para iniciar a conferência. O processamento é local.</p><input id="bank-pdf" type="file" accept="application/pdf" @change="selectFile"></div>
    </section>
    <p v-if="busy" class="notice" role="status">Analisando páginas…</p>
    <p v-if="error" class="notice notice-error" role="alert">{{ error }}</p>
    <p v-if="loaded && people.some(person => /\.{3}|…/.test(person.company + person.role))" class="notice notice-warning">Alguns dados de empresa ou cargo aparecem abreviados no espelho e serão exportados como estão.</p>
    <section v-if="diagnostics.length" class="notice notice-warning" role="alert"><h2>Falhas de leitura ou conciliação</h2><ul><li v-for="(d, i) in diagnostics" :key="i">{{ d.page ? `Página ${d.page}: ` : '' }}{{ d.reason }}</li></ul></section>
    <section v-if="loaded" class="results-section">
      <div class="section-heading"><div><p class="eyebrow">CONFERÊNCIA</p><h2>Resumo da análise</h2></div><button class="primary-button" :disabled="!canGenerate" @click="generate">Gerar planilha <span aria-hidden="true">↓</span></button></div>
      <div class="metrics"><div class="metric metric-warning"><span class="metric-label">Pendências em aberto</span><strong>{{ open.length }}</strong><span>Registros para revisar</span></div><div class="metric metric-success"><span class="metric-label">Registros OK</span><strong>{{ okCount }}</strong><span>Sem pendência ou já confirmados</span></div></div>
      <p class="sr-only">{{ open.length }} pendência(s) em aberto</p>
      <div class="table-card"><div class="table-heading"><div><h2>Ocorrências para conferência</h2><p>Confira as informações de cada registro antes de manter o saldo.</p></div><span class="count-badge">{{ pending.length }} registros</span></div>
        <div v-if="pending.length" class="table-scroll"><table><thead><tr><th>Funcionário</th><th>Data</th><th>Página</th><th>Batidas</th><th>Justificativa</th><th>Motivo</th><th>Revisão</th></tr></thead><tbody><tr v-for="row in pending" :key="row.key"><td class="person-cell">{{ row.name }}</td><td class="nowrap">{{ row.date }}</td><td>{{ row.page }}</td><td class="nowrap">{{ row.punches.join(' ') || '—' }}</td><td>{{ row.observation || '—' }}</td><td>{{ row.reason }}</td><td><span v-if="confirmed.includes(row.key)" class="status-confirmed">Confirmada</span><button v-else class="secondary-button" @click="confirmed.push(row.key)">Manter saldo original</button></td></tr></tbody></table></div>
        <p v-else class="empty-state">Nenhuma ocorrência para conferir.</p>
      </div>
    </section>
  </main>
</template>
