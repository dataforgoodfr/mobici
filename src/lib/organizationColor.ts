/** WCAG AA for large text and buttons. mobici's own orange is at 3.6. */
const MIN_CONTRAST = 3

const luminance = (hex: string): number => {
  const [r, g, b] = [1, 3, 5].map((start) => {
    const c = parseInt(hex.slice(start, start + 2), 16) / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/**
 * Contrast is measured against white: the colour is used as text on white cards
 * and as a background under white text.
 */
export const validateOrganizationColor = (value: string | null | undefined): true | string => {
  if (!value) return true
  if (!/^#[0-9a-f]{6}$/i.test(value)) return 'Must be a hex colour such as #0f7a5a'

  const contrast = 1.05 / (luminance(value) + 0.05)
  return contrast >= MIN_CONTRAST || 'Too light to be readable on the site: pick a darker shade'
}

/**
 * Validated again here: a colour saved before the contrast rule existed falls
 * back to mobici's, and nothing but a hex colour reaches the CSS.
 */
export const organizationColorCss = (color?: string): string =>
  color && validateOrganizationColor(color) === true ? `:root{--org-accent:${color}}` : ''
