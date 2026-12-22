<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Loader2, ShieldCheck, Check, X } from 'lucide-vue-next'
import { useAuthStore } from '@/stores/authStore'
import { API_URL, OAUTH_SCOPE_LABELS } from '@/utils/safeRedirect'

interface PublicClientInfo {
  clientId?: string
  name?: string
  uri?: string
  icon?: string
}

const route = useRoute()
const router = useRouter()
const authStore = useAuthStore()

const isLoading = ref(true)
const isSubmitting = ref(false)
const error = ref('')
const clientInfo = ref<PublicClientInfo>({})

const clientId = computed(() => (route.query.client_id as string) || '')
const rawScope = computed(() => (route.query.scope as string) || '')
const requestedScopes = computed(() =>
  rawScope.value
    .split(/\s+/)
    .map((s) => s.trim())
    .filter(Boolean),
)
const oauthQuery = computed(() => {
  const idx = route.fullPath.indexOf('?')
  return idx >= 0 ? route.fullPath.slice(idx + 1) : ''
})

function scopeLabel(scope: string) {
  return (
    OAUTH_SCOPE_LABELS[scope] || {
      title: scope,
      description: `Access granted for scope "${scope}".`,
    }
  )
}

onMounted(async () => {
  if (!authStore.isAuthenticated) {
    router.replace({ path: '/login', query: { redirect: route.fullPath } })
    return
  }

  if (!clientId.value || !oauthQuery.value) {
    error.value = 'Invalid authorization request. Missing required OAuth parameters.'
    isLoading.value = false
    return
  }

  try {
    const res = await fetch(
      `${API_URL}/api/auth/oauth2/public-client?client_id=${encodeURIComponent(clientId.value)}`,
      { credentials: 'include' },
    )
    if (res.ok) {
      clientInfo.value = (await res.json()) as PublicClientInfo
    } else if (res.status === 404) {
      error.value = 'OAuth provider is not enabled on this Blueberry server.'
    }
  } catch {
    // Non-fatal: fall back to displaying client_id
  } finally {
    isLoading.value = false
  }
})

async function submitDecision(accept: boolean) {
  error.value = ''
  isSubmitting.value = true
  try {
    const res = await fetch(`${API_URL}/api/auth/oauth2/consent`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ accept, oauth_query: oauthQuery.value }),
    })
    const data = (await res.json().catch(() => ({}))) as {
      url?: string
      error?: string
      error_description?: string
    }
    if (!res.ok || !data.url) {
      error.value = data.error_description || data.error || 'Could not process authorization decision.'
      return
    }
    window.location.href = data.url
  } catch (err) {
    error.value = (err as Error).message || 'Network error submitting decision.'
  } finally {
    isSubmitting.value = false
  }
}
</script>

<template>
  <div class="w-full min-h-dvh flex items-center justify-center bg-surface-0 p-6">
    <div class="w-full max-w-md rounded-2xl bg-surface-1 border border-border p-6 sm:p-8 flex flex-col gap-6">
      <div class="flex items-center gap-3">
        <div class="w-11 h-11 rounded-xl bg-primary-subtle flex items-center justify-center text-primary shrink-0">
          <ShieldCheck class="w-6 h-6" />
        </div>
        <div>
          <h1 class="font-heading text-xl font-bold text-text">Authorize Application</h1>
          <p class="text-sm text-text-muted">
            <span class="font-medium text-text">{{ clientInfo.name || clientId || 'External App' }}</span>
            wants to connect to your Blueberry account.
          </p>
        </div>
      </div>

      <div v-if="isLoading" class="flex items-center justify-center py-8 text-text-muted gap-2">
        <Loader2 class="w-5 h-5 animate-spin" />
        <span>Loading request...</span>
      </div>

      <template v-else>
        <div v-if="error" class="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-sm text-red-400">
          {{ error }}
        </div>

        <div class="flex flex-col gap-3">
          <p class="text-xs font-semibold uppercase tracking-wide text-text-muted">
            Requested Permissions
          </p>
          <ul class="flex flex-col gap-2">
            <li
              v-for="scope in requestedScopes"
              :key="scope"
              class="flex items-start gap-3 p-3 rounded-xl bg-surface-2/60 border border-border"
            >
              <Check class="w-4 h-4 text-primary shrink-0 mt-0.5" />
              <div class="flex flex-col">
                <span class="text-sm font-medium text-text">{{ scopeLabel(scope).title }}</span>
                <span class="text-xs text-text-muted">{{ scopeLabel(scope).description }}</span>
              </div>
            </li>
          </ul>
          <p v-if="!requestedScopes.length" class="text-sm text-text-muted">
            No permissions requested.
          </p>
        </div>

        <div class="flex items-center gap-3 pt-2">
          <button
            type="button"
            :disabled="isSubmitting || !oauthQuery"
            class="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-border bg-surface-2 text-text font-medium hover:bg-surface-3 disabled:opacity-50 cursor-pointer"
            @click="submitDecision(false)"
          >
            <X class="w-4 h-4" />
            Deny
          </button>
          <button
            type="button"
            :disabled="isSubmitting || !oauthQuery"
            class="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-primary text-white font-medium hover:opacity-90 disabled:opacity-50 cursor-pointer"
            @click="submitDecision(true)"
          >
            <Loader2 v-if="isSubmitting" class="w-4 h-4 animate-spin" />
            <Check v-else class="w-4 h-4" />
            Allow
          </button>
        </div>

        <p class="text-xs text-text-muted text-center">
          You can revoke access anytime in Settings → Connected Apps.
        </p>
      </template>
    </div>
  </div>
</template>

