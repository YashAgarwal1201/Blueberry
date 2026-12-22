<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { Loader2, Trash2, Link2 } from 'lucide-vue-next'
import { API_URL, OAUTH_SCOPE_LABELS } from '@/utils/safeRedirect'

interface OAuthConsentItem {
  id: string
  clientId: string
  clientName?: string
  scopes: string[]
  createdAt?: string | number
}

const isLoading = ref(true)
const disabledFeature = ref(false)
const revokingId = ref<string | null>(null)
const error = ref('')
const consents = ref<OAuthConsentItem[]>([])

function formatScope(scope: string): string {
  return OAUTH_SCOPE_LABELS[scope]?.title || scope
}

async function fetchConsents() {
  isLoading.value = true
  error.value = ''
  try {
    const res = await fetch(`${API_URL}/api/auth/oauth2/get-consents`, {
      credentials: 'include',
    })
    if (res.status === 404) {
      disabledFeature.value = true
      consents.value = []
      return
    }
    if (!res.ok) {
      error.value = 'Failed to load connected apps.'
      return
    }
    const data = await res.json()
    consents.value = Array.isArray(data) ? data : (data.consents ?? [])
  } catch (err) {
    error.value = (err as Error).message || 'Network error loading connected apps.'
  } finally {
    isLoading.value = false
  }
}

async function revokeConsent(id: string) {
  revokingId.value = id
  error.value = ''
  try {
    const res = await fetch(`${API_URL}/api/auth/oauth2/delete-consent`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ id }),
    })
    if (!res.ok) {
      error.value = 'Failed to revoke access.'
      return
    }
    consents.value = consents.value.filter((c) => c.id !== id)
  } catch (err) {
    error.value = (err as Error).message || 'Network error revoking access.'
  } finally {
    revokingId.value = null
  }
}

onMounted(fetchConsents)
</script>

<template>
  <div class="max-w-2xl flex flex-col gap-4 pb-8">
    <div>
      <h2 class="font-heading text-lg font-semibold text-text">Connected Apps</h2>
      <p class="text-sm text-text-muted">
        Manage external applications authorized to read your Blueberry profile or watchlist.
      </p>
    </div>

    <div v-if="isLoading" class="flex items-center gap-2 text-text-muted py-6">
      <Loader2 class="w-4 h-4 animate-spin" />
      <span>Loading connected apps...</span>
    </div>

    <div
      v-else-if="disabledFeature"
      class="p-4 rounded-xl bg-surface-1 border border-border text-sm text-text-muted"
    >
      OAuth app connections are currently disabled on this Blueberry server.
    </div>

    <div v-else>
      <div v-if="error" class="mb-3 p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-sm text-red-400">
        {{ error }}
      </div>

      <div
        v-if="!consents.length"
        class="p-6 rounded-xl bg-surface-1 border border-border flex flex-col items-center gap-2 text-center text-text-muted"
      >
        <Link2 class="w-6 h-6 opacity-60" />
        <p class="text-sm">No external applications are currently connected to your account.</p>
      </div>

      <div v-else class="flex flex-col gap-3">
        <div
          v-for="item in consents"
          :key="item.id"
          class="p-4 rounded-xl bg-surface-1 border border-border flex items-start justify-between gap-4"
        >
          <div class="flex flex-col gap-2">
            <div class="font-medium text-text">{{ item.clientName || item.clientId }}</div>
            <div class="flex flex-wrap gap-1.5">
              <span
                v-for="scope in item.scopes"
                :key="scope"
                class="px-2 py-0.5 rounded-full text-xs bg-surface-2 text-text-muted border border-border"
              >
                {{ formatScope(scope) }}
              </span>
            </div>
          </div>

          <button
            type="button"
            :disabled="revokingId === item.id"
            class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm border border-red-500/30 text-red-400 hover:bg-red-500/10 disabled:opacity-50 cursor-pointer shrink-0"
            @click="revokeConsent(item.id)"
          >
            <Loader2 v-if="revokingId === item.id" class="w-4 h-4 animate-spin" />
            <Trash2 v-else class="w-4 h-4" />
            Revoke
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

