<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import InfoTip from './InfoTip.vue'
import { useRoute } from 'vue-router'
const route = useRoute()
const result = ref<any>(null), error = ref(''), loading = ref(false)
const balances = computed(() => (result.value?.sources ?? []).filter((source: any) => source.kind === 'balance').slice().reverse())
const journeys = computed(() => (result.value?.sources ?? []).filter((source: any) => source.kind === 'journey').slice().reverse())
const clock = (value: number | null | undefined) => value == null ? 'Indisponível' : `${value < 0 ? '-' : '+'}${String(Math.floor(Math.abs(value) / 60)).padStart(2, '0')}:${String(Math.abs(value) % 60).padStart(2, '0')}`
const date = (value: string | null | undefined) => value ? value.slice(0, 10).split('-').reverse().join('/') : 'não informado'
const percent = (value: number | null | undefined) => value == null ? 'Indisponível' : `${value.toFixed(1).replace('.', ',')}%`
const time = (value: number) => `${String(Math.floor(value / 60)).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}`
async function load() {
  const { empresa, competencia, publicacao } = route.query
  if (typeof empresa !== 'string' || typeof competencia !== 'string' || typeof publicacao !== 'string') { error.value = 'Selecione a pessoa no dashboard para consultar a publicação.'; return }
  loading.value = true; error.value = ''; result.value = null
  try {
    const response = await fetch(`/api/companies/${encodeURIComponent(empresa)}/dashboard/${encodeURIComponent(String(route.params.personId))}?month=${encodeURIComponent(competencia)}&publication=${encodeURIComponent(publicacao)}`)
    if (!response.ok) throw new Error((await response.json().catch(() => ({}))).error || 'Não foi possível carregar a análise')
    result.value = await response.json()
  } catch (e) { error.value = (e as Error).message } finally { loading.value = false }
}
watch(() => [route.params.personId, route.query.empresa, route.query.competencia, route.query.publicacao], () => { if (route.path.startsWith('/dashboard/banco/pessoas/')) void load() }, { immediate: true })
</script>
<template>
  <main class="page bank-dashboard">
    <router-link class="back-link" :to="{ path: '/dashboard/banco', query: route.query }">← Voltar para o dashboard</router-link>
    <p class="eyebrow">BANCO DE HORAS / ANÁLISE INDIVIDUAL</p>
    <h1>{{ result?.person?.name || 'Análise por pessoa' }}</h1>
    <p class="page-description">Competência {{ route.query.competencia }}<span v-if="result?.person?.registration"> · Matrícula {{ result.person.registration }}</span></p>
    <p v-if="error" class="notice notice-error" role="alert">{{ error }}</p><p v-if="loading" role="status">Carregando…</p>
    <template v-if="result && !loading">
      <section class="dashboard-summary"><div class="dashboard-heading"><div><span class="dashboard-overline">POSIÇÃO INDIVIDUAL</span><h2>Banco de horas</h2><p>Último corte: <strong>{{ date(result.data.cutoff) }}</strong></p></div><span class="coverage-badge">● Dados publicados</span></div>
        <div class="dashboard-metrics"><div><strong>{{ clock(result.data.balance) }}</strong><span>Saldo atual <InfoTip text="Saldo acumulado lido no espelho, no último corte publicado da pessoa nesta competência. Não é recalculado a partir das batidas." /></span><small>Posição acumulada no último corte</small></div><div><strong>{{ clock(result.data.previousChange) }}</strong><span>Desde a coleta anterior <InfoTip text="Diferença entre o saldo atual e o saldo publicado no corte anterior da pessoa." /></span><small>Corte anterior: {{ date(result.data.previousCutoff) }}</small></div><div><strong>{{ clock(result.data.monthlyChange) }}</strong><span>Variação no mês <InfoTip text="Diferença entre o saldo atual e o fechamento comparável do mês anterior. Fica indisponível quando não há base comparável." /></span><small>{{ result.data.monthlyUnavailableReason || `Base: ${date(result.data.monthlyBaseDate)}` }}</small></div><div><strong>{{ percent(result.data.growthPercent) }}</strong><span>Crescimento do saldo <InfoTip text="Variação mensal dividida pelo saldo inicial positivo. Não é calculado para base zero ou negativa, ou quando o saldo muda para negativo." /></span><small>{{ result.data.growthUnavailableReason || 'Em relação ao saldo inicial' }}</small></div><div><strong>{{ percent(result.data.workloadPercent) }}</strong><span>Variação / carga prevista <InfoTip text="Variação mensal dividida pela carga prevista no período coberto, quando conhecida e positiva." /></span><small>{{ result.data.workloadUnavailableReason || 'Sobre a carga do período' }}</small></div></div>
        <p v-if="result.data.monthlyBaseDate" class="dashboard-footnote">Base mensal: {{ clock(result.data.monthlyBase) }} em {{ date(result.data.monthlyBaseDate) }} · {{ result.data.monthlyBaseSource }}. A variação é o saldo atual menos essa base.</p><p v-if="result.data.priorPreviewDate" class="dashboard-footnote">Última prévia do mês anterior: {{ date(result.data.priorPreviewDate) }}. Ela não representa um fechamento comparável.</p>
      </section>
      <section class="dashboard-panel"><div class="dashboard-panel-heading"><div><span class="dashboard-overline">HISTÓRICO</span><h2>Evolução por coleta</h2><p>Posições publicadas nesta competência.</p></div></div><div class="dashboard-table-wrap"><table class="dashboard-table"><thead><tr><th>Corte <InfoTip text="Data à qual o saldo publicado se refere. Pessoas podem ter cortes diferentes." /></th><th>Saldo <InfoTip text="Último saldo acumulado publicado para a pessoa na competência; não soma os saldos de importações anteriores." /></th><th>Desde a coleta anterior <InfoTip text="Diferença entre o saldo atual e o saldo publicado no corte anterior da pessoa." /></th><th>Variação no mês <InfoTip text="Diferença entre o saldo atual e o fechamento comparável do mês anterior. Fica indisponível quando não há base comparável." /></th></tr></thead><tbody><tr v-for="point in result.history" :key="point.cutoff"><td>{{ date(point.cutoff) }}</td><td>{{ clock(point.balance) }}</td><td>{{ clock(point.previousChange) }}</td><td>{{ clock(point.monthlyChange) }}</td></tr></tbody></table></div></section>
      <section class="dashboard-panel source-panel" aria-labelledby="sources-title">
        <div class="dashboard-panel-heading"><div><span class="dashboard-overline">RASTREABILIDADE</span><h2 id="sources-title">Origem dos dados</h2><p>Registros publicados que compõem esta análise, incluindo cortes anteriores usados como referência.</p></div></div>
        <div class="source-groups">
          <section class="source-group"><div class="source-group-heading"><div><h3>Saldos por corte</h3><p>Posições informadas nos espelhos.</p></div><span class="source-count">{{ balances.length }} {{ balances.length === 1 ? 'registro' : 'registros' }}</span></div>
            <p v-if="!balances.length" class="source-empty">Nenhum saldo publicado disponível.</p>
            <div v-for="source in balances" :key="`${source.import_id}-${source.page}-${source.date}`" class="source-row"><div class="source-icon" aria-hidden="true">◷</div><div class="source-record"><strong>{{ date(source.date) }} <span v-if="source.date === result.data.cutoff" class="source-current">Corte atual</span></strong><span>Saldo publicado · página {{ source.page }}</span></div><strong class="source-value">{{ clock(source.content.minutes) }}</strong><router-link class="source-link" :to="{ path: `/importacoes/${source.import_id}`, query: { empresa: route.query.empresa, pagina: source.page } }">ver página {{ source.page }} do espelho <span aria-hidden="true">↗</span></router-link></div>
          </section>
          <details class="source-group source-journeys"><summary><span><strong>Jornadas publicadas</strong><small>Batidas e origem dos registros diários</small></span><span class="source-count">{{ journeys.length }} {{ journeys.length === 1 ? 'registro' : 'registros' }} <span aria-hidden="true">⌄</span></span></summary>
            <p v-if="!journeys.length" class="source-empty">Nenhuma jornada publicada disponível.</p>
            <div v-for="source in journeys" :key="`${source.import_id}-${source.page}-${source.date}`" class="source-row"><div class="source-icon source-icon-journey" aria-hidden="true">▤</div><div class="source-record"><strong>{{ date(source.date) }}</strong><span>Batidas: {{ source.content.punches?.map(time).join(' · ') || 'não informadas' }} · página {{ source.page }}</span></div><router-link class="source-link" :to="{ path: `/importacoes/${source.import_id}`, query: { empresa: route.query.empresa, pagina: source.page } }">ver página {{ source.page }} do espelho <span aria-hidden="true">↗</span></router-link></div>
          </details>
        </div>
      </section>
    </template>
  </main>
</template>
