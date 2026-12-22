import type { Endpoint, PayloadRequest } from 'payload'
import { APIError } from 'payload'

import { issueMagicLink } from '@/endpoints/auth/magicLink'
import { getAccount } from '@/lib/auth/account'
import { snapshotAnswers } from '@/lib/answers'
import { ANSWER_TOO_LONG_ERROR } from '@/lib/limits'
import { readJsonBody, readLang } from '@/lib/request'
import { createSubmission, type PendingSubmission } from '@/lib/submissions'

/**
 * « J'ai interpellé ». Two outcomes, one endpoint — the interpellation twin of
 * `endpoints/signPetition.ts`:
 *
 * - a citizen with a session is counted immediately (`submitted`): a session is
 *   only opened once the email is verified, so nothing else needs checking;
 * - anyone else gets a magic link carrying the declaration as its intent
 *   (`link-sent`), written only once they click it. Per CLAUDE.md: no
 *   optimistic counters, the citizen acts before having an account.
 *
 * Mounted on `campaign-targets` rather than on `interpellations` because the
 * target is the thing acted on, and it carries its own campaign — so the
 * campaign never has to be trusted from the request body.
 */
export const submitInterpellation: Endpoint = {
  path: '/:id/interpellate',
  method: 'post',
  handler: async (req: PayloadRequest) => {
    const targetId = req.routeParams?.id
    if (!targetId) throw new APIError('Missing target id', 400)

    const body = await readJsonBody(req)
    const lang = readLang(body.lang)

    // `overrideAccess: false` so a draft campaign's target 404s here exactly
    // as it does on its page — `publishedCampaignOrAdminViaCampaign` is the
    // rule doing that work. `locale` matters: it decides which
    // `feedbackFields` labels get snapshotted.
    const target = await req.payload
      .findByID({
        collection: 'campaign-targets',
        id: targetId as string,
        depth: 0,
        locale: lang,
        req,
        overrideAccess: false,
      })
      .catch(() => null)

    if (!target) throw new APIError('Not found', 404)

    // `depth: 0` above, so this is the id — the branch only satisfies the type.
    const campaignId = typeof target.campaign === 'number' ? target.campaign : target.campaign.id
    const campaign = await req.payload
      .findByID({ collection: 'interpellations', id: campaignId, depth: 0, req })
      .catch(() => null)

    if (!campaign || campaign.status !== 'active') {
      return Response.json(
        { error: "Cette campagne n'est plus ouverte aux interpellations." },
        { status: 400 },
      )
    }

    const channelId = typeof body.channelId === 'string' ? body.channelId : ''
    const channel = (target.channels ?? []).find((row) => row.id === channelId)

    if (!channel) {
      return Response.json(
        { error: 'Ce canal n’existe plus pour cette personne.' },
        { status: 400 },
      )
    }

    const feedback = snapshotAnswers(channel.feedbackFields, body.feedback)
    if (feedback === null) {
      return Response.json({ error: ANSWER_TOO_LONG_ERROR }, { status: 400 })
    }

    const pending: PendingSubmission = {
      targetId: target.id,
      campaignId,
      channelId,
      // Snapshot: the association may edit or remove the channel afterwards,
      // and the record must still say how the citizen made contact.
      channelType: channel.type,
      feedback,
    }

    const account = await getAccount(req.payload, req.headers)
    if (account) {
      await createSubmission(req, account.id, pending)
      return Response.json({ status: 'submitted' })
    }

    return issueMagicLink(req, {
      body,
      lang,
      intent: { type: 'interpellation-submission', payload: pending },
    })
  },
}
