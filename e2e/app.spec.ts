import { expect, test, type Locator, type Page } from '@playwright/test'
import { acceptDisclaimer, choose, chooseUnits, waitForServiceWorker } from './helpers'

/** Opens the Medication select and picks an option, scrolling the virtualised menu if needed. */
async function pickMedication(page: Page, dialog: Locator, name: RegExp) {
  await dialog.locator('.v-select').filter({ hasText: 'Medication' }).click()
  const listbox = page.getByRole('listbox')
  await expect(listbox).toBeVisible()
  const option = page.getByRole('option', { name })
  if ((await option.count()) === 0) {
    await page.keyboard.press('End')
  }
  await option.click()
}

/** Adds a medication from the catalog through the empty-state button or the Medications tab. */
async function addMedication(page: Page, name: string, concentration?: string) {
  const emptyButton = page.getByRole('button', { name: 'Add medication' })
  const wentToMeds = (await emptyButton.count()) === 0
  if (wentToMeds) {
    await page.getByRole('link', { name: 'Medications', exact: true }).first().click()
  }
  await page.getByRole('button', { name: 'Add medication' }).first().click()
  const dialog = page.getByRole('dialog', { name: 'Medication' })
  await pickMedication(page, dialog, new RegExp(`^${name} [a-z]+ ·`))
  if (concentration) await dialog.getByLabel('Vial strength (optional)').fill(concentration)
  await dialog.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByText('Medication added')).toBeVisible()
  // The notice can be the previous medication's; the dialog closes only once this one is saved.
  await expect(dialog).toBeHidden()
  if (wentToMeds) {
    await page.getByRole('link', { name: 'Today', exact: true }).first().click()
  }
}

async function logWeight(page: Page, value: string, when?: string) {
  const emptyButton = page.getByRole('button', { name: 'Log a weight' })
  if ((await emptyButton.count()) > 0 && (await emptyButton.first().isVisible())) {
    await emptyButton.first().click()
  } else {
    await page.getByRole('button', { name: 'Log', exact: true }).click()
    await page
      .getByRole('dialog', { name: 'Log' })
      .getByRole('button', { name: 'Weight', exact: true })
      .click()
  }
  const dialog = page.getByRole('dialog', { name: 'Weigh-in' })
  await dialog.getByLabel('Weight').fill(value)
  if (when) await dialog.getByLabel('When').fill(when)
  await dialog.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByText('Weight logged')).toBeVisible()
}

test('logs a medication, a dose and a weight, then shows the next dose, BMI and trials', async ({
  page,
}) => {
  await page.goto('./')
  await acceptDisclaimer(page)
  await chooseUnits(page, { weight: 'kg', height: 'cm' })
  await expect(page.getByText('Start with what you take')).toBeVisible()

  await addMedication(page, 'Wegovy')
  await page.getByRole('button', { name: 'Log dose' }).click()
  const dose = page.getByRole('dialog', { name: 'Wegovy' })
  await choose(dose, 'Dose', '0.25 mg')
  await dose.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByText('0.25 mg logged')).toBeVisible()
  await expect(page.getByText('Due in 7 days')).toBeVisible()
  await expect(page.locator('.due-card .level-backdrop')).toBeVisible()
  await expect(page.getByText('Of peak')).toBeVisible()

  await logWeight(page, '100')
  await expect(page.locator('.stat-tile', { hasText: 'Weight' })).toContainText('100 kg')

  await page.getByRole('link', { name: 'Settings', exact: true }).first().click()
  await page.getByRole('spinbutton', { name: 'Height' }).fill('175')
  await page.getByRole('button', { name: 'Save profile' }).click()
  await expect(page.getByText('Profile saved').first()).toBeVisible()

  await page.getByRole('link', { name: 'Today', exact: true }).first().click()
  const bmiTile = page.locator('.stat-tile', { hasText: 'BMI' })
  await expect(bmiTile).toContainText('32.7')
  await expect(bmiTile).toContainText('Obesity class 1')

  await page.getByRole('link', { name: 'Progress', exact: true }).first().click()
  // One chart merges every semaglutide injection trial; each trial's own card is folded below.
  await expect(
    page.getByRole('img', { name: /Trial readouts at week 30, 40, 68, 72/ }),
  ).toBeVisible()
  await page.getByRole('button', { name: /Show each trial/ }).click()
  await expect(page.getByText('STEP 1 · 68 weeks')).toBeVisible()
  await expect(page.locator('li', { hasText: 'Semaglutide 2.4 mg' }).first()).toContainText(
    '\u221214.9%',
  )
})

test('projects levels while adding a medication, then draws a level backdrop on Today', async ({
  page,
}) => {
  await page.goto('./')
  await acceptDisclaimer(page)
  await page.getByRole('button', { name: 'Add medication' }).first().click()
  const dialog = page.getByRole('dialog', { name: 'Medication' })
  const panel = dialog.getByRole('region', { name: 'Projected levels' })

  // Levels stay folded away until asked for. No dose is logged, so no dose is implied.
  await expect(panel).toBeHidden()
  await dialog.getByRole('button', { name: 'Projected levels' }).click()
  await expect(panel.getByText('Steady by')).toBeVisible()
  await expect(panel.getByRole('img', { name: /Projected levels\. Steady by/ })).toBeVisible()
  await expect(panel).not.toContainText(/\d mg/)

  // A new interval redraws it; a bad one takes it away rather than drawing nonsense.
  await choose(dialog, 'How often', 'Other')
  await expect(panel).toBeHidden()
  await dialog.getByLabel('Every').fill('14')
  await dialog.getByRole('button', { name: 'Projected levels' }).click()
  await expect(panel.getByRole('img', { name: /Projected levels/ })).toBeVisible()
  await dialog.getByLabel('Every').fill('0')
  await expect(panel).toBeHidden()
  await choose(dialog, 'How often', 'Weekly')

  // A medicine outside the catalog waits for the user's own values, and says whose they are.
  await pickMedication(page, dialog, /^Something else/)
  await expect(panel).toBeHidden()
  await dialog.getByLabel('Name', { exact: true }).fill('Trial drug')
  await dialog.getByLabel('Half-life', { exact: true }).fill('48')
  await dialog.getByLabel('Time to peak').fill('6')
  await dialog.getByRole('button', { name: 'Projected levels' }).click()
  await expect(panel.getByText('Your own values')).toBeVisible()
  await dialog.getByRole('button', { name: 'Cancel' }).click()

  await addMedication(page, 'Wegovy')
  // Nothing has been taken, so no level backdrop is shown yet.
  await expect(page.locator('.due-card .level-backdrop')).toHaveCount(0)
  await page.getByRole('button', { name: 'Log dose' }).click()
  const dose = page.getByRole('dialog', { name: 'Wegovy' })
  await choose(dose, 'Dose', '0.25 mg')
  await dose.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByText('0.25 mg logged')).toBeVisible()
  await expect(page.locator('.due-card .level-backdrop')).toBeVisible()
  await expect(page.getByText('Of peak')).toBeVisible()

  // Now a dose is logged, the form reads in mg.
  await page.getByRole('link', { name: 'Medications', exact: true }).first().click()
  await page.getByRole('link', { name: /^Wegovy/ }).click()
  await page.getByRole('button', { name: 'Edit' }).click()
  const edit = page.getByRole('dialog', { name: 'Wegovy' })
  await edit.getByRole('button', { name: 'Projected levels' }).click()
  await expect(edit.getByText('At 0.25 mg weekly.')).toBeVisible()
})

