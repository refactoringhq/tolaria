import { LinkToolbarExtension } from '@blocknote/core/extensions'
import {
  type FormattingToolbarProps,
  GridSuggestionMenuController,
  LinkToolbarController,
  SideMenuController,
  type SideMenuProps,
  SuggestionMenuController,
  type useCreateBlockNote,
} from '@blocknote/react'
import { useCallback } from 'react'
import type { AppLocale } from '../lib/i18n'
import { errorMessageIncludes } from '../utils/vaultErrors'
import type { SuggestionAction, useSuggestionMenuItems } from './singleEditorSuggestionItems'
import { TolariaFilePanelController } from './TolariaFilePanel'
import { TolariaLinkToolbar } from './TolariaLinkToolbar'
import { TolariaSlashMenu } from './TolariaSlashMenu'
import { TolariaTableHandlesController } from './TolariaTableHandles'
import { TolariaCollapsedHeadingsController, TolariaSideMenu } from './tolariaBlockNoteSideMenu'
import { TolariaFormattingToolbar, TolariaFormattingToolbarController } from './tolariaEditorFormatting'
import { WikilinkEditController } from './WikilinkEditController'
import { type WikilinkSuggestionItem, WikilinkSuggestionMenu } from './WikilinkSuggestionMenu'

type EditorInteractionControllersProps = ReturnType<typeof useSuggestionMenuItems> & {
  editor: ReturnType<typeof useCreateBlockNote>
  locale: AppLocale
  onToolbarMouseDown: (event: Pick<React.MouseEvent<HTMLElement>, 'target' | 'preventDefault'>) => void
  runEditorAction: (action: SuggestionAction) => void
  vaultPath?: string
}

type LinkToolbarElementLookup = {
  getLinkElementAtPos: (position: number) => HTMLAnchorElement | null
}

const guardedLinkToolbarExtensions = new WeakSet<LinkToolbarElementLookup>()

function isUnavailableEditorViewError(error: unknown) {
  return errorMessageIncludes(error, '[tiptap error]', 'editor view is not available')
}

function guardLinkToolbarElementLookup(extension: LinkToolbarElementLookup) {
  if (guardedLinkToolbarExtensions.has(extension)) return

  const getLinkElementAtPos = extension.getLinkElementAtPos.bind(extension)
  extension.getLinkElementAtPos = (position) => {
    try {
      return getLinkElementAtPos(position)
    } catch (error) {
      if (isUnavailableEditorViewError(error)) return null
      throw error
    }
  }
  guardedLinkToolbarExtensions.add(extension)
}

function TolariaLinkToolbarController({
  editor,
  ...props
}: React.ComponentProps<typeof LinkToolbarController> & Pick<EditorInteractionControllersProps, 'editor'>) {
  const extension = editor.getExtension?.(LinkToolbarExtension)
  if (extension) guardLinkToolbarElementLookup(extension)

  return <LinkToolbarController {...props} />
}

function EditorToolbarControllers({
  editor,
  locale,
  onToolbarMouseDown,
  vaultPath,
}: Pick<EditorInteractionControllersProps, 'editor' | 'locale' | 'onToolbarMouseDown' | 'vaultPath'>) {
  const sideMenu = useCallback((props: SideMenuProps) => <TolariaSideMenu {...props} locale={locale} />, [locale])
  const formattingToolbar = useCallback(
    (props: FormattingToolbarProps) => (
      <TolariaFormattingToolbar {...props} locale={locale} vaultPath={vaultPath} />
    ),
    [locale, vaultPath],
  )
  const linkToolbar = useCallback(
    (props: React.ComponentProps<typeof TolariaLinkToolbar>) => (
      <TolariaLinkToolbar {...props} vaultPath={vaultPath} />
    ),
    [vaultPath],
  )
  const floatingUIOptions = { elementProps: { onMouseDownCapture: onToolbarMouseDown } }

  return (
    <>
      <TolariaCollapsedHeadingsController />
      <SideMenuController sideMenu={sideMenu} />
      <TolariaFormattingToolbarController
        formattingToolbar={formattingToolbar}
        floatingUIOptions={floatingUIOptions}
      />
      <TolariaLinkToolbarController
        editor={editor}
        linkToolbar={linkToolbar}
        floatingUIOptions={floatingUIOptions}
      />
      <WikilinkEditController locale={locale} />
      <TolariaFilePanelController />
      <TolariaTableHandlesController locale={locale} />
    </>
  )
}

function EditorSuggestionControllers({
  getAtWikilinkItems,
  getEmojiItems,
  getSlashMenuItems,
  getWikilinkItems,
  runEditorAction,
}: Pick<
  EditorInteractionControllersProps,
  'getAtWikilinkItems' | 'getEmojiItems' | 'getSlashMenuItems' | 'getWikilinkItems' | 'runEditorAction'
>) {
  const handleItemClick = useCallback(
    (item: WikilinkSuggestionItem) => runEditorAction(item.onItemClick),
    [runEditorAction],
  )

  return (
    <>
      <SuggestionMenuController
        triggerCharacter="/"
        getItems={getSlashMenuItems}
        suggestionMenuComponent={TolariaSlashMenu}
      />
      <GridSuggestionMenuController triggerCharacter=":" columns={10} minQueryLength={1} getItems={getEmojiItems} />
      <SuggestionMenuController
        triggerCharacter="[["
        getItems={getWikilinkItems}
        suggestionMenuComponent={WikilinkSuggestionMenu}
        onItemClick={handleItemClick}
      />
      <SuggestionMenuController
        triggerCharacter="@"
        getItems={getAtWikilinkItems}
        suggestionMenuComponent={WikilinkSuggestionMenu}
        onItemClick={handleItemClick}
      />
    </>
  )
}

export function EditorInteractionControllers(props: EditorInteractionControllersProps) {
  return (
    <>
      <EditorToolbarControllers {...props} />
      <EditorSuggestionControllers {...props} />
    </>
  )
}
