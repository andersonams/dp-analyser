<script setup lang="ts">
import { computed, ref, watch } from 'vue'

const props = defineProps<{ company: string, imports: { id: string, created_at: string, pending_count: number }[] }>()
const now = new Date()
const currentMonth = () => `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
const month = ref(currentMonth()), selected = ref(''), loading = ref(false), error = ref(false)
const entries = ref<{ date: string, import_id: string }[]>([])
let sequence = 0
const parts = computed(() => month.value.split('-').map(Number))
const monthLabel = computed(() => new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(Date.UTC(parts.value[0]!, parts.value[1]! - 1, 1))))
const days = computed(() => {
  const year = parts.value[0]!, number = parts.value[1]!
  const count = new Date(Date.UTC(year, number, 0)).getUTCDate()
  return Array.from({ length: count }, (_, index) => {
    const day = index + 1, date = `${month.value}-${String(day).padStart(2, '0')}`
    return { day, date, imports: [...new Set(entries.value.filter(item => item.date === date).map(item => item.import_id))] }
  })
})
const offset = computed(() => new Date(Date.UTC(parts.value[0]!, parts.value[1]! - 1, 1)).getUTCDay())
const ranges = (found: boolean) => {
  const result: string[] = []
  let start = 0
  for (let i = 0; i <= days.value.length; i++) {
    const matches = i < days.value.length && Boolean(days.value[i]!.imports.length) === found
    if (matches && !start) start = i + 1
    if (!matches && start) { const end = i; result.push(start === end ? String(start).padStart(2, '0') : `${String(start).padStart(2, '0')}–${String(end).padStart(2, '0')}`); start = 0 }
  }
  return result.join(', ') || 'Nenhum'
}
const selectedDay = computed(() => days.value.find(day => day.date === selected.value))
const selectedImports = computed(() => (selectedDay.value?.imports ?? []).map(id => props.imports.find(item => item.id === id) ?? { id, created_at: '', pending_count: 0 }))
function moveMonth(delta: number) {
  const value = new Date(Date.UTC(parts.value[0]!, parts.value[1]! - 1 + delta, 1))
  month.value = `${value.getUTCFullYear()}-${String(value.getUTCMonth() + 1).padStart(2, '0')}`
}
const dateLabel = (value: string) => value ? String(value).slice(0, 10).split('-').reverse().join('/') : 'data não informada'
watch([() => props.company, month], async ([company, value]) => {
  const request = ++sequence
  entries.value = []; selected.value = ''; error.value = false
  if (!company) return
  loading.value = true
  try {
    const response = await fetch(`/api/companies/${company}/import-coverage?month=${value}`)
    if (!response.ok) throw new Error('Falha ao carregar cobertura')
    const data = await response.json()
    if (request === sequence) entries.value = data
  } catch { if (request === sequence) error.value = true }
  finally { if (request === sequence) loading.value = false }
}, { immediate: true })
</script>

<template>
  <section class="import-card coverage-card" aria-labelledby="coverage-heading">
    <div class="coverage-heading"><div><h2 id="coverage-heading">Cobertura das importações</h2><p>Datas com jornadas encontradas nos rascunhos salvos.</p></div></div>
    <div class="coverage-nav"><button class="secondary-button" aria-label="Mês anterior" @click="moveMonth(-1)">←</button><strong aria-live="polite">{{ monthLabel }}</strong><button class="secondary-button" aria-label="Próximo mês" @click="moveMonth(1)">→</button><button class="coverage-today" @click="month = currentMonth()">Mês atual</button></div>
    <p v-if="loading" class="coverage-message" role="status">Carregando datas…</p>
    <div v-else-if="error" class="notice notice-warning" role="alert">Não foi possível carregar as datas. Tente novamente ao trocar de mês.</div>
    <template v-else>
      <div class="coverage-summary"><p><span class="coverage-dot found" aria-hidden="true"></span><strong>Com dados:</strong> {{ ranges(true) }}</p><p><span class="coverage-dot missing" aria-hidden="true"></span><strong>Sem dados encontrados:</strong> {{ ranges(false) }}</p></div>
      <div class="coverage-grid" :aria-label="`Datas de ${monthLabel}`"><span v-for="(weekday, index) in ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb']" :key="index" class="coverage-weekday">{{ weekday }}</span><span v-for="blank in offset" :key="`blank-${blank}`" aria-hidden="true"></span><button v-for="day in days" :key="day.date" :class="['coverage-day', day.imports.length ? 'has-data' : 'no-data', { selected: selected === day.date }]" :aria-label="`${dateLabel(day.date)}: ${day.imports.length ? 'com dados encontrados' : 'sem dados encontrados'}`" :aria-pressed="selected === day.date" @click="selected = day.date"><span>{{ day.day }}</span><span class="coverage-day-mark" aria-hidden="true">{{ day.imports.length ? '✓' : '–' }}</span></button></div>
      <div v-if="selectedDay" class="coverage-detail" aria-live="polite"><strong>{{ dateLabel(selectedDay.date) }} · {{ selectedDay.imports.length ? 'Com dados encontrados' : 'Sem dados encontrados' }}</strong><p v-if="!selectedDay.imports.length">Nenhuma jornada foi encontrada nesta data nos rascunhos salvos.</p><template v-else><p>Rascunhos com jornadas nesta data:</p><router-link v-for="item in selectedImports" :key="item.id" :to="{ path: `/importacoes/${item.id}`, query: { empresa: company } }">Importação de {{ dateLabel(item.created_at) }} <span v-if="item.pending_count">· Revisão pendente</span> →</router-link></template></div>
      <p class="coverage-note">A presença de dados não garante que todas as pessoas estejam incluídas. Uma data sem dados pode ser folga, dia futuro ou conter informações ainda não identificadas.</p>
    </template>
  </section>
</template>
