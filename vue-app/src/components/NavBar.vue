<template>
  <aside class="w-full h-full z-40 bg-surface-0 flex flex-row md:flex-col items-center px-1 py-1 md:py-3">
    <div class="flex flex-row md:flex-col justify-around md:justify-center items-center gap-1 md:gap-3 w-full h-full">
      <RouterLink v-for="item in navItems" :key="item.name" :to="item.path" :aria-label="item.label"
        :aria-current="isActive(item.path) ? 'page' : undefined"
        class="flex flex-col justify-center items-center group cursor-pointer bg-transparent border-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-lg"
        :class="[item.mobileHidden ? 'hidden md:flex' : 'flex']">
        <span class="rounded-full py-1 px-3 transition-all duration-200" :class="[
          isActive(item.path)
            ? 'bg-primary text-on-primary'
            : 'group-hover:bg-surface-2 text-text-muted group-hover:text-text',
        ]">
          <component :is="item.icon" :size="16" class="transition-colors duration-200"
            :class="isActive(item.path) ? 'animate-icon-pop' : ''" />
        </span>
        <span class="truncate text-xs font-medium mt-1 transition-all duration-200" :class="[
          isActive(item.path)
            ? 'text-primary font-bold'
            : 'text-text-muted group-hover:text-text',
        ]">
          {{ item.label }}
        </span>
      </RouterLink>

      <button type="button" aria-label="Menu"
        class="flex flex-col justify-center items-center group cursor-pointer bg-transparent border-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-lg"
        @click="handleMenuClick">
        <span
          class="rounded-full py-1 px-3 transition-all duration-200 group-hover:bg-surface-2 text-text-muted group-hover:text-text">
          <Menu :size="16" class="transition-colors duration-200" />
        </span>
        <span
          class="truncate text-xs font-medium mt-1 transition-all duration-200 text-text-muted group-hover:text-text">
          Menu
        </span>
      </button>
    </div>
  </aside>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useRoute, RouterLink } from 'vue-router'
import { useMainStore } from '@/stores/mainStore'
import { usePreferencesStore } from '@/stores/preferencesStore'
import { Home, Menu, Search, UserCircle, Film, Tv } from 'lucide-vue-next'

import type { Component } from 'vue'

interface NavItem {
  name: string
  label: string
  path: string
  to: string
  icon: Component
  mobileHidden?: boolean
}

const mainStore = useMainStore()
const preferencesStore = usePreferencesStore()
const route = typeof useRoute === 'function' ? useRoute() : undefined

const emit = defineEmits<{ toggleMenu: [] }>()

function handleMenuClick() {
  mainStore.showSideMenu = true
  emit('toggleMenu')
}

const navItems = computed<NavItem[]>(() => {
  const items: NavItem[] = [
    { name: 'home', label: 'Home', path: '/', to: '/', icon: Home, mobileHidden: false },
  ]
  if (preferencesStore.showMovies) {
    items.push({ name: 'movies', label: 'Movies', path: '/movies', to: '/movies', icon: Film, mobileHidden: true })
  }
  if (preferencesStore.showShows) {
    items.push({ name: 'shows', label: 'Shows', path: '/shows', to: '/shows', icon: Tv, mobileHidden: true })
  }
  items.push({ name: 'search', label: 'Search', path: '/search', to: '/search', icon: Search, mobileHidden: false })
  items.push({ name: 'profile', label: 'Profile', path: '/profile', to: '/profile', icon: UserCircle, mobileHidden: false })

  return items
})

function isActive(path: string): boolean {
  const currentPath = route?.path ?? ''
  if (path === '/') {
    return currentPath === '/'
  }
  return currentPath === path || currentPath.startsWith(`${path}/`)
}
</script>
