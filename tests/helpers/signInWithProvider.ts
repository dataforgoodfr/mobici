import { expect, type Page } from '@playwright/test'

/** Must match the default user of `oidcMockServer.ts`, who belongs to `oidcOrganization`. */
export const oidcEmail = 'e2e-campaigner@example.com'
export const oidcOrganization = 'e2e-oidc-org'

export const signInWithProvider = async (page: Page) => {
  await page.goto('/fr/dashboard')
  await expect(page).toHaveURL('/fr/connexion?next=dashboard', { timeout: 30000 })
  await page.getByRole('link', { name: 'Se connecter par SSO' }).click()
  await expect(page).toHaveURL('/fr/dashboard', { timeout: 30000 })
  await expect(page.getByText(`Connecté·e en tant que Camille (${oidcEmail})`)).toBeVisible()
}
