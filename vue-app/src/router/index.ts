import { createRouter, createWebHistory } from 'vue-router'
import { useAuthStore } from '@/stores/authStore'

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    {
      path: '/',
      name: 'Home',
      component: () => import('@/views/HomePage.vue'),
      meta: { title: 'Home — Blueberry' }
    },
    {
      path: '/search',
      name: 'Search',
      component: () => import('../views/SearchPage.vue'),
      meta: { title: 'Search — Blueberry' }
    },
    {
      path: '/profile',
      name: 'Profile',
      component: () => import('../views/ProfilePage.vue'),
      meta: { title: 'Profile — Blueberry' }
    },
    {
      path: '/profile/collections/:id',
      name: 'CollectionDetail',
      component: () => import('../views/CollectionDetailsPage.vue'),
      meta: { title: 'Collection — Blueberry' }
    },
    {
      path: '/login',
      name: 'Login',
      component: () => import('../views/LoginPage.vue'),
      meta: { hideSidebar: true, title: 'Sign In — Blueberry' }
    },
    {
      path: '/oauth/consent',
      name: 'OAuthConsent',
      component: () => import('../views/OAuthConsentPage.vue'),
      meta: { hideSidebar: true, title: 'Authorize App — Blueberry' }
    },
    {
      path: '/register',
      name: 'Register',
      component: () => import('../views/RegisterPage.vue'),
      meta: { hideSidebar: true, title: 'Create Account — Blueberry' }
    },
    {
      path: '/forgot-password',
      name: 'ForgotPassword',
      component: () => import('../views/ForgotPasswordPage.vue'),
      meta: { hideSidebar: true, title: 'Forgot Password — Blueberry' },
    },
    {
      path: '/reset-password',
      name: 'ResetPassword',
      component: () => import('../views/ResetPasswordPage.vue'),
      meta: { hideSidebar: true, title: 'Reset Password — Blueberry' },
    },
    {
      path: '/settings',
      component: () => import('../views/SettingsPage.vue'),
      meta: { title: 'Settings — Blueberry' },
      children: [
        {
          path: '',
          redirect: '/settings/customise-homepage',
        },
        {
          path: 'movies-added',
          name: 'settings-movies-added',
          component: () => import('../views/settings/MoviesAddedSettingsPage.vue'),
          meta: { requiresAuth: true, requiresAdmin: true, title: 'Settings: Movies Added — Blueberry' },
        },
        {
          path: 'users',
          name: 'settings-users',
          component: () => import('../views/settings/AdminUsersSettingsPage.vue'),
          meta: { requiresAuth: true, requiresAdmin: true, title: 'Settings: Users — Blueberry' },
        },
        {
          path: 'customise-homepage',
          name: 'settings-customise-homepage',
          component: () => import('../views/settings/CustomiseHomepageSettingsPage.vue'),
          meta: { title: 'Settings: Customise Homepage — Blueberry' },
        },
        {
          path: 'blocked-titles',
          name: 'settings-blocked-titles',
          component: () => import('../views/settings/BlockedTitlesSettingsPage.vue'),
          meta: { title: 'Settings: Blocked Titles — Blueberry' },
        },
        {
          path: 'connected-apps',
          name: 'settings-connected-apps',
          component: () => import('../views/settings/ConnectedAppsSettingsPage.vue'),
          meta: { requiresAuth: true, title: 'Settings: Connected Apps — Blueberry' },
        },
      ],
    },
    {
      path: '/genres',
      name: 'Genres',
      component: () => import('../views/GenresPage.vue'),
      meta: { title: 'Genres — Blueberry' },
    },
    {
      path: '/genres/:slug',
      name: 'genre-content',
      component: () => import('../views/GenresContentPage.vue'),
      meta: { title: 'Genre — Blueberry' },
    },

    {
      path: '/languages',
      name: 'Languages',
      component: () => import('./../views/LanguagesPage.vue'),
      meta: { title: 'Languages — Blueberry' },
    },
    {
      path: '/languages/:code',
      name: 'language-content',
      component: () => import('@/views/LanguageContentPage.vue'),
      meta: { title: 'Language — Blueberry' },
    },

    {
      path: '/watchlist',
      name: 'Watchlist',
      component: () => import('./../views/WatchListPage.vue'),
      meta: { requiresAuth: true, title: 'Watchlist — Blueberry' }
    },
    {
      path: '/people',
      name: 'People',
      component: () => import('../views/PeoplePage.vue'),
      meta: { title: 'People — Blueberry' },
    },
    {
      path: '/people/add',
      name: 'add-person',
      component: () => import('@/views/PersonFormPage.vue'),
      meta: { requiresAuth: true, title: 'Add Person — Blueberry' }
    },
    {
      path: '/people/:uuid/edit',
      name: 'edit-person',
      component: () => import('@/views/PersonFormPage.vue'),
      meta: { requiresAuth: true, title: 'Edit Person — Blueberry' }
    },

    {
      path: '/movies',
      name: 'movies',
      component: () => import('@/views/MoviesPage.vue'),
      meta: { title: 'Movies — Blueberry' }
    },
    {
      path: '/shows',
      name: 'shows',
      component: () => import('@/views/ShowsPage.vue'),
      meta: { title: 'TV Shows — Blueberry' }
    },
    {
      path: '/shows/:uuid',
      name: 'show-detail',
      component: () => import('@/views/ShowDetailsPage.vue'),
      meta: { title: 'TV Show Details — Blueberry' }
    },
    {
      path: '/movies/:uuid',
      name: 'movie-detail',
      component: () => import('@/views/MovieDetailsPage.vue'),
      meta: { title: 'Movie Details — Blueberry' }
    },
    {
      path: '/movies/add',
      name: 'add-movie',
      component: () => import('@/views/MovieFormPage.vue'),
      meta: { requiresAuth: true, title: 'Add Movie — Blueberry' }
    },
    {
      path: '/movies/:uuid/edit',
      name: 'edit-movie',
      component: () => import('@/views/MovieFormPage.vue'),
      meta: { requiresAuth: true, title: 'Edit Movie — Blueberry' }
    },
  ],
})

