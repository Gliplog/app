<script setup lang="ts">
import { nextTick, ref } from 'vue'
import { mdiPencilOutline } from '@/plugins/icons'

/**
 * A number shown as text that turns into a field in place when tapped. Emits `commit` with a
 * positive number on Enter or blur; Escape or an empty field keeps the old value.
 */
const props = defineProps<{
  value: number
  unit: string
  /** Names the number for screen readers: "Draw". */
  label: string
}>()

const emit = defineEmits<{ commit: [value: number] }>()

const editing = ref(false)
const text = ref('')
const invalid = ref(false)
const input = ref<HTMLInputElement | null>(null)

async function start() {
  text.value = String(props.value)
  invalid.value = false
  editing.value = true
  await nextTick()
  input.value?.select()
}

function commit() {
  if (!editing.value) return
  const parsed = Number.parseFloat(text.value.replace(',', '.'))
  if (text.value.trim() !== '' && !(Number.isFinite(parsed) && parsed > 0)) {
    invalid.value = true
    return
  }
  editing.value = false
  if (parsed > 0 && parsed !== props.value) emit('commit', parsed)
}

function cancel() {
  editing.value = false
}
</script>

<template>
  <span class="gl-edit-num">
    <template v-if="editing">
      <input
        ref="input"
        v-model="text"
        class="gl-edit-num__input"
        :class="{ 'gl-edit-num__input--invalid': invalid }"
        type="text"
        inputmode="decimal"
        enterkeyhint="done"
        :aria-label="`${label} in ${unit}`"
        :aria-invalid="invalid"
        :style="{ width: `${Math.max(2, text.length) + 0.6}ch` }"
        @input="invalid = false"
        @keydown.enter.prevent="commit"
        @keydown.esc.prevent="cancel"
        @blur="invalid ? cancel() : commit()"
      />
      <span class="gl-edit-num__unit">{{ unit }}</span>
    </template>
    <button
      v-else
      type="button"
      class="gl-edit-num__show"
      :aria-label="`${label}: ${value} ${unit}. Edit`"
      @click="start"
    >
      <span class="gl-edit-num__value">{{ value }}</span>
      <span class="gl-edit-num__unit">{{ unit }}</span>
      <v-icon class="gl-edit-num__icon" :icon="mdiPencilOutline" size="0.75em" />
    </button>
  </span>
</template>

<style scoped>
.gl-edit-num,
.gl-edit-num__show {
  display: inline-flex;
  align-items: baseline;
  gap: 0.3em;
}

.gl-edit-num__show {
  padding: 0;
  border: 0;
  background: none;
  color: inherit;
  font: inherit;
  letter-spacing: inherit;
  cursor: text;
  border-radius: 6px;
}

.gl-edit-num__show:focus-visible {
  outline: none;
  box-shadow: var(--gl-shadow-focus);
}

.gl-edit-num__value {
  text-decoration: underline dotted;
  text-decoration-thickness: 0.06em;
  text-underline-offset: 0.12em;
  text-decoration-color: var(--gl-text-3);
}

.gl-edit-num__icon {
  align-self: center;
  color: var(--gl-text-3);
}

.gl-edit-num__input {
  min-width: 2ch;
  padding: 0 0.1em;
  border: 0;
  border-bottom: 2px solid var(--gl-brand);
  border-radius: 0;
  background: none;
  color: inherit;
  font: inherit;
  letter-spacing: inherit;
  font-variant-numeric: tabular-nums;
  outline: none;
}

.gl-edit-num__input--invalid {
  border-bottom-color: var(--gl-alert-fg);
}
</style>