test('notes different medicines in use, until dismissed for that combination', async ({ page }) => {
  await page.goto('./')
  await acceptDisclaimer(page)
  await addMedication(page, 'Wegovy')
  await addMedication(page, 'Ozempic')
  await page.getByRole('link', { name: 'Medications', exact: true }).first().click()
  // Two brands of one medicine are not flagged.
  await expect(page.getByText(/marked as in use/)).toHaveCount(0)

  await addMedication(page, 'Mounjaro')
  await page.getByRole('link', { name: 'Medications', exact: true }).first().click()
  const notice = page.getByRole('status').filter({ hasText: 'marked as in use' })
  await expect(notice).toContainText('Mounjaro, Ozempic and Wegovy are all marked as in use')
  await expect(notice).toContainText('different medicines: tirzepatide and semaglutide')
  await expect(notice).toContainText('mark the old one as stopped')

  await notice.getByRole('button', { name: 'Review Mounjaro' }).click()
  await expect(page.getByRole('heading', { name: 'Mounjaro' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Stop' })).toBeVisible()

  await page.getByRole('link', { name: 'Medications', exact: true }).first().click()
  await notice.getByRole('button', { name: 'Dismiss' }).click()
  await expect(page.getByText(/marked as in use/)).toHaveCount(0)
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Medications' })).toBeVisible()
  await expect(page.getByText(/marked as in use/)).toHaveCount(0)
})

test('marks each change of dose on the weight line', async ({ page }) => {
  await page.goto('./')
  await acceptDisclaimer(page)
  await addMedication(page, 'Wegovy')

  for (const [when, strength] of [
    ['2026-06-01T09:00', '0.25 mg'],
    ['2026-06-15T09:00', '0.5 mg'],
  ] as const) {
    await page.getByRole('button', { name: 'Log dose' }).click()
    const dose = page.getByRole('dialog', { name: 'Wegovy' })
    await choose(dose, 'Dose', strength)
    await dose.getByLabel('When').fill(when)
    await dose.getByRole('button', { name: 'Save' }).click()
    await expect(page.getByText(`${strength} logged`)).toBeVisible()
  }

  for (const [when, weight] of [
    ['2026-06-01T08:00', '100'],
    ['2026-06-08T08:00', '99'],
    ['2026-06-15T08:00', '97.5'],
    ['2026-06-22T08:00', '96'],
  ] as const) {
    await logWeight(page, weight, when)
  }

  await page.getByRole('link', { name: 'Progress', exact: true }).first().click()
  const chart = page.getByRole('img', { name: /^Weight / })
  await expect(chart).toHaveAttribute('aria-label', /Doses by date:/)
  await expect(chart).toHaveAttribute('aria-label', /0\.25 mg/)
  await expect(chart).toHaveAttribute('aria-label', /0\.5 mg/)

  // Pills on the line name each dose; the notes list the dose ranges behind the colours.
  await expect(page.getByRole('list', { name: 'Doses' })).toHaveCount(0)
  const trend = page.locator('.v-card', { has: chart })
  await trend.getByRole('button', { name: 'More information' }).click()
  const ranges = page.getByRole('list', { name: /dose ranges$/ })
  await expect(ranges.getByRole('listitem')).toHaveCount(4)
  await expect(ranges).toContainText('Up to 0.9 mg')

  const doses = page.getByRole('button', { name: 'Doses', exact: true })
  await expect(doses).toHaveAttribute('aria-pressed', 'true')
  await doses.click()
  await expect(doses).toHaveAttribute('aria-pressed', 'false')
  await expect(ranges).toHaveCount(0)
  await expect(chart).not.toHaveAttribute('aria-label', /Doses by date:/)

  await page.getByRole('button', { name: 'Share weight as an image' }).click()
  const share = page.getByRole('dialog', { name: 'Share as an image' })
  await expect(share.getByLabel('Include estimated levels')).toHaveCount(0)
  const includeDoses = share.getByLabel('Include my doses')
  await expect(includeDoses).not.toBeChecked()
  await includeDoses.check()
  await expect(share.getByAltText('Preview of the image to share')).toBeVisible()
})

test('two medicines give two due cards with level backdrops', async ({ page }) => {
  await page.goto('./')
  await acceptDisclaimer(page)
  await addMedication(page, 'Wegovy')
  await addMedication(page, 'Zepbound')

  await page
    .locator('.due-card', { hasText: 'Wegovy' })
    .getByRole('button', { name: 'Log dose' })
    .click()
  await choose(page.getByRole('dialog', { name: 'Wegovy' }), 'Dose', '0.25 mg')
  await page.getByRole('dialog', { name: 'Wegovy' }).getByRole('button', { name: 'Save' }).click()
  await expect(page.getByText('0.25 mg logged')).toBeVisible()

  await page
    .locator('.due-card', { hasText: 'Zepbound' })
    .getByRole('button', { name: 'Log dose' })
    .click()
  await choose(page.getByRole('dialog', { name: 'Zepbound' }), 'Dose', '2.5 mg')
  await page.getByRole('dialog', { name: 'Zepbound' }).getByRole('button', { name: 'Save' }).click()
  await expect(page.getByText('2.5 mg logged')).toBeVisible()

  await expect(page.locator('.due-card')).toHaveCount(2)
  await expect(page.locator('.due-card .level-backdrop')).toHaveCount(2)
  await expect(page.locator('.due-card', { hasText: 'Wegovy' })).toContainText('Est. level')
  await expect(page.locator('.due-card', { hasText: 'Zepbound' })).toContainText('Est. level')

  // On Progress, the Medication toggle lives inside the Trial cohorts card and updates the expandable trial card.
  await page.getByRole('link', { name: 'Progress', exact: true }).first().click()
  const cohortCard = page.getByTestId('cohort-card')
  const eachTrialCard = page.getByTestId('each-trial-card')
  await expect(cohortCard).toBeVisible()
  await choose(cohortCard, 'Medication', 'Wegovy')
  await expect(cohortCard).toContainText('Semaglutide')
  await expect(eachTrialCard).toContainText('STEP 1')
  await choose(cohortCard, 'Medication', 'Zepbound')
  await expect(cohortCard).toContainText('Tirzepatide')
  await expect(eachTrialCard).toContainText('SURMOUNT-1')
  await eachTrialCard.getByRole('button', { name: /Show each trial/ }).click()
  await expect(eachTrialCard.getByText('SURMOUNT-1 · 72 weeks')).toBeVisible()
})

test('shares a trend as an image and exports the journal as a PDF', async ({ page }) => {
  // Take the download path on every browser: a share sheet cannot be driven from a test.
  await page.addInitScript(() => {
    delete (navigator as { canShare?: unknown }).canShare
  })
  await page.goto('./')
  await acceptDisclaimer(page)
  await logWeight(page, '100')
  await page.getByRole('link', { name: 'Progress', exact: true }).first().click()

  await page.getByRole('button', { name: 'Share weight as an image' }).click()
  const share = page.getByRole('dialog', { name: 'Share as an image' })
  const preview = share.getByRole('img', { name: 'Preview of the image to share' })
  // Decoded, not just present: the production CSP must allow the blob: preview.
  await expect
    .poll(() => preview.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth))
    .toBeGreaterThan(0)
  await expect(share.getByLabel('Show my weight')).not.toBeChecked()
  const image = page.waitForEvent('download')
  await share.getByRole('button', { name: 'Share' }).click()
  expect((await image).suggestedFilename()).toMatch(/^gliplog-weight-\d{4}-\d{2}-\d{2}\.png$/)

  await page.getByRole('button', { name: 'Export PDF' }).first().click()
  const report = page.getByRole('dialog', { name: 'Export PDF' })
  await choose(report, 'Period', 'All')
  // Nothing was dosed, so the dose log cannot be chosen; the combined chart is left out.
  await expect(report.getByRole('checkbox', { name: /^Medications and doses/ })).toBeDisabled()
  await report.getByRole('checkbox', { name: /^Combined chart/ }).uncheck()
  const pdf = page.waitForEvent('download')
  await report.getByRole('button', { name: 'Export', exact: true }).click()
  const file = await pdf
  expect(file.suggestedFilename()).toMatch(/^gliplog-report-\d{4}-\d{2}-\d{2}\.pdf$/)
  const bytes = await (await import('node:fs/promises')).readFile((await file.path())!)
  const text = bytes.toString('latin1')
  expect(text.startsWith('%PDF-1.4')).toBe(true)
  expect(text).toContain('(Weight)')
  expect(text).not.toContain('(Combined chart)')
  expect(text).not.toContain('(Dose log)')
})

test('a field label stays above its field when the field is focused', async ({ page }) => {
  await page.goto('./')
  await acceptDisclaimer(page)
  await page
    .getByRole('button', { name: /^Log (a )?weight$/ })
    .first()
    .click()
  const dialog = page.getByRole('dialog', { name: 'Weigh-in' })
  await expect(dialog).toBeVisible()
  // Focus, then record the label's position every frame for the length of any animation.
  const positions = await dialog.evaluate(async (root) => {
    const finite = root
      .getAnimations({ subtree: true })
      .filter((a) => a.effect?.getComputedTiming().iterations !== Infinity)
    await Promise.all(finite.map((a) => a.finished))
    const label = [...root.querySelectorAll('.v-field-label')].find(
      (el) => el.textContent?.trim() === 'Notes (optional)',
    )!
    const input = root.querySelector<HTMLElement>('textarea')!
    const read = () => {
      const r = label.getBoundingClientRect()
      return `${Math.round(r.x)},${Math.round(r.y)}`
    }
    const seen = [read()]
    input.focus()
    for (let i = 0; i < 20; i++) {
      await new Promise(requestAnimationFrame)
      seen.push(read())
    }
    return seen
  })
  expect(new Set(positions).size).toBe(1)
})

test('logs side effects and blood sugar, in the units chosen in Settings', async ({ page }) => {
  await page.goto('./')
  await acceptDisclaimer(page)
  await addMedication(page, 'Ozempic')

  await page.getByRole('button', { name: 'Log', exact: true }).click()
  await page
    .getByRole('dialog', { name: 'Log' })
    .getByRole('button', { name: 'Side effect', exact: true })
    .click()
  const effects = page.getByRole('dialog', { name: 'Side effects' })
  await effects.getByRole('button', { name: 'Nausea' }).click()
  await effects.getByRole('button', { name: 'Stomach pain' }).click()
  await choose(effects, 'How strong', 'Severe')
  await expect(effects.getByText(/possible sign of pancreatitis/)).toBeVisible()
  await effects.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByText('Side effects logged')).toBeVisible()
  const symptomsTile = page.locator('.stat-tile', { hasText: 'Side effects' })
  await expect(symptomsTile).toContainText('2')
  await expect(symptomsTile).toContainText(/Nausea|Stomach pain/)

  await page.getByRole('button', { name: 'Log', exact: true }).click()
  await page
    .getByRole('dialog', { name: 'Log' })
    .getByRole('button', { name: 'Blood sugar', exact: true })
    .click()
  const sugar = page.getByRole('dialog', { name: 'Blood sugar' })
  await sugar.getByLabel('HbA1c').fill('7.2')
  await sugar.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByText('Reading logged')).toBeVisible()
  const a1cTile = page.locator('.stat-tile', { hasText: 'HbA1c' })
  await expect(a1cTile).toContainText('7.2%')

  await page.getByRole('link', { name: 'Settings', exact: true }).first().click()
  await choose(page, 'HbA1c unit', 'mmol/mol')
  await page.getByRole('link', { name: 'Today', exact: true }).first().click()
  await expect(a1cTile).toContainText('55 mmol/mol')

  await page.getByRole('link', { name: 'Progress', exact: true }).first().click()
  await page.getByRole('link', { name: /^All entries/ }).click()
  await page.getByRole('button', { name: /^Side effects / }).click()
  await expect(page.getByText('Stomach pain')).toBeVisible()
})

