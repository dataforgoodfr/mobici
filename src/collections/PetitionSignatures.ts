import type { CollectionBeforeValidateHook, CollectionConfig } from 'payload'
import { ValidationError } from 'payload'

import { isAdmin, nobody } from '@/access'
import { decrementSignatureCounter, incrementSignatureCounter } from '@/hooks/counters'
import { MAX_ANSWER_LENGTH, MAX_CITY_LENGTH } from '@/lib/limits'
import { toId } from '@/lib/relations'

/**
 * "Une même adresse email = une seule signature par pétition". Since a citizen is
 * keyed by a unique email, uniqueness on (petition, citizen) is the same rule.
 * The unique index below is what guarantees it; this hook only gives the clear
 * message in the normal, non-concurrent case.
 */
const oneSignaturePerCitizen: CollectionBeforeValidateHook = async ({
  data,
  operation,
  originalDoc,
  req,
}) => {
  if (operation !== 'create') return data

  const petition = toId(data?.petition ?? originalDoc?.petition)
  const citizen = toId(data?.citizen ?? originalDoc?.citizen)

  if (petition === undefined || citizen === undefined) return data

  const { totalDocs } = await req.payload.count({
    collection: 'petition-signatures',
    where: {
      and: [{ petition: { equals: petition } }, { citizen: { equals: citizen } }],
    },
    req,
  })

  if (totalDocs > 0) {
    throw new ValidationError(
      {
        collection: 'petition-signatures',
        errors: [{ path: 'citizen', message: 'This citizen has already signed this petition.' }],
      },
      req.t,
    )
  }

  return data
}

export const PetitionSignatures: CollectionConfig = {
  slug: 'petition-signatures',
  labels: { singular: 'Petition signature', plural: 'Petition signatures' },
  admin: {
    useAsTitle: 'id',
    defaultColumns: ['citizen', 'petition', 'city', 'createdAt'],
    group: 'Citizens',
  },
  access: {
    // The public « Dernières signatures » list is served by the
    // /api/petitions/:id/recent-signatures endpoint, which exposes only
    // pseudo + city + date. Opening `read` here would expose citizen emails.
    read: isAdmin,
    // Written only by `createSignature()`; REST would trust a body-supplied `citizen`.
    create: nobody,
    update: nobody,
    delete: isAdmin,
  },
  // A concurrent duplicate gets past the hook and is refused here, as a
  // ValidationError whose `path` is "petition_id, citizen_id" (not "citizen"), or
  // null if Postgres does not write its error details in English.
  indexes: [{ fields: ['petition', 'citizen'], unique: true }],
  hooks: {
    beforeValidate: [oneSignaturePerCitizen],
    afterChange: [incrementSignatureCounter],
    afterDelete: [decrementSignatureCounter],
  },
  fields: [
    {
      name: 'citizen',
      type: 'relationship',
      relationTo: 'accounts',
      required: true,
      index: true,
    },
    {
      name: 'petition',
      type: 'relationship',
      relationTo: 'petitions',
      required: true,
      index: true,
    },
    {
      name: 'city',
      type: 'text',
      maxLength: MAX_CITY_LENGTH,
      admin: {
        description: 'Optional, shown on the public signature list. Asked on the signing form.',
      },
    },
    {
      name: 'responses',
      type: 'array',
      labels: { singular: 'Answer', plural: 'Responses' },
      fields: [
        {
          // Snapshot of the label as shown — not localized. See
          // InterpellationSubmissions.feedback[].label for the rationale.
          name: 'label',
          type: 'text',
          required: true,
        },
        {
          name: 'value',
          type: 'textarea',
          maxLength: MAX_ANSWER_LENGTH,
        },
      ],
    },
  ],
}
