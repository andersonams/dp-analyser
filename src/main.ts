import { createApp } from 'vue'
import './style.css'
import App from './App.vue'
import { createRouter, createWebHistory } from 'vue-router'
import LunchAnalysis from './components/LunchAnalysis.vue'
import Imports from './components/Imports.vue'
import Records from './components/Records.vue'
import BankDashboard from './components/BankDashboard.vue'
import BankPersonDashboard from './components/BankPersonDashboard.vue'

const router = createRouter({ history: createWebHistory(), routes: [
  { path: '/', redirect: '/dashboard/banco' },
  { path: '/relatorios/almoco', component: LunchAnalysis },
  { path: '/relatorios/banco', redirect: '/dashboard/banco' },
  { path: '/dashboard/banco', component: BankDashboard },
  { path: '/dashboard/banco/pessoas/:personId', component: BankPersonDashboard },
  { path: '/importacoes', component: Imports },
  { path: '/importacoes/:id', component: Imports },
  { path: '/registros', component: Records },
  { path: '/registros/:personId', component: Records },
] })
createApp(App).use(router).mount('#app')