test('logs blood pressure and resting heart rate, charts them and lists them in All entries', async ({
  page,
}) => {
  await page.goto('./')
  await acceptDisclaimer(page)
  await addMedication(page, 'Ozempic')

  await page.getByRole('button', { name: 'Log', exact: true }).click()
  await page
    .getByRole('dialog', { name: 'Log' })
    .getByRole('button', { name: /^Vitals\b/ })
    .click()
  const vitals = page.getByRole('dialog', { name: 'Vitals' })
  await vitals.getByLabel('Systolic').fill('82')
  await vitals.getByLabel('Diastolic').fill('90')
  await expect(vitals.getByText('Lower than systolic')).toBeVisible()
  await expect(vitals.getByRole('button', { name: 'Save' })).toBeDisabled()
  await vitals.getByLabel('Systolic').fill('128')
  await vitals.getByLabel('Diastolic').fill('82')
  await vitals.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByText('Reading logged')).toBeVisible()
  await expect(page.getByText('128/82 mmHg', { exact: true }).first()).toBeVisible()

  await page.getByRole('button', { name: 'Log', exact: true }).click()
  await page
    .getByRole('dialog', { name: 'Log' })
    .getByRole('button', { name: /^Vitals\b/ })
    .click()
  await choose(vitals, 'Reading', 'Resting heart rate')
  await vitals.getByLabel('Resting heart rate').fill('64')
  await vitals.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByText('Reading logged')).toBeVisible()
  await expect(page.getByText('Resting heart rate', { exact: true }).first()).toBeVisible()
  await expect(page.getByText('64 bpm', { exact: true }).first()).toBeVisible()

  await page.getByRole('link', { name: 'Progress', exact: true }).first().click()
  await choose(page, 'Measure', 'Blood pressure')
  await expect(page.getByRole('img', { name: /^Systolic from 128 mmHg/ })).toBeVisible()
  await choose(page, 'Measure', 'Resting heart rate')
  await expect(page.getByRole('img', { name: /^Resting heart rate from 64 bpm/ })).toBeVisible()
  await page.getByRole('button', { name: 'Share resting heart rate as an image' }).click()
  await expect(page.getByRole('dialog', { name: 'Share as an image' })).toBeVisible()
  await page.keyboard.press('Escape')

  await page.getByRole('link', { name: 'Progress', exact: true }).first().click()
  await page.getByRole('link', { name: /^All entries/ }).click()
  await page.getByRole('button', { name: /^Vitals / }).click()
  await expect(page.getByText('128/82 mmHg', { exact: true })).toBeVisible()
  await expect(page.getByText('64 bpm', { exact: true })).toBeVisible()
})

