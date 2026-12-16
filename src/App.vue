<script setup lang="ts">
import { useRoute, useRouter } from 'vue-router'
const route = useRoute()
const router = useRouter()
</script>

<template>
  <div class="app-shell">
    <aside class="sidebar">
      <div class="brand"><span class="brand-mark" aria-hidden="true">DP</span><span><strong>DP Analyser</strong><small>Gestão de ponto</small></span></div>
      <nav class="side-nav" aria-label="Relatórios">
        <p class="nav-label">Relatórios</p>
        <button :class="{ active: route.path === '/relatorios/almoco' }" @click="router.push('/relatorios/almoco')"><span class="nav-icon" aria-hidden="true">◷</span> Intervalos de almoço</button>
        <button :class="{ active: route.path === '/relatorios/banco' }" @click="router.push('/relatorios/banco')"><span class="nav-icon" aria-hidden="true">▤</span> Banco de horas</button>
        <button :class="{ active: route.path.startsWith('/importacoes') }" @click="router.push('/importacoes')"><span class="nav-icon" aria-hidden="true">▣</span> Importações</button>
        <button :class="{ active: route.path.startsWith('/registros') }" @click="router.push('/registros')"><span class="nav-icon" aria-hidden="true">▤</span> Pessoas e registros</button>
      </nav>
      <p class="sidebar-note"><span aria-hidden="true">●</span> {{ route.path.startsWith('/importacoes') || route.path.startsWith('/registros') ? 'Dados da empresa' : 'Processamento local' }}</p>
    </aside>
    <div class="workspace">
      <header class="topbar"><span>{{ route.path.startsWith('/registros') ? 'Pessoas e registros' : route.path.startsWith('/importacoes') ? 'Importações de ponto' : 'Relatórios de ponto' }}</span><span class="topbar-note">{{ route.path.startsWith('/importacoes') || route.path.startsWith('/registros') ? 'Dados compartilhados com a empresa' : 'Seus arquivos permanecem neste navegador' }}</span></header>
      <router-view v-slot="{ Component }"><keep-alive><component :is="Component" /></keep-alive></router-view>
    </div>
  </div>
</template>
