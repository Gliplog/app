<script setup lang="ts">
import { computed, ref, useId, watch } from 'vue'
import { catalog, findPkProfile, trialsFor } from '@/data'
import type { CatalogProduct } from '@/domain/catalog'
import {
  cohortMeasures,
  cohortNotes,
  cohortReadouts,
  cohortUserSeries,
  defaultPopulation,
  hasMixedPopulations,
  type CohortMeasure,
  type CohortPopulation,
} from '@/domain/cohort'
import { formatA1cChange, formatGlucoseChange } from '@/domain/glucose'
import { compareGlycemic } from '@/domain/glycemic'
import { baselineFor, compareToTrial, progressSeries } from '@/domain/progress'
import { formatPercentChange, formatWeight } from '@/domain/bodyUnits'
import { useNow } from '@/composables/useNow'
import { useJournalStore } from '@/stores/journal'
import { useSettingsStore } from '@/stores/settings'
import { formatDate, toEpochMs } from '@/services/time'
import MoreInfo from '@/components/common/MoreInfo.vue'
import SourceList from '@/components/common/SourceList.vue'
import { mdiChevronDown, mdiChevronUp } from '@/plugins/icons'
import CohortChart from './CohortChart.vue'
import GlycemicComparison from './GlycemicComparison.vue'
import TrialComparison from './TrialComparison.vue'

/**
 * The user's change beside every published readout for the chosen medicine, merged into one
 * chart over time, with each trial's own panel folded in an expandable card below. Week 0 is
 * the first dose of that medicine (brand and compounded pooled), as the trials counted it.
 */
const journal = useJournalStore()
const settings = useSettingsStore()
const now = useNow()
const ids = {
  product: useId(),
  measure: useId(),
  population: useId(),
  trials: useId(),
}

const WEEK_MS = 7 * 86_400_000

/** Catalog products the user has added, in use first, once each. */
const products = computed<CatalogProduct[]>(() => {
  const seen = new Map<string, CatalogProduct>()
  for (const med of [...journal.activeMedications, ...journal.archivedMedications]) {
    const p = journal.productOf(med)
    if (p && !seen.has(p.id)) seen.set(p.id, p)
  }
  return [...seen.values()]
})

/** Starts on the medication in use now. */
const chosenProductId = ref<string | null>(null)
const product = computed(
  () =>
    products.value.find((p) => p.id === chosenProductId.value) ??
    journal.productOf(journal.currentMedication) ??
    products.value[0],
)
const productModel = computed({
  get: () => product.value?.id,
  set: (id: string | undefined) => (chosenProductId.value = id ?? null),
})
const medicineName = computed(
  () => findPkProfile(product.value?.pkProfile)?.name ?? product.value?.molecule ?? '',
)
const isPastProduct = computed(
  () =>
    !!product.value && !journal.activeMedications.some((m) => m.productId === product.value!.id),
)

const MEASURE_LABELS: Record<CohortMeasure, string> = {
  weight: 'Weight',
  hba1c: 'HbA1c',
  fastingGlucose: 'Fasting glucose',
}
const measures = computed(() =>
  product.value ? cohortMeasures(catalog.trials, product.value.molecule, product.value.route) : [],
)
const measure = ref<CohortMeasure>('weight')
watch(measures, (list) => {
  if (list.length && !list.includes(measure.value)) measure.value = list[0]!
})

const population = ref<CohortPopulation>('all')
const POPULATIONS: { value: CohortPopulation; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'obesity', label: 'Without diabetes' },
  { value: 't2d', label: 'Type 2 diabetes' },
]

const summary = computed(() =>
  product.value
    ? cohortReadouts(
        catalog.trials,
        product.value.molecule,
        product.value.route,
        measure.value,
        population.value,
      )
    : { readouts: [], band: [], sources: [] },
)
/** Offer the population filter only when both kinds of trial are present. */
const mixedPopulations = computed(
  () =>
    !!product.value &&
    hasMixedPopulations(catalog.trials, product.value.molecule, product.value.route, measure.value),
)

watch(
  [measure, product],
  () => {
    population.value = product.value
      ? defaultPopulation(
          catalog.trials,
          product.value.molecule,
          product.value.route,
          measure.value,
        )
      : 'all'
  },
  { immediate: true, flush: 'sync' },
)

const group = computed(() =>
  journal.levelGroups.find((g) => g.pkProfile === product.value?.pkProfile),
)
const firstDoseAt = computed(() => group.value?.doses[0]?.at ?? null)

const userWeekBadge = computed(() =>
  firstDoseAt.value !== null && now.value >= firstDoseAt.value
    ? `Week ${Math.floor((now.value - firstDoseAt.value) / WEEK_MS)}`
    : null,
)

