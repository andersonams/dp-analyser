<script setup lang="ts">
import { computed, onActivated, ref, watch } from 'vue'
import InfoTip from './InfoTip.vue'
import { exportPublishedBankHours } from '../lib/bank-export'
import { useRoute, useRouter } from 'vue-router'
const route = useRoute(), router = useRouter()
const companies = ref<{ id: string, name: string }[]>([])
const company = ref(typeof route.query.empresa === 'string' ? route.query.empresa : '')
const month = ref(typeof route.query.competencia === 'string' ? route.query.competencia : new Date().toISOString().slice(0, 7))
const publication = ref(typeof route.query.publicacao === 'string' ? route.query.publicacao : '')
const category = ref(typeof route.query.tipo === 'string' && ['obra', 'incorporacao'].includes(route.query.tipo) ? route.query.tipo : 'all')
const search = ref('')
const order = ref('name')
const page = ref(1)
const pageSize = 10
const people = computed(() => {
  const rows = (dashboard.value?.people ?? []).filter((person: any) => person.name.toLocaleLowerCase('pt-BR').includes(search.value.trim().toLocaleLowerCase('pt-BR')))
  const options: Record<string, [string, number]> = { monthly_up: ['monthlyChange', -1], monthly_down: ['monthlyChange', 1], previous_up: ['previousChange', -1], previous_down: ['previousChange', 1], balance_high: ['balance', -1], balance_low: ['balance', 1] }
  return rows.slice().sort((a: any, b: any) => {
    const option = options[order.value]
    if (option) {
      const [field, direction] = option, left = a.data[field], right = b.data[field]
      if (left == null && right != null) return 1
      if (left != null && right == null) return -1
      if (left != null && right != null && left !== right) return (left - right) * direction
    }
    return a.name.localeCompare(b.name, 'pt-BR')
  })
})
const dashboard = ref<any>(null), error = ref(''), loading = ref(false)
const totalPages = computed(() => Math.max(1, Math.ceil(people.value.length / pageSize)))
const visiblePeople = computed(() => people.value.slice((page.value - 1) * pageSize, page.value * pageSize))
watch([search, order, company, month, publication], () => { page.value = 1 })
watch(totalPages, total => { if (page.value > total) page.value = total })
const balanceMix = computed(() => {
  const positive = dashboard.value?.company?.positive ?? 0, negative = Math.abs(dashboard.value?.company?.negative ?? 0)
  return positive + negative ? Math.round(positive / (positive + negative) * 100) : 0
})
const clock = (value: number | null | undefined) => value == null ? 'Indisponível' : `${value < 0 ? '-' : '+'}${String(Math.floor(Math.abs(value) / 60)).padStart(2, '0')}:${String(Math.abs(value) % 60).padStart(2, '0')}`
const date = (value: string | null | undefined) => value ? value.slice(0, 10).split('-').reverse().join('/') : 'não informado'
const percent = (value: number | null | undefined) => value == null ? 'Indisponível' : `${value.toFixed(1).replace('.', ',')}%`
async function request(path: string) { const response = await fetch(path); if (!response.ok) { const data = await response.json().catch(() => ({})); throw new Error(data.error || 'Não foi possível carregar os dados') }; return response.json() }
async function load() {
  if (!company.value || !month.value) return
  loading.value = true; error.value = ''
  try { dashboard.value = await request(`/api/companies/${company.value}/dashboard?month=${month.value}&category=${category.value}${publication.value ? `&publication=${publication.value}` : ''}`) }
  catch (e) { error.value = (e as Error).message }
  finally { loading.value = false }
}
async function selectCompany() { publication.value = ''; await load() }
async function exportReport() {
  try {
    const payload = await request(`/api/companies/${company.value}/publications/${dashboard.value.publication}/dashboard-report?month=${month.value}`)
    await exportPublishedBankHours(payload.people, payload.indicators)
  } catch (e) { error.value = (e as Error).message }
}
function syncRoute() {
  if (typeof route.query.empresa === 'string' && companies.value.some(item => item.id === route.query.empresa)) company.value = route.query.empresa
  if (typeof route.query.competencia === 'string') month.value = route.query.competencia
  publication.value = typeof route.query.publicacao === 'string' ? route.query.publicacao : ''
  category.value = typeof route.query.tipo === 'string' && ['obra', 'incorporacao'].includes(route.query.tipo) ? route.query.tipo : 'all'
}
onActivated(() => { syncRoute(); if (companies.value.length) void load() })
watch(() => [route.query.empresa, route.query.competencia, route.query.publicacao, route.query.tipo], () => {
  if (route.path === '/dashboard/banco' && companies.value.length) { syncRoute(); void load() }
})
watch([month, category], () => { page.value = 1; void load() })
request('/api/companies').then(rows => { companies.value = rows; if (!companies.value.some(item => item.id === company.value)) company.value = companies.value[0]?.id ?? ''; void load() }).catch(e => { error.value = e.message })
</script>
<template>
  <main class="page bank-dashboard">
    <p class="eyebrow">VISÃO GERAL</p><h1>Dashboard</h1>
    <p class="page-description">Acompanhe o banco de horas da sua equipe.</p>
    <p v-if="error" class="notice notice-error" role="alert">{{ error }}</p>
    <div class="dashboard-filters"><label>Empresa <select v-model="company" @change="selectCompany"><option v-for="item in companies" :key="item.id" :value="item.id">{{ item.name }}</option></select></label><label>Competência <input v-model="month" type="month"></label><label>Tipo <select v-model="category"><option value="all">Todos</option><option value="obra">Obra</option><option value="incorporacao">Incorporação</option></select></label></div>
    <p v-if="loading" role="status">Carregando…</p>
    <template v-else-if="dashboard">
      <section v-if="!dashboard.company" class="dashboard-empty-state"><div class="dashboard-empty-icon" aria-hidden="true">▤</div><h2>Nenhum saldo publicado</h2><p>Ainda não há saldos publicados para esta empresa, competência e tipo selecionados.</p><p>Confira a competência selecionada ou importe um espelho e finalize a análise para acompanhar os saldos aqui.</p><button class="primary-button" @click="router.push('/importacoes')">Ir para Importações <span aria-hidden="true">→</span></button></section>
      <template v-else>
        <section class="dashboard-summary"><div class="dashboard-heading"><div><span class="dashboard-overline">VISÃO GERAL</span><h2>Posição do banco</h2><p>Último corte publicado: <strong>{{ date(dashboard.company.cutoff) }}</strong> · {{ dashboard.company.population }} vínculo(s) com saldo</p></div><span class="coverage-badge">● Dados publicados</span></div>
          <div class="dashboard-metrics"><div><strong>{{ clock(dashboard.company.positive) }}</strong><span>Saldo credor <InfoTip text="Soma dos últimos saldos publicados positivos de cada pessoa na competência. Os saldos são acumulados; não são a soma das importações." /></span><small>Soma dos saldos acima de zero</small></div><div><strong>{{ clock(dashboard.company.negative) }}</strong><span>Saldo devedor <InfoTip text="Soma dos últimos saldos publicados negativos de cada pessoa na competência, apresentada separadamente dos saldos positivos." /></span><small>Soma dos saldos abaixo de zero</small></div><div><strong>{{ clock(dashboard.company.monthlyChange) }}</strong><span>Variação no mês <InfoTip text="Diferença entre o saldo atual e o fechamento comparável do mês anterior. Fica indisponível quando não há base comparável." /></span><small>Comparada ao fechamento anterior</small></div><div><strong>{{ percent(dashboard.company.growth.percent) }}</strong><span>Crescimento do saldo <InfoTip text="Variação mensal dividida pelo saldo inicial positivo. Não é calculado para base zero ou negativa, ou quando o saldo muda para negativo." /></span><small>Para vínculos com base válida</small></div><div><strong>{{ percent(dashboard.company.workload.percent) }}</strong><span>Variação / carga prevista <InfoTip text="Variação mensal dividida pela carga prevista no período coberto, quando conhecida e positiva." /></span><small>Para vínculos com carga conhecida</small></div></div>
          <div v-if="dashboard.company.positive || dashboard.company.negative" class="balance-distribution"><div><strong>Distribuição dos saldos</strong><span>Proporção entre horas credoras e devedoras</span></div><div class="balance-track" role="img" :aria-label="`${balanceMix}% das horas são credoras e ${100 - balanceMix}% devedoras`"><span :style="{ width: `${balanceMix}%` }"></span></div><div class="balance-legend"><span>● Credor · {{ balanceMix }}%</span><span>● Devedor · {{ 100 - balanceMix }}%</span></div></div>
          <details class="dashboard-footnote"><summary>Entenda a base dos indicadores</summary><p>Variação mensal: {{ dashboard.company.monthlyPopulation.length }} vínculo(s) com fechamento comparável. Crescimento: {{ dashboard.company.growth.population.length }} incluído(s), {{ dashboard.company.growth.excluded.length }} excluído(s). Carga: {{ dashboard.company.workload.population.length }} incluído(s), {{ dashboard.company.workload.excluded.length }} excluído(s).</p><p>Os saldos são acumulados até o último corte publicado de cada pessoa; não representam somente as horas movimentadas no mês.</p></details>
        </section>
        <section class="dashboard-panel"><div class="dashboard-panel-heading"><div><span class="dashboard-overline">HISTÓRICO</span><h2>Evolução por coleta</h2><p>Compare as posições publicadas em cada corte.</p></div></div><div class="dashboard-table-wrap"><table class="dashboard-table"><thead><tr><th>Corte <InfoTip text="Data à qual o saldo publicado se refere. Pessoas podem ter cortes diferentes." /></th><th>Positivos <InfoTip text="Soma dos últimos saldos publicados positivos de cada pessoa na competência. Os saldos são acumulados; não são a soma das importações." /></th><th>Negativos <InfoTip text="Soma dos últimos saldos publicados negativos de cada pessoa na competência, apresentada separadamente dos saldos positivos." /></th><th>Variação mensal <InfoTip text="Diferença entre o saldo atual e o fechamento comparável do mês anterior. Fica indisponível quando não há base comparável." /></th></tr></thead><tbody><tr v-for="point in dashboard.company.history" :key="point.cutoff"><td>{{ date(point.cutoff) }}</td><td>{{ clock(point.positive) }}</td><td>{{ clock(point.negative) }}</td><td>{{ clock(point.monthlyChange) }}</td></tr></tbody></table></div></section>
        <section class="dashboard-panel"><div class="dashboard-panel-heading"><div><span class="dashboard-overline">DETALHAMENTO</span><h2>Saldo por Pessoa</h2><p>Consulte o último saldo e suas variações.</p></div><div class="dashboard-person-filters"><label class="dashboard-search">Buscar pessoa <input v-model="search" type="search" placeholder="Digite um nome"></label><label class="dashboard-search">Ordenar por <select v-model="order"><option value="name">Nome</option><option value="monthly_up">Maior aumento no mês</option><option value="monthly_down">Maior queda no mês</option><option value="previous_up">Maior aumento desde a coleta anterior</option><option value="previous_down">Maior queda desde a coleta anterior</option><option value="balance_high">Maior saldo</option><option value="balance_low">Menor saldo</option></select></label></div></div><div class="dashboard-table-wrap"><table class="dashboard-table"><thead><tr><th>Pessoa</th><th>Tipo</th><th>Corte <InfoTip text="Data à qual o saldo publicado se refere. Pessoas podem ter cortes diferentes." /></th><th>Saldo <InfoTip text="Último saldo acumulado publicado para a pessoa na competência; não soma os saldos de importações anteriores." /></th><th>Desde coleta anterior <InfoTip text="Diferença entre o saldo atual e o saldo publicado no corte anterior da pessoa." /></th><th>Variação mensal <InfoTip text="Diferença entre o saldo atual e o fechamento comparável do mês anterior. Fica indisponível quando não há base comparável." /></th><th></th></tr></thead><tbody><tr v-for="person in visiblePeople" :key="person.employment_id"><td><router-link :to="{ path: `/dashboard/banco/pessoas/${person.employment_id}`, query: { empresa: company, competencia: month, publicacao: dashboard.publication, tipo: category } }">{{ person.name }}</router-link></td><td>{{ person.category === 'obra' ? 'Obra' : person.category === 'incorporacao' ? 'Incorporação' : 'Não classificado' }}</td><td>{{ date(person.data.cutoff) }} <span v-if="person.data.cutoff < dashboard.company.cutoff">· defasado</span></td><td>{{ clock(person.data.balance) }}</td><td>{{ clock(person.data.previousChange) }}</td><td>{{ clock(person.data.monthlyChange) }}</td><td><router-link class="secondary-button" :to="{ path: `/dashboard/banco/pessoas/${person.employment_id}`, query: { empresa: company, competencia: month, publicacao: dashboard.publication, tipo: category } }">Ver análise</router-link></td></tr></tbody></table></div><p v-if="!people.length" class="dashboard-empty">Nenhuma pessoa encontrada.</p><nav v-else class="dashboard-pagination" aria-label="Paginação de saldos"><span>Mostrando {{ (page - 1) * pageSize + 1 }}–{{ Math.min(page * pageSize, people.length) }} de {{ people.length }} pessoas</span><div><button class="secondary-button" :disabled="page <= 1" @click="page--">← Anterior</button><span>Página {{ page }} de {{ totalPages }}</span><button class="secondary-button" :disabled="page >= totalPages" @click="page++">Próxima →</button></div></nav></section>
        <section class="dashboard-export"><div class="dashboard-export-icon" aria-hidden="true">↓</div><div class="dashboard-export-copy"><span class="dashboard-overline">EXPORTAÇÃO</span><h2>Planilha de Banco de Horas</h2><p>Baixe todos os saldos publicados da competência, em abas separadas por tipo, independentemente do filtro. Apelido do empregador, setor e gestor ficam em branco quando não informados.</p></div><div class="dashboard-export-actions"><button class="primary-button" @click="exportReport">Gerar Planilha</button><button class="secondary-button" @click="router.push('/importacoes')">Ir para Importações</button></div></section>

      </template>
    </template>
  </main>
</template>
