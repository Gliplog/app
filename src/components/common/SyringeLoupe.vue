<script setup lang="ts">
import { computed } from 'vue'
import { useTheme } from 'vuetify'
import type { LoupeAnchor } from '@/composables/useSyringeScrub'

/**
 * A round magnifying lens held above the finger while the draw is dragged. The default slot is
 * the syringe itself, drawn again close up; the reading and its dose ride on the rim.
 */
const props = defineProps<{
  anchor: LoupeAnchor
  reading: string
  /** The dose this draw holds. */
  detail?: string
}>()

const LENS = 176
// The reading tag hangs this far below the rim.
const TAG_DROP = 16
const GAP = 4

const theme = useTheme()

const position = computed(() => {
  const left = Math.max(8, Math.min(props.anchor.x - LENS / 2, window.innerWidth - LENS - 8))
  const above = props.anchor.top - LENS - TAG_DROP - GAP
  return {
    left: `${left}px`,
    top: `${above >= 8 ? above : props.anchor.bottom + GAP}px`,
    width: `${LENS}px`,
  }
})
</script>

<template>
  <Teleport to="body">
    <div class="gl-loupe" :class="theme.themeClasses.value" :style="position" aria-hidden="true">
      <div class="gl-loupe__lens" :style="{ width: `${LENS}px`, height: `${LENS}px` }">
        <slot />
      </div>
      <p class="gl-loupe__tag">
        <span class="gl-num">{{ reading }}</span>
        <span v-if="detail" class="gl-loupe__detail gl-num">{{ detail }}</span>
      </p>
    </div>
  </Teleport>
</template>

<style scoped>
.gl-loupe {
  position: fixed;
  z-index: 3000;
  display: flex;
  flex-direction: column;
  align-items: center;
  pointer-events: none;
  transform-origin: 50% 100%;
  animation: gl-loupe-in 140ms var(--gl-ease-standard);
}

@keyframes gl-loupe-in {
  from {
    opacity: 0;
    transform: scale(0.6) translateY(24px);
  }
}

@media (prefers-reduced-motion: reduce) {
  .gl-loupe {
    animation: none;
  }
}

.gl-loupe__lens {
  position: relative;
  overflow: hidden;
  border-radius: 50%;
  background: var(--gl-surface);
  /* A thin metal bezel around the glass, and the shadow the lens casts on the page. */
  border: 3px solid var(--gl-syringe-plunger);
  box-shadow:
    0 0 0 1px var(--gl-syringe-ink),
    var(--gl-shadow-lg);
}

/* Glass: a soft highlight up and left, and the edge darkening every real lens has. */
.gl-loupe__lens::after {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: 50%;
  background:
    radial-gradient(
      circle at 32% 24%,
      color-mix(in srgb, var(--gl-syringe-glint) 70%, transparent) 0,
      transparent 34%
    ),
    radial-gradient(
      circle,
      transparent 58%,
      color-mix(in srgb, var(--gl-syringe-ink) 26%, transparent) 100%
    );
}

.gl-loupe__tag {
  position: relative;
  display: flex;
  align-items: baseline;
  gap: 6px;
  margin: -14px 0 0;
  padding: 3px 12px;
  border-radius: 999px;
  background: var(--gl-surface);
  border: 1px solid var(--gl-divider-strong);
  box-shadow: var(--gl-shadow-sm);
  color: var(--gl-text-1);
  font-family: var(--gl-font);
  font-size: 1rem;
  font-weight: 700;
  white-space: nowrap;
}

.gl-loupe__detail {
  color: var(--gl-text-2);
  font-size: 0.875rem;
  font-weight: 600;
}
</style>
