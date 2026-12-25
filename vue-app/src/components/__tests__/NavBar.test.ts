import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { setActivePinia, createPinia } from 'pinia'
import NavBar from '../NavBar.vue'
import { useMainStore } from '@/stores/mainStore'
import { usePreferencesStore } from '@/stores/preferencesStore'

const mockRoute = { path: '/' }

vi.mock('vue-router', () => ({
  useRoute: vi.fn(() => mockRoute),
  RouterLink: {
    name: 'RouterLink',
    props: ['to'],
    template: '<a :href="to"><slot></slot></a>'
  }
}))

describe('NavBar.vue', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    mockRoute.path = '/'
  })

  it('renders all default links when preferences allow', () => {
    const preferencesStore = usePreferencesStore()
    preferencesStore.showMovies = true
    preferencesStore.showShows = true
    preferencesStore.showPeople = true

    const wrapper = mount(NavBar, {
      global: {
        stubs: {
          Menu: true,
          Home: true,
          Film: true,
          Tv: true,
          Search: true,
          UserCircle: true
        }
      }
    })

    const links = wrapper.findAll('a')
    // Home, Movies, Shows, Search, Profile
    expect(links).toHaveLength(5)
    
    const toProps = links.map(link => link.attributes('href'))
    expect(toProps).toEqual(['/', '/movies', '/shows', '/search', '/profile'])

    // Verify labels are displayed
    expect(wrapper.text()).toContain('Home')
    expect(wrapper.text()).toContain('Movies')
    expect(wrapper.text()).toContain('Shows')
    expect(wrapper.text()).toContain('Search')
    expect(wrapper.text()).toContain('Profile')
    expect(wrapper.text()).toContain('Menu')
  })

  it('hides links based on preferences', () => {
    const preferencesStore = usePreferencesStore()
    preferencesStore.showMovies = false
    preferencesStore.showShows = false
    preferencesStore.showPeople = false

    const wrapper = mount(NavBar, {
      global: {
        stubs: {
          Menu: true,
          Home: true,
          Film: true,
          Tv: true,
          Search: true,
          UserCircle: true
        }
      }
    })

    const links = wrapper.findAll('a')
    // Home, Search, Profile
    expect(links).toHaveLength(3)
    
    const toProps = links.map(link => link.attributes('href'))
    expect(toProps).toEqual(['/', '/search', '/profile'])

    expect(wrapper.text()).toContain('Home')
    expect(wrapper.text()).not.toContain('Movies')
    expect(wrapper.text()).not.toContain('Shows')
    expect(wrapper.text()).toContain('Search')
    expect(wrapper.text()).toContain('Profile')
    expect(wrapper.text()).toContain('Menu')
  })

  it('toggles side menu when menu button is clicked', async () => {
    const mainStore = useMainStore()
    mainStore.showSideMenu = false

    const wrapper = mount(NavBar, {
      global: {
        stubs: {
          Menu: true,
          Home: true,
          Search: true,
          UserCircle: true
        }
      }
    })

    const button = wrapper.find('button')
    await button.trigger('click')

    expect(mainStore.showSideMenu).toBe(true)
  })

  it('sets active styling and aria-current for current route', () => {
    mockRoute.path = '/search'

    const wrapper = mount(NavBar, {
      global: {
        stubs: {
          Menu: true,
          Home: true,
          Search: true,
          UserCircle: true
        }
      }
    })

    const searchLink = wrapper.findAll('a').find(link => link.attributes('href') === '/search')
    expect(searchLink?.attributes('aria-current')).toBe('page')

    const homeLink = wrapper.findAll('a').find(link => link.attributes('href') === '/')
    expect(homeLink?.attributes('aria-current')).toBeUndefined()
  })
})
