import { describe, expect, it } from 'vitest'

import { organizationColorCss, validateOrganizationColor } from '@/lib/organizationColor'

describe('validateOrganizationColor', () => {
  it.each([undefined, null, '', '#e8542b', '#2563EB', '#2ca25f', '#b91c1c', '#111111'])(
    'accepts %s',
    (color) => {
      expect(validateOrganizationColor(color)).toBe(true)
    },
  )

  it.each(['#f4c542', '#8fd14f', '#ffffff'])('refuses %s, too light', (color) => {
    expect(validateOrganizationColor(color)).toMatch(/Too light/)
  })

  it.each(['#fff', 'red', 'red;}</style>'])('refuses %s, not a hex colour', (color) => {
    expect(validateOrganizationColor(color)).toMatch(/hex colour/)
  })
})

describe('organizationColorCss', () => {
  it('sets the variable for a valid colour', () => {
    expect(organizationColorCss('#2563eb')).toBe(':root{--org-accent:#2563eb}')
  })

  it.each([undefined, '#f4c542', 'red;}</style>'])(
    'emits nothing for %s, so the CSS fallback applies',
    (color) => {
      expect(organizationColorCss(color)).toBe('')
    },
  )
})
