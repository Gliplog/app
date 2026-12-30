<script setup lang="ts">
import { computed } from 'vue'
import { POPULATION_LABELS } from '@/domain/catalog'
import type { TrialComparison } from '@/domain/progress'
import { formatPercentChange, formatWeightChange, type WeightUnit } from '@/domain/bodyUnits'
import { roundTo } from '@/domain/units'
import MoreInfo from '@/components/common/MoreInfo.vue'
import SourceList from '@/components/common/SourceList.vue'

/**
 * The user's change beside one trial's published results at its final week, as labelled bars.
 * Rows carry their value as text, so identity never rests on colour or length.
 */
const props = withDefaults(
  defineProps<{
    comparison: TrialComparison
    weightUnit: WeightUnit
    /** What the user's row says when it has no value yet ("Log a dose to compare"). */
    missingText: string
    /** Render as a flat surface panel when embedded inside an expandable parent card. */
    flat?: boolean
  }>(),
  { flat: false },
)

const trial = computed(() => props.comparison.trial)

const format = (change: number) =>
  trial.value.measure === 'percent'
    ? formatPercentChange(change)
    : formatWeightChange(change, props.weightUnit)

interface Row {
  key: string
  label: string
  change: number | null
  you: boolean
  yourDose: boolean
  placebo: boolean
}

const rows = computed<Row[]>(() => {
  const { userChange, user, matchingArm } = props.comparison
  const arms: Row[] = trial.value.arms.map((a) => ({
    key: a.label,
    label: a.label,
    change: a.change,
    you: false,
    yourDose: a === matchingArm,
    placebo: a.doseMg === null,
  }))
  const youLabel = user ? `You, week ${Math.floor(user.weeks)}` : 'You'
  return [
    { key: 'you', label: youLabel, change: userChange, you: true, yourDose: false, placebo: false },
    ...arms,
  ]
})

/** Bars scale to the largest loss shown; a gain draws no bar and reads as "+". */
const scale = computed(() =>
  Math.max(1e-9, ...rows.value.map((r) => (r.change !== null && r.change < 0 ? -r.change : 0))),
)

const barWidth = (change: number | null) =>
  change !== null && change < 0 ? `${roundTo((-change / scale.value) * 100, 1)}%` : '0%'
</script>

<template>
  <article v-if="flat" class="trial-panel gl-stack">
    <div>
      <p class="gl-eyebrow">Trial cohort</p>
      <h3 class="gl-display text-title-medium text-wrap">
        {{ trial.name }} · {{ trial.weeks }} weeks
      </h3>
    </div>

    <div class="d-flex flex-wrap ga-2">
      <span class="gl-badge gl-badge--info">{{ POPULATION_LABELS[trial.population] }}</span>
      <span class="gl-badge gl-badge--brand">
        {{ trial.measure === 'percent' ? 'Percent of starting weight' : 'Kilograms' }}
      </span>
    </div>
    <p class="text-body-medium gl-muted">{{ trial.design }}.</p>

    <ul class="bars" :aria-label="`Average weight change at week ${trial.weeks}, and yours`">
      <li
        v-for="row in rows"
        :key="row.key"
        :class="['bar', { 'bar--you': row.you, 'bar--placebo': row.placebo }]"
      >
        <span class="bar__label">
          {{ row.label }}
          <span v-if="row.yourDose" class="gl-badge gl-badge--good">Your dose</span>
        </span>
        <span class="bar__track" aria-hidden="true">
          <span class="bar__fill" :style="{ width: barWidth(row.change) }" />
        </span>
        <span class="bar__value gl-num">
          {{ row.change === null ? missingText : format(row.change) }}
        </span>
      </li>
    </ul>

    <MoreInfo>
      <p class="text-body-small gl-muted">
        Trial rows are group averages at week {{ trial.weeks }}; yours is your latest weigh-in by
        then.
        <template v-if="trial.measure === 'kg'">Reported in kg.</template>
      </p>
      <SourceList flat :sources="[trial.source]" :note="trial.analysis" />
    </MoreInfo>
  </article>

  <v-card v-else>
    <v-card-item>
      <p class="gl-eyebrow">Trial cohort</p>
      <v-card-title class="text-wrap">{{ trial.name }} · {{ trial.weeks }} weeks</v-card-title>
    </v-card-item>
    <v-card-text class="gl-stack">
      <div class="d-flex flex-wrap ga-2">
        <span class="gl-badge gl-badge--info">{{ POPULATION_LABELS[trial.population] }}</span>
        <span class="gl-badge gl-badge--brand">
          {{ trial.measure === 'percent' ? 'Percent of starting weight' : 'Kilograms' }}
        </span>
      </div>
      <p class="text-body-medium gl-muted">{{ trial.design }}.</p>

      <ul class="bars" :aria-label="`Average weight change at week ${trial.weeks}, and yours`">
        <li
          v-for="row in rows"
          :key="row.key"
          :class="['bar', { 'bar--you': row.you, 'bar--placebo': row.placebo }]"
        >
          <span class="bar__label">
            {{ row.label }}
            <span v-if="row.yourDose" class="gl-badge gl-badge--good">Your dose</span>
          </span>
          <span class="bar__track" aria-hidden="true">
            <span class="bar__fill" :style="{ width: barWidth(row.change) }" />
          </span>
          <span class="bar__value gl-num">
            {{ row.change === null ? missingText : format(row.change) }}
          </span>
        </li>
      </ul>

      <MoreInfo>
        <p class="text-body-small gl-muted">
          Trial rows are group averages at week {{ trial.weeks }}; yours is your latest weigh-in by
          then.
          <template v-if="trial.measure === 'kg'">Reported in kg.</template>
        </p>
        <SourceList flat :sources="[trial.source]" :note="trial.analysis" />
      </MoreInfo>
    </v-card-text>
  </v-card>
</template>

<style scoped>
.trial-panel {
  padding: 16px;
  border: 1px solid var(--gl-divider);
  border-radius: var(--gl-radius-md);
  background-color: var(--gl-surface);
}

.bars {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 10px;
}

.bar {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  grid-template-areas:
    'label value'
    'track track';
  gap: 4px 12px;
  align-items: center;
}

.bar__label {
  grid-area: label;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  font-size: 0.875rem;
}

.bar__value {
  grid-area: value;
  font-weight: 600;
}

.bar__track {
  grid-area: track;
  height: 10px;
  border-radius: var(--gl-radius-pill);
  background: var(--gl-surface-sunk);
  overflow: hidden;
}

.bar__fill {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: var(--gl-chart-trial);
}

.bar--you .bar__label {
  font-weight: 700;
}

.bar--placebo .bar__fill {
  background: var(--gl-chart-placebo);
}

/* Your row is solid brand and set apart by weight and position, not colour alone. */
.bar--you .bar__fill {
  background: var(--gl-chart-logged);
}
</style>
