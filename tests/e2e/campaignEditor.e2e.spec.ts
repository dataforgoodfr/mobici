import { expect, test, type Page } from '@playwright/test'
import { getPayload } from 'payload'
import sharp from 'sharp'

import config from '../../src/payload.config'
import { oidcEmail, oidcOrganization, signInWithProvider } from '../helpers/signInWithProvider'

const run = Date.now()
const title = `Omnibus ${run}`
const list = `/fr/dashboard/${oidcOrganization}`

const save = async (page: Page, done: string) => {
  await page.getByRole('button', { name: 'Enregistrer' }).click()
  await expect(page.getByRole('status')).toHaveText(done, { timeout: 15000 })
}

test.describe('Campaign editor', () => {
  // Every page is compiled on its first visit.
  test.slow()

  const cleanUp = async () => {
    const payload = await getPayload({ config })
    const organization = { 'organization.slug': { equals: oidcOrganization } }
    await payload.delete({ collection: 'interpellations', where: organization })
    await payload.delete({ collection: 'media', where: { alt: { contains: String(run) } } })
    await payload.delete({ collection: 'accounts', where: { email: { equals: oidcEmail } } })
    await payload.delete({
      collection: 'organizations',
      where: { slug: { equals: oidcOrganization } },
    })
  }

  test.beforeAll(async () => {
    await cleanUp()
    const payload = await getPayload({ config })
    await payload.create({
      collection: 'organizations',
      data: { name: 'Les Amis du vélo', slug: oidcOrganization },
    })
  })
  test.beforeEach(({ page }) => signInWithProvider(page))
  test.afterAll(cleanUp)

  test('creates, previews, publishes and edits a campaign', async ({ page }) => {
    await page.getByRole('link', { name: 'Les Amis du vélo' }).click()
    await expect(page.getByText("Vous n'avez pas encore de campagne")).toBeVisible({
      timeout: 15000,
    })
    await page.getByRole('link', { name: 'Créer une campagne' }).click()

    // Publishing an empty campaign points at the first missing field.
    await page.getByRole('button', { name: 'Publier' }).click({ timeout: 15000 })
    await expect(page.getByLabel('Nom', { exact: true })).toBeFocused()
    await expect(page.getByText("L'objectif est nécessaire pour publier.")).toBeVisible()

    await page.getByLabel('Nom', { exact: true }).fill(title)
    const context = page.getByRole('textbox', { name: 'Contexte' })
    await context.click()
    await page.keyboard.type('Un texte ')
    const toolbar = page.getByRole('toolbar', { name: 'Mise en forme' }).first()
    await toolbar.getByRole('button', { name: 'Gras' }).click()
    await page.keyboard.type('important')
    for (const _ of 'important') await context.press('Shift+ArrowLeft')
    await toolbar.getByRole('button', { name: 'Lien' }).click()
    await page.getByLabel('Adresse du lien').fill('exemple.fr/loi')
    await page.getByLabel('Adresse du lien').press('Enter')

    // Playwright would dismiss a question about leaving the page: it must not be asked.
    let questions = 0
    page.on('dialog', (dialog) => {
      questions++
      return dialog.dismiss()
    })
    await context.getByRole('link', { name: 'important' }).click()
    expect(questions).toBe(0)

    await page.getByRole('textbox', { name: 'Enjeux' }).click()
    const second = page.getByRole('toolbar', { name: 'Mise en forme' }).nth(1)
    await second.getByRole('button', { name: 'Liste à puces' }).click()
    await page.keyboard.type('Premier enjeu')
    await page.keyboard.press('Enter')
    await page.keyboard.type('Second enjeu')

    await page.getByRole('textbox', { name: 'Objectif' }).fill('Voter contre')
    await page.locator('input[type=file]').setInputFiles({
      name: 'visuel.jpg',
      mimeType: 'image/jpeg',
      buffer: await sharp({ create: { width: 320, height: 200, channels: 3, background: 'teal' } })
        .jpeg()
        .toBuffer(),
    })

    await page.getByRole('button', { name: 'Continuer' }).click()
    await expect(page.getByRole('heading', { name: "Modes d'interpellation" })).toBeFocused()
    await page.getByRole('checkbox', { name: 'Email' }).check()
    await page.getByRole('textbox', { name: 'Message' }).fill('Bonjour {lastName}')

    // The preview shows what is not saved yet, then gives the form back untouched.
    await page.getByRole('button', { name: 'Aperçu' }).click()
    await expect(page.getByRole('heading', { name: title })).toBeVisible()
    await expect(page.getByRole('listitem').filter({ hasText: 'Second enjeu' })).toBeVisible()
    await expect(page.locator('main img[src^="blob:"]').last()).toBeVisible()
    await page.getByRole('button', { name: "Revenir à l'édition" }).click()
    await expect(page.getByRole('textbox', { name: 'Message' })).toHaveValue('Bonjour {lastName}')

    await save(page, 'Brouillon enregistré.')
    await expect(page).toHaveURL(new RegExp(`${list}/interpellations/\\d+$`))
    await page.reload()
    await expect(page.getByLabel('Nom', { exact: true })).toHaveValue(title)
    await expect(context).toContainText('important')
    // Opening a saved campaign is not a change.
    await expect(page.getByRole('status')).toHaveText('')

    await page.getByRole('button', { name: 'Publier' }).click()
    await expect(page.getByRole('status')).toHaveText('La campagne est publiée.', {
      timeout: 15000,
    })
    const href = await page
      .getByRole('link', { name: 'Voir la page publique' })
      .getAttribute('href')
    const publicPage = await page.context().newPage()
    await publicPage.goto(href!)
    const link = publicPage.getByRole('link', { name: 'important' })
    await expect(link).toHaveAttribute('href', 'https://exemple.fr/loi')
    await expect(link.locator('strong')).toBeVisible()
    await expect(publicPage.getByText('Premier enjeu')).toBeVisible()
    await expect(publicPage.getByText('Choisis qui interpeller')).toBeHidden()

    await page.getByRole('textbox', { name: 'Objectif' }).fill('Voter pour')
    await save(page, 'Enregistré et visible en ligne.')
    await publicPage.reload()
    await expect(publicPage.getByText('Voter pour')).toBeVisible()
  })

  test('warns before losing changes, and deletes a draft', async ({ page }) => {
    await page.goto(`${list}/interpellations/new`)
    await page.getByLabel('Nom', { exact: true }).fill(`Brouillon ${run}`)
    const back = page.getByRole('link', { name: 'Mes mobilisations' })

    page.once('dialog', (dialog) => dialog.dismiss())
    await back.click()
    await expect(page.getByLabel('Nom', { exact: true })).toHaveValue(`Brouillon ${run}`)

    await save(page, 'Brouillon enregistré.')
    const context = page.getByRole('textbox', { name: 'Contexte' })
    await context.click()
    await expect(context).toBeFocused()
    // Nothing to lose any more: a dialog would be dismissed, and keep the page here.
    await back.click()
    await expect(page).toHaveURL(list, { timeout: 15000 })

    // Next kept the page as it was before saving, empty.
    await page.goBack()
    await expect(page.getByLabel('Nom', { exact: true })).toHaveValue(`Brouillon ${run}`)
    await page.setViewportSize({ width: 375, height: 800 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375)
    await back.click()

    // Not by role: an open dialog hides the page from them.
    const row = page.locator('li').filter({ hasText: `Brouillon ${run}` })
    await row.getByRole('button', { name: 'Supprimer' }).click()
    await page.getByRole('button', { name: 'Supprimer définitivement' }).click()
    await expect(row).toHaveCount(0, { timeout: 15000 })
  })
})
