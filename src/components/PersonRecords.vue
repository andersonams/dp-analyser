<script setup lang="ts">
import { computed, ref } from 'vue'
import type { BankPerson } from '../lib/bank'
import type { Diagnostic } from '../lib/analysis'

const props = defineProps<{ people: BankPerson[], diagnostics: Diagnostic[], title: string, description: string, eyebrow: string, selectedPage?: number }>()
const search = ref(''), source = ref('')
const sourceCompanies = computed(() => [...new Set(props.people.map(person => person.company).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR')))
const filteredPeople = computed(() => {
  const query = search.value.trim().toLocaleLowerCase('pt-BR')
  return props.people.filter(person => (!source.value || person.company === source.value) && (!query || `${person.name} ${person.company} ${person.page}`.toLocaleLowerCase('pt-BR').includes(query)))
})
const validCpfCount = computed(() => props.people.filter(person => person.cpf).length)
const maskCpf = (cpf: string | null | undefined) => cpf ? `***.***.***-${cpf.slice(-2)}` : 'Não identificado'
</script>

<template>
  <section class="file-preview" :aria-label="title">
    <div class="preview-header"><div><p class="section-kicker">{{ eyebrow }}</p><h2>{{ title }}</h2><p>{{ description }}</p></div><span class="count-badge">{{ people.length }} página(s)</span></div>
    <div class="preview-metrics"><div><strong>{{ people.length }}</strong><span>Páginas reconhecidas</span></div><div><strong>{{ validCpfCount }}</strong><span>CPFs identificados</span></div><div><strong>{{ sourceCompanies.length }}</strong><span>Empresas de origem</span></div><div><strong>{{ diagnostics.length }}</strong><span>Avisos de leitura</span></div></div>
    <div v-if="diagnostics.length" class="preview-alert" role="status"><div class="preview-alert-heading"><span class="preview-alert-icon" aria-hidden="true">!</span><div><strong>Avisos de leitura</strong><p>Confira os dados abaixo no espelho antes de continuar.</p></div><span class="preview-alert-count">{{ diagnostics.length }} {{ diagnostics.length === 1 ? 'aviso' : 'avisos' }}</span></div><div class="preview-alert-list"><article v-for="(d, index) in diagnostics" :key="`${d.page}-${d.reason}-${index}`" class="preview-alert-item"><div class="preview-alert-item-heading"><strong>{{ people.find(person => person.page === d.page)?.name || 'Pessoa não identificada' }}</strong><span>Página {{ d.page }}</span></div><p>{{ d.reason }}</p><small v-if="d.reason === 'Saldo de banco de horas não encontrado no rodapé do espelho'">O saldo desta pessoa não foi informado no rodapé da página.</small></article></div></div>
    <div class="preview-filters"><label>Buscar pessoa ou página <input v-model="search" type="search" placeholder="Nome, empresa ou página"></label><label>Empresa de origem <select v-model="source"><option value="">Todas as empresas</option><option v-for="name in sourceCompanies" :key="name" :value="name">{{ name }}</option></select></label></div>
    <div class="preview-list-heading"><span>PESSOAS NO ESPELHO</span><span>{{ filteredPeople.length }} de {{ people.length }}</span></div>
    <p v-if="!filteredPeople.length" class="preview-no-results">Nenhuma página encontrada com esses filtros.</p>
    <details v-for="person in filteredPeople" :key="person.page" :id="`pagina-${person.page}`" :open="person.page === selectedPage" class="preview-entry"><summary><span class="preview-avatar" aria-hidden="true">{{ person.name.trim().charAt(0) || '?' }}</span><span class="preview-entry-name"><strong>{{ person.name || 'Nome não identificado' }}</strong><small>{{ person.company || 'Empresa de origem não identificada' }}</small></span><span class="preview-entry-meta"><span :class="person.cpf ? 'cpf-ok' : 'cpf-missing'">{{ person.cpf ? 'CPF identificado' : 'CPF para conferir' }}</span><small>Página {{ person.page }}</small></span><span class="preview-chevron" aria-hidden="true">⌄</span></summary>
      <div class="preview-entry-body"><div class="preview-person-info"><div><span>CPF</span><strong>{{ maskCpf(person.cpf) }}</strong></div><div><span>SALDO DO BANCO</span><strong>{{ person.balance || 'Não identificado' }}</strong></div><div><span>DATA DE CORTE</span><strong>{{ person.periodEnd || 'Não identificada' }}</strong></div></div><div class="preview-table-title">Jornadas identificadas <span>{{ person.rows.length }} dia(s)</span></div><div class="table-scroll"><table class="preview-table"><thead><tr><th>Data</th><th>Batidas</th><th>Escala</th><th>Observação</th></tr></thead><tbody><tr v-for="row in person.rows" :key="row.date"><td class="nowrap">{{ row.date }}</td><td>{{ row.punches.join(' · ') || 'Sem batidas' }}</td><td>{{ row.schedule?.join(' · ') || 'Não identificada' }}</td><td>{{ row.observation || '—' }}<span v-if="row.reason || row.issue" class="preview-row-reason">{{ row.reason || row.issue }}</span></td></tr></tbody></table></div></div>
    </details>
  </section>
</template>
