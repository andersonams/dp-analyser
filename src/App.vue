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
        <p class="nav-label">Menu</p>
        <button :class="{ active: route.path.startsWith('/dashboard/banco') }" @click="router.push('/dashboard/banco')"><span class="nav-icon" aria-hidden="true">▦</span> Dashboard</button>
        <button :class="{ active: route.path === '/relatorios/almoco' }" @click="router.push('/relatorios/almoco')"><span class="nav-icon" aria-hidden="true">◷</span> Intervalos de Almoço</button>
        <button :class="{ active: route.path.startsWith('/importacoes') }" @click="router.push('/importacoes')"><span class="nav-icon" aria-hidden="true">▣</span> Importações</button>
        <button :class="{ active: route.path.startsWith('/registros') }" @click="router.push('/registros')"><span class="nav-icon" aria-hidden="true">▤</span> Pessoas e Registros</button>
      </nav>
      <p class="sidebar-note"><span aria-hidden="true">●</span> {{ route.path.startsWith('/importacoes') || route.path.startsWith('/registros') || route.path.startsWith('/dashboard') ? 'Dados da empresa' : 'Processamento na API' }}</p>
    </aside>
    <div class="workspace">
      <header class="topbar"><span>{{ route.path.startsWith('/dashboard') ? 'Dashboard' : route.path.startsWith('/registros') ? 'Pessoas e Registros' : route.path.startsWith('/importacoes') ? 'Importações de ponto' : 'Relatórios de ponto' }}</span><span class="topbar-note">{{ route.path.startsWith('/importacoes') || route.path.startsWith('/registros') || route.path.startsWith('/dashboard') ? 'Dados compartilhados com a empresa' : 'Arquivo descartado após a leitura' }}</span></header>
      <router-view v-slot="{ Component }"><keep-alive><component :is="Component" /></keep-alive></router-view>
    </div>
  </div>
</template>
