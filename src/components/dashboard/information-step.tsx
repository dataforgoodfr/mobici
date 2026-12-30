import { CONTROL_CLASS } from '@/components/brand/text-field'
import { Field, FieldError } from '@/components/dashboard/field'
import { PhotoField, type Photo } from '@/components/dashboard/photo-field'
import { RichTextField } from '@/components/dashboard/rich-text-field'
import { Button } from '@/components/ui/button'
import {
  KEY_DATE_STATES,
  type CampaignForm,
  type CampaignFormErrors,
  type KeyDate,
} from '@/lib/campaignForm'
import {
  MAX_CAMPAIGN_TITLE_LENGTH,
  MAX_CONTEXT_LENGTH,
  MAX_DEMAND_LENGTH,
  MAX_KEY_DATES,
  MAX_STAKES_LENGTH,
} from '@/lib/limits'
import { richTextLength } from '@/lib/richText'

const TEXTS = [
  {
    name: 'context',
    label: 'Contexte',
    optional: false,
    max: MAX_CONTEXT_LENGTH,
    placeholder: 'Que se passe-t-il actuellement ?',
    help: 'Expliquez la situation actuelle et les éléments qui motivent cette campagne.',
  },
  {
    name: 'stakes',
    label: 'Enjeux',
    optional: true,
    max: MAX_STAKES_LENGTH,
    placeholder: 'Pourquoi ce sujet est-il important ?',
    help: "Présentez les principaux enjeux et expliquez pourquoi il est nécessaire d'agir.",
  },
  {
    name: 'demand',
    label: 'Objectif',
    optional: false,
    max: MAX_DEMAND_LENGTH,
    placeholder: "Ex : Obtenir l'interdiction de l'utilisation des pesticides les plus dangereux",
    help: 'Résumez le·s changement·s concret·s que vous souhaitez obtenir grâce à cette campagne.',
  },
] as const

const STATE_LABEL: Record<KeyDate['state'], string> = {
  done: 'Passée',
  current: 'En cours',
  upcoming: 'À venir',
}

