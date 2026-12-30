'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'

import { Display } from '@/components/brand/display'
import { StatusBadge } from '@/components/brand/status-badge'
import { CampaignPreview } from '@/components/dashboard/campaign-preview'
import { ChannelsStep } from '@/components/dashboard/channels-step'
import { InformationStep } from '@/components/dashboard/information-step'
import type { Photo } from '@/components/dashboard/photo-field'
import { useUnsavedWarning } from '@/components/dashboard/use-unsaved-warning'
import { Button } from '@/components/ui/button'
import { Progress, ProgressIndicator, ProgressTrack } from '@/components/ui/progress'
import type { CampaignStatus } from '@/fields/campaign'
import { dashboardPath } from '@/lib/auth/loginPaths'
import {
  validateCampaignForm,
  type CampaignForm,
  type CampaignFormErrors,
} from '@/lib/campaignForm'
import { campaignPath, type InterpellationDetail } from '@/lib/campaigns'
import type { Locale } from '@/lib/locale'

const STEPS = [
  { view: 'information', title: 'Informations générales' },
  { view: 'channels', title: "Modes d'interpellation" },
] as const

type View = (typeof STEPS)[number]['view'] | 'preview'
type Notice = { kind: 'done' | 'error'; text: string }
type Saved = { id: number; slug: string; keyDateIds: string[] }

const NOT_REACHED = "L'enregistrement a échoué. Vérifiez votre connexion et réessayez."
const SIGNED_OUT =
  'Votre session a expiré. Reconnectez-vous dans un autre onglet, puis réessayez ici.'
const CHECK_FIELDS = 'Vérifiez les champs signalés.'

/** Payload's own refusals carry `errors` as a list, the dashboard's endpoints as a record. */
const post = async <T,>(
  url: string,
  init: RequestInit,
): Promise<{ data: T } | { error: string; errors: CampaignFormErrors }> => {
  try {
    const response = await fetch(url, { method: 'POST', ...init })
    const body = await response.json()
    if (response.ok) return { data: body as T }
    if (response.status === 401) return { error: SIGNED_OUT, errors: {} }
    if (typeof body.error === 'string') return { error: body.error, errors: body.errors ?? {} }
  } catch {
    // Same message as an answer nobody planned.
  }
  return { error: NOT_REACHED, errors: {} }
}

