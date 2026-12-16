<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'

type Company = { id: string, name: string }
type Person = { id: string, name: string, registration: string | null, cpf_masked: string | null, employers: string[] }
type Source = { importId: string, page: number | null, status: string }
type RecordItem = { id: string, kind: 'journey' | 'balance', civil_date: string, content: { minutes?: number, sign?: number, punches?: number[], schedule?: number[] | null, observation?: string }, sources: Source[] }

const route = useRoute(), router = useRouter()
const companies = ref<Company[]>([]), company = ref('')
const error = ref(''), loading = ref(false)
const search = ref(''), appliedSearch = ref(''), kind = ref<'all' | 'journey' | 'balance'>('all'), page = ref(1)
const people = ref<Person[]>([]), person = ref<(Person & { record_count: number }) | null>(null), records = ref<RecordItem[]>([])
const total = ref(0), pageSize = ref(30), pendingIdentities = ref(0)
let sequence = 0
const personId = computed(() => typeof route.params.personId === 'string' ? route.params.personId : '')
const destination = computed(() => companies.value.find(item => item.id === company.value))
const totalPages = computed(() => Math.max(1, Math.ceil(total.value / pageSize.value)))
const labels: Record<string, string> = { new: 'Novo', equal: 'Igual', different: 'Divergente', uncertain: 'Incerto' }
const recordGroups = computed(() => {
  const groups = new Map<string, RecordItem[]>()
  for (const record of records.value) {
    const month = record.civil_date.slice(0, 7)
    const entries = groups.get(month) ?? []
    entries.push(record); groups.set(month, entries)
  }
  return [...groups].map(([month, entries]) => ({ month, entries }))
})