test('a compounded vial shows the dose as syringe units', async ({ page }) => {
  await page.goto('./')
  await acceptDisclaimer(page)
  await addMedication(page, 'Compounded semaglutide', '2.5')
  await page.getByRole('button', { name: 'Log dose' }).click()
  const dose = page.getByRole('dialog', { name: 'Compounded semaglutide' })
  await choose(dose, 'Dose', '0.25 mg')
  const slider = dose.getByRole('slider')
  await expect(slider).toHaveAccessibleName(/filled to 10 of 100 units/)
  await expect(dose.getByRole('button', { name: 'Draw: 10 units. Edit' })).toBeVisible()
  await expect(dose.getByText(/0\.1 mL on a U-100 syringe/)).toBeVisible()

  // The reverse: type a draw, then drag the barrel; the dose follows.
  await dose.getByRole('button', { name: 'Draw: 10 units. Edit' }).click()
  await dose.getByRole('textbox', { name: 'Draw in units' }).fill('24')
  await page.keyboard.press('Enter')
  await expect(dose.getByText(/0\.24 mL on a U-100 syringe/)).toBeVisible()
  await expect(dose.getByRole('spinbutton', { name: 'Custom dose' })).toHaveValue('0.6')

  const at = (units: number) =>
    slider.evaluate((svg, u) => {
      const m = (svg as SVGSVGElement).getScreenCTM()!
      const p = new DOMPoint(78 + 470 * (u / 100), 64).matrixTransform(m)
      return { x: p.x, y: p.y }
    }, units)
  await slider.scrollIntoViewIfNeeded()
  const top = (await slider.boundingBox())!.y
  const start = await at(30)
  await page.mouse.move(start.x, start.y)
  await page.mouse.down()
  const loupe = page.locator('.gl-loupe')
  await expect(loupe).toContainText('30 units')
  const end = await at(41)
  await page.mouse.move(end.x, end.y, { steps: 6 })
  await expect(loupe).toContainText('41 units')
  await page.mouse.up()
  await expect(loupe).toBeHidden()
  await expect(dose.getByText(/0\.41 mL on a U-100 syringe/)).toBeVisible()
  expect(Math.abs((await slider.boundingBox())!.y - top)).toBeLessThanOrEqual(1)
  await expect(dose.getByRole('spinbutton', { name: 'Custom dose' })).toHaveValue('1.025')
})

test('editing a medication keeps a custom interval instead of resetting it to the label', async ({
  page,
}) => {
  await page.goto('./')
  await acceptDisclaimer(page)
  await page.getByRole('button', { name: 'Add medication' }).first().click()
  const dialog = page.getByRole('dialog', { name: 'Medication' })
  await pickMedication(page, dialog, /^Compounded semaglutide [a-z]+ ·/)
  await choose(dialog, 'How often', 'Other')
  await dialog.getByLabel('Every').fill('3')
  await dialog.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByText('Medication added')).toBeVisible()

  await page.getByRole('link', { name: 'Medications', exact: true }).first().click()
  await page.getByRole('link', { name: /^Compounded semaglutide/ }).click()
  await page.getByRole('button', { name: 'Edit' }).click()
  const edit = page.getByRole('dialog', { name: 'Compounded semaglutide' })
  await expect(
    edit.getByRole('group', { name: 'How often' }).getByRole('button', { name: 'Other' }),
  ).toHaveClass(/v-btn--active/)
  await expect(edit.getByLabel('Every')).toHaveValue('3')
})

test('weights switch between kilograms and pounds without rounding drift', async ({ page }) => {
  await page.goto('./')
  await acceptDisclaimer(page)
  await chooseUnits(page, { weight: 'kg' })
  await logWeight(page, '81.3')
  await page.getByRole('link', { name: 'Settings', exact: true }).first().click()
  await choose(page, 'Weight unit', 'Pounds')
  await page.getByRole('link', { name: 'Progress', exact: true }).first().click()
  await page.getByRole('link', { name: /^All entries/ }).click()
  await page.getByRole('button', { name: /^Weight / }).click()
  await expect(page.getByText('179.2 lb')).toBeVisible()
  await page.getByRole('link', { name: 'Settings', exact: true }).first().click()
  await choose(page, 'Weight unit', 'Kilograms')
  await page.getByRole('link', { name: 'Progress', exact: true }).first().click()
  await page.getByRole('link', { name: /^All entries/ }).click()
  await page.getByRole('button', { name: /^Weight / }).click()
  await expect(page.getByText('81.3 kg')).toBeVisible()
})

test('settings names the trademark holders and says Gliplog is not affiliated', async ({
  page,
}) => {
  await page.goto('./#/settings')
  await acceptDisclaimer(page)
  await expect(
    page.getByText(/Ozempic, Wegovy, Rybelsus and Glemway are trademarks of Novo Nordisk/),
  ).toBeVisible()
  await expect(
    page.getByText(/Mounjaro, Zepbound and\s+Foundayo are trademarks of Eli Lilly/),
  ).toBeVisible()
  await expect(
    page.getByText(/not\s+affiliated with, endorsed by or sponsored by Novo Nordisk, Eli Lilly/),
  ).toBeVisible()
})

