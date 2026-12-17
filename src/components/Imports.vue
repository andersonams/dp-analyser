<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import type { BankPerson } from '../lib/bank'
import type { Diagnostic } from '../lib/analysis'
import PersonRecords from './PersonRecords.vue'
import ImportCoverage from './ImportCoverage.vue'

const route = useRoute(), router = useRouter()
const company = ref(''), error = ref('')
const category = ref<'' | 'obra' | 'incorporacao'>('')
const categoryConflicts = ref<{ id: string, name: string, category: string }[]>([])
const companies = ref<{id: string, name: string}[]>([])
const imports = ref<{id: string, created_at: string, period_start: string | null, period_end: string | null, pending_count: number, publication_id: string | null}[]>([])
const employments = ref<{id: string, name: string, registration: string | null, cpf_masked: string | null, origins: string[], category: string | null}[]>([])
const identitySelection = ref<Record<number, string>>({})
const detail = ref<any>(null)
const saving = ref(false), saveMessage = ref('')
const reading = ref(false)
let previewSequence = 0
let lookupSequence = 0
const existingImport = ref<{ id: string, created_at: string } | null>(null)
const checkingExisting = ref(false), lookupFailed = ref(false)
const fileInput = ref<HTMLInputElement | null>(null)
const working = ref(false)
const labels: Record<string, string> = { new: 'Novo', equal: 'Igual', different: 'Divergente', uncertain: 'Incerto', accept: 'Aceita', reject: 'Recusada', pending: 'Pendente' }
function clock(value: number) { const sign = value < 0 ? '-' : ''; const absolute = Math.abs(value); return `${sign}${String(Math.floor(absolute / 60)).padStart(2, '0')}:${String(absolute % 60).padStart(2, '0')}` }
function factFields(fact: any, content: any): { label: string, value: string }[] {
  if (fact.kind === 'balance') return [{ label: 'Saldo', value: content.minutes === 0 && content.sign === -1 ? '-00:00' : clock(content.minutes) }]
  return [
    { label: 'Batidas', value: content.punches.map(clock).join(' · ') || 'Nenhuma batida' },
    { label: 'Escala', value: content.schedule?.map(clock).join(' · ') || 'Não informada' },
    { label: 'Observação', value: content.observation || 'Nenhuma observação' }
  ]
}
function fieldChanged(fact: any, index: number) {
  return fact.before && factFields(fact, fact.before)[index]?.value !== factFields(fact, fact.after)[index]?.value
}
const people = ref<BankPerson[]>([]), diagnostics = ref<Diagnostic[]>([]), fileHash = ref('')
const previewId = ref('')
const destination = computed(() => companies.value.find(item => item.id === company.value))
const selectedPeople = computed(() => destination.value ? people.value : [])
const latestDecisions = computed(() => {
  const result = new Map<string, any>()
  for (const decision of detail.value?.decisions ?? []) if (decision.content.sourceId) result.set(decision.content.sourceId, decision)
  return result
})
const pendingFacts = computed(() => (detail.value?.facts ?? []).filter((fact: any) => (!detail.value?.publication_id && (fact.base_changed || fact.accepted_conflict)) || (['different', 'uncertain'].includes(fact.status) && !latestDecisions.value.has(fact.id))).map((fact: any) => fact.base_changed ? { ...fact, before: fact.published_value, previous_origins: [] } : fact))
const pendingCandidates = computed(() => (detail.value?.candidates ?? []).filter((candidate: any) => candidate.status === 'pending'))
const readingIssues = computed(() => detail.value?.bank_review ? [] : (detail.value?.payload?.diagnostics ?? []))
const bankPending = computed(() => (detail.value?.bank_review?.occurrences ?? []).filter((row: any) => !(detail.value?.decisions ?? []).some((decision: any) => decision.content.kind === 'bank_review' && decision.content.fingerprint === detail.value.bank_review.fingerprint && decision.content.key === row.key)))
const justifiedBankPending = computed(() => bankPending.value.filter((row: any) => row.observation?.trim()))
const bankDiagnostics = computed(() => (detail.value?.bank_review?.diagnostics ?? []).filter((issue: any) => !(detail.value?.decisions ?? []).some((decision: any) => decision.content.kind === 'reading_issue_approval' && decision.content.fingerprint === detail.value.bank_review.fingerprint && decision.content.diagnostic?.page === issue.page && decision.content.diagnostic?.reason === issue.reason)))
const pendingCount = computed(() => (detail.value?.unresolved?.length ?? 0) + (detail.value?.category_conflicts?.length ?? 0) + pendingFacts.value.length + pendingCandidates.value.length + readingIssues.value.length + bankPending.value.length + bankDiagnostics.value.length)
const dateLabel = (value: string | null | undefined) => value ? String(value).slice(0, 10).split('-').reverse().join('/') : 'não informado'
function decisionTitle(decision: any) {
  const content = decision.content
  if (content.kind === 'reading_issue_approval') return `Aviso de leitura aprovado · página ${content.diagnostic.page}`
  if (content.kind === 'bank_review') return `Saldo original mantido · ${content.key.replace(':', ' · ')}`
  if (content.kind === 'acknowledge_diagnostic') return `Aviso reconhecido · página ${content.diagnostic.page}`
  if (content.kind === 'identity') {
    const person = detail.value?.payload?.people?.find((item: BankPerson) => item.page === content.page)
    return `${person?.name || 'Pessoa não identificada'} · vínculo ${content.created ? 'criado' : 'associado'}`
  }
  if (content.kind === 'reader') return `Nova leitura ${content.choice === 'accept' ? 'aceita' : 'recusada'}`
  const fact = detail.value?.facts?.find((item: any) => item.id === content.sourceId && item.version_id === content.versionId)
  return fact ? `${fact.name} · ${fact.kind === 'journey' ? 'jornada' : 'saldo'} de ${dateLabel(fact.source_date)}` : 'Decisão sobre registro importado'
}
function decisionDetail(decision: any) {
  if (decision.content.kind === 'bank_review') return 'Conferência de banco de horas'
  if (decision.content.kind === 'identity') return `Página ${decision.content.page}`
  if (decision.content.kind === 'reader') return `Revisão da leitura · ${labels[decision.content.choice] || 'Registrada'}`
  const fact = detail.value?.facts?.find((item: any) => item.id === decision.content.sourceId && item.version_id === decision.content.versionId)
  return `${labels[decision.content.choice] || 'Registrada'}${fact ? ` · Página ${fact.page}` : ''}`
}
const request = async (path: string, options?: RequestInit) => {
  const response = await fetch(path, options)
  if (!response.ok) { const body = await response.json().catch(() => ({})); throw new Error(body.error || 'Não foi possível concluir a operação') }
  return response.json()
}
async function lookupExisting(hash: string, companyId: string) {
  const sequence = ++lookupSequence
  existingImport.value = null; lookupFailed.value = false; checkingExisting.value = true
  try {
    const result = await request(`/api/companies/${companyId}/imports/lookup/${hash}`)
    if (sequence === lookupSequence && fileHash.value === hash && company.value === companyId) existingImport.value = result.import
  } catch {
    if (sequence === lookupSequence && fileHash.value === hash && company.value === companyId) lookupFailed.value = true
  } finally {
    if (sequence === lookupSequence) checkingExisting.value = false
  }
}
function clearPreview() {
  previewSequence++; lookupSequence++
  people.value = []; diagnostics.value = []; fileHash.value = ''; previewId.value = ''
  existingImport.value = null; lookupFailed.value = false; checkingExisting.value = false; reading.value = false
  if (fileInput.value) fileInput.value.value = ''
}
async function loadCompanies() {
  try { companies.value = await request('/api/companies'); const requested = route.query.empresa; if (typeof requested === 'string' && companies.value.some(item => item.id === requested)) company.value = requested; else if (!company.value && companies.value.length === 1) company.value = companies.value[0]!.id; error.value = '' }
  catch (e) { companies.value = []; error.value = (e as Error).message }
}
async function load() {
  if (!company.value) return
  try {
    imports.value = await request(`/api/companies/${company.value}/imports`)
    employments.value = await request(`/api/companies/${company.value}/employments`)
    detail.value = route.params.id ? await request(`/api/companies/${company.value}/imports/${route.params.id}`) : null
    for (const issue of detail.value?.unresolved ?? []) if (identitySelection.value[issue.page] === undefined) identitySelection.value[issue.page] = ''
    error.value = ''
  } catch (e) { detail.value = null; error.value = (e as Error).message }
}
async function preview(event: Event) {
  const file = (event.target as HTMLInputElement).files?.[0]
  if (!file) return
  const sequence = ++previewSequence
  reading.value = true
  categoryConflicts.value = []
  lookupSequence++; existingImport.value = null; lookupFailed.value = false; checkingExisting.value = false
  people.value = []; diagnostics.value = []; fileHash.value = ''; previewId.value = ''; saveMessage.value = ''; error.value = ''
  try {
    if (!company.value) throw new Error('Selecione uma empresa antes de enviar o arquivo')
    const result = await request(`/api/companies/${company.value}/import-previews`, { method: 'POST', headers: { 'Content-Type': 'application/pdf' }, body: file })
    if (sequence === previewSequence) {
      people.value = result.people; diagnostics.value = result.diagnostics; fileHash.value = result.fileHash; previewId.value = result.id
      reading.value = false
      if (company.value) await lookupExisting(result.fileHash, company.value)
    }
  } catch (e) { if (sequence === previewSequence) { error.value = (e as Error).message; fileHash.value = '' } }
  finally { if (sequence === previewSequence) reading.value = false }
}
async function save(confirmChanges = false) {
  if (saving.value) return
  saving.value = true
  error.value = ''; saveMessage.value = ''
  try {
    if (!destination.value || !selectedPeople.value.length || !category.value) throw new Error('Selecione o tipo e confira as páginas reconhecidas')
    const changes = await request(`/api/companies/${company.value}/import-category-check`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ category: category.value, cpfs: selectedPeople.value.map(person => person.cpf).filter(Boolean) }) })
    if (changes.length && (!confirmChanges || JSON.stringify(changes) !== JSON.stringify(categoryConflicts.value))) { categoryConflicts.value = changes; return }
    const result = await request(`/api/companies/${company.value}/imports`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ previewId: previewId.value, category: category.value, confirmedCategories: changes.map((item: any) => ({ id: item.id, category: item.category })) }) })
    categoryConflicts.value = []
    await router.push(`/importacoes/${result.id}`); await load()
    if (!detail.value) return
    clearPreview()
    saveMessage.value = result.updated ? 'Rascunho atualizado com todas as páginas reconhecidas.' : result.pendingReaderReview ? 'Este arquivo já foi importado. Uma nova leitura aguarda revisão.' : result.resumed ? 'Este arquivo já foi importado. O rascunho existente foi aberto.' : 'Rascunho salvo com sucesso.'
    await nextTick()
    document.getElementById('import-detail')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  } catch (e) { error.value = (e as Error).message }
  finally { saving.value = false }
}
function changeCategory() {
  categoryConflicts.value = []
  void nextTick(() => document.querySelector<HTMLInputElement>('input[name="import-category"]:checked')?.focus())
}
async function decide(fact: { id: string, version_id: string }, choice: 'accept' | 'reject') {
  if (working.value) return
  working.value = true
  try {
    await request(`/api/companies/${company.value}/imports/${route.params.id}/decisions`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ revision: detail.value.revision, decision: { sourceId: fact.id, versionId: fact.version_id, choice } }) })
    await load()
  } catch (e) { const message = (e as Error).message; await load(); error.value = message }
  finally { working.value = false }
}
async function decideAll(choice: 'accept' | 'reject') {
  if (working.value || !pendingFacts.value.length) return
  const facts = pendingFacts.value.map((fact: any) => ({ id: fact.id, version_id: fact.version_id }))
  let revision = detail.value.revision, completed = 0
  working.value = true; error.value = ''; saveMessage.value = ''
  try {
    for (const fact of facts) {
      const result = await request(`/api/companies/${company.value}/imports/${route.params.id}/decisions`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ revision, decision: { sourceId: fact.id, versionId: fact.version_id, choice } }) })
      revision = result.revision; completed++
    }
    await load()
    saveMessage.value = `${completed} ${completed === 1 ? 'registro atualizado' : 'registros atualizados'}.`
  } catch (e) {
    const message = (e as Error).message
    await load()
    error.value = `Foram atualizados ${completed} de ${facts.length} registros. ${message}`
  } finally { working.value = false }
}
async function acknowledgeDiagnostic(issue: { page: number, reason: string }) {
  if (working.value) return
  working.value = true
  try {
    await request(`/api/companies/${company.value}/imports/${route.params.id}/acknowledge-diagnostic`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ revision: detail.value.revision, page: issue.page, reason: issue.reason }) })
    await load(); saveMessage.value = 'Aviso reconhecido. Nenhum saldo será publicado para esta página.'
  } catch (e) { const message = (e as Error).message; await load(); error.value = message }
  finally { working.value = false }
}
async function confirmBankRow(row: any) {
  if (working.value) return
  working.value = true
  try {
    await request(`/api/companies/${company.value}/imports/${route.params.id}/bank-review`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ revision: detail.value.revision, key: row.key, fingerprint: detail.value.bank_review.fingerprint }) })
    await load()
  } catch (e) { const message = (e as Error).message; await load(); error.value = message }
  finally { working.value = false }
}
async function confirmCategoryChanges() {
  if (working.value) return
  working.value = true
  try {
    await request(`/api/companies/${company.value}/imports/${route.params.id}/category-review`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ revision: detail.value.revision, expected: detail.value.category_conflicts.map((item: any) => ({ id: item.id, category: item.category })) }) })
    await load()
  } catch (e) { const message = (e as Error).message; await load(); error.value = message }
  finally { working.value = false }
}
async function confirmJustifiedBankRows() {
  if (working.value || !justifiedBankPending.value.length) return
  const rows = justifiedBankPending.value.map((row: any) => row.key)
  const fingerprint = detail.value.bank_review.fingerprint
  let revision = detail.value.revision, completed = 0
  working.value = true; error.value = ''; saveMessage.value = ''
  try {
    for (const key of rows) {
      const result = await request(`/api/companies/${company.value}/imports/${route.params.id}/bank-review`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ revision, key, fingerprint }) })
      revision = result.revision; completed++
    }
    await load(); saveMessage.value = `Saldo original mantido em ${completed} ${completed === 1 ? 'ocorrência com justificativa' : 'ocorrências com justificativa'}.`
  } catch (e) {
    const message = (e as Error).message
    await load(); error.value = `Foram confirmadas ${completed} de ${rows.length} ocorrências. ${message}`
  } finally { working.value = false }
}
async function approveReadingIssue(issue: { page: number, reason: string }) {
  if (working.value) return
  working.value = true
  try {
    await request(`/api/companies/${company.value}/imports/${route.params.id}/approve-reading-issue`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ revision: detail.value.revision, fingerprint: detail.value.bank_review.fingerprint, diagnostic: issue }) })
    await load(); saveMessage.value = 'Aviso aprovado e registrado na revisão.'
  } catch (e) { const message = (e as Error).message; await load(); error.value = message }
  finally { working.value = false }
}
async function finalize() {
  if (working.value) return
  working.value = true
  try {
    const result = await request(`/api/companies/${company.value}/imports/${route.params.id}/finalize`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ revision: detail.value.revision }) })
    const month = (detail.value.period_end || '').slice(0, 7)
    await router.push({ path: '/dashboard/banco', query: { empresa: company.value, ...(month ? { competencia: month } : {}), publicacao: result.id } })
  } catch (e) { const message = (e as Error).message; await load(); error.value = message }
  finally { working.value = false }
}
async function reconcile(page: number) {
  const selection = identitySelection.value[page]
  if (!selection) { error.value = 'Selecione um vínculo ou crie um distinto'; return }
  if (working.value) return
  const selected = employments.value.find(item => item.id === selection)
  if (selected?.category && detail.value.category && selected.category !== detail.value.category && !window.confirm(`${selected.name} está em ${selected.category === 'obra' ? 'Obra' : 'Incorporação'}. Confirmar alteração para ${detail.value.category === 'obra' ? 'Obra' : 'Incorporação'}?`)) return
  working.value = true
  try {
    await request(`/api/companies/${company.value}/imports/${route.params.id}/identity`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ revision: detail.value.revision, page, ...(selection === 'new' ? { createDistinct: true } : { employmentId: selection, ...(selected?.category ? { confirmCategory: selected.category } : {}) }) }) })
    await load()
  } catch (e) { const message = (e as Error).message; await load(); error.value = message }
  finally { working.value = false }
}
async function reviewReader(candidateId: string, choice: 'accept' | 'reject') {
  if (working.value) return
  working.value = true
  try {
    await request(`/api/companies/${company.value}/imports/${route.params.id}/reader-review`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ revision: detail.value.revision, candidateId, choice }) })
    await load()
  } catch (e) { const message = (e as Error).message; await load(); error.value = message }
  finally { working.value = false }
}
watch([company, () => route.params.id], load)
watch([() => route.path, () => route.query.empresa], ([path, requested]) => { if (path.startsWith('/importacoes/') && typeof requested === 'string' && companies.value.some(item => item.id === requested)) company.value = requested })
watch(() => route.params.id, (id, previous) => { if (id && !previous) clearPreview() })
watch(company, (_value, previous) => {
  if (previous && previous !== company.value) clearPreview()
  else { lookupSequence++; existingImport.value = null; lookupFailed.value = false; checkingExisting.value = false }
})
watch([company, category], () => { categoryConflicts.value = [] })
loadCompanies()
</script>

