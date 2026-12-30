import { describe, expect, it } from 'vitest'

import {
  EMPTY_CAMPAIGN_FORM,
  readCampaignForm,
  toCampaignForm,
  validateCampaignForm,
} from '@/lib/campaignForm'
import { cleanRichText, richTextLength } from '@/lib/richText'
import type { Interpellation } from '@/payload-types'

import { richText } from '../helpers/richText'

const text = (value: string, format = 0) => ({ type: 'text', text: value, format })
const doc = (...children: unknown[]) => ({ root: { type: 'root', children } })
const clean = (...children: unknown[]) => cleanRichText(doc(...children))!.root.children as any[] // eslint-disable-line @typescript-eslint/no-explicit-any

describe('rich text cleaning', () => {
  it('keeps bold and italic, and drops the other formats', () => {
    // 1 bold, 2 italic, 8 underline
    const [paragraph] = clean({ type: 'paragraph', children: [text('a', 1 | 2 | 8)] })
    expect(paragraph.children[0].format).toBe(1 | 2)
  })

  it('keeps the text of a block it does not allow', () => {
    const [block] = clean({ type: 'heading', tag: 'h1', children: [text('Titre')] })
    expect(block.type).toBe('paragraph')
    expect(block.children[0].text).toBe('Titre')
  })

  it('reads a link from either editor, and writes it for both', () => {
    const url = 'https://exemple.fr'
    const [{ children }] = clean({
      type: 'paragraph',
      children: [
        { type: 'link', fields: { url, newTab: true, linkType: 'custom' }, children: [text('a')] },
        { type: 'link', url, children: [text('b')] },
      ],
    })
    expect(children[0]).toMatchObject({ url, fields: { url, newTab: true } })
    expect(children[1]).toMatchObject({ url, fields: { url, newTab: false } })
  })

  it.each([
    'javascript:alert(1)',
    ' JaVaScRiPt:alert(1)',
    'java\nscript:alert(1)',
    'data:text/html,x',
  ])('drops the link but not the text of %j', (url) => {
    const [{ children }] = clean({
      type: 'paragraph',
      children: [{ type: 'link', fields: { url }, children: [text('cliquez')] }],
    })
    expect(children).toEqual([expect.objectContaining({ type: 'text', text: 'cliquez' })])
  })

  it('keeps nested lists and their numbering', () => {
    const item = (...children: unknown[]) => ({ type: 'listitem', children })
    const [list] = clean({
      type: 'list',
      listType: 'number',
      children: [
        item(text('a')),
        item({ type: 'list', listType: 'bullet', children: [item(text('b'))] }),
      ],
    })
    expect(list).toMatchObject({ tag: 'ol', children: [{ value: 1 }, { value: 2 }] })
    expect(list.children[1].children[0]).toMatchObject({ type: 'list', tag: 'ul' })
  })

  it('is null without text, so that an empty editor does not count as filled in', () => {
    expect(cleanRichText(doc({ type: 'paragraph', children: [text('  ')] }))).toBeNull()
    expect(cleanRichText('nope')).toBeNull()
  })

  it('counts the characters of every block', () => {
    expect(richTextLength(richText('abc', 'de'))).toBe(5)
  })
})

describe('campaign form', () => {
  const draft = { ...EMPTY_CAMPAIGN_FORM, title: 'Une campagne' }
  const complete = { ...draft, context: richText('Contexte'), demand: richText('Objectif') }

  it('only needs a name as a draft, and the context and the objective once public', () => {
    expect(validateCampaignForm(draft, 'draft')).toEqual({})
    for (const status of ['upcoming', 'active', 'archived'] as const) {
      expect(Object.keys(validateCampaignForm(draft, status))).toEqual(['context', 'demand'])
    }
    expect(validateCampaignForm(complete, 'active')).toEqual({})
    expect(validateCampaignForm({ ...complete, title: ' ' }, 'draft')).toHaveProperty('title')
  })

  it.each([
    ['title', 100, (n: number) => ({ title: 'a'.repeat(n) })],
    ['context', 500, (n: number) => ({ context: richText('a'.repeat(n)) })],
    ['stakes', 500, (n: number) => ({ stakes: richText('a'.repeat(n)) })],
    ['demand', 250, (n: number) => ({ demand: richText('a'.repeat(n)) })],
    [
      'messages.twitter.body',
      280,
      (n: number) => ({
        messages: [{ channelType: 'twitter' as const, subject: '', body: 'a'.repeat(n) }],
      }),
    ],
    [
      'timeline',
      4,
      (n: number) => ({
        timeline: Array.from({ length: n }, () => ({
          label: 'Vote',
          dateLabel: '',
          state: 'done' as const,
        })),
      }),
    ],
  ])('accepts %s up to %i and no more', (field, max, build) => {
    expect(validateCampaignForm({ ...draft, ...build(max) }, 'draft')).toEqual({})
    expect(validateCampaignForm({ ...draft, ...build(max + 1) }, 'draft')).toHaveProperty([field])
  })

  it('refuses a selected channel without a message, and a key date without a name', () => {
    const form = {
      ...draft,
      messages: [{ channelType: 'email' as const, subject: 'Objet', body: ' ' }],
      timeline: [{ label: '', dateLabel: 'Mars', state: 'done' as const }],
    }
    expect(Object.keys(validateCampaignForm(form, 'draft'))).toEqual([
      'timeline.0.label',
      'messages.email.body',
    ])
  })

  it('refuses a day that does not exist, and an end before the start', () => {
    const errors = (startDate: string, endDate: string) =>
      Object.keys(validateCampaignForm({ ...draft, startDate, endDate }, 'draft'))
    expect(errors('2027-02-31', '')).toEqual(['startDate'])
    expect(errors('0027-03-01', '')).toEqual(['startDate'])
    expect(errors('2027-03-02', '2027-03-01')).toEqual(['endDate'])
    expect(errors('2027-03-01', '2027-03-01')).toEqual([])
  })

  it('reads a stored date as the same day, whoever wrote it', () => {
    const day = (startDate: string) => toCampaignForm({ startDate } as Interpellation).startDate
    expect(day('2027-07-14T12:00:00.000Z')).toBe('2027-07-14')
    // Midnight in France, as the admin panel stores it.
    expect(day('2027-07-13T22:00:00.000Z')).toBe('2027-07-14')
  })

  it('survives any posted value', () => {
    for (const value of [null, 'x', [], { timeline: 'x', messages: [null, 1], title: 3 }]) {
      expect(readCampaignForm(value)).toEqual({ ...EMPTY_CAMPAIGN_FORM, messages: [] })
    }
  })
})