test('works offline after the first visit, including stored data', async ({
  page,
  context,
  browserName,
}) => {
  test.skip(
    browserName === 'webkit',
    'Playwright WebKit does not drive service workers reliably; offline is verified on Chromium',
  )
  await page.goto('./')
  await acceptDisclaimer(page)
  await waitForServiceWorker(page)
  await addMedication(page, 'Zepbound')
  await page.getByRole('button', { name: 'Log dose' }).click()
  await choose(page.getByRole('dialog', { name: 'Zepbound' }), 'Dose', '2.5 mg')
  await page.getByRole('dialog', { name: 'Zepbound' }).getByRole('button', { name: 'Save' }).click()
  await expect(page.getByText('2.5 mg logged')).toBeVisible()

  await context.setOffline(true)
  await page.goto('./#/history')
  await page.reload()
  await expect(page.getByRole('heading', { name: 'All entries' })).toBeVisible()
  await expect(page.getByText('Zepbound').first()).toBeVisible()

  // Progress and the medication page hold the chart library; both must come from the precache.
  await page.goto('./#/progress')
  await expect(page.getByRole('img', { name: /Trial readouts/ })).toBeVisible()
  await page.goto('./#/medications')
  await page.getByRole('link', { name: /^Zepbound/ }).click()
  await expect(page.getByRole('img', { name: /Estimated amount in the body now/ })).toBeVisible()
  await context.setOffline(false)
})

test('serves a manifest and service worker scoped to the app path', async ({
  page,
  request,
  browserName,
}) => {
  test.skip(
    browserName === 'webkit',
    'Playwright WebKit does not drive service workers reliably; offline is verified on Chromium',
  )
  await page.goto('./')
  const href = await page.locator('link[rel="manifest"]').getAttribute('href')
  expect(href).toBe('/app/manifest.webmanifest')
  const manifest = await (await request.get(href!)).json()
  expect(manifest.id).toBe('/app/')
  expect(manifest.start_url).toBe('/app/')
  expect(manifest.scope).toBe('/app/')
  expect(manifest.display).toBe('standalone')
  expect(manifest.icons.some((i: { purpose?: string }) => i.purpose === 'maskable')).toBe(true)
  const scope = await page.evaluate(async () => (await navigator.serviceWorker.ready).scope)
  expect(new URL(scope).pathname).toBe('/app/')
})

test('makes no third-party requests', async ({ page }) => {
  const foreign: string[] = []
  page.on('request', (r) => {
    const url = new URL(r.url())
    if (url.hostname !== 'localhost') foreign.push(r.url())
  })
  await page.goto('./')
  await acceptDisclaimer(page)
  for (const route of ['progress', 'progress/entries', 'settings']) await page.goto(`./#/${route}`)
  expect(foreign).toEqual([])
})

test('the disclaimer blocks scrolling the page behind it until accepted', async ({
  page,
  browserName,
  isMobile,
}) => {
  await page.goto('./#/settings')
  await expect(page.getByRole('button', { name: "I'm 18 or older and understand" })).toBeVisible()
  await expect(page.locator('html')).toHaveCSS('overflow-y', 'hidden')
  // Playwright cannot wheel or swipe in mobile WebKit; there the root lock above is the check.
  if (!(browserName === 'webkit' && isMobile)) {
    await page.mouse.move(20, 400)
    await page.mouse.wheel(0, 600)
    expect(await page.evaluate(() => window.scrollY)).toBe(0)
  }

  await acceptDisclaimer(page)
  await expect(page.locator('html')).not.toHaveCSS('overflow-y', 'hidden')
})

/** A finger swipe sent as raw touches through the DevTools protocol (Chromium only). */
async function swipe(page: Page, x: number, fromY: number, toY: number) {
  const cdp = await page.context().newCDPSession(page)
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', y?: number) =>
    cdp.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: y === undefined ? [] : [{ x: Math.round(x), y: Math.round(y) }],
    })
  await send('touchStart', fromY)
  for (let i = 1; i <= 10; i++) await send('touchMove', fromY + ((toY - fromY) * i) / 10)
  await send('touchEnd')
  await cdp.detach()
  await page.evaluate(() => new Promise(requestAnimationFrame))
}

test('swiping an open dropdown scrolls neither the page nor the dialog behind it', async ({
  page,
  browserName,
}) => {
  test.skip(browserName !== 'chromium', 'raw touch input needs the DevTools protocol')
  // Short enough that the medication list and the dialog both scroll.
  await page.setViewportSize({ width: page.viewportSize()!.width, height: 480 })
  await page.goto('./')
  await acceptDisclaimer(page)
  await page.getByRole('button', { name: 'Add medication' }).first().click()
  const dialog = page.getByRole('dialog', { name: 'Medication' })
  const body = dialog.locator('.v-card-text')
  await expect(body).toBeVisible()
  await body.evaluate((el) => (el.scrollTop = 40))
  await dialog.locator('.v-select').first().click()
  const menu = page.locator('.v-overlay--active .v-select__content')
  await expect(menu).toBeVisible()
  // Wait for the open transition so the swipe spans the full list instead of registering as a tap.
  await expect.poll(async () => (await menu.boundingBox())?.height ?? 0).toBeGreaterThan(200)
  // Clicking scrolls the field into view, so baselines are taken with the menu open.
  const before = await body.evaluate((el) => el.scrollTop)
  const pageBefore = await page.evaluate(() => window.scrollY)
  const box = (await menu.boundingBox())!
  for (let i = 0; i < 3; i++) {
    await swipe(page, box.x + box.width / 2, box.y + box.height - 20, box.y + 20)
  }
  // The list scrolls itself; once at its end the dialog behind it stays put.
  expect(await menu.locator('.v-list').evaluate((el) => el.scrollTop)).toBeGreaterThan(0)
  const card = (await body.boundingBox())!
  await swipe(page, card.x + 8, card.y + card.height - 10, card.y + 10)
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.wheel(0, 600)
  expect(await body.evaluate((el) => el.scrollTop)).toBe(before)
  expect(await page.evaluate(() => window.scrollY)).toBe(pageBefore)
})

test.describe('install guide on iOS Chrome', () => {
  test.use({
    userAgent:
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/140.0 Mobile/15E148 Safari/604.1',
  })

  test('shows the Chrome steps', async ({ page }) => {
    await page.goto('./')
    await acceptDisclaimer(page)
    await page.getByRole('link', { name: 'Settings', exact: true }).first().click()
    await expect(page.getByText('Share button in the address bar')).toBeVisible()
  })
})

/**
 * Scroll the way a finger does, a frame at a time, rather than jumping straight to the end.
 * `scrollBy` rather than the mouse wheel, which Playwright cannot drive in mobile WebKit.
 */
async function scrollInSteps(page: Page, step: number, steps: number) {
  for (let i = 0; i < steps; i++) {
    const before = await page.evaluate(() => window.scrollY)
    await page.evaluate((dy) => window.scrollBy(0, dy), step)
    await page.waitForFunction(
      ([from, dy]) => Math.abs(window.scrollY - from) >= Math.abs(dy) - 1,
      [before, step] as const,
    )
    // Let the bar's per-frame scroll handler see each step, as it would during a real swipe.
    await page.evaluate(() => new Promise(requestAnimationFrame))
  }
}

