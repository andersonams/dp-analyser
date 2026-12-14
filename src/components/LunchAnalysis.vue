<script setup lang="ts">
import { computed, ref } from 'vue'
import { readPdf } from '../lib/pdf'
import { classify, parsePage, checkIdentities, type Row, type Diagnostic, type Category } from '../lib/analysis'

const rows = ref<Row[]>([])
const diagnostics = ref<Diagnostic[]>([])
const busy = ref(false)
const loaded = ref(false)
const error = ref('')
const filter = ref('all')
const labels: Record<Category, string> = { less: 'Menos de 1h', equal: 'Exatamente 1h', more: 'Mais de 1h', review: 'Revisar', empty: 'Sem batidas registradas', failure: 'Falha de leitura' }
const results = computed(() => rows.value.map(row => ({ ...row, ...classify(row) })))
const visible = computed(() => filter.value === 'all' ? results.value : results.value.filter(row => row.category === filter.value))
const count = (category: Category) => results.value.filter(row => row.category === category).length
async function selectFile(event: Event) {
  const file = (event.target as HTMLInputElement).files?.[0]
  if (!file) return
  rows.value = []; diagnostics.value = []; loaded.value = false; error.value = ''; filter.value = 'all'; busy.value = true
  try {
    await readPdf(file, (items, page) => {
      const result = parsePage(items, page)
      rows.value.push(...result.rows); diagnostics.value.push(...result.diagnostics)
    }, page => diagnostics.value.push({ page, reason: 'Não foi possível ler o texto da página' }))
    diagnostics.value.push(...checkIdentities(rows.value))
    loaded.value = true
    if (!rows.value.length) error.value = 'Falha de leitura do arquivo: nenhuma página foi reconhecida.'
  } catch { error.value = 'Falha de leitura do arquivo: PDF inválido ou inacessível.' }
  finally { busy.value = false }
}
</script>
<template>
  <main class="page">
    <div class="page-heading"><div><p class="eyebrow">RELATÓRIOS / INTERVALOS</p><h1>Intervalos de almoço</h1><p class="page-description">Analise a duração dos intervalos registrados no espelho de ponto.</p></div></div>
    <section class="upload-card"><div class="upload-icon" aria-hidden="true">⇧</div><div class="upload-content"><label for="pdf">Espelho de ponto em PDF</label><p>Selecione o arquivo para iniciar a análise. O processamento é local.</p><input id="pdf" type="file" accept="application/pdf" @change="selectFile"></div></section>
    <p v-if="busy" class="notice" role="status">Analisando páginas…</p>
    <p v-if="error" class="notice notice-error" role="alert">{{ error }}</p>
    <section v-if="loaded && diagnostics.length" class="notice notice-warning" role="alert">
      <h2>{{ rows.length ? 'Análise parcial' : 'Falhas de leitura' }}</h2>
      <ul><li v-for="(d, i) in diagnostics" :key="i">Página {{ d.page }}: {{ d.reason }}</li></ul>
    </section>
    <section v-if="loaded && rows.length" class="results-section">
      <div class="section-heading"><div><p class="eyebrow">ANÁLISE</p><h2>Resumo da análise</h2></div></div>
      <div class="metrics lunch-metrics" data-testid="counts">
        <div class="metric metric-success"><span class="metric-label">Calculadas</span><strong>{{ count('less') + count('equal') + count('more') }}</strong><span>Intervalos analisados</span></div>
        <div class="metric metric-warning"><span class="metric-label">Revisar</span><strong>{{ count('review') }}</strong><span>Registros para conferir</span></div>
        <div class="metric"><span class="metric-label">Sem batidas</span><strong>{{ count('empty') }}</strong><span>Registros vazios</span></div>
        <div class="metric" :class="{ 'metric-warning': count('failure') > 0 }"><span class="metric-label">Falhas de linha</span><strong>{{ count('failure') }}</strong><span>Linhas com falha de leitura</span></div>
        <div class="metric" :class="{ 'metric-warning': diagnostics.length > 0 }"><span class="metric-label">Diagnósticos de página</span><strong>{{ diagnostics.length }}</strong><span>Páginas com observações</span></div>
      </div>
      <div class="table-card">
        <div class="table-heading lunch-table-heading"><div><h2>Resultados</h2><p>{{ visible.length }} linha(s) exibida(s)</p></div>
          <div class="filter-control"><label for="filter">Classificação</label><select id="filter" v-model="filter"><option value="all">Todas</option><option v-for="(label, key) in labels" :key="key" :value="key">{{ label }}</option></select></div>
        </div>
        <div class="table-scroll"><table>
          <thead><tr><th>Funcionário</th><th>Data</th><th>Página</th><th>Batidas</th><th>Duração</th><th>Classificação e motivo</th></tr></thead>
          <tbody><tr v-for="(row, i) in visible" :key="i"><td class="person-cell">{{ row.name || 'Identificação incerta' }} <span v-if="row.registration">({{ row.registration }})</span></td><td class="nowrap">{{ row.date }}</td><td>{{ row.page }}</td><td class="nowrap">{{ row.punches.join(' ') || '—' }}</td><td class="nowrap">{{ row.minutes === null ? '—' : `${row.minutes} min` }}</td><td><span class="classification" :class="`classification-${row.category}`">{{ labels[row.category] }}</span><span v-if="row.reason && row.category !== 'empty'" class="classification-detail">{{ row.reason }}</span><span v-if="row.observation && !row.reason.includes(row.observation)" class="classification-detail">{{ row.observation }}</span></td></tr></tbody>
        </table></div>
        <p v-if="!visible.length" class="empty-state">Nenhuma linha encontrada para esta classificação.</p>
      </div>
    </section>
  </main>
</template>
