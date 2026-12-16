import { createApp } from 'vue'
import './style.css'
import App from './App.vue'
import { createRouter, createWebHistory } from 'vue-router'
import LunchAnalysis from './components/LunchAnalysis.vue'
import BankHours from './components/BankHours.vue'
import Imports from './components/Imports.vue'
import Records from './components/Records.vue'

const router = createRouter({ history: createWebHistory(), routes: [
  { path: '/', redirect: '/relatorios/almoco' },
  { path: '/relatorios/almoco', component: LunchAnalysis },
  { path: '/relatorios/banco', component: BankHours },
  { path: '/importacoes', component: Imports },
  { path: '/importacoes/:id', component: Imports },
  { path: '/registros', component: Records },
  { path: '/registros/:personId', component: Records },
] })
createApp(App).use(router).mount('#app')