test('the top bar scrolls away when reading and returns on scrolling up', async ({ page }) => {
  await page.goto('./#/settings')
  await acceptDisclaimer(page)
  const bar = page.locator('.v-app-bar')
  await page.evaluate(() => window.scrollTo(0, 0))
  await expect(bar).not.toHaveClass(/gl-app-bar--hidden/)
  await scrollInSteps(page, 150, 4)
  await expect(bar).toHaveClass(/gl-app-bar--hidden/)
  await scrollInSteps(page, -80, 1)
  await expect(bar).not.toHaveClass(/gl-app-bar--hidden/)

  // Hidden again, then a tap on plain page background brings it back.
  await page.evaluate(() => window.scrollTo(0, 0))
  await scrollInSteps(page, 150, 4)
  await expect(bar).toHaveClass(/gl-app-bar--hidden/)
  await page
    .locator('.gl-page')
    .first()
    .click({ position: { x: 4, y: 200 } })
  await expect(bar).not.toHaveClass(/gl-app-bar--hidden/)
})

test('in a browser, Take a photo opens the file chooser from the tap itself', async ({ page }) => {
  await page.goto('./#/progress')
  await acceptDisclaimer(page)
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'Take a photo' }).click()
  await chooser
  await expect(page.getByText('Allow the camera')).toBeHidden()
})

test('a hidden top bar leaves only blank glass behind the status bar', async ({ page }) => {
  await page.goto('./#/settings')
  await acceptDisclaimer(page)
  // What Capacitor sets on a phone that draws edge to edge, such as a Pixel 10 Pro.
  const inset = 52
  await page.evaluate((px) => {
    document.documentElement.style.setProperty('--safe-area-inset-top', `${px}px`)
  }, inset)
  const bar = page.locator('.v-app-bar')
  const row = bar.locator('.v-toolbar__content')
  await expect(row).toHaveCSS('opacity', '1')
  await scrollInSteps(page, 150, 4)
  await expect(bar).toHaveClass(/gl-app-bar--hidden/)
  await expect(row).toHaveCSS('opacity', '0')
  await expect(row).toHaveCSS('pointer-events', 'none')
  await expect
    .poll(async () => {
      const box = await bar.boundingBox()
      return box ? Math.round(box.y + box.height) : null
    })
    .toBe(inset)

  await scrollInSteps(page, -80, 1)
  await expect(row).toHaveCSS('opacity', '1')
})

/*
 * Chrome on Android sends no click for a tap that stops a fling, so this drives raw touches
 * through the DevTools protocol: a fast swipe, then a tap on a tab while the page still coasts.
 */
async function flingThenTapTab(page: Page, title: string) {
  const tab = await page.locator('.v-bottom-navigation .v-btn', { hasText: title }).boundingBox()
  if (!tab) throw new Error(`${title} tab has no box`)
  const cdp = await page.context().newCDPSession(page)
  const touch = (
    type: 'touchStart' | 'touchMove' | 'touchEnd',
    points: { x: number; y: number }[],
    timestamp?: number,
  ) =>
    cdp.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: points,
      ...(timestamp !== undefined && { timestamp }),
    })
  // Explicit timestamps keep the velocity tracker consistent even when CI stalls between IPC calls.
  let t = Date.now() / 1000
  const swipe = [touch('touchStart', [{ x: 200, y: 600 }], t)]
  for (let y = 560; y >= 280; y -= 40) {
    t += 0.008
    swipe.push(touch('touchMove', [{ x: 200, y }], t))
  }
  swipe.push(touch('touchEnd', [], t + 0.008))
  await Promise.all(swipe)
  const before = await page.evaluate(() => window.scrollY)
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(before)

  await touch('touchStart', [{ x: tab.x + tab.width / 2, y: tab.y + tab.height / 2 }])
  await touch('touchEnd', [])
  await cdp.detach()
}

test('a tab tapped while the page is still coasting from a fling opens', async ({
  page,
  browserName,
}) => {
  test.skip(browserName !== 'chromium', 'raw touch input needs the DevTools protocol')
  await page.goto('./#/settings')
  await acceptDisclaimer(page)
  const tab = (title: string) => page.locator('.v-bottom-navigation .v-btn', { hasText: title })
  test.skip((await tab('Progress').count()) === 0, 'phones only: wide layouts have a rail')

  await flingThenTapTab(page, 'Progress')
  await expect(page.getByRole('heading', { level: 1, name: 'Progress' })).toBeVisible()

  // Back on the first tab, the Progress tab no longer looks pressed (no ripple left behind).
  await tab('Today').tap()
  await expect(page.locator('.gl-eyebrow', { hasText: 'Today' })).toBeVisible()
  await expect(page.locator('.v-bottom-navigation .v-ripple__container')).toHaveCount(0)
  await expect(page.locator('.v-bottom-navigation .v-btn--active')).toHaveText('Today')
})

test('saves progress photos, compares them, and carries them through a zip backup', async ({
  page,
}) => {
  await page.addInitScript(() => {
    delete (navigator as { canShare?: unknown }).canShare
  })
  await page.goto('./')
  await acceptDisclaimer(page)
  await logWeight(page, '100')
  await page.getByRole('link', { name: 'Progress', exact: true }).first().click()

  // A real image, so the canvas re-encode and the blob: previews run as on a phone.
  const png = Buffer.from(
    await page.evaluate(() => {
      const canvas = document.createElement('canvas')
      canvas.width = 300
      canvas.height = 400
      const ctx = canvas.getContext('2d')!
      ctx.fillStyle = '#2d6567'
      ctx.fillRect(0, 0, 300, 400)
      return canvas.toDataURL('image/png').split(',')[1]!
    }),
    'base64',
  )
  const library = page.locator('input[type="file"][aria-label="Choose a photo"]')
  const dialog = page.getByRole('dialog', { name: 'Progress photo' })
  for (const name of ['one.png', 'two.png']) {
    await library.setInputFiles({ name, mimeType: 'image/png', buffer: png })
    const image = dialog.getByRole('img', { name: 'Your progress photo' })
    await expect
      .poll(() => image.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth))
      .toBe(300)
    await dialog.getByLabel('When').fill('2026-10-01T09:00')
    await dialog.getByRole('button', { name: 'Save' }).click()
    await expect(page.getByText('Photo saved')).toBeVisible()
    await expect(dialog).toBeHidden()
  }
  await expect(page.getByRole('button', { name: /^Front photo from / })).toHaveCount(2)

  await page.getByRole('button', { name: 'Compare' }).click()
  const compare = page.getByRole('dialog', { name: 'Compare' })
  for (const img of await compare.getByRole('img', { name: /^Progress photo from / }).all()) {
    await expect
      .poll(() => img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth))
      .toBe(300)
  }
  await compare.getByRole('button', { name: 'Close' }).click()

  await page.getByRole('link', { name: 'Settings', exact: true }).first().click()
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Save a backup' }).click()
  const backup = await download
  expect(backup.suggestedFilename()).toMatch(/^gliplog-backup-\d{4}-\d{2}-\d{2}\.zip$/)

  await page.getByRole('button', { name: 'Erase everything' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Erase everything' }).click()
  await expect(page.getByText('Everything erased')).toBeVisible()

  await page.getByLabel('Backup file').setInputFiles((await backup.path())!)
  await page.getByRole('dialog').getByRole('button', { name: 'Restore backup' }).click()
  await expect(page.getByText('Backup restored')).toBeVisible()
  await page.getByRole('link', { name: 'Progress', exact: true }).first().click()
  await expect(page.getByRole('button', { name: /^Front photo from / })).toHaveCount(2)
})