import { usePreferencesStore } from '@/stores/preferencesStore'

router.beforeEach(async (to, _from, next) => {
  const authStore = useAuthStore()
  const preferencesStore = usePreferencesStore()

  if (authStore.isAuthLoading) {
    await authStore.waitUntilReady()
  }

  if (to.meta.requiresAuth && !authStore.isAuthenticated) {
    next({ name: 'Login', query: to.fullPath !== '/' ? { redirect: to.fullPath } : undefined })
  } else if (to.meta.requiresAdmin && !authStore.isAdmin) {
    next({ name: 'Home' })
  } else if (to.meta.requiresModerator && !authStore.isModerator) {
    next({ name: 'Home' })
  } else if ((to.name === 'Login' || to.name === 'Register') && authStore.isAuthenticated) {
    next({ name: 'Home' })
  } else if (to.path.startsWith('/movies') && !preferencesStore.showMovies && to.name !== 'Home') {
    next({ name: 'Home' })
  } else if (to.path.startsWith('/shows') && !preferencesStore.showShows && to.name !== 'Home') {
    next({ name: 'Home' })
  } else if (to.path.startsWith('/people') && !preferencesStore.showPeople && to.name !== 'Home') {
    next({ name: 'Home' })
  } else {
    next()
  }
})

import { auditCurrentPage } from '@/utils/devAuditor'

router.afterEach((to) => {
  const pageTitle = (to.meta?.title as string) || 'Blueberry — Movies & TV Shows'
  document.title = pageTitle
  if (import.meta.env.DEV) {
    auditCurrentPage(to.fullPath)
  }
})

export default router
