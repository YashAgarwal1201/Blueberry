<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import { Check, Link2 } from 'lucide-vue-next'
import {
  DEFAULT_AVATARS,
  isValidAvatarUrl,
  toAbsoluteAvatarUrl,
} from '@/utils/avatars'

const props = defineProps<{
  modelValue: string
}>()

const emit = defineEmits<{
  (e: 'update:modelValue', value: string): void
}>()

const customUrl = ref('')
const previewFailed = ref(false)

watch(
  () => props.modelValue,
  (val) => {
    previewFailed.value = false
    const isPreset = DEFAULT_AVATARS.some(
      (a) => a.path === val || toAbsoluteAvatarUrl(a.path) === val,
    )
    if (!isPreset && val) {
      customUrl.value = val
    }
  },
  { immediate: true },
)

const urlValid = computed(() => isValidAvatarUrl(customUrl.value))

function selectPreset(path: string) {
  customUrl.value = ''
  previewFailed.value = false
  emit('update:modelValue', toAbsoluteAvatarUrl(path))
}

function isSelected(path: string): boolean {
  if (!props.modelValue) return false
  return props.modelValue === path || props.modelValue === toAbsoluteAvatarUrl(path)
}

function onCustomUrlInput(val: string) {
  customUrl.value = val
  previewFailed.value = false
  const trimmed = val.trim()
  if (!trimmed) {
    emit('update:modelValue', '')
    return
  }
  if (isValidAvatarUrl(trimmed)) {
    emit('update:modelValue', trimmed)
  }
}
</script>

<template>
  <div class="flex flex-col gap-3">
    <div class="grid grid-cols-4 sm:grid-cols-8 gap-2.5">
      <button
        v-for="avatar in DEFAULT_AVATARS"
        :key="avatar.id"
        type="button"
        :title="avatar.label"
        :aria-label="`Select ${avatar.label} avatar`"
        class="relative w-12 h-12 rounded-full overflow-hidden border-2 transition-all cursor-pointer hover:scale-105"
        :class="
          isSelected(avatar.path)
            ? 'border-primary ring-2 ring-primary/30 scale-105'
            : 'border-border hover:border-primary/50'
        "
        @click="selectPreset(avatar.path)"
      >
        <img :src="avatar.path" :alt="avatar.label" class="w-full h-full object-cover" />
        <span
          v-if="isSelected(avatar.path)"
          class="absolute inset-0 bg-black/30 flex items-center justify-center text-white"
        >
          <Check :size="16" />
        </span>
      </button>
    </div>

    <div class="flex items-center gap-2">
      <div class="relative flex-1">
        <Link2 :size="15" class="absolute left-3 top-1/2 -translate-y-1/2 text-text-muted" />
        <input
          type="url"
          :value="customUrl"
          placeholder="Or paste an image URL (https://...)"
          class="w-full pl-9 pr-3 py-2 text-sm rounded-xl bg-surface-1 border border-border focus:border-primary focus:ring-2 focus:ring-primary/20 outline-none text-text"
          @input="onCustomUrlInput(($event.target as HTMLInputElement).value)"
        />
      </div>
      <div
        v-if="customUrl && urlValid && !previewFailed"
        class="w-9 h-9 rounded-full overflow-hidden border border-border shrink-0 bg-surface-2"
      >
        <img
          :src="customUrl"
          alt="Avatar preview"
          class="w-full h-full object-cover"
          @error="previewFailed = true"
        />
      </div>
    </div>

    <p v-if="customUrl && !urlValid" class="text-xs text-red-400">
      Please enter a valid http:// or https:// image URL.
    </p>
    <p v-else-if="previewFailed" class="text-xs text-amber-400">
      Could not load preview from that URL — check that it points to a public image.
    </p>
  </div>
</template>