test('a reminder link opens Log dose for its medication, once', async ({ page }) => {
  await page.goto('./')
  await acceptDisclaimer(page)
  await addMedication(page, 'Wegovy')
  const id = await page.evaluate(
    () =>
      new Promise<string>((resolve, reject) => {
        const open = indexedDB.open('gliplog')
        open.onerror = () => reject(open.error)
        open.onsuccess = () => {
          const read = open.result.transaction('medications').objectStore('medications').getAll()
          read.onsuccess = () => resolve((read.result as { id: string }[])[0]!.id)
        }
      }),
  )

  // The native app routes a tapped notification here; the web route is the same.
  await page.goto(`./#/?log=${id}`)
  await expect(page.getByRole('dialog', { name: 'Wegovy' })).toBeVisible()
  await expect(page).not.toHaveURL(/log=/)
  await page.keyboard.press('Escape')
  await page.reload()
  await expect(page.getByRole('dialog', { name: 'Wegovy' })).toBeHidden()

  await page.goto('./#/?log=not-a-medication')
  await expect(page).not.toHaveURL(/log=/)
  await expect(page.getByRole('dialog')).toHaveCount(0)
})

test('adds the dose schedule to a calendar as a file or a link', async ({ page }) => {
  await page.addInitScript(() => {
    delete (navigator as { canShare?: unknown }).canShare
  })
  await page.goto('./')
  await acceptDisclaimer(page)
  await addMedication(page, 'Wegovy')
  await page.getByRole('button', { name: 'Log dose' }).click()
  const dose = page.getByRole('dialog', { name: 'Wegovy' })
  await choose(dose, 'Dose', '0.25 mg')
  await dose.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByText('0.25 mg logged')).toBeVisible()

  await page.getByRole('link', { name: 'Medications', exact: true }).first().click()
  await page.getByRole('link', { name: /^Wegovy/ }).click()
  await page.getByRole('button', { name: 'Add reminder' }).click()
  const dialog = page.getByRole('dialog')
  await expect(page.getByRole('dialog', { name: 'Add reminder' })).toBeVisible()
  await dialog.getByRole('button', { name: /^Add calendar invite/ }).click()
  await expect(page.getByRole('dialog', { name: 'Calendar invite' })).toBeVisible()
  await dialog.getByLabel('Time of day').fill('08:30')
  await expect(dialog.getByText(/repeats every week\.$/)).toBeVisible()

  // Links are only checked, never followed: the test must make no third-party request.
  const google = new URL(
    (await dialog.getByRole('link', { name: 'Google Calendar' }).getAttribute('href'))!,
  )
  expect(google.host).toBe('calendar.google.com')
  expect(google.searchParams.get('text')).toBe('Dose due')
  expect(google.searchParams.get('recur')).toBe('RRULE:FREQ=WEEKLY;INTERVAL=1')
  expect(google.searchParams.get('dates')).toMatch(/^\d{8}T083000\/\d{8}T084500$/)
  const outlook = await dialog.getByRole('link', { name: 'Outlook.com' }).getAttribute('href')
  expect(outlook).toMatch(/^https:\/\/outlook\.live\.com\/calendar\/0\/deeplink\/compose\?/)

  await dialog.getByLabel('Show the name').check()
  const download = page.waitForEvent('download')
  await dialog.getByRole('button', { name: 'Download calendar invite' }).click()
  const file = await download
  expect(file.suggestedFilename()).toMatch(/^gliplog-dose-\d{4}-\d{2}-\d{2}\.ics$/)
  const ics = await (await import('node:fs/promises')).readFile((await file.path())!, 'utf8')
  expect(ics).toContain('SUMMARY:Wegovy dose due\r\n')
  expect(ics).toMatch(/\r\nDTSTART:\d{8}T083000\r\n/)
  expect(ics).toContain('RRULE:FREQ=WEEKLY;INTERVAL=1')
})

/** A real PNG drawn in the page, so photo processing runs as it does on a phone. */
async function makePng(page: Page): Promise<Buffer> {
  return Buffer.from(
    await page.evaluate(() => {
      const canvas = document.createElement('canvas')
      canvas.width = 300
      canvas.height = 400
      const ctx = canvas.getContext('2d')!
      ctx.fillStyle = '#2d6567'
      ctx.fillRect(0, 0, 300, 400)
      return canvas.toDataURL('image/png').split(',')[1]!
    }),
    'base64',
  )
}

/** Saves a photo from the library on Progress, keeping the time the dialog suggests. */
async function addPhoto(page: Page, png: Buffer, name: string) {
  await page
    .locator('input[type="file"][aria-label="Choose a photo"]')
    .setInputFiles({ name, mimeType: 'image/png', buffer: png })
  const dialog = page.getByRole('dialog', { name: 'Progress photo' })
  await expect(dialog.getByRole('img', { name: 'Your progress photo' })).toBeVisible()
  await dialog.getByRole('button', { name: 'Save' }).click()
  await expect(dialog).toBeHidden()
}

async function expectDecoded(img: Locator) {
  await expect
    .poll(() => img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth))
    .toBeGreaterThan(0)
}

test('Add reminder on a medication page shows Notify me disabled on the web', async ({ page }) => {
  await page.goto('./')
  await acceptDisclaimer(page)
  await addMedication(page, 'Wegovy')
  await page.getByRole('link', { name: 'Medications', exact: true }).first().click()
  await page.getByRole('link', { name: /^Wegovy/ }).click()
  await page.getByRole('button', { name: 'Add reminder' }).click()
  const dialog = page.getByRole('dialog')
  await expect(page.getByRole('dialog', { name: 'Add reminder' })).toBeVisible()
  // The web app cannot notify on its own, and says so instead of hiding the choice.
  await expect(dialog.getByRole('button', { name: /^Notify me/ })).toBeDisabled()
  await expect(dialog.getByText('Needs the Gliplog app for Android')).toBeVisible()
  await dialog.getByRole('button', { name: /^Add calendar invite/ }).click()
  await expect(dialog.getByText('Log a first dose, then add its schedule')).toBeVisible()
  await dialog.getByRole('button', { name: 'Back to reminder options' }).click()
  await expect(page.getByRole('dialog', { name: 'Add reminder' })).toBeVisible()
})

