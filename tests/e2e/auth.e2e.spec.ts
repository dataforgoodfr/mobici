import { expect, test } from '@playwright/test'
import { getPayload } from 'payload'

import config from '../../src/payload.config'

/** Unique per run so repeated e2e runs never collide. */
const run = Date.now()
const email = `e2e-auth-${run}@example.com`
// `accounts.pseudo` is required, so this is the only name the nav ever shows.
const displayName = `Sacha ${run}`
const twiceEmail = `e2e-auth-${run}-twice@example.com`

test.describe('Citizen auth', () => {
  test.afterAll(async () => {
    const payload = await getPayload({ config })
    const where = { email: { in: [email, twiceEmail] } }
    await payload.delete({ collection: 'accounts', where })
    await payload.delete({ collection: 'magic-links', where })
  })

  test('signs in via a real magic-link redirect, persists across reload, and logs out', async ({
    page,
    browser,
  }) => {
    await page.goto('/fr')

    await page.getByRole('button', { name: 'Se connecter' }).click()
    await page.getByPlaceholder('prenom@email.fr').fill(email)
    await page.getByPlaceholder("Comment tu veux qu'on t'appelle").fill(displayName)

    // The modal has no "I clicked it" shortcut — the dev email
    // adapter already logs the full link to the console, and a human just
    // copies it from there. For automation, grab the same `devToken` the
    // response carries (never present outside dev/test — see
    // `requestMagicLink` in `src/endpoints/auth/magicLink.ts`) and use it to
    // reach the verify endpoint the exact way a real emailed link does.
    const requestResponse = page.waitForResponse('**/api/accounts/magic-link')
    await page.getByRole('button', { name: 'Recevoir mon lien de connexion' }).click()
    const { devToken } = await (await requestResponse).json()
    expect(devToken).toBeTruthy()

    await expect(page.getByText('Regarde tes mails')).toBeVisible()

    // Another browser, or a mail scanner running scripts, gets the button: were the
    // link redeemed here, the sign-in below would fail.
    const other = await browser.newPage()
    await other.goto(`/fr/connexion/confirmer?token=${devToken}`, { waitUntil: 'networkidle' })
    await expect(other.getByText('Tu vas te connecter en tant que e•••@example.com')).toBeVisible()
    await expect(other.getByRole('button', { name: 'Confirmer' })).toBeVisible()
    await other.close()

    // The browser that asked for the link goes straight through: the page POSTs its
    // own form, which sets the session cookie and redirects to `/fr`.
    await page.goto(`/fr/connexion/confirmer?token=${devToken}`)

    // A generous timeout here: this navigation lands on a cold RSC render of
    // `TopNav` (reading the cookie via Payload's local API), and running
    // alongside the rest of the e2e suite's parallel workers can genuinely
    // push a single request past the default 5s under Turbopack's dev-mode
    // compilation — not a race in the auth logic itself (verified directly:
    // the cookie is set synchronously with the redirect response).
    await expect(page.getByText(displayName)).toBeVisible({ timeout: 15000 })
    await expect(page.getByRole('button', { name: 'Se connecter' })).not.toBeVisible()

    await page.reload()
    await expect(page.getByText(displayName)).toBeVisible({ timeout: 15000 })

    await page.getByRole('button', { name: 'Se déconnecter' }).click()
    await expect(page.getByRole('button', { name: 'Se connecter' })).toBeVisible()
    await expect(page.getByText(displayName)).not.toBeVisible()
  })

  test('a second click on « Confirmer » does not lose the sign-in', async ({ page }) => {
    // Not sent by a page of the site, so no `magic-link` cookie: the button stays.
    const response = await page.request.post('/api/accounts/magic-link', {
      data: { email: twiceEmail, pseudo: `Twice ${run}`, lang: 'fr' },
    })
    const { devToken } = await response.json()
    await page.goto(`/fr/connexion/confirmer?token=${devToken}`)

    // Hold the POST back so the second click lands while the first is in flight.
    let posts = 0
    await page.route('**/api/accounts/magic-link/verify', async (route) => {
      posts += 1
      await new Promise((resolve) => setTimeout(resolve, 1000))
      await route.continue().catch(() => {}) // a cancelled navigation cannot be continued
    })
    const box = (await page.getByRole('button', { name: 'Confirmer' }).boundingBox())!
    const click = () => page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
    await click()
    await page.waitForTimeout(200)
    await click()

    await expect(page.getByText(`Twice ${run}`)).toBeVisible({ timeout: 15000 })
    expect(posts).toBe(1)

    // Reopening the email's link must not tell them to start again.
    await page.goto(`/fr/connexion/confirmer?token=${devToken}`)
    await expect(page.getByText('Ce lien a déjà été utilisé.')).toBeVisible()
    await expect(page.getByText("Ce lien n'est plus valide")).not.toBeVisible()
  })
})
