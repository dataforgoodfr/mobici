import { test, expect, Page } from '@playwright/test'
import { createLocalReq, getPayload } from 'payload'

import { consumeMagicLink, createMagicLink } from '../../src/lib/magicLink'
import config from '../../src/payload.config'
import { login } from '../helpers/login'
import { seedTestUser, cleanupTestUser, testUser } from '../helpers/seedUser'

test.describe('Admin Panel', () => {
  let page: Page

  test.beforeAll(async ({ browser }, testInfo) => {
    await seedTestUser()

    const context = await browser.newContext()
    page = await context.newPage()

    await login({ page, user: testUser })
  })

  test.afterAll(async () => {
    await cleanupTestUser()
  })

  test('can navigate to dashboard', async () => {
    await page.goto('http://localhost:3000/admin')
    await expect(page).toHaveURL('http://localhost:3000/admin')
    const dashboardArtifact = page.locator('span[title="Dashboard"]').first()
    await expect(dashboardArtifact).toBeVisible()
  })

  test('can navigate to list view', async () => {
    await page.goto('http://localhost:3000/admin/collections/admins')
    // The list view appends its own `?depth=&limit=` once it settles, so the
    // path is what's asserted — not the exact URL the test navigated to.
    await expect(page).toHaveURL(/\/admin\/collections\/admins(\?|$)/)
    const listViewArtifact = page.locator('h1', { hasText: 'Admins' }).first()
    await expect(listViewArtifact).toBeVisible()
  })

  test('can navigate to edit view', async () => {
    await page.goto('http://localhost:3000/admin/collections/admins/create')
    await expect(page).toHaveURL(/\/admin\/collections\/admins\/[a-zA-Z0-9-_]+/)
    const editViewArtifact = page.locator('input[name="email"]')
    await expect(editViewArtifact).toBeVisible()
  })

  test('the public top bar shows « Admin » instead of the citizen controls', async () => {
    await page.goto('http://localhost:3000/fr')
    await expect(page.getByRole('link', { name: 'Admin', exact: true })).toHaveAttribute(
      'href',
      '/admin',
    )
    await expect(page.getByRole('button', { name: 'Se connecter' })).toHaveCount(0)
  })

  test('a citizen session added in the same browser does not take over', async () => {
    const payload = await getPayload({ config })
    const email = `e2e-admin-citizen-${Date.now()}@example.com`
    const name = 'citizen-token'
    try {
      const req = await createLocalReq({}, payload)
      const { rawToken } = await createMagicLink(req, { email, pseudo: 'Sacha', lang: 'fr' })
      const { cookie } = (await consumeMagicLink(req, rawToken))!
      const value = cookie.split(';')[0].slice(`${name}=`.length)
      await page.context().addCookies([{ name, value, url: 'http://localhost:3000' }])

      await page.goto('http://localhost:3000/admin')
      await expect(page.locator('span[title="Dashboard"]').first()).toBeVisible()

      await page.goto('http://localhost:3000/fr')
      await expect(page.getByRole('link', { name: 'Admin', exact: true })).toBeVisible()
      await expect(page.getByText('Sacha')).toHaveCount(0)
    } finally {
      await page.context().clearCookies({ name })
      await payload.delete({ collection: 'citizens', where: { email: { equals: email } } })
      await payload.delete({ collection: 'magic-links', where: { email: { equals: email } } })
    }
  })

  test('a link confirmed under the admin session says the citizen is hidden', async () => {
    const payload = await getPayload({ config })
    const email = `e2e-admin-confirm-${Date.now()}@example.com`
    try {
      const req = await createLocalReq({}, payload)
      const { rawToken } = await createMagicLink(req, { email, pseudo: 'Sacha', lang: 'fr' })

      await page.goto(`http://localhost:3000/fr/connexion/confirmer?token=${rawToken}`)
      await page.getByRole('button', { name: 'Confirmer' }).click()

      await expect(page.getByRole('alert')).toContainText("connecté·e à l'admin", {
        timeout: 15000,
      })
      await expect(page.getByRole('link', { name: 'Admin', exact: true })).toBeVisible()
    } finally {
      await page.context().clearCookies({ name: 'citizen-token' })
      await payload.delete({ collection: 'citizens', where: { email: { equals: email } } })
      await payload.delete({ collection: 'magic-links', where: { email: { equals: email } } })
    }
  })

  test('without an admin session the top bar has no « Admin » link', async ({
    page: anonymous,
  }) => {
    await anonymous.goto('http://localhost:3000/fr')
    await expect(anonymous.getByRole('button', { name: 'Se connecter' })).toBeVisible()
    await expect(anonymous.getByRole('link', { name: 'Admin', exact: true })).toHaveCount(0)
  })
})