async function request(path: string, options?: RequestInit) {
  const response = await fetch(path, options)
  if (!response.ok) { const body = await response.json().catch(() => ({})); throw new Error(body.error || 'Não foi possível carregar os dados.') }
  return response.json()
}
async function loadCompanies() {
  error.value = ''
  try {
    companies.value = await request('/api/companies')
    const requested = route.query.empresa
    if (typeof requested === 'string' && companies.value.some(item => item.id === requested)) company.value = requested
    else if (!companies.value.some(item => item.id === company.value)) company.value = companies.value.length === 1 ? companies.value[0]!.id : ''
    else if (company.value) await loadView()
  } catch (e) { error.value = (e as Error).message }
}
async function loadView() {
  if (!company.value) return
  const current = ++sequence, companyId = company.value, currentPerson = personId.value
  loading.value = true; error.value = ''
  try {
    if (currentPerson) {
      const params = new URLSearchParams({ personId: currentPerson, kind: kind.value, page: String(page.value) })
      const [profile, result] = await Promise.all([request(`/api/companies/${companyId}/people/${currentPerson}`), request(`/api/companies/${companyId}/records?${params}`)])
      if (current !== sequence) return
      person.value = profile.person; records.value = result.records; total.value = result.total; pageSize.value = result.pageSize
    } else {
      const params = new URLSearchParams({ search: appliedSearch.value, page: String(page.value) })
      const result = await request(`/api/companies/${companyId}/people?${params}`)
      if (current !== sequence) return
      people.value = result.people; total.value = result.total; pageSize.value = result.pageSize; pendingIdentities.value = result.pendingIdentities
    }
  } catch (e) { if (current === sequence) { people.value = []; records.value = []; person.value = null; error.value = (e as Error).message } }
  finally { if (current === sequence) loading.value = false }
}
function applySearch() { page.value = 1; appliedSearch.value = search.value.trim(); void loadView() }
function filterKind() { page.value = 1; void loadView() }
function changePage(value: number) { if (value >= 1 && value <= totalPages.value) { page.value = value; void loadView() } }
function dateLabel(value: string) { return value.slice(0, 10).split('-').reverse().join('/') }
function monthLabel(value: string) { const label = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${value}-01T12:00:00Z`)); return label.charAt(0).toLocaleUpperCase('pt-BR') + label.slice(1) }
function clock(value: number) { const sign = value < 0 ? '-' : ''; const absolute = Math.abs(value); return `${sign}${String(Math.floor(absolute / 60)).padStart(2, '0')}:${String(absolute % 60).padStart(2, '0')}` }
function balance(item: RecordItem) { const value = item.content.minutes; return typeof value !== 'number' ? 'Não identificado' : value === 0 && item.content.sign === -1 ? '-00:00' : clock(value) }
function times(values?: number[] | null) { return values?.length ? values.map(clock).join(' · ') : 'Não identificada' }
function changeCompany(event: Event) {
  const value = (event.target as HTMLSelectElement).value
  if (personId.value) void router.push({ path: '/registros', query: value ? { empresa: value } : {} })
  company.value = value
}
watch([company, personId], () => { sequence++; page.value = 1; people.value = []; records.value = []; person.value = null; total.value = 0; if (company.value) void loadView() })
watch(() => route.path, path => { if (path === '/registros' || path.startsWith('/registros/')) void loadCompanies() })
void loadCompanies()
</script>

<template>
  <main class="page import-page records-page">
    <p class="eyebrow">GESTÃO DE PONTO / REGISTROS</p>
    <template v-if="personId"><router-link class="back-link" :to="{ path: '/registros', query: company ? { empresa: company } : {} }">← Voltar para pessoas</router-link><h1>Registros da pessoa</h1><p class="page-description">Consulte o histórico de jornadas e saldos encontrados nas importações.</p></template>
    <template v-else><h1>Pessoas e registros</h1><p class="page-description">Selecione uma pessoa para consultar suas jornadas e saldos.</p></template>
    <p v-if="error" class="notice notice-error" role="alert">{{ error }}</p>
    <template v-if="true">
      <p v-if="!companies.length" class="notice notice-warning">Seu usuário ainda não tem acesso a uma empresa.</p>
      <div v-else class="company-bar"><div><span>EMPRESA</span><strong>{{ destination?.name || 'Selecione uma empresa' }}</strong></div><label v-if="companies.length > 1">Trocar empresa <select :value="company" @change="changeCompany"><option value="">Selecione</option><option v-for="item in companies" :key="item.id" :value="item.id">{{ item.name }}</option></select></label></div>
      <template v-if="company && !personId">
        <p v-if="pendingIdentities" class="notice notice-warning">{{ pendingIdentities }} página(s) aguardam identificação e ainda não aparecem nesta lista. Confira as pendências em <router-link to="/importacoes">Importações</router-link>.</p>
        <section class="import-card people-card" aria-labelledby="people-heading">
          <div class="card-heading"><div><h2 id="people-heading">Pessoas cadastradas</h2><p>Busque pelo nome e selecione uma pessoa para abrir seus registros.</p></div><span class="count-badge">{{ total }} pessoa(s)</span></div>
          <form class="people-search" @submit.prevent="applySearch"><label>Nome da pessoa <input v-model="search" type="search" maxlength="100" placeholder="Digite um nome"></label><button type="submit" class="primary-button" :disabled="loading">Buscar</button></form>
          <p v-if="loading" class="empty-list" role="status">Carregando pessoas…</p><p v-else-if="!people.length" class="empty-list">Nenhuma pessoa encontrada. Ajuste a busca ou salve uma importação.</p>
          <div v-else class="people-list"><router-link v-for="item in people" :key="item.id" class="people-row" :to="{ path: `/registros/${item.id}`, query: { empresa: company } }"><span class="preview-avatar" aria-hidden="true">{{ item.name.trim().charAt(0) || '?' }}</span><span class="people-row-main"><strong>{{ item.name }}</strong><small>{{ item.employers.length ? item.employers.join(' · ') : 'Empresa de origem não identificada' }}</small></span><span class="people-row-id">{{ item.cpf_masked ? `CPF ${item.cpf_masked}` : item.registration ? `Matrícula ${item.registration}` : 'Identificador não disponível' }}</span><span class="people-row-action">Ver registros →</span></router-link></div>
        </section>
      </template>
      <template v-else-if="company && personId">
        <p v-if="loading && !person" class="notice" role="status">Carregando registros…</p>
        <template v-if="person">
          <section class="person-profile"><span class="person-profile-avatar" aria-hidden="true">{{ person.name.trim().charAt(0) || '?' }}</span><div class="person-profile-main"><p class="section-kicker">PESSOA</p><h2>{{ person.name }}</h2><p>{{ person.cpf_masked ? `CPF ${person.cpf_masked}` : person.registration ? `Matrícula ${person.registration}` : 'Identificador não disponível' }}</p><p v-if="person.employers.length">Empresas de origem: {{ person.employers.join(' · ') }}</p></div><div class="person-profile-count"><strong>{{ person.record_count }}</strong><span>registro(s) salvo(s)</span></div></section>
          <div class="notice records-note"><strong>Dados em revisão</strong><p>Os registros vêm de rascunhos. Quando houver valores diferentes para a mesma data, cada versão aparecerá separadamente.</p></div>
          <section class="import-card records-card" aria-labelledby="records-heading"><div class="card-heading"><div><h2 id="records-heading">Jornadas e saldos</h2><p>Organizados por data, da mais recente para a mais antiga.</p></div><span class="count-badge">{{ total }} registro(s)</span></div>
            <div class="person-record-filter"><label>Tipo <select v-model="kind" @change="filterKind"><option value="all">Todos os tipos</option><option value="journey">Jornadas</option><option value="balance">Saldos</option></select></label></div>
            <p v-if="loading" class="empty-list" role="status">Carregando registros…</p><p v-else-if="!records.length" class="empty-list">Nenhum registro encontrado para este filtro.</p>
            <div v-else class="records-timeline table-scroll">
              <table class="records-table"><thead><tr><th scope="col">Data</th><th scope="col">Tipo</th><th scope="col">Registro</th><th scope="col">Origem</th></tr></thead>
                <tbody v-for="group in recordGroups" :key="group.month" class="record-month"><tr class="record-month-heading"><th scope="rowgroup" colspan="4"><div><h3>{{ monthLabel(group.month) }}</h3><span>{{ group.entries.length }} registro(s) nesta página</span></div></th></tr>
                  <tr v-for="item in group.entries" :key="item.id" class="timeline-row"><td class="timeline-date" data-label="Data">{{ dateLabel(item.civil_date) }}</td><td class="timeline-kind" data-label="Tipo"><span :class="['timeline-badge', item.kind === 'balance' ? 'timeline-badge-balance' : '']">{{ item.kind === 'journey' ? 'Jornada' : 'Saldo' }}</span></td><td class="timeline-value" data-label="Registro"><template v-if="item.kind === 'journey'"><strong>{{ item.content.punches?.length ? times(item.content.punches) : 'Sem batidas' }}</strong><span>Escala: {{ times(item.content.schedule) }}<template v-if="item.content.observation"> · {{ item.content.observation }}</template></span></template><strong v-else>{{ balance(item) }}</strong></td><td class="timeline-origin" data-label="Origem"><details class="record-sources"><summary>Ver origem em {{ item.sources.length }} página(s)</summary><p v-if="!item.sources.length">Origem não disponível.</p><p v-for="source in item.sources" :key="`${source.importId}-${source.page}`"><router-link :to="{ path: `/importacoes/${source.importId}`, query: { empresa: company } }">Abrir rascunho</router-link> · Página {{ source.page ?? 'não informada' }} · {{ labels[source.status] || 'Situação não informada' }}</p></details></td></tr>
                </tbody></table>
            </div>
          </section>
        </template>
      </template>
      <div v-if="company && totalPages > 1 && (personId ? !!person : true)" class="records-pagination"><button class="secondary-button" :disabled="loading || page <= 1" @click="changePage(page - 1)">← Anterior</button><span>Página {{ page }} de {{ totalPages }}</span><button type="submit" class="secondary-button" :disabled="loading || page >= totalPages" @click="changePage(page + 1)">Próxima →</button></div>
    </template>
  </main>
</template>
