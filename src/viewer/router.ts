import { createRouter, createWebHashHistory, createWebHistory } from 'vue-router'

import { isDemo } from './api'
import { isConnected } from './session'
import AlbumView from './views/AlbumView.vue'
import ConnectView from './views/ConnectView.vue'
import FavoritesView from './views/FavoritesView.vue'
import FeedView from './views/FeedView.vue'
import LibraryView from './views/LibraryView.vue'
import SettingsView from './views/SettingsView.vue'

const router = createRouter({
  // The demo build is a single static file, so it cannot rely on the server
  // mapping /m/* to it; hash routes need no server at all.
  history: isDemo ? createWebHashHistory() : createWebHistory('/m/'),
  routes: [
    { path: '/', name: 'library', component: LibraryView, meta: { tab: true } },
    { path: '/shuffle', name: 'shuffle', component: FeedView, meta: { tab: true, immersive: true } },
    { path: '/favorites', name: 'favorites', component: FavoritesView, meta: { tab: true } },
    { path: '/settings', name: 'settings', component: SettingsView, meta: { tab: true } },
    { path: '/album/:id(\\d+)', name: 'album', component: AlbumView },
    { path: '/connect', name: 'connect', component: ConnectView, meta: { public: true } },
    { path: '/:pathMatch(.*)*', redirect: '/' },
  ],
  scrollBehavior(to, from, saved) {
    if (saved) return saved
    // Opening or closing the lightbox only changes the query; stay put.
    if (to.path === from.path) return false
    return { top: 0 }
  },
})

router.beforeEach((to) => {
  if (isDemo || to.meta.public || isConnected.value) return true
  return { name: 'connect', query: to.fullPath === '/' ? {} : { next: to.fullPath } }
})

export default router