export function InformationStep({
  form,
  errors,
  onChange,
  photo,
  onPhotoChange,
}: {
  form: CampaignForm
  errors: CampaignFormErrors
  onChange: (changes: Partial<CampaignForm>) => void
  photo: Photo
  onPhotoChange: (photo: Photo) => void
}) {
  const { timeline } = form
  const changeDate = (index: number, changes: Partial<KeyDate>) =>
    onChange({
      timeline: timeline.map((row, position) =>
        position === index ? { ...row, ...changes } : row,
      ),
    })

  return (
    <div className="flex flex-col gap-8">
      <Field
        id="title"
        label="Nom"
        help="Choisissez un nom de campagne court, clair et facilement identifiable par les citoyen·nes."
        error={errors.title}
        length={form.title.trim().length}
        max={MAX_CAMPAIGN_TITLE_LENGTH}
      >
        {(control) => (
          <input
            {...control}
            value={form.title}
            onChange={(event) => onChange({ title: event.target.value })}
            placeholder="Ex : Omnibus Pesticides, non à la dérégulation dans l'Union Européenne"
            className={CONTROL_CLASS}
          />
        )}
      </Field>

      {TEXTS.map(({ name, placeholder, ...field }) => (
        <Field
          key={name}
          id={name}
          {...field}
          error={errors[name]}
          length={richTextLength(form[name])}
        >
          {(control) => (
            <RichTextField
              {...control}
              initialValue={form[name]}
              placeholder={placeholder}
              onChange={(value) => onChange({ [name]: value })}
            />
          )}
        </Field>
      ))}

      <fieldset className="m-0 border-0 p-0">
        <legend className="mb-1.5 text-sm font-extrabold">
          Dates de la campagne <span className="font-semibold text-gray">(optionnel)</span>
        </legend>
        <p className="mt-0 mb-3 text-xs font-semibold text-gray">
          Affichées sur la page de la campagne. Elles ne l&apos;ouvrent et ne la ferment pas.
        </p>
        <div className="flex flex-wrap gap-4">
          {(['startDate', 'endDate'] as const).map((name) => (
            <Field
              key={name}
              id={name}
              label={name === 'startDate' ? 'Début' : 'Fin'}
              error={errors[name]}
            >
              {(control) => (
                <input
                  {...control}
                  type="date"
                  value={form[name]}
                  onChange={(event) => onChange({ [name]: event.target.value })}
                  className={CONTROL_CLASS}
                />
              )}
            </Field>
          ))}
        </div>
      </fieldset>

      <fieldset className="m-0 border-0 p-0">
        <legend className="mb-1.5 text-sm font-extrabold">
          Dates clés <span className="font-semibold text-gray">(optionnel)</span>
        </legend>
        <p className="mt-0 mb-3 text-xs font-semibold text-gray">
          Ajoutez les dates importantes liées à votre campagne : vote parlementaire, consultation
          publique, échéance réglementaire, etc. La timeline est limitée à {MAX_KEY_DATES} dates
          clés maximum.
        </p>
        <div className="flex flex-col gap-4">
          {timeline.map((row, index) => (
            <div
              key={index}
              role="group"
              aria-label={`Date clé ${index + 1}`}
              className="grid items-start gap-3 rounded-[var(--radius)] border-[length:var(--bd-w)] border-ink p-4 sm:grid-cols-[2fr_1fr_1fr]"
            >
              <Field
                id={`timeline-${index}-label`}
                label="Nom de la date"
                error={errors[`timeline.${index}.label`]}
              >
                {(control) => (
                  <input
                    {...control}
                    value={row.label}
                    onChange={(event) => changeDate(index, { label: event.target.value })}
                    placeholder="Ex : Vote en commission"
                    className={CONTROL_CLASS}
                  />
                )}
              </Field>
              <Field
                id={`timeline-${index}-date`}
                label="Date"
                error={errors[`timeline.${index}.dateLabel`]}
              >
                {(control) => (
                  <input
                    {...control}
                    value={row.dateLabel}
                    onChange={(event) => changeDate(index, { dateLabel: event.target.value })}
                    placeholder="Ex : Mars 2027"
                    className={CONTROL_CLASS}
                  />
                )}
              </Field>
              <Field id={`timeline-${index}-state`} label="Statut">
                {(control) => (
                  <select
                    {...control}
                    value={row.state}
                    onChange={(event) =>
                      changeDate(index, { state: event.target.value as KeyDate['state'] })
                    }
                    className={CONTROL_CLASS}
                  >
                    {KEY_DATE_STATES.map((state) => (
                      <option key={state} value={state}>
                        {STATE_LABEL[state]}
                      </option>
                    ))}
                  </select>
                )}
              </Field>
              <Button
                size="sm"
                variant="outline"
                className="justify-self-start"
                aria-label={`Supprimer la date clé ${index + 1}`}
                onClick={() =>
                  onChange({ timeline: timeline.filter((_, position) => position !== index) })
                }
              >
                Supprimer
              </Button>
            </div>
          ))}
          <FieldError>{errors.timeline}</FieldError>
          <Button
            size="sm"
            variant="outline"
            className="self-start"
            disabled={timeline.length >= MAX_KEY_DATES}
            onClick={() =>
              onChange({ timeline: [...timeline, { label: '', dateLabel: '', state: 'upcoming' }] })
            }
          >
            + Ajouter une date clé
          </Button>
        </div>
      </fieldset>

      <fieldset className="m-0 border-0 p-0">
        <legend className="mb-1.5 text-sm font-extrabold">
          Visuel <span className="font-semibold text-gray">(optionnel)</span>
        </legend>
        <p className="mt-0 mb-3 text-xs font-semibold text-gray">
          Importez un visuel facilement identifiable pour illustrer la campagne.
        </p>
        <PhotoField photo={photo} onChange={onPhotoChange} error={errors.photo} />
      </fieldset>
    </div>
  )
}
