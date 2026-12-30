import type { Interpellation } from '@/payload-types'

/**
 * The rich text the dashboard and the admin panel share: paragraphs, lists, links, bold and
 * italic. Same options as `src/fields/campaignRichText.ts`.
 */
export type RichTextNode = { type: string; children?: RichTextNode[]; [key: string]: unknown }

export type RichTextState = NonNullable<Interpellation['context']>

export const BOLD_AND_ITALIC = 1 | 2
const MAX_DEPTH = 30
const SAFE_PROTOCOLS = ['http:', 'https:', 'mailto:', 'tel:']

export const isSafeUrl = (url: string): boolean => {
  try {
    // The base lets relative links through, such as `/fr/respire`.
    return SAFE_PROTOCOLS.includes(new URL(url, 'https://relative.invalid').protocol)
  } catch {
    return false
  }
}

const isNode = (value: unknown): value is RichTextNode =>
  typeof value === 'object' && value !== null && 'type' in value

const integerOr = (value: unknown, fallback: number): number =>
  Number.isInteger(value) ? (value as number) : fallback

const childrenOf = (node: RichTextNode): RichTextNode[] =>
  Array.isArray(node.children) ? node.children.filter(isNode) : []

const element = (type: string, children: RichTextNode[], extra = {}): RichTextNode => ({
  type,
  children,
  direction: null,
  format: '',
  indent: 0,
  version: 1,
  ...extra,
})

const cleanLink = (node: RichTextNode, children: RichTextNode[]): RichTextNode[] => {
  // Payload keeps a link's data in `fields`, the dashboard's editor next to `type`.
  const fields = (node.fields ?? {}) as { url?: unknown; newTab?: unknown }
  const url = fields.url ?? node.url
  if (typeof url !== 'string' || !url || !isSafeUrl(url)) return children

  const newTab = fields.newTab === true || node.target === '_blank'
  return [
    element('link', children, {
      version: 3,
      fields: { linkType: 'custom', newTab, url },
      // Written twice so that both editors can open the same document.
      url,
      target: newTab ? '_blank' : null,
    }),
  ]
}

const cleanInline = (nodes: RichTextNode[], depth: number): RichTextNode[] =>
  depth > MAX_DEPTH
    ? []
    : nodes.flatMap((node) => {
        if (node.type === 'linebreak') return [{ type: 'linebreak', version: 1 }]
        if (typeof node.text === 'string') {
          const format = typeof node.format === 'number' ? node.format & BOLD_AND_ITALIC : 0
          const { text } = node
          return [{ type: 'text', text, format, detail: 0, mode: 'normal', style: '', version: 1 }]
        }
        const children = cleanInline(childrenOf(node), depth + 1)
        return node.type === 'link' || node.type === 'autolink'
          ? cleanLink(node, children)
          : children
      })

const cleanBlocks = (nodes: RichTextNode[], depth: number): RichTextNode[] =>
  depth > MAX_DEPTH
    ? []
    : nodes.map((node) => {
        if (node.type !== 'list') {
          return element('paragraph', cleanInline(childrenOf(node), depth + 1), {
            textFormat: 0,
            textStyle: '',
          })
        }
        const isNumbered = node.listType === 'number'
        return element('list', cleanItems(childrenOf(node), depth + 1), {
          listType: isNumbered ? 'number' : 'bullet',
          tag: isNumbered ? 'ol' : 'ul',
          start: integerOr(node.start, 1),
        })
      })

const cleanItems = (nodes: RichTextNode[], depth: number): RichTextNode[] =>
  nodes.map((node, index) => {
    const children = childrenOf(node)
    return element(
      'listitem',
      children.flatMap((child) =>
        child.type === 'list' ? cleanBlocks([child], depth + 1) : cleanInline([child], depth + 1),
      ),
      { value: integerOr(node.value, index + 1) },
    )
  })

const textLength = (nodes: RichTextNode[]): number =>
  nodes.reduce(
    (total, node) =>
      total + (typeof node.text === 'string' ? node.text.length : textLength(childrenOf(node))),
    0,
  )

/** How many characters a reader sees. */
export const richTextLength = (state: RichTextState | null): number =>
  state ? textLength(state.root.children as RichTextNode[]) : 0

const hasText = (nodes: RichTextNode[]): boolean =>
  nodes.some((node) =>
    typeof node.text === 'string' ? node.text.trim() !== '' : hasText(childrenOf(node)),
  )

/**
 * Rebuilds a document from what is allowed, and `null` when it holds no text. Never trust a
 * posted one as it is, and never open a stored one as it is: the dashboard's editor throws on
 * a node it does not know. Whatever is not allowed loses its formatting, not its text.
 */
export const cleanRichText = (value: unknown): RichTextState | null => {
  const root = (value as { root?: unknown } | null | undefined)?.root
  if (!isNode(root)) return null

  const children = cleanBlocks(childrenOf(root), 0)
  return hasText(children) ? ({ root: element('root', children) } as RichTextState) : null
}
