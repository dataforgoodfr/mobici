import { expect, test, type Page } from '@playwright/test'
import { getPayload } from 'payload'

import config from '../../src/payload.config'
import { login } from '../helpers/login'

const run = Date.now()
// Must match the default user of `tests/helpers/oidcMockServer.ts`.
const oidcEmail = 'e2e-campaigner@example.com'
const linkEmail = `e2e-dashboard-${run}@example.com`
const linkPseudo = `Alix ${run}`
const admin = { email: `e2e-dashboard-admin-${run}@example.com`, password: 'test' }

const signInWithProvider = async (page: Page) => {
  await page.goto('/fr/dashboard')
  await expect(page).toHaveURL('/fr/connexion?next=dashboard', { timeout: 30000 })
  await page.getByRole('link', { name: 'Se connecter par SSO' }).click()
  await expect(page).toHaveURL('/fr/dashboard', { timeout: 30000 })
  await expect(page.getByText(`Connecté·e en tant que Camille (${oidcEmail})`)).toBeVisible()
}

test.describe('Dashboard', () => {
  const removeAccounts = async () => {
    const payload = await getPayload({ config })
    const where = { email: { in: [oidcEmail, linkEmail] } }
    await payload.delete({ collection: 'accounts', where })
    await payload.delete({ collection: 'magic-links', where })
    await payload.delete({
      collection: 'organizations',
      where: { slug: { equals: 'e2e-oidc-org' } },
    })
  }

  test.beforeAll(async () => {
    await removeAccounts()
    const payload = await getPayload({ config })
    await payload.create({ collection: 'admins', data: admin })
    // The mock's user belongs to it.
    await payload.create({
      collection: 'organizations',
      data: { name: 'Les Amis du vélo', slug: 'e2e-oidc-org' },
    })
  })

  test.afterAll(async () => {
    await removeAccounts()
    const payload = await getPayload({ config })
    await payload.delete({ collection: 'admins', where: { email: { equals: admin.email } } })
  })

  test('signs in through the provider, and out of both', async ({ page, baseURL }) => {
    await signInWithProvider(page)
    const organizations = page.getByRole('list', { name: 'Tes organisations' })
    await expect(organizations.getByRole('listitem')).toHaveText(['Les Amis du vélo'])

    // One account for the whole site: the public header knows them too.
    await page.goto('/fr')
    const header = page.getByRole('banner')
    await header.getByRole('link', { name: 'Camille' }).click()
    await expect(page).toHaveURL('/fr/dashboard', { timeout: 15000 })

    // The provider sends the browser to `/`, which next.config.ts redirects on to `/fr`.
    const landing = page.waitForRequest(new URL('/', baseURL).href)
    await header.getByRole('button', { name: 'Se déconnecter' }).click()
    await landing
    await expect(page).toHaveURL('/fr', { timeout: 15000 })
    await expect(header.getByRole('button', { name: 'Se connecter' })).toBeVisible()
  })

  test('signs in with a magic link, which lands on the dashboard', async ({ page }) => {
    await page.goto('/fr/connexion?next=dashboard')
    await page.getByPlaceholder('prenom@email.fr').fill(linkEmail)
    await page.getByPlaceholder("Comment tu veux qu'on t'appelle").fill(linkPseudo)
    const requested = page.waitForResponse('**/api/accounts/magic-link')
    await page.getByRole('button', { name: 'Recevoir mon lien de connexion' }).click()
    const { devToken } = await (await requested).json()
    await expect(page.getByText(`On a envoyé un lien à ${linkEmail}`)).toBeVisible()

    await page.goto(`/fr/connexion/confirmer?token=${devToken}`)
    await page.getByRole('button', { name: 'Confirmer' }).click()

    await expect(page).toHaveURL('/fr/dashboard', { timeout: 15000 })
    await expect(
      page.getByText(`Connecté·e en tant que ${linkPseudo} (${linkEmail})`),
    ).toBeVisible()
    await expect(page.getByText('rattaché à aucune organisation')).toBeVisible()
  })

  test('shows why a sign-in was refused, and stays there', async ({ page }) => {
    await page.goto('/fr/connexion?next=dashboard&error=access-denied')
    await expect(page.getByText("Ton compte n'a pas accès à mobici.")).toBeVisible({
      timeout: 30000,
    })
    await page.waitForTimeout(1000)
    await expect(page).toHaveURL('/fr/connexion?next=dashboard&error=access-denied')

    await page.goto('/fr/connexion?next=dashboard&error=nope')
    await expect(page.getByText('Une erreur est survenue pendant la connexion.')).toBeVisible()
  })

  test('an admin session survives a sign-in through the provider', async ({ page, baseURL }) => {
    // Three cold compiles under Turbopack dev (admin panel, login, dashboard) in one test.
    test.slow()
    await login({ page, serverURL: baseURL, user: admin })
    await signInWithProvider(page)

    await page.goto('/admin')
    await expect(page).toHaveURL('/admin')
    await expect(page.locator('span[title="Dashboard"]').first()).toBeVisible({ timeout: 15000 })
  })
})