<template>
  <main class="page import-page">
    <p class="eyebrow">GESTÃO DE PONTO / IMPORTAÇÕES</p>
    <template v-if="!route.params.id">
      <h1>Importações de ponto</h1>
      <p class="page-description">Envie um espelho para revisar os dados com sua equipe.</p>
    </template>
    <template v-else>
      <router-link class="back-link" to="/importacoes">← Voltar para importações</router-link>
      <h1>Revisar importação</h1>
      <p class="page-description">Confira as pendências e registre suas decisões neste rascunho.</p>
    </template>
    <p v-if="error" class="notice notice-error" role="alert">{{ error }}</p>

    <p v-if="!companies.length && !error" class="notice">Nenhuma empresa disponível.</p>
    <template v-if="companies.length">
      <div class="company-bar"><div><span>EMPRESA DE DESTINO</span><strong>{{ destination?.name || 'Selecione uma empresa' }}</strong></div><label v-if="companies.length > 1">Trocar empresa <select v-model="company" :disabled="saving"><option value="">Selecione</option><option v-for="item in companies" :key="item.id" :value="item.id">{{ item.name }}</option></select></label></div>
      <template v-if="company && !route.params.id">
        <section class="import-card start-card">
          <div class="section-intro"><span class="step-icon">1</span><div><h2>Escolha um espelho</h2><p>O arquivo é enviado para leitura e descartado após o processamento. A prévia fica disponível para revisão.</p></div></div>
          <fieldset class="import-type" :disabled="saving"><legend>Tipo do espelho</legend><p>Selecione a classificação das pessoas deste arquivo.</p><div class="import-type-options"><label :class="['import-type-option', { selected: category === 'obra' }]"><input v-model="category" type="radio" name="import-category" value="obra"><span class="import-type-icon" aria-hidden="true">▤</span><span><strong>Obra</strong><small>Espelho de obra</small></span></label><label :class="['import-type-option', { selected: category === 'incorporacao' }]"><input v-model="category" type="radio" name="import-category" value="incorporacao"><span class="import-type-icon" aria-hidden="true">▦</span><span><strong>Incorporação</strong><small>Espelho de incorporação</small></span></label></div></fieldset>
          <div class="import-file-field"><label class="file-label" for="import-file">Arquivo PDF</label><input id="import-file" ref="fileInput" type="file" :disabled="saving" accept="application/pdf" @change="preview"><p>Escolha o arquivo correspondente ao tipo selecionado.</p></div>
          <p v-if="reading" class="reading-status" role="status">Lendo o espelho… {{ people.length }} página(s) reconhecida(s).</p>
          <div v-if="people.length" class="preview-summary">
            <strong>{{ selectedPeople.length }} páginas {{ reading ? 'reconhecidas até agora' : 'serão importadas' }}</strong>
            <p>Todas as pessoas serão vinculadas à empresa de destino; a empresa indicada no espelho será preservada como origem. {{ diagnostics.length }} diagnóstico(s) de leitura.</p>
            <p v-if="checkingExisting" class="lookup-message" role="status">Verificando se este arquivo já foi importado…</p>
            <div v-else-if="existingImport" class="notice notice-warning existing-import" role="status">
              <span class="warning-icon" aria-hidden="true">!</span>
              <div><strong>Este arquivo já foi importado</strong><p>Este PDF é idêntico ao arquivo do rascunho salvo em {{ dateLabel(existingImport.created_at) }} para esta empresa.</p><router-link :to="`/importacoes/${existingImport.id}`">Abrir rascunho existente →</router-link></div>
            </div>
            <div v-else-if="lookupFailed" class="notice notice-warning existing-import" role="status"><span class="warning-icon" aria-hidden="true">!</span><div><strong>Não foi possível verificar o arquivo</strong><p>A verificação será feita ao salvar.</p></div></div>
            <p v-if="!reading && !existingImport" class="overlap-explanation">Se outro arquivo tiver dias em comum, a comparação será mostrada na revisão após salvar o rascunho.</p>
            <div v-if="categoryConflicts.length" class="category-conflict" role="alert"><div class="category-conflict-heading"><span class="category-conflict-icon" aria-hidden="true">!</span><div><strong>Tipo diferente do registrado</strong><p>{{ categoryConflicts.length }} {{ categoryConflicts.length === 1 ? 'vínculo possui' : 'vínculos possuem' }} uma classificação diferente da selecionada. Confira antes de continuar.</p></div></div><div class="category-conflict-summary"><span>Tipo selecionado</span><strong>{{ category === 'obra' ? 'Obra' : 'Incorporação' }}</strong></div><details class="category-conflict-details"><summary>Ver pessoas com tipo diferente <span>{{ categoryConflicts.length }}</span></summary><div class="category-conflict-list"><div v-for="item in categoryConflicts" :key="`${item.id}-${item.category}`" class="category-conflict-row"><strong>{{ item.name }}</strong><span>Registrado: <b>{{ item.category === 'obra' ? 'Obra' : 'Incorporação' }}</b></span></div></div></details><div class="category-conflict-actions"><button class="primary-button" :disabled="saving" @click="save(true)">Confirmar Alterações e Salvar</button><button class="secondary-button" :disabled="saving" @click="changeCategory">Alterar Tipo</button></div></div>
            <button v-else class="primary-button" :disabled="reading || saving || !fileHash || !selectedPeople.length || !category" @click="save()">{{ reading ? 'Aguardando Leitura…' : saving ? 'Salvando…' : existingImport ? 'Revisar Nova Leitura' : 'Salvar Rascunho' }}</button>
          </div>
        </section>
        <PersonRecords v-if="people.length" class="import-card" :people="people" :diagnostics="diagnostics" eyebrow="ANTES DE SALVAR" title="Confira os dados encontrados" description="Busque uma pessoa e abra sua página para conferir as jornadas e o saldo." />
        <ImportCoverage :company="company" :imports="imports" />
        <section class="import-card list-card"><div class="card-heading"><div><h2>Importações salvas</h2><p>Consulte rascunhos e análises finalizadas.</p></div><span class="count-badge">{{ imports.length }}</span></div><div v-if="!imports.length" class="empty-list">Nenhuma importação salva para esta empresa.</div><router-link v-for="item in imports" :key="item.id" class="draft-row" :to="`/importacoes/${item.id}`"><span><strong>Importação de {{ dateLabel(item.created_at) }}</strong><small>Período: {{ dateLabel(item.period_start) }} a {{ dateLabel(item.period_end) }}</small></span><span class="draft-row-meta"><span :class="['draft-status', !item.publication_id && item.pending_count > 0 ? 'draft-status-pending' : 'draft-status-clear']">{{ item.publication_id ? 'Análise finalizada' : item.pending_count > 0 ? `Revisão pendente · ${item.pending_count} ${item.pending_count === 1 ? 'pendência' : 'pendências'}` : 'Rascunho · sem pendências' }}</span><span class="draft-action">{{ item.publication_id ? 'Ver análise' : 'Abrir revisão' }} →</span></span></router-link></section>
      </template>
      <template v-else-if="company && detail">
        <section id="import-detail" class="review-hero">
          <div><span class="draft-pill">{{ detail.publication_id ? 'ANÁLISE FINALIZADA' : 'RASCUNHO SALVO' }}</span><h2>{{ detail.publication_id ? 'Análise finalizada' : pendingCount ? `${pendingCount} ${pendingCount === 1 ? 'pendência para revisar' : 'pendências para revisar'}` : 'Revisão sem pendências' }}</h2><p v-if="detail.publication_id">Esta revisão foi publicada e está disponível no dashboard.</p><p v-else-if="pendingCount">Resolva as pendências para finalizar a análise.</p><p v-else>Não há pendências identificadas neste rascunho.</p><router-link v-if="detail.publication_id" class="primary-button" :to="{ path: '/dashboard/banco', query: { empresa: company, competencia: detail.period_end?.slice(0, 7), publicacao: detail.publication_id } }">Ver Dashboard</router-link><button v-else class="primary-button" :disabled="working || pendingCount > 0" @click="finalize">Finalizar Análise</button></div><div class="review-period"><span>PERÍODO</span><strong>{{ dateLabel(detail.period_start) }} — {{ dateLabel(detail.period_end) }}</strong><small>Tipo: {{ detail.category === 'obra' ? 'Obra' : detail.category === 'incorporacao' ? 'Incorporação' : 'Não classificado' }}</small><small>Importado em {{ dateLabel(detail.created_at) }}</small></div>
        </section>
        <p v-if="saveMessage" class="notice" role="status">{{ saveMessage }}</p>
        <section v-if="detail.category_conflicts?.length" class="import-card review-section"><div class="card-heading"><div><h2>Confira as Mudanças de Tipo</h2><p>O tipo publicado mudou desde que o rascunho foi salvo. Confira antes de aplicar o tipo deste espelho.</p></div></div><div v-for="item in detail.category_conflicts" :key="item.id" class="review-item">{{ item.name }} · atual: {{ item.category === 'obra' ? 'Obra' : item.category === 'incorporacao' ? 'Incorporação' : 'Não classificado' }} · espelho: {{ detail.category === 'obra' ? 'Obra' : 'Incorporação' }}</div><div class="review-item"><button class="primary-button" :disabled="working" @click="confirmCategoryChanges">Confirmar Tipos</button></div></section>
        <div class="review-stats"><div><strong>{{ detail.unresolved.length }}</strong><span>Identidades pendentes</span></div><div><strong>{{ pendingFacts.length }}</strong><span>Divergências pendentes</span></div><div><strong>{{ pendingCandidates.length }}</strong><span>Leituras para conferir</span></div><div><strong>{{ detail.decisions.length }}</strong><span>Decisões registradas</span></div></div>
        <section class="import-card review-section"><div class="card-heading"><div><p class="section-kicker">ETAPA 1</p><h2>Identifique os funcionários</h2><p>Selecione um vínculo existente para a pessoa. Se ela ainda não estiver na lista, escolha “Criar vínculo distinto”.</p></div><span class="count-badge">{{ detail.unresolved.length }} pendente(s)</span></div>
          <div v-if="!detail.unresolved.length" class="empty-list">Nenhuma identidade pendente.</div>
          <div v-for="(d, i) in detail.unresolved" :key="`u-${i}`" class="review-item identity-item"><div class="item-title"><div><strong>{{ d.name || 'Nome não identificado' }}</strong><p>Página {{ d.page }} · {{ d.reason }}</p></div><span class="pending-pill">Precisa de identificação</span></div><div class="identity-action"><label :for="`identity-${d.page}`">Vínculo na empresa</label><select :id="`identity-${d.page}`" v-model="identitySelection[d.page]"><option value="">Selecione uma opção</option><option value="new">Criar vínculo distinto para esta pessoa</option><option v-for="employment in employments" :key="employment.id" :value="employment.id">{{ employment.name }} — {{ employment.cpf_masked || employment.registration || 'sem identificador' }}{{ employment.origins.length ? ` · ${employment.origins.join(', ')}` : '' }}</option></select><button class="secondary-button" :disabled="working || !identitySelection[d.page]" @click="reconcile(d.page)">Confirmar Vínculo</button></div></div>
        </section>
        <section class="import-card review-section"><div class="card-heading"><div><p class="section-kicker">ETAPA 2</p><h2>Confira as divergências</h2><p>Compare os valores e escolha qual proposta registrar. Essa escolha não publica nem substitui os dados oficiais.</p></div><span class="count-badge">{{ pendingFacts.length }} pendente(s)</span></div>
          <div v-if="pendingFacts.length" class="decision-actions bulk-decisions"><button class="primary-button" :disabled="working" @click="decideAll('accept')">Aceitar Todos</button><button class="secondary-button" :disabled="working" @click="decideAll('reject')">Recusar Todos</button><span>Aplica a escolha aos {{ pendingFacts.length }} registros pendentes abaixo.</span></div>
          <div v-if="!pendingFacts.length" class="empty-list">Nenhuma divergência aguardando decisão.</div>
          <div v-for="fact in pendingFacts" :key="fact.id" class="review-item">
            <div class="item-title"><div><strong>{{ fact.name }} <span v-if="fact.registration">· {{ fact.registration }}</span></strong><p>{{ fact.kind === 'journey' ? 'Jornada' : 'Saldo' }} · {{ dateLabel(fact.source_date) }} · Página {{ fact.page }}</p><p v-if="fact.base_changed">A publicação mudou; confira novamente o valor publicado.</p><p v-if="fact.accepted_conflict">Há mais de uma versão aceita para este registro. Recuse as demais para manter apenas uma.</p></div><span class="pending-pill">{{ fact.accepted_conflict ? 'Versões conflitantes' : fact.base_changed ? 'Base alterada' : labels[fact.status] }}</span></div>
            <div class="comparison">
              <section class="comparison-card" aria-label="Valor anterior">
                <header><strong>Valor anterior</strong><span>Importação anterior<span v-if="fact.previous_origins.length"> · {{ fact.previous_origins.map((origin: any) => `página ${origin.page}`).join(', ') }}</span></span></header>
                <dl v-if="fact.before" class="comparison-fields"><div v-for="(field, index) in factFields(fact, fact.before)" :key="field.label" :class="{ 'comparison-changed': fieldChanged(fact, index) }"><dt>{{ field.label }}</dt><dd>{{ field.value }}</dd></div></dl>
                <p v-else class="comparison-unavailable">Referência anterior indisponível</p>
              </section>
              <section class="comparison-card comparison-card-new" aria-label="Novo valor">
                <header><strong>Novo valor</strong><span>Neste espelho · página {{ fact.page }}</span></header>
                <dl class="comparison-fields"><div v-for="(field, index) in factFields(fact, fact.after)" :key="field.label" :class="{ 'comparison-changed': fieldChanged(fact, index) }"><dt>{{ field.label }}<span v-if="fieldChanged(fact, index)" class="comparison-difference">Alterado</span></dt><dd>{{ field.value }}</dd></div></dl>
              </section>
            </div>
            <div class="decision-actions"><button class="primary-button" :disabled="working" @click="decide(fact, 'accept')">Aceitar Valor</button><button class="secondary-button" :disabled="working" @click="decide(fact, 'reject')">Recusar Valor</button></div>
          </div>
        </section>
        <section v-if="detail.bank_review" class="import-card review-section bank-review-section">
          <div class="card-heading"><div><p class="section-kicker">BANCO DE HORAS</p><h2>Conferência do Banco de Horas</h2><p>Confira as ocorrências antes de manter o saldo original. A confirmação não recalcula o saldo.</p></div><span class="count-badge">{{ bankPending.length }} pendente(s)</span></div>
          <div v-if="justifiedBankPending.length" class="bank-review-bulk"><button class="secondary-button" :disabled="working" @click="confirmJustifiedBankRows">Manter Saldos com Justificativa</button><span>Aplica a {{ justifiedBankPending.length }} {{ justifiedBankPending.length === 1 ? 'ocorrência com justificativa' : 'ocorrências com justificativa' }}.</span></div>
          <div v-if="!bankPending.length" class="empty-list">Nenhuma ocorrência aguardando conferência.</div>
          <div v-if="bankPending.length" class="bank-occurrences">
            <article v-for="row in bankPending" :key="row.key" class="bank-occurrence">
              <div class="bank-occurrence-header"><div><span class="bank-occurrence-label">FUNCIONÁRIO</span><h3>{{ row.name }}</h3><span class="bank-occurrence-meta">{{ row.date }} <span aria-hidden="true">·</span> Página {{ row.page }}</span></div><span class="bank-occurrence-status">Pendente</span></div>
              <div :class="['bank-occurrence-reason', row.observation?.trim() ? 'has-justification' : 'no-justification']"><span aria-hidden="true">!</span><div><strong>Motivo da conferência</strong><p>{{ row.reason }}</p></div></div>
              <div class="bank-occurrence-footer"><dl><div><dt>Batidas</dt><dd>{{ row.punches.join(' · ') || 'Não registradas' }}</dd></div><div><dt>Justificativa</dt><dd>{{ row.observation || 'Não informada' }}</dd></div></dl><button class="secondary-button" :disabled="working" @click="confirmBankRow(row)">Manter Saldo Original</button></div>
            </article>
          </div>
        </section>
        <section v-if="bankDiagnostics.length" class="import-card review-section reading-review-section">
          <div class="card-heading"><div><p class="section-kicker">LEITURA DO ARQUIVO</p><h2>Falhas de Leitura</h2><p>Confira cada aviso no espelho antes de aprová-lo. A aprovação não cria dados ausentes.</p></div><span class="count-badge">{{ bankDiagnostics.length }} pendente(s)</span></div>
          <div class="reading-review-list"><article v-for="(issue, index) in bankDiagnostics" :key="index" class="reading-review-card"><div class="reading-review-icon" aria-hidden="true">!</div><div class="reading-review-content"><div class="reading-review-heading"><span class="reading-review-page">PÁGINA {{ issue.page }}</span><span class="bank-occurrence-status">Pendente</span></div><strong class="reading-review-person">{{ detail.bank_review.people.find((person: BankPerson) => person.page === issue.page)?.name || 'Pessoa não identificada' }}</strong><h3>{{ issue.reason }}</h3><p v-if="!detail.bank_review.people.some((person: BankPerson) => person.page === issue.page)">Não é possível publicar sem identificar a pessoa desta página. Corrija o arquivo e importe novamente.</p><p v-else-if="issue.reason === 'Saldo de banco de horas não encontrado no rodapé do espelho'">Esta página não fornecerá um saldo; o campo correspondente ficará em branco na planilha.</p><p v-else>Confira a página indicada no arquivo original antes de continuar.</p><button v-if="detail.bank_review.people.some((person: BankPerson) => person.page === issue.page)" class="secondary-button" :disabled="working" @click="approveReadingIssue(issue)">Aprovar Aviso</button></div></article></div>
        </section>
        <section v-if="pendingCandidates.length" class="import-card review-section"><div class="card-heading"><div><p class="section-kicker">LEITURA ATUALIZADA</p><h2>Confira a nova leitura</h2><p>Uma versão diferente do leitor encontrou outros dados no mesmo arquivo.</p></div><span class="count-badge">{{ pendingCandidates.length }} pendente(s)</span></div><div v-for="candidate in pendingCandidates" :key="candidate.id" class="review-item"><p>Compare a nova leitura com os dados originais antes de decidir.</p><details class="disclosure"><summary>Ver dados da nova leitura</summary><div v-for="person in candidate.payload.people" :key="person.page" class="preview-person"><strong>{{ person.name }} · página {{ person.page }}</strong><p>Saldo {{ person.balance }} em {{ person.periodEnd }}</p><p v-for="row in person.rows" :key="row.date">{{ row.date }} · {{ row.punches.join(' · ') || 'Sem batidas' }} · {{ row.observation }}</p></div></details><div class="decision-actions"><button class="primary-button" :disabled="working" @click="reviewReader(candidate.id, 'accept')">Aceitar Leitura</button><button class="secondary-button" :disabled="working" @click="reviewReader(candidate.id, 'reject')">Manter Leitura</button></div></div></section>
        <section v-if="readingIssues.length" class="import-card review-section">
          <div class="card-heading">
            <div>
              <h2>Avisos de leitura do espelho</h2>
              <p>Confira os dados na página indicada do arquivo original.</p>
            </div>
            <span class="count-badge">{{ readingIssues.length }} {{ readingIssues.length === 1 ? 'aviso' : 'avisos' }}</span>
          </div>
          <ul class="reading-issues">
            <li v-for="(issue, i) in readingIssues" :key="i" class="reading-issue">
              <div>
                <span class="reading-issue-page">Página {{ issue.page }}</span>
                <h3>{{ issue.reason }}</h3>
                <p v-if="issue.reason === 'Saldo de banco de horas não encontrado no rodapé do espelho'">
                  As jornadas podem ser publicadas mesmo sem o saldo desta página.
                </p>
              </div>
              <button v-if="issue.reason === 'Saldo de banco de horas não encontrado no rodapé do espelho'"
                type="button" class="secondary-button" :disabled="working" @click="acknowledgeDiagnostic(issue)">
                Reconhecer Ausência
              </button>
            </li>
          </ul>
        </section>
        <details class="import-card disclosure more-details" :open="Boolean(route.query.pagina)">
          <summary><span>Ver dados importados e decisões anteriores</span><span class="details-summary-note">Pessoas, jornadas e histórico de revisão</span></summary>
          <div class="history-content">
            <div class="history-header"><div><p class="section-kicker">HISTÓRICO DO RASCUNHO</p><h2>Decisões registradas</h2><p>Consulte as escolhas feitas durante a revisão.</p></div><span class="count-badge">{{ detail.decisions.length }} decisão(ões)</span></div>
            <p v-if="!detail.decisions.length" class="history-empty">Nenhuma decisão registrada até agora.</p>
            <div v-for="decision in detail.decisions" :key="decision.revision" class="history-decision"><span class="history-check" aria-hidden="true">✓</span><div><strong>{{ decisionTitle(decision) }}</strong><p>{{ decisionDetail(decision) }} · {{ decision.author }} · {{ dateLabel(decision.created_at) }}</p></div></div>
            <div class="history-record-summary"><strong>Resumo dos registros</strong><div class="record-counts"><span v-for="state in ['new', 'equal', 'different', 'uncertain']" :key="state">{{ ({new:'Novos',equal:'Iguais',different:'Divergentes',uncertain:'Incertos'} as Record<string,string>)[state] }}: <strong>{{ detail.facts.filter((f: any) => f.status === state).length }}</strong></span></div></div>
            <PersonRecords :people="detail.payload.people" :diagnostics="detail.payload.diagnostics" :selected-page="Number(route.query.pagina) || undefined" eyebrow="DADOS DO ESPELHO" title="Pessoas importadas" description="Busque uma pessoa e abra sua página para consultar os dados salvos." />
          </div>
        </details>
      </template>
    </template>
  </main>
</template>
