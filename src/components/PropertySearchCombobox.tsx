import { CaretUpDown, Check } from '@phosphor-icons/react'
import type { CSSProperties, ReactNode, RefObject } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { cn } from '@/lib/utils'
import {
  handleComboboxOpenChange,
  handleComboboxSearchChange,
  handleComboboxSearchKeyDown,
  handleComboboxTriggerKeyDown,
  selectComboboxOption,
  usePropertySearchCombobox,
  type PropertySearchComboboxConfig,
  type PropertySearchComboboxState,
} from './usePropertySearchCombobox'

export type PropertySearchComboboxProps<T> = PropertySearchComboboxConfig<T> & {
  triggerLabel?: string
  triggerClassName: string
  triggerStyle: CSSProperties
  triggerContent: ReactNode
  searchLabel: string
  searchTestId: string
  emptyLabel: string
  getOptionKey: (option: T) => string
  isOptionSelected: (option: T) => boolean
  renderOption: (option: T) => ReactNode
}

type ComboboxPartProps<T> = {
  props: PropertySearchComboboxProps<T>
  state: PropertySearchComboboxState<T>
}

function ComboboxTrigger<T>({ props, state, rootRef }: ComboboxPartProps<T> & { rootRef: RefObject<HTMLButtonElement | null> }) {
  return (
    <PopoverTrigger asChild>
      <Button
        ref={rootRef}
        type="button"
        variant="ghost"
        size="sm"
        role="combobox"
        aria-label={props.triggerLabel}
        aria-controls={state.listboxId}
        aria-expanded={state.open}
        aria-haspopup="listbox"
        className={props.triggerClassName}
        style={props.triggerStyle}
        onKeyDown={(event) => handleComboboxTriggerKeyDown(state, event)}
      >
        {props.triggerContent}
        <CaretUpDown size={14} aria-hidden="true" />
      </Button>
    </PopoverTrigger>
  )
}

function ComboboxOption<T>({ props, state, option, index }: ComboboxPartProps<T> & { option: T; index: number }) {
  const selected = props.isOptionSelected(option)
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      role="option"
      aria-selected={selected}
      data-index={index}
      className={cn(
        'h-auto w-full justify-between px-2 py-1.5 text-left font-normal',
        index === state.highlightedIndex && 'bg-muted',
      )}
      onMouseEnter={() => state.setHighlightedIndex(index)}
      onClick={() => selectComboboxOption(state, option)}
    >
      {props.renderOption(option)}
      {selected ? <Check size={14} aria-hidden="true" /> : null}
    </Button>
  )
}

function ComboboxOptionList<T>({ props, state, listRef }: ComboboxPartProps<T> & { listRef: RefObject<HTMLDivElement | null> }) {
  return (
    <div ref={listRef} className="max-h-60 overflow-y-auto p-1">
      {state.options.length === 0 ? (
        <div className="px-2 py-6 text-center text-sm text-muted-foreground">{props.emptyLabel}</div>
      ) : (
        <div id={state.listboxId} role="listbox">
          {state.options.map((option, index) => (
            <ComboboxOption key={props.getOptionKey(option)} props={props} state={state} option={option} index={index} />
          ))}
        </div>
      )}
    </div>
  )
}

/** Popover combobox with a search field, shared by the type and workspace property rows. */
export function PropertySearchCombobox<T>(props: PropertySearchComboboxProps<T>) {
  const { state, rootRef, inputRef, listRef } = usePropertySearchCombobox<T>(props)
  return (
    <Popover open={state.open} onOpenChange={(nextOpen) => handleComboboxOpenChange(state, nextOpen)}>
      <ComboboxTrigger props={props} state={state} rootRef={rootRef} />
      <PopoverContent
        align="start"
        side="left"
        sideOffset={4}
        className="overflow-hidden p-1"
        style={{ width: state.contentWidth }}
        onOpenAutoFocus={(event) => event.preventDefault()}
        onCloseAutoFocus={(event) => event.preventDefault()}
      >
        <div className="border-b border-border p-1">
          <Input
            ref={inputRef}
            value={state.query}
            placeholder={props.searchLabel}
            autoComplete="off"
            aria-label={props.searchLabel}
            className="h-8 text-sm"
            data-testid={props.searchTestId}
            onChange={(event) => handleComboboxSearchChange(state, event.target.value)}
            onKeyDown={(event) => handleComboboxSearchKeyDown(state, event, listRef)}
          />
        </div>
        <ComboboxOptionList props={props} state={state} listRef={listRef} />
      </PopoverContent>
    </Popover>
  )
}
