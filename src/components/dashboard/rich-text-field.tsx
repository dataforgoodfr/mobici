'use client'

import {
  $getSelection,
  $isRangeSelection,
  FORMAT_TEXT_COMMAND,
  TextNode,
} from '@payloadcms/richtext-lexical/lexical'
import {
  $isLinkNode,
  formatUrl,
  LinkNode,
  TOGGLE_LINK_COMMAND,
} from '@payloadcms/richtext-lexical/lexical/link'
import {
  $isListNode,
  INSERT_ORDERED_LIST_COMMAND,
  INSERT_UNORDERED_LIST_COMMAND,
  ListItemNode,
  ListNode,
  REMOVE_LIST_COMMAND,
} from '@payloadcms/richtext-lexical/lexical/list'
import { LexicalComposer } from '@payloadcms/richtext-lexical/lexical/react/LexicalComposer'
import { useLexicalComposerContext } from '@payloadcms/richtext-lexical/lexical/react/LexicalComposerContext'
import { ContentEditable } from '@payloadcms/richtext-lexical/lexical/react/LexicalContentEditable'
import { LexicalErrorBoundary } from '@payloadcms/richtext-lexical/lexical/react/LexicalErrorBoundary'
import { HistoryPlugin } from '@payloadcms/richtext-lexical/lexical/react/LexicalHistoryPlugin'
import { LinkPlugin } from '@payloadcms/richtext-lexical/lexical/react/LexicalLinkPlugin'
import { ListPlugin } from '@payloadcms/richtext-lexical/lexical/react/LexicalListPlugin'
import { OnChangePlugin } from '@payloadcms/richtext-lexical/lexical/react/LexicalOnChangePlugin'
import { RichTextPlugin } from '@payloadcms/richtext-lexical/lexical/react/LexicalRichTextPlugin'
import { $findMatchingParent } from '@payloadcms/richtext-lexical/lexical/utils'
import { Bold, Italic, Link, List, ListOrdered } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'

import { RICH_TEXT_CLASS } from '@/components/brand/rich-text'
import { CONTROL_CLASS } from '@/components/brand/text-field'
import type { FieldControlProps } from '@/components/dashboard/field'
import { Button } from '@/components/ui/button'
import { BOLD_AND_ITALIC, cleanRichText, isSafeUrl, type RichTextState } from '@/lib/richText'
import { cn } from '@/lib/utils'

const NODES = [ListNode, ListItemNode, LinkNode]

/** Stricter than the server: `LinkPlugin` also uses it to tell a pasted address from plain text. */
const isAddress = (url: string): boolean =>
  /^(https?:|mailto:|tel:|\/)\S+$/i.test(url) && isSafeUrl(url)

/** Writes the texts that `src/fields/campaignRichText.ts` allows. `initialValue` is read once. */
export function RichTextField({
  initialValue,
  onChange,
  placeholder,
  ...control
}: FieldControlProps & {
  initialValue: RichTextState | null
  onChange: (value: RichTextState | null) => void
  placeholder: string
}) {
  return (
    <LexicalComposer
      initialConfig={{
        namespace: 'campaign',
        nodes: NODES,
        editorState: initialValue ? JSON.stringify(initialValue) : undefined,
        onError: (error) => {
          throw error
        },
      }}
    >
      <div className="rounded-[var(--radius-sm)] border-[length:var(--bd-w)] border-ink bg-paper focus-within:outline-2 focus-within:outline-accent">
        <Toolbar editorId={control.id} />
        <div className="relative">
          <RichTextPlugin
            contentEditable={
              <ContentEditable
                {...control}
                aria-multiline
                className={cn(RICH_TEXT_CLASS, 'min-h-30 px-3.5 py-3 wrap-anywhere outline-none')}
              />
            }
            placeholder={
              <p className="pointer-events-none absolute top-0 left-0 m-0 px-3.5 py-3 text-gray opacity-70">
                {placeholder}
              </p>
            }
            ErrorBoundary={LexicalErrorBoundary}
          />
        </div>
      </div>
      <ListPlugin />
      <LinkPlugin validateUrl={isAddress} />
      <HistoryPlugin />
      <OnChangePlugin
        ignoreSelectionChange
        onChange={(state) => onChange(cleanRichText(state.toJSON()))}
      />
    </LexicalComposer>
  )
}

const IDLE = { bold: false, italic: false, list: '', url: '', hasSelection: false }