const kgPoints = computed(() =>
  journal.weights.map((w) => ({ at: toEpochMs(w.measuredAt), kg: w.kg })),
)
const baseline = computed(() => baselineFor(kgPoints.value, firstDoseAt.value))
const weightSeries = computed(() =>
  baseline.value && baseline.value.basis !== 'no-doses'
    ? progressSeries(kgPoints.value, baseline.value)
    : [],
)
const readingsOf = (fasting: boolean) =>
  journal.glucose
    .filter((g) => (fasting ? g.kind === 'glucose' && g.context === 'fasting' : g.kind === 'a1c'))
    .map((g) => ({ at: toEpochMs(g.measuredAt), value: g.value }))

const userSeries = computed(() =>
  cohortUserSeries(measure.value, {
    weights: kgPoints.value,
    a1c: readingsOf(false),
    fasting: readingsOf(true),
    firstDoseAt: firstDoseAt.value,
  }),
)

function formatMeasureChange(change: number): string {
  if (measure.value === 'hba1c') return formatA1cChange(change, settings.a1cUnit)
  if (measure.value === 'fastingGlucose') return formatGlucoseChange(change, settings.glucoseUnit)
  return formatPercentChange(change)
}

const startText = computed(() => {
  const b = baseline.value
  if (firstDoseAt.value === null) {
    return `Log a dose of ${product.value?.name ?? 'this medication'} to add your own line.`
  }
  const when = formatDate(firstDoseAt.value)
  if (measure.value === 'weight' && b && b.basis !== 'no-doses') {
    return `Week 0 is your first ${product.value?.molecule} dose on ${when}, from ${formatWeight(b.kg, settings.weightUnit)}.`
  }
  return `Week 0 is your first ${product.value?.molecule} dose on ${when}.`
})

const userStatusText = computed(() => {
  if (firstDoseAt.value === null) return startText.value
  if (userSeries.value.length > 1) {
    const last = userSeries.value[userSeries.value.length - 1]!
    return `You at week ${Math.floor(last.weeks)}: ${formatMeasureChange(last.change)}.`
  }
  if (measure.value === 'weight') {
    const b = baseline.value
    if (b && b.basis !== 'no-doses' && userSeries.value.length === 1) {
      return `Starting weight set (${formatWeight(b.kg, settings.weightUnit)}). Log another weigh-in to plot your line.`
    }
    return 'Log two weigh-ins to plot your line.'
  }
  const label = MEASURE_LABELS[measure.value]
  return userSeries.value.length === 1
    ? `Starting ${label} set. Log a follow-up reading to plot your line.`
    : `Log starting and follow-up ${label} readings to plot your line.`
})

const notesText = computed(() =>
  [
    ...(firstDoseAt.value === null ? [] : [startText.value]),
    ...cohortNotes(summary.value, measure.value, population.value, mixedPopulations.value),
  ].join(' '),
)

/* Trial by trial: each trial's own panel, synced with the active population filter. */
const showTrials = ref(false)
const latestDose = computed(() => {
  const p = product.value
  if (!p) return null
  const dose = journal.doses.find((d) => journal.medicationById(d.medicationId)?.productId === p.id)
  return dose ? { molecule: p.molecule, doseMg: dose.doseMg } : null
})
const missingText = computed(() =>
  firstDoseAt.value === null
    ? `Log a dose of ${product.value?.name ?? 'this medication'} to compare`
    : measure.value === 'weight'
      ? 'Log a weight to compare'
      : `Log a later ${measure.value === 'hba1c' ? 'HbA1c' : 'fasting glucose'} to compare`,
)
const visibleTrials = computed(() =>
  trialsFor(product.value).filter(
    (t) => population.value === 'all' || t.population === population.value,
  ),
)
const weightCards = computed(() =>
  visibleTrials.value.map((t) => compareToTrial(weightSeries.value, t, latestDose.value)),
)
const glycemicCards = computed(() =>
  measure.value === 'weight'
    ? []
    : visibleTrials.value.flatMap((t) => {
        const c = compareGlycemic(
          readingsOf(measure.value === 'fastingGlucose'),
          firstDoseAt.value,
          t,
          measure.value === 'hba1c' ? 'hba1c' : 'fastingGlucose',
        )
        return c ? [c] : []
      }),
)
const activeTrials = computed(() =>
  measure.value === 'weight'
    ? weightCards.value.map((c) => c.trial)
    : glycemicCards.value.map((c) => c.trial),
)
const trialCount = computed(() => activeTrials.value.length)

const trialsSummaryText = computed(() => {
  if (!activeTrials.value.length) return ''
  const names = activeTrials.value.map((t) => t.name)
  const shown =
    names.length <= 4
      ? names.join(', ')
      : `${names.slice(0, 4).join(', ')} +${names.length - 4} more`
  const weeks = activeTrials.value.map((t) => t.weeks)
  const minW = Math.min(...weeks)
  const maxW = Math.max(...weeks)
  const span = minW === maxW ? `${minW} weeks` : `${minW} to ${maxW} weeks`
  return `${shown} · ${span}`
})
</script>

