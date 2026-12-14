<script setup lang="ts">
import { ref } from 'vue'
import LunchAnalysis from './components/LunchAnalysis.vue'
import BankHours from './components/BankHours.vue'

const screen = ref<'lunch' | 'bank'>('lunch')
</script>

<template>
  <div class="app-shell">
    <aside class="sidebar">
      <div class="brand"><span class="brand-mark" aria-hidden="true">DP</span><span><strong>DP Analyser</strong><small>Gestão de ponto</small></span></div>
      <nav class="side-nav" aria-label="Relatórios">
        <p class="nav-label">Relatórios</p>
        <button :class="{ active: screen === 'lunch' }" :aria-current="screen === 'lunch' ? 'page' : undefined" @click="screen = 'lunch'"><span class="nav-icon" aria-hidden="true">◷</span> Intervalos de almoço</button>
        <button :class="{ active: screen === 'bank' }" :aria-current="screen === 'bank' ? 'page' : undefined" @click="screen = 'bank'"><span class="nav-icon" aria-hidden="true">▤</span> Banco de horas</button>
      </nav>
      <p class="sidebar-note"><span aria-hidden="true">●</span> Processamento local</p>
    </aside>
    <div class="workspace">
      <header class="topbar"><span>Relatórios de ponto</span><span class="topbar-note">Seus arquivos permanecem neste navegador</span></header>
      <LunchAnalysis v-show="screen === 'lunch'" />
      <BankHours v-if="screen === 'bank'" />
    </div>
  </div>
</template>