function Toolbar({ editorId }: { editorId: string }) {
  const [editor] = useLexicalComposerContext()
  const [active, setActive] = useState(IDLE)
  /** The address being typed, `null` when the link form is closed. */
  const [url, setUrl] = useState<string | null>(null)
  const [isInvalid, setIsInvalid] = useState(false)

  useEffect(
    () =>
      editor.registerUpdateListener(({ editorState }) =>
        editorState.read(() => {
          const selection = $getSelection()
          if (!$isRangeSelection(selection)) return setActive(IDLE)
          const node = selection.anchor.getNode()
          const list = $findMatchingParent(node, $isListNode)
          const link = $findMatchingParent(node, $isLinkNode)
          setActive({
            bold: selection.hasFormat('bold'),
            italic: selection.hasFormat('italic'),
            list: $isListNode(list) ? list.getListType() : '',
            url: $isLinkNode(link) ? link.getURL() : '',
            hasSelection: !selection.isCollapsed(),
          })
        }),
      ),
    [editor],
  )

  // Shortcuts and pasted text can bring formats that would be lost when saving.
  useEffect(
    () =>
      editor.registerNodeTransform(TextNode, (node) => {
        if (node.getFormat() & ~BOLD_AND_ITALIC) node.setFormat(node.getFormat() & BOLD_AND_ITALIC)
        if (node.getStyle()) node.setStyle('')
      }),
    [editor],
  )

  const setLink = (value: string | null) => {
    editor.dispatchCommand(TOGGLE_LINK_COMMAND, value)
    setUrl(null)
    editor.focus()
  }

  const applyUrl = () => {
    const formatted = formatUrl((url ?? '').trim())
    if (isAddress(formatted)) setLink(formatted)
    else setIsInvalid(true)
  }

  return (
    <div className="border-b-[length:var(--bd-w)] border-ink">
      <div role="toolbar" aria-label="Mise en forme" className="flex flex-wrap gap-1 p-1.5">
        <ToolbarButton
          label="Gras"
          pressed={active.bold}
          onClick={() => editor.dispatchCommand(FORMAT_TEXT_COMMAND, 'bold')}
        >
          <Bold size={16} aria-hidden />
        </ToolbarButton>
        <ToolbarButton
          label="Italique"
          pressed={active.italic}
          onClick={() => editor.dispatchCommand(FORMAT_TEXT_COMMAND, 'italic')}
        >
          <Italic size={16} aria-hidden />
        </ToolbarButton>
        <ToolbarButton
          label="Liste à puces"
          pressed={active.list === 'bullet'}
          onClick={() =>
            editor.dispatchCommand(
              active.list === 'bullet' ? REMOVE_LIST_COMMAND : INSERT_UNORDERED_LIST_COMMAND,
              undefined,
            )
          }
        >
          <List size={16} aria-hidden />
        </ToolbarButton>
        <ToolbarButton
          label="Liste numérotée"
          pressed={active.list === 'number'}
          onClick={() =>
            editor.dispatchCommand(
              active.list === 'number' ? REMOVE_LIST_COMMAND : INSERT_ORDERED_LIST_COMMAND,
              undefined,
            )
          }
        >
          <ListOrdered size={16} aria-hidden />
        </ToolbarButton>
        <ToolbarButton
          label="Lien"
          pressed={Boolean(active.url)}
          disabled={!active.hasSelection && !active.url}
          title="Sélectionnez du texte pour y mettre un lien"
          onClick={() => {
            setIsInvalid(false)
            setUrl(url === null ? active.url : null)
          }}
        >
          <Link size={16} aria-hidden />
        </ToolbarButton>
      </div>
      {url !== null && (
        <div className="flex flex-wrap items-center gap-2 px-1.5 pb-1.5">
          <input
            autoFocus
            aria-label="Adresse du lien"
            aria-invalid={isInvalid}
            aria-describedby={isInvalid ? `${editorId}-link-error` : undefined}
            placeholder="https://…"
            value={url}
            onChange={(event) => setUrl(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                // The focus goes back to the text, where this key would replace the selection.
                event.preventDefault()
                applyUrl()
              }
              if (event.key === 'Escape') setUrl(null)
            }}
            className={cn(CONTROL_CLASS, 'min-w-40 flex-1 py-1.5')}
          />
          <Button size="sm" onClick={applyUrl}>
            Appliquer
          </Button>
          {active.url && (
            <Button size="sm" variant="outline" onClick={() => setLink(null)}>
              Retirer le lien
            </Button>
          )}
          {isInvalid && (
            <p
              id={`${editorId}-link-error`}
              role="alert"
              className="m-0 w-full text-sm font-bold text-destructive"
            >
              Cette adresse n&apos;est pas valide.
            </p>
          )}
        </div>
      )}
    </div>
  )
}

function ToolbarButton({
  label,
  title = label,
  pressed,
  disabled,
  onClick,
  children,
}: {
  label: string
  title?: string
  pressed: boolean
  disabled?: boolean
  onClick: () => void
  children: ReactNode
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={pressed}
      title={title}
      disabled={disabled}
      // Keeps the focus, and so the selection, in the text.
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
      className="grid size-9 cursor-pointer place-items-center rounded-[var(--radius-sm)] text-ink hover:bg-ink-12 focus-visible:outline-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-40 aria-pressed:bg-ink aria-pressed:text-paper"
    >
      {children}
    </button>
  )
}
