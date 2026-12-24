import { InlineWikilinkEditorField, InlineWikilinkPaletteLayout } from './InlineWikilinkParts'
import { InlineWikilinkSuggestionMenu } from './InlineWikilinkSuggestionMenu'
import {
  handleInlineCompositionEnd,
  handleInlineCompositionStart,
  handleInlineCompositionUpdate,
  handleInlineDrop,
  handleInlineInput,
  handleInlineKeyDown,
  handleInlinePaste,
  cutSelectedContent,
} from './inlineWikilinkInputHandlers'
import { useInlineWikilinkInputController, type InlineWikilinkInputProps } from './useInlineWikilinkInputController'

export { UNSUPPORTED_INLINE_PASTE_MESSAGE } from './useInlineWikilinkInputController'

type InlineWikilinkController = ReturnType<typeof useInlineWikilinkInputController>

type InlineWikilinkViewProps = {
  options: InlineWikilinkInputProps
  controller: InlineWikilinkController
}

function InlineWikilinkEditor({ options, controller }: InlineWikilinkViewProps) {
  const { ctx, core } = controller
  const { dataTestId = 'agent-input' } = options
  return (
    <InlineWikilinkEditorField
      key={core.renderVersion}
      value={options.value}
      placeholder={options.placeholder}
      disabled={ctx.disabled}
      inputRef={core.selection.setCombinedRef}
      dataTestId={dataTestId}
      placeholderClassName={options.placeholderClassName}
      editorClassName={options.editorClassName}
      editorStyle={options.editorStyle}
      onCompositionEnd={(compositionEditor) => handleInlineCompositionEnd(ctx, compositionEditor)}
      onCompositionStart={() => handleInlineCompositionStart(ctx)}
      onCompositionUpdate={() => handleInlineCompositionUpdate(ctx)}
      onInput={() => handleInlineInput(ctx)}
      onKeyDown={(event) => handleInlineKeyDown(ctx, event)}
      onCut={(event) => cutSelectedContent(ctx, event)}
      onDrop={(event) => handleInlineDrop(ctx, event)}
      onPaste={(event) => handleInlinePaste(ctx, event)}
      onSelectionChange={core.selection.syncSelectionRange}
      segments={core.segments}
      typeEntryMap={core.typeEntryMap}
    />
  )
}

export function InlineWikilinkInput(options: InlineWikilinkInputProps) {
  const controller = useInlineWikilinkInputController(options)
  const { suggestionListVariant = 'floating', suggestionEmptyLabel = 'No matching notes' } = options
  const { suggestionsState, core } = controller
  const editor = <InlineWikilinkEditor options={options} controller={controller} />
  const suggestionList = (
    <InlineWikilinkSuggestionMenu
      suggestions={suggestionsState.suggestions}
      selectedSuggestionIndex={suggestionsState.selectedSuggestionIndex}
      setSuggestionIndex={suggestionsState.setSuggestionIndex}
      selectSuggestion={suggestionsState.selectSuggestion}
      typeEntryMap={core.typeEntryMap}
      suggestionListVariant={suggestionListVariant}
      suggestionEmptyLabel={suggestionEmptyLabel}
    />
  )
  if (suggestionListVariant === 'palette') {
    return (
      <InlineWikilinkPaletteLayout
        header={options.paletteHeader}
        editor={editor}
        suggestionList={suggestionList}
        emptyState={options.paletteEmptyState}
        footer={options.paletteFooter}
      />
    )
  }
  return (
    <div className="relative">
      {editor}
      {suggestionList}
    </div>
  )
}
