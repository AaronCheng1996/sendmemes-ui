import { createRouter, createWebHistory } from 'vue-router'

import { ADMIN_KEY_SESSION } from '../composables/useConnection'
import LoginPage from '../views/LoginPage.vue'
import OverviewPage from '../views/OverviewPage.vue'

declare module 'vue-router' {
  interface RouteMeta {
    /** Browser tab title. */
    title?: string
    public?: boolean
  }
}

function readLoggedIn(): boolean {
  return Boolean(sessionStorage.getItem(ADMIN_KEY_SESSION)?.trim())
}

const router = createRouter({
  history: createWebHistory(),
  // Opening a page starts at its top; back/forward returns where you were.
  scrollBehavior: (_to, _from, saved) => saved ?? { top: 0 },
  routes: [
    { path: '/', component: OverviewPage, meta: { title: 'Overview' } },
    { path: '/login', component: LoginPage, meta: { public: true, title: 'Sign in' } },
    { path: '/albums', component: () => import('../views/AlbumsPage.vue'), meta: { title: 'Albums' } },
    { path: '/images', component: () => import('../views/ImagesPage.vue'), meta: { title: 'Images' } },
    { path: '/schedule', component: () => import('../views/SchedulePage.vue'), meta: { title: 'Schedule' } },
    { path: '/schedule/new', component: () => import('../views/RuleEditorPage.vue'), meta: { title: 'New rule' } },
    { path: '/schedule/:id(\\d+)', component: () => import('../views/RuleEditorPage.vue'), meta: { title: 'Edit rule' } },
    { path: '/stats', component: () => import('../views/StatsPage.vue'), meta: { title: 'Stats' } },
    { path: '/activity', component: () => import('../views/ActivityPage.vue'), meta: { title: 'Activity' } },
    { path: '/logs', component: () => import('../views/LogsPage.vue'), meta: { title: 'Runs' } },
    { path: '/audit', component: () => import('../views/AuditPage.vue'), meta: { title: 'Audit log' } },
    { path: '/settings', component: () => import('../views/SettingsPage.vue'), meta: { title: 'Settings' } },
    // A page of another service, framed; it sets the tab title itself.
    { path: '/ext/:name', component: () => import('../views/ExtPage.vue'), meta: { title: 'Page' } },
    // The pages were called System log and Connection until v1.9; keep the old
    // paths working so a bookmark does not land on a blank router miss.
    { path: '/system-log', redirect: '/logs' },
    { path: '/connection', redirect: '/settings' },
    { path: '/:pathMatch(.*)*', redirect: '/' },
  ],
})

router.beforeEach((to) => {
  const isPublic = to.meta.public === true
  const ok = readLoggedIn()
  if (isPublic) {
    if (to.path === '/login' && ok) return { path: '/' }
    return true
  }
  if (!ok) {
    return { path: '/login', query: { redirect: to.fullPath } }
  }
  return true
})

export default router