<template>
  <section v-if="product" class="gl-stack">
    <h2 class="gl-display text-title-large">Compared with trial cohorts</h2>

    <v-card data-testid="cohort-card">
      <v-card-item>
        <p class="gl-eyebrow">Trial cohorts</p>
        <v-card-title class="text-wrap">{{ medicineName }}</v-card-title>
        <v-card-subtitle class="text-wrap cohort-subtitle">
          Published averages from {{ product.molecule }} trials.
          <template v-if="product.kind === 'compounded'"
            >These trials used the brand product.</template
          >
        </v-card-subtitle>
        <template v-if="userWeekBadge || isPastProduct" #append>
          <div class="d-flex flex-wrap ga-1 justify-end">
            <span v-if="isPastProduct" class="gl-badge">Past</span>
            <span v-if="userWeekBadge" class="gl-badge gl-badge--brand gl-num">
              {{ userWeekBadge }}
            </span>
          </div>
        </template>
      </v-card-item>

      <v-card-text class="gl-stack">
        <div
          v-if="products.length > 1 || measures.length > 1 || mixedPopulations"
          class="cohort-filters"
        >
          <div v-if="products.length > 1">
            <p :id="ids.product" class="gl-label">Medication</p>
            <v-btn-toggle
              v-model="productModel"
              role="group"
              mandatory
              density="comfortable"
              :aria-labelledby="ids.product"
              class="gl-toggle-wrap"
            >
              <v-btn v-for="p in products" :key="p.id" :value="p.id">{{ p.name }}</v-btn>
            </v-btn-toggle>
          </div>
          <div v-if="measures.length > 1">
            <p :id="ids.measure" class="gl-label">Measure</p>
            <v-btn-toggle
              v-model="measure"
              role="group"
              mandatory
              density="comfortable"
              :aria-labelledby="ids.measure"
              class="gl-toggle-wrap"
            >
              <v-btn v-for="m in measures" :key="m" :value="m">{{ MEASURE_LABELS[m] }}</v-btn>
            </v-btn-toggle>
          </div>
          <div v-if="mixedPopulations">
            <p :id="ids.population" class="gl-label">Trials</p>
            <v-btn-toggle
              v-model="population"
              role="group"
              mandatory
              density="comfortable"
              :aria-labelledby="ids.population"
              class="gl-toggle-wrap"
            >
              <v-btn v-for="p in POPULATIONS" :key="p.value" :value="p.value">{{ p.label }}</v-btn>
            </v-btn-toggle>
          </div>
        </div>

        <CohortChart
          :summary="summary"
          :user="userSeries"
          :measure="measure"
          :a1c-unit="settings.a1cUnit"
          :glucose-unit="settings.glucoseUnit"
        />

        <p class="text-body-small gl-muted gl-num">{{ userStatusText }}</p>

        <MoreInfo v-if="notesText || summary.sources.length">
          <p v-if="notesText" class="text-body-small gl-muted">{{ notesText }}</p>
          <SourceList flat :sources="summary.sources" />
        </MoreInfo>
      </v-card-text>
    </v-card>

    <v-card v-if="trialCount" data-testid="each-trial-card">
      <button
        type="button"
        class="trials-toggle"
        :aria-expanded="showTrials"
        :aria-controls="ids.trials"
        @click="showTrials = !showTrials"
      >
        <span class="trials-toggle__text">
          <span class="gl-eyebrow">Trial by trial</span>
          <span class="gl-display text-title-medium">
            {{ showTrials ? `Hide each trial (${trialCount})` : `Show each trial (${trialCount})` }}
          </span>
          <span v-if="trialsSummaryText" class="text-body-small gl-muted gl-num">
            {{ trialsSummaryText }}
          </span>
        </span>
        <v-icon :icon="showTrials ? mdiChevronUp : mdiChevronDown" class="gl-muted flex-none" />
      </button>

      <v-expand-transition>
        <div v-if="showTrials" :id="ids.trials">
          <v-divider />
          <v-card-text>
            <div class="cohort-grid">
              <template v-if="measure === 'weight'">
                <TrialComparison
                  v-for="c in weightCards"
                  :key="c.trial.id"
                  :comparison="c"
                  :weight-unit="settings.weightUnit"
                  :missing-text="missingText"
                  flat
                />
              </template>
              <template v-else>
                <GlycemicComparison
                  v-for="c in glycemicCards"
                  :key="c.trial.id"
                  :comparison="c"
                  :a1c-unit="settings.a1cUnit"
                  :glucose-unit="settings.glucoseUnit"
                  :missing-text="missingText"
                  flat
                />
              </template>
            </div>
          </v-card-text>
        </div>
      </v-expand-transition>
    </v-card>
  </section>
</template>

<style scoped>
.cohort-subtitle {
  white-space: normal;
}

.cohort-filters {
  display: flex;
  flex-wrap: wrap;
  gap: 16px 24px;
  align-items: flex-start;
}

.trials-toggle {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 16px;
  border: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  text-align: start;
  cursor: pointer;
}

.trials-toggle__text {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.cohort-grid {
  display: grid;
  gap: 16px;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 380px), 1fr));
  align-items: start;
}
</style>
