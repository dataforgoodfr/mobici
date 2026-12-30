import { useRef } from 'react'

import { ChannelIcon, channelLabel } from '@/components/brand/channel-icon'
import { CONTROL_CLASS } from '@/components/brand/text-field'
import { Field } from '@/components/dashboard/field'
import { CHANNEL_TYPES, type ChannelType } from '@/fields/channels'
import {
  maxMessageLength,
  type CampaignForm,
  type CampaignFormErrors,
  type ChannelMessage,
} from '@/lib/campaignForm'
import { cn } from '@/lib/utils'

export function ChannelsStep({
  form,
  errors,
  onChange,
}: {
  form: CampaignForm
  errors: CampaignFormErrors
  onChange: (changes: Partial<CampaignForm>) => void
}) {
  const { messages } = form
  /** Unselected by mistake, a channel comes back with its message. */
  const unselected = useRef<Partial<Record<ChannelType, ChannelMessage>>>({})

  const toggle = (channelType: ChannelType) => {
    const message = messages.find((row) => row.channelType === channelType)
    if (message) {
      unselected.current[channelType] = message
      onChange({ messages: messages.filter((row) => row !== message) })
    } else {
      const added = unselected.current[channelType] ?? { channelType, subject: '', body: '' }
      onChange({ messages: [...messages, added] })
    }
  }

  return (
    <>
      <p className="mt-0 mb-6 font-semibold">
        Sélectionnez les canaux d&apos;interpellation disponibles pour cette campagne. Rédigez
        ensuite le message type que les citoyen·nes pourront envoyer.
      </p>
      <p className="mt-0 mb-6 text-sm text-gray">
        {'{firstName}, {lastName}, {role} et {handle}'} sont remplacés par le prénom, le nom, la
        fonction et le compte de la personne interpellée.
      </p>
      <div className="grid items-start gap-[var(--gap)] sm:grid-cols-2">
        {CHANNEL_TYPES.map((channelType) => {
          const message = messages.find((row) => row.channelType === channelType)
          const change = (changes: Partial<ChannelMessage>) =>
            onChange({
              messages: messages.map((row) => (row === message ? { ...row, ...changes } : row)),
            })

          return (
            <div
              key={channelType}
              role="group"
              aria-label={channelLabel(channelType)}
              className={cn(
                'flex min-w-0 flex-col gap-4 rounded-[var(--radius)] border-[length:var(--bd-w)] border-ink p-4',
                message ? 'bg-card' : 'bg-paper',
              )}
            >
              <label className="flex cursor-pointer items-center gap-2.5 font-extrabold">
                <ChannelIcon type={channelType} size={18} />
                {channelLabel(channelType)}
                <input
                  type="checkbox"
                  checked={Boolean(message)}
                  onChange={() => toggle(channelType)}
                  className="ml-auto size-5 accent-accent"
                />
              </label>
              {message && channelType === 'email' && (
                <Field
                  id="message-email-subject"
                  label="Objet"
                  optional
                  error={errors['messages.email.subject']}
                >
                  {(control) => (
                    <input
                      {...control}
                      value={message.subject}
                      onChange={(event) => change({ subject: event.target.value })}
                      className={CONTROL_CLASS}
                    />
                  )}
                </Field>
              )}
              {message && (
                <Field
                  id={`message-${channelType}-body`}
                  label="Message"
                  error={errors[`messages.${channelType}.body`]}
                  length={message.body.trim().length}
                  max={maxMessageLength(channelType)}
                >
                  {(control) => (
                    <textarea
                      {...control}
                      rows={6}
                      value={message.body}
                      onChange={(event) => change({ body: event.target.value })}
                      className={cn(CONTROL_CLASS, 'resize-y')}
                    />
                  )}
                </Field>
              )}
            </div>
          )
        })}
      </div>
    </>
  )
}