export function CampaignEditor({
  campaign,
  organizationId,
  initialForm,
  lang,
}: {
  /** Its `id` is `0` until the first save. */
  campaign: InterpellationDetail
  organizationId: number
  initialForm: CampaignForm
  lang: Locale
}) {
  const { organization } = campaign
  const [id, setId] = useState(campaign.id)
  const [slug, setSlug] = useState(campaign.slug)
  const [status, setStatus] = useState(campaign.status)

  const [form, setForm] = useState(initialForm)
  const [savedForm, setSavedForm] = useState(initialForm)
  const [photo, setPhoto] = useState<Photo>({ url: campaign.photoUrl })
  const [savedPhoto, setSavedPhoto] = useState(photo)

  const [view, setView] = useState<View>('information')
  const [errors, setErrors] = useState<CampaignFormErrors>({})
  const [notice, setNotice] = useState<Notice | null>(null)
  const [isBusy, setIsBusy] = useState(false)
  const lastStep = useRef<View>('information')

  const isDirty = form !== savedForm || photo !== savedPhoto
  useUnsavedWarning(isDirty)

  const router = useRouter()
  const hasWritten = useRef(false)
  // Next keeps visited pages in memory: Back would open the form as it was before saving.
  useEffect(
    () => () => {
      if (hasWritten.current) router.refresh()
    },
    [router],
  )

  const clearErrors = (fields: string[]) => {
    setNotice(null)
    setErrors((current) =>
      Object.fromEntries(
        Object.entries(current).filter(([key]) => !fields.includes(key.split('.')[0])),
      ),
    )
  }

  const change = (changes: Partial<CampaignForm>) => {
    setForm((current) => ({ ...current, ...changes }))
    clearErrors(Object.keys(changes))
  }

  const changePhoto = (next: Photo) => {
    setPhoto(next)
    clearErrors(['photo'])
  }

  const goTo = (next: View) => {
    if (next !== 'preview') lastStep.current = next
    // Rendered at once, so that the focus can follow for keyboards and screen readers.
    flushSync(() => setView(next))
    document.getElementById(`${next}-title`)?.focus()
  }

  const showErrors = (text: string, found: CampaignFormErrors) => {
    const fields = Object.keys(found)
    flushSync(() => {
      // Nothing can be focused in the form while it is busy.
      setIsBusy(false)
      setErrors(found)
      setNotice({ kind: 'error', text })
      if (fields.length > 0) {
        setView(fields.every((field) => field.startsWith('messages.')) ? 'channels' : 'information')
      }
    })
    if (fields.length > 0) {
      document.querySelector<HTMLElement>('section:not([hidden]) [aria-invalid="true"]')?.focus()
    }
  }

  /** The campaign's id, or `null` when it was refused. */
  const save = async (asStatus: CampaignStatus): Promise<number | null> => {
    const found = validateCampaignForm(form, asStatus)
    if (Object.keys(found).length > 0) {
      showErrors(CHECK_FIELDS, found)
      return null
    }

    const body = new FormData()
    body.set('form', JSON.stringify(form))
    if (photo.file && photo !== savedPhoto) body.set('photo', photo.file)
    if (!photo.url) body.set('removePhoto', 'true')

    const result = await post<Saved>(
      id
        ? `/api/interpellations/${id}/edit`
        : `/api/organizations/${organizationId}/interpellations`,
      { body },
    )
    if ('error' in result) {
      showErrors(result.error, result.errors)
      return null
    }

    const { data } = result
    const saved = {
      ...form,
      timeline: form.timeline.map((row, index) => ({ ...row, id: data.keyDateIds[index] })),
    }
    setForm(saved)
    setSavedForm(saved)
    setSavedPhoto(photo)
    setErrors({})
    setSlug(data.slug)
    if (!id) {
      setId(data.id)
      // Not a navigation, which would mount the form again: only so that a reload finds it.
      window.history.replaceState(
        null,
        '',
        `${dashboardPath(lang, organization.slug)}/interpellations/${data.id}`,
      )
    }
    return data.id
  }

  const whileBusy = async (action: () => Promise<void>) => {
    hasWritten.current = true
    setIsBusy(true)
    setNotice(null)
    await action()
    setIsBusy(false)
  }

  const onSave = () =>
    whileBusy(async () => {
      if (!(await save(status))) return
      setNotice({
        kind: 'done',
        text: status === 'draft' ? 'Brouillon enregistré.' : 'Enregistré et visible en ligne.',
      })
    })

  const changeStatus = (next: 'active' | 'draft' | 'archived', done: string) =>
    whileBusy(async () => {
      // Publishing puts online what is on screen. The other two leave unsaved changes alone.
      const campaignId = next === 'active' ? await save(next) : id
      if (!campaignId) return

      const result = await post(`/api/interpellations/${campaignId}/status`, {
        body: JSON.stringify({ status: next }),
      })
      if ('error' in result) return showErrors(result.error, result.errors)
      setStatus(next)
      setErrors({})
      setNotice({ kind: 'done', text: done })
    })

  const step = STEPS.findIndex((candidate) => candidate.view === view)

  return (
    <>
      <div className="mx-auto max-w-[var(--container-max)] px-6 pt-5">
        <nav aria-label="Fil d'Ariane" className="mb-4 text-sm font-semibold text-gray">
          <Link href={dashboardPath(lang, organization.slug)} className="hover:text-ink">
            Mes mobilisations
          </Link>{' '}
          / {id ? savedForm.title : "Nouvelle campagne d'interpellation"}
        </nav>

        <div className="flex flex-wrap items-center gap-2.5">
          <StatusBadge status={status} />
          {status !== 'draft' && (
            <Link
              href={campaignPath(lang, organization.slug, slug)}
              target="_blank"
              className="text-sm font-semibold underline"
            >
              Voir la page publique
            </Link>
          )}
          <div className="ml-auto flex flex-wrap justify-end gap-2.5">
            <Button
              size="sm"
              variant="outline"
              onClick={() => goTo(view === 'preview' ? lastStep.current : 'preview')}
            >
              {view === 'preview' ? "Revenir à l'édition" : 'Aperçu'}
            </Button>
            {status !== 'draft' && (
              <Button
                size="sm"
                variant="outline"
                disabled={isBusy}
                onClick={() => changeStatus('draft', 'La campagne est de nouveau un brouillon.')}
              >
                Repasser en brouillon
              </Button>
            )}
            {(status === 'active' || status === 'upcoming') && (
              <Button
                size="sm"
                variant="outline"
                disabled={isBusy}
                onClick={() => changeStatus('archived', 'La campagne est archivée.')}
              >
                Archiver
              </Button>
            )}
            <Button size="sm" variant="yellow" disabled={isBusy} onClick={onSave}>
              {isBusy ? 'Un instant…' : 'Enregistrer'}
            </Button>
            {status !== 'active' && (
              <Button
                size="sm"
                disabled={isBusy}
                onClick={() => changeStatus('active', 'La campagne est publiée.')}
              >
                Publier
              </Button>
            )}
          </div>
        </div>

        {/* Always there: a live region added with its text is often not announced. */}
        <p role="status" className="mt-3 mb-0 min-h-6 text-sm font-bold">
          {notice?.kind === 'done' && notice.text}
          {!notice && isDirty && 'Modifications non enregistrées.'}
        </p>
        <p role="alert" className="m-0 text-sm font-bold text-destructive">
          {notice?.kind === 'error' && notice.text}
        </p>

        {step >= 0 && (
          <Progress
            value={step + 1}
            max={STEPS.length}
            aria-label={`Étape ${step + 1} sur ${STEPS.length}`}
            className="mt-3"
          >
            <ProgressTrack>
              <ProgressIndicator />
            </ProgressTrack>
          </Progress>
        )}
      </div>

      {/* Both steps stay mounted: the text editors would lose their undo history. */}
      <div inert={isBusy} className="mx-auto max-w-212 px-6 pt-10">
        {STEPS.map(({ view: name, title }) => (
          <section key={name} hidden={view !== name} aria-labelledby={`${name}-title`}>
            <Display
              as="h1"
              id={`${name}-title`}
              tabIndex={-1}
              className="mb-6 scroll-mt-40 text-h2 outline-none"
            >
              {title}
            </Display>
            {name === 'information' ? (
              <InformationStep
                form={form}
                errors={errors}
                onChange={change}
                photo={photo}
                onPhotoChange={changePhoto}
              />
            ) : (
              <ChannelsStep form={form} errors={errors} onChange={change} />
            )}
          </section>
        ))}
        {view === 'information' && (
          <div className="mt-10 flex justify-end">
            <Button onClick={() => goTo('channels')}>Continuer →</Button>
          </div>
        )}
        {view === 'channels' && (
          <div className="mt-10 flex justify-between">
            <Button variant="outline" onClick={() => goTo('information')}>
              ← Retour
            </Button>
          </div>
        )}
      </div>

      {view === 'preview' && (
        <section aria-labelledby="preview-title">
          <h1
            id="preview-title"
            tabIndex={-1}
            className="mx-auto max-w-[var(--container-max)] scroll-mt-40 px-6 text-base font-extrabold outline-none"
          >
            Aperçu de la page publique, avec vos modifications non enregistrées
          </h1>
          <CampaignPreview
            campaign={{ ...campaign, status }}
            form={form}
            photoUrl={photo.url}
            lang={lang}
          />
        </section>
      )}
    </>
  )
}
