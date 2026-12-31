import { createRouter, createWebHistory } from 'vue-router'

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    {
      path: '/',
      name: 'home',
      component: () => import('../views/HomeView.vue'),
    },
    {
      path: '/games',
      name: 'games',
      component: () => import('../views/GamesView.vue'),
    },
    {
      path: '/games/skyjo',
      name: 'skyjo',
      component: () => import('../games/skyjo/SkyjoView.vue'),
    },

    {
      path: '/games/skyjo/local',
      name: 'skyjo-local',
      component: () => import('../games/skyjo/SkyjoLocalView.vue'),
    },
    {
      path: '/games/skyjo/ai',
      name: 'skyjo-ai',
      component: () => import('../games/skyjo/SkyjoAiView.vue'),
    },
    {
      path: '/games/skyjo/online',
      name: 'skyjo-online',
      component: () => import('../games/skyjo/SkyjoOnlineView.vue'),
    },
    {
      path: '/series-films',
      name: 'series-films',
      component: () => import('../views/SerieFilmView.vue'),
    },
    {
      path: '/wish-list',
      name: 'wish-list',
      component: () => import('../views/WishListView.vue'),
    },
    {
      path: '/musique',
      name: 'music',
      component: () => import('../views/MusicView.vue'),
    },
    {
      path: '/surprise',
      name: 'surprise',
      component: () => import('../views/SurpriseView.vue'),
    },
  ],
  scrollBehavior() {
    return { top: 0 }
  },
})

export default router
