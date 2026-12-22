import type { PayloadRequest } from 'payload'

import { campaignPath } from '@/lib/campaigns'
import type { Locale } from '@/lib/locale'
import { createSignatureOnce, hasSigned, readPendingSignature } from '@/lib/signatures'
import { createSubmission, readPendingSubmission } from '@/lib/submissions'
import type { Account, MagicLink } from '@/payload-types'

/**
 * Runs the pending write only if the campaign still accepts it — the status was
 * checked when the link was requested, up to 30 minutes ago — and returns the
 * page to land on. That is built entirely from stored values (the campaign's own
 * slugs and the `lang` from the intent payload), never from the verify request,
 * which is what keeps this from being an open redirect.
 *
 * A missing or draft campaign has no public page, so those land on the home.
 */
const writeIfActive = async (
  req: PayloadRequest,
  collection: 'petitions' | 'interpellations',
  id: number,
  lang: Locale,
  write: () => Promise<'gone' | void>,
  alreadyDone?: () => Promise<boolean>,
): Promise<string> => {
  // `disableErrors` turns only « not found » into `null`: any other failure must
  // throw, not read as « closed ».
  const campaign = await req.payload.findByID({
    collection,
    id,
    depth: 1,
    disableErrors: true,
    req,
  })

  const organization = campaign?.organization
  const path =
    campaign && campaign.status !== 'draft' && typeof organization === 'object'
      ? campaignPath(lang, organization.slug, campaign.slug)
      : `/${lang}`

  if (campaign?.status !== 'active') {
    return (await alreadyDone?.()) ? path : `${path}?magicLink=closed`
  }

  const flag = await write()
  return flag ? `${path}?magicLink=${flag}` : path
}

/**
 * Performs the action the person was signing in for, and returns where they
 * should land. Call it only on the far side of whatever makes the sign-in
 * single-use (`claimMagicLink` for a link), or one action could count twice.
 */
export const performPendingAction = async (
  req: PayloadRequest,
  intent: MagicLink['intent'],
  account: Account,
  lang: Locale,
): Promise<string> => {
  const home = `/${lang}`

  // No « you just signed / just interpellated » flag on any of these URLs: a
  // campaign page is a pure function of what is stored, so a redemption, a
  // reload and a direct write all render the same thing. Only a write that did
  // not happen is flagged (`writeIfActive`).
  switch (intent.type) {
    case 'petition-signature': {
      const pending = readPendingSignature(intent.payload)
      if (!pending) return home

      // Already signed (from another device, since this link was requested) is
      // fine: the page shows the signed state itself. Any other failure must
      // propagate rather than land on a « merci » page with nothing written.
      return writeIfActive(
        req,
        'petitions',
        pending.petitionId,
        lang,
        async () => {
          await createSignatureOnce(req, account.id, pending)
        },
        () => hasSigned(req.payload, pending.petitionId, account.id),
      )
    }

    case 'interpellation-submission': {
      const pending = readPendingSubmission(intent.payload)
      if (!pending) return home

      // Nothing swallowed here, unlike the signature arm above: repeat
      // submissions for the same (citizen, target, channel) are legal, so
      // there is no duplicate rule to forgive — any error is a real one.
      return writeIfActive(req, 'interpellations', pending.campaignId, lang, async () => {
        // Deletable while the link is pending: only a submission blocks it.
        const target = await req.payload.findByID({
          collection: 'campaign-targets',
          id: pending.targetId,
          depth: 0,
          disableErrors: true,
          req,
        })
        if (!target) return 'gone'

        await createSubmission(req, account.id, pending)
      })
    }

    default: {
      const pending = intent.payload as { dashboard?: unknown } | null | undefined
      return pending?.dashboard === true ? `${home}/dashboard` : home
    }
  }
}