test('pins photos to the weight line and shares a collage', async ({ page }) => {
  await page.addInitScript(() => {
    delete (navigator as { canShare?: unknown }).canShare
  })
  await page.goto('./')
  await acceptDisclaimer(page)
  await logWeight(page, '100')
  await page.getByRole('link', { name: 'Progress', exact: true }).first().click()
  const png = await makePng(page)
  for (const name of ['one.png', 'two.png', 'three.png']) await addPhoto(page, png, name)

  await expect(
    page.getByRole('img', { name: /3 progress photos pinned to the line/ }),
  ).toBeVisible()
  await page.getByRole('button', { name: 'Photos', exact: true }).click()
  await expect(page.getByRole('img', { name: /progress photos? pinned/ })).toHaveCount(0)
  await page.getByRole('button', { name: 'Photos', exact: true }).click()

  await page.getByRole('button', { name: 'Share weight as an image' }).click()
  const share = page.getByRole('dialog', { name: 'Share as an image' })
  await share.getByLabel('Include my photos').check()
  await expectDecoded(share.getByRole('img', { name: 'Preview of the image to share' }))
  await share.getByRole('button', { name: 'Cancel' }).click()

  await page.getByRole('button', { name: 'Share collage' }).click()
  const collage = page.getByRole('dialog', { name: 'Share a collage' })
  const preview = collage.getByRole('img', { name: 'Preview of the image to share' })
  await expectDecoded(preview)
  await choose(collage, 'Photos', '3')
  await choose(collage, 'Shape', 'Story')
  await expect
    .poll(() =>
      preview.evaluate((el: HTMLImageElement) => [el.naturalWidth, el.naturalHeight].join('x')),
    )
    .toBe('1080x1920')
  const download = page.waitForEvent('download')
  await collage.getByRole('button', { name: 'Share' }).click()
  expect((await download).suggestedFilename()).toMatch(/^gliplog-photos-\d{4}-\d{2}-\d{2}\.png$/)
})

test('two photos in different poses still make a collage', async ({ page }) => {
  await page.goto('./')
  await acceptDisclaimer(page)
  await page.getByRole('link', { name: 'Progress', exact: true }).first().click()
  const png = await makePng(page)
  await addPhoto(page, png, 'front.png')
  await page
    .locator('input[type="file"][aria-label="Choose a photo"]')
    .setInputFiles({ name: 'side.png', mimeType: 'image/png', buffer: png })
  const dialog = page.getByRole('dialog', { name: 'Progress photo' })
  await choose(dialog, 'Pose', 'Side')
  await dialog.getByRole('button', { name: 'Save' }).click()
  await expect(dialog).toBeHidden()

  await page.getByRole('button', { name: 'Share collage' }).click()
  const collage = page.getByRole('dialog', { name: 'Share a collage' })
  await expectDecoded(collage.getByRole('img', { name: 'Preview of the image to share' }))
  await expect(collage.getByRole('button', { name: 'Share' })).toBeEnabled()
  // With only two photos there is no span to choose.
  await expect(collage.getByRole('combobox', { name: 'From' })).toHaveCount(0)
  await collage.getByRole('button', { name: 'Cancel' }).click()

  // Choosing the right-hand photo on the left swaps the two, so one photo never shows twice.
  await page.getByRole('button', { name: 'Compare' }).click()
  const compare = page.getByRole('dialog', { name: 'Compare' })
  // The field, not its input, shows the chosen photo.
  const left = compare.locator('.v-select', { hasText: 'Photo on the left' })
  const right = compare.locator('.v-select', { hasText: 'Photo on the right' })
  // Both photos were taken this minute, so either may open on the left.
  await expect(left).toContainText(/Front|Side/)
  const [was, other] = (await left.textContent())!.includes('Front')
    ? ['Front', 'Side']
    : ['Side', 'Front']
  await expect(right).toContainText(other)
  await left.click()
  await page.getByRole('option', { name: new RegExp(`· ${other}$`) }).click()
  await expect(left).toContainText(other)
  await expect(right).toContainText(was)
})

test('crops a new photo before saving it', async ({ page }) => {
  await page.goto('./')
  await acceptDisclaimer(page)
  await page.getByRole('link', { name: 'Progress', exact: true }).first().click()
  const png = await makePng(page)
  await page
    .locator('input[type="file"][aria-label="Choose a photo"]')
    .setInputFiles({ name: 'one.png', mimeType: 'image/png', buffer: png })
  const dialog = page.getByRole('dialog', { name: 'Progress photo' })
  const image = dialog.getByRole('img', { name: 'Your progress photo' })
  const size = () =>
    image.evaluate(
      (el: HTMLImageElement) => el.complete && `${el.naturalWidth}x${el.naturalHeight}`,
    )
  await expect.poll(size).toBe('300x400')

  await dialog.getByRole('button', { name: 'Crop' }).click()
  await expect(dialog.getByRole('button', { name: 'Save' })).toHaveCount(0)
  // The cropper keeps the photo's 3:4 shape even when the dialog has to scroll.
  const cropBox = (await dialog
    .getByRole('img', { name: 'The photo you are cropping' })
    .boundingBox())!
  expect(cropBox.width / cropBox.height).toBeCloseTo(3 / 4, 2)
  await choose(dialog, 'Shape', 'Square')
  await dialog.getByRole('button', { name: 'Done' }).click()
  await expect.poll(size).toBe('300x300')

  await dialog.getByRole('button', { name: 'Undo crop' }).click()
  await expect.poll(size).toBe('300x400')

  // Dragging a corner resizes the frame; dragging inside a full frame has nowhere to go.
  const drag = async (target: Locator, dx: number, dy: number) => {
    const box = (await target.boundingBox())!
    const x = box.x + box.width / 2
    const y = box.y + box.height / 2
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x + dx, y + dy, { steps: 6 })
    await page.mouse.up()
  }
  await dialog.getByRole('button', { name: 'Crop' }).click()
  await drag(dialog.getByRole('group', { name: /^Crop frame/ }), 40, 40)
  await dialog.getByRole('button', { name: 'Done' }).click()
  await expect.poll(size).toBe('300x400')
  await dialog.getByRole('button', { name: 'Crop' }).click()
  await drag(dialog.locator('.cropper__handle--se'), -60, -60)
  await dialog.getByRole('button', { name: 'Done' }).click()
  await expect
    .poll(() =>
      image.evaluate(
        (el: HTMLImageElement) => el.complete && el.naturalWidth < 300 && el.naturalHeight < 400,
      ),
    )
    .toBe(true)
  await dialog.getByRole('button', { name: 'Undo crop' }).click()
  await expect.poll(size).toBe('300x400')

  await dialog.getByRole('button', { name: 'Crop' }).click()
  const frame = dialog.getByRole('group', { name: /^Crop frame/ })
  await frame.focus()
  for (let i = 0; i < 10; i++) await page.keyboard.press('Shift+ArrowLeft')
  await dialog.getByRole('button', { name: 'Done' }).click()
  await expect.poll(size).toBe('240x400')
  await dialog.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByText('Photo saved')).toBeVisible()
})
