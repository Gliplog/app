import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent } from 'vue'
import { flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { db } from '@/db'
import { useJournalStore } from '@/stores/journal'
import { useSettingsStore } from '@/stores/settings'
import CohortSection from '@/components/charts/CohortSection.vue'
import { mountWithVuetify } from '../../helpers'

const DAY_MS = 86_400_000
const NOW = Date.UTC(2026, 10, 16, 12, 0)
const mounted: { unmount(): void }[] = []

const CohortChartStub = defineComponent({
  name: 'CohortChart',
  props: {
    summary: { type: Object, required: true },
    user: { type: Array, required: true },
    measure: { type: String, required: true },
    a1cUnit: { type: String, required: true },
    glucoseUnit: { type: String, required: true },
  },
  template: '<div data-testid="cohort-chart-stub" />',
})

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
  await Promise.all(db.tables.map((t) => t.clear()))
  setActivePinia(createPinia())
})

afterEach(() => {
  mounted.splice(0).forEach((w) => w.unmount())
  vi.useRealTimers()
})

async function mountCohort(seed: (journal: ReturnType<typeof useJournalStore>) => Promise<void>) {
  const pinia = setActivePinia(createPinia())
  const journal = useJournalStore()
  const settings = useSettingsStore()
  await Promise.all([journal.load(), settings.load()])
  await settings.setWeightUnit('kg')
  await seed(journal)

  const wrapper = mountWithVuetify(CohortSection, {
    global: {
      plugins: [pinia],
      stubs: { CohortChart: CohortChartStub },
    },
  })
  mounted.push(wrapper)
  await flushPromises()
  return wrapper
}

describe('CohortSection', () => {
  it('places the Medication toggle inside the Trial cohorts card and shows Past/Week badges', async () => {
    const wrapper = await mountCohort(async (journal) => {
      const zep = await journal.addMedication({
        productId: 'zepbound',
        name: 'Zepbound',
        intervalDays: 7,
        concentrationMgPerMl: null,
        pkOverride: null,
        status: 'active',
        notes: '',
      })
      await journal.addDose({
        medicationId: zep.id,
        takenAt: new Date(NOW - 28 * DAY_MS).toISOString(),
        doseMg: 2.5,
        site: null,
        notes: '',
      })
      await journal.addMedication({
        productId: 'wegovy',
        name: 'Wegovy',
        intervalDays: 7,
        concentrationMgPerMl: null,
        pkOverride: null,
        status: 'archived',
        notes: '',
      })
    })

    const cohortCard = wrapper.get('[data-testid="cohort-card"]')
    expect(cohortCard.text()).toContain('Tirzepatide')
    expect(cohortCard.text()).toContain('Published averages from tirzepatide trials.')
    expect(cohortCard.text()).toContain('Week 4')
    expect(cohortCard.text()).not.toContain('Past')

    const medButtons = cohortCard.findAll('button')
    const wegovyBtn = medButtons.find((b) => b.text() === 'Wegovy')
    expect(wegovyBtn).toBeDefined()

    const eachCard = wrapper.get('[data-testid="each-trial-card"]')
    expect(eachCard.text()).toContain('SURMOUNT-1')

    await wegovyBtn!.trigger('click')
    await flushPromises()

    expect(cohortCard.text()).toContain('Semaglutide')
    expect(cohortCard.text()).toContain('Published averages from semaglutide trials.')
    expect(cohortCard.text()).toContain('Past')
    expect(eachCard.text()).toContain('STEP 1')
  })

  it('explains what is needed to plot the user line and shows a signed readout once plotted', async () => {
    const beforeDose = await mountCohort(async (journal) => {
      await journal.addMedication({
        productId: 'wegovy',
        name: 'Wegovy',
        intervalDays: 7,
        concentrationMgPerMl: null,
        pkOverride: null,
        status: 'active',
        notes: '',
      })
    })
    expect(beforeDose.get('[data-testid="cohort-card"]').text()).toContain(
      'Log a dose of Wegovy to add your own line.',
    )

    await Promise.all(db.tables.map((t) => t.clear()))
    const oneWeight = await mountCohort(async (journal) => {
      const med = await journal.addMedication({
        productId: 'wegovy',
        name: 'Wegovy',
        intervalDays: 7,
        concentrationMgPerMl: null,
        pkOverride: null,
        status: 'active',
        notes: '',
      })
      await journal.addDose({
        medicationId: med.id,
        takenAt: new Date(NOW - 14 * DAY_MS).toISOString(),
        doseMg: 0.25,
        site: null,
        notes: '',
      })
      await journal.addWeight({
        measuredAt: new Date(NOW - 14 * DAY_MS).toISOString(),
        kg: 100,
        enteredUnit: 'kg',
        notes: '',
      })
    })
    expect(oneWeight.get('[data-testid="cohort-card"]').text()).toContain(
      'Starting weight set (100 kg). Log another weigh-in to plot your line.',
    )

    await Promise.all(db.tables.map((t) => t.clear()))
    const twoWeights = await mountCohort(async (journal) => {
      const med = await journal.addMedication({
        productId: 'wegovy',
        name: 'Wegovy',
        intervalDays: 7,
        concentrationMgPerMl: null,
        pkOverride: null,
        status: 'active',
        notes: '',
      })
      await journal.addDose({
        medicationId: med.id,
        takenAt: new Date(NOW - 28 * DAY_MS).toISOString(),
        doseMg: 0.25,
        site: null,
        notes: '',
      })
      await journal.addWeight({
        measuredAt: new Date(NOW - 28 * DAY_MS).toISOString(),
        kg: 100,
        enteredUnit: 'kg',
        notes: '',
      })
      await journal.addWeight({
        measuredAt: new Date(NOW).toISOString(),
        kg: 95,
        enteredUnit: 'kg',
        notes: '',
      })
    })
    expect(twoWeights.get('[data-testid="cohort-card"]').text()).toContain('You at week 4: −5%.')
  })

  it('expands Show each trial inside a card and syncs visible trials with the Trials filter', async () => {
    const wrapper = await mountCohort(async (journal) => {
      await journal.addMedication({
        productId: 'wegovy',
        name: 'Wegovy',
        intervalDays: 7,
        concentrationMgPerMl: null,
        pkOverride: null,
        status: 'active',
        notes: '',
      })
    })

    const eachCard = wrapper.get('[data-testid="each-trial-card"]')
    const toggle = eachCard.get('button.trials-toggle')
    expect(toggle.attributes('aria-expanded')).toBe('false')
    expect(eachCard.text()).toContain('Show each trial')
    expect(eachCard.text()).toContain('STEP 1')
    expect(eachCard.text()).toContain('STEP 2')

    await toggle.trigger('click')
    await flushPromises()
    expect(toggle.attributes('aria-expanded')).toBe('true')
    const allCount = eachCard.findAll('article.trial-panel').length
    expect(allCount).toBeGreaterThan(1)

    const withoutDiabetesBtn = wrapper
      .get('[data-testid="cohort-card"]')
      .findAll('button')
      .find((b) => b.text() === 'Without diabetes')!
    await withoutDiabetesBtn.trigger('click')
    await flushPromises()

    expect(eachCard.text()).toContain('STEP 1')
    expect(eachCard.text()).not.toContain('STEP 2')
    const filteredCount = eachCard.findAll('article.trial-panel').length
    expect(filteredCount).toBeGreaterThan(0)
    expect(filteredCount).toBeLessThan(allCount)
    expect(toggle.text()).toContain(`(${filteredCount})`)
  })
})
