import { useCallback, useMemo } from 'react'
import type { Dispatch, MutableRefObject, SetStateAction } from 'react'
import {
  applySheetStructureAction,
  type SheetContextMenuState,
  type SheetStructureAction,
} from '../../utils/sheetContextMenuState'
import {
  decreaseDecimalPlaces,
  increaseDecimalPlaces,
  selectedCellStyle,
  selectedRangeArea,
} from '../../utils/sheetSelection'
import { SHEET_INDEX } from '../../utils/sheetWorkbook'
import type { ScheduleSheetSerializeOptions, SheetWorkbookState } from './sheetEditorTypes'

interface UseSheetContextMenuActionsOptions {
  refreshWorkbook: () => void
  scheduleSelectionChromePatch: () => void
  scheduleSerialize: (options?: ScheduleSheetSerializeOptions) => void
  setSheetContextMenu: Dispatch<SetStateAction<SheetContextMenuState | null>>
  workbookRef: MutableRefObject<SheetWorkbookState | null>
}

type SheetWorkbookModel = SheetWorkbookState['model']
type WorkbookRef = MutableRefObject<SheetWorkbookState | null>
type FinishContextWorkbookMutation = (serializeOptions?: ScheduleSheetSerializeOptions) => void
type ApplySelectedStyle = (stylePath: string, value: string) => void

const STYLE_ONLY_SERIALIZE: ScheduleSheetSerializeOptions = { bodyRows: 'none' }

function withWorkbookModel(workbookRef: WorkbookRef, action: (model: SheetWorkbookModel) => void): void {
  const current = workbookRef.current
  if (current) action(current.model)
}

function freezeSelectedRows(model: SheetWorkbookModel): void {
  const { sheet, row } = model.getSelectedView()
  model.setFrozenRowsCount(sheet, row)
}

function freezeSelectedColumns(model: SheetWorkbookModel): void {
  const { sheet, column } = model.getSelectedView()
  model.setFrozenColumnsCount(sheet, column)
}

function clearSelectedFormatting(model: SheetWorkbookModel): void {
  const area = selectedRangeArea(model)
  model.rangeClearFormatting(
    area.sheet,
    area.row,
    area.column,
    area.row + area.height - 1,
    area.column + area.width - 1,
  )
}

function toggleSelectedWrapText(model: SheetWorkbookModel): void {
  const shouldWrap = selectedCellStyle(model).alignment?.wrap_text !== true
  model.updateRangeStyle(selectedRangeArea(model), 'alignment.wrap_text', String(shouldWrap))
}

function unfreezeColumns(model: SheetWorkbookModel): void {
  model.setFrozenColumnsCount(SHEET_INDEX, 0)
}

function unfreezeRows(model: SheetWorkbookModel): void {
  model.setFrozenRowsCount(SHEET_INDEX, 0)
}

function useFinishContextWorkbookMutation({
  refreshWorkbook,
  scheduleSelectionChromePatch,
  scheduleSerialize,
  setSheetContextMenu,
}: Omit<UseSheetContextMenuActionsOptions, 'workbookRef'>): FinishContextWorkbookMutation {
  return useCallback((serializeOptions: ScheduleSheetSerializeOptions = {}) => {
    refreshWorkbook()
    scheduleSelectionChromePatch()
    scheduleSerialize(serializeOptions)
    setSheetContextMenu(null)
  }, [refreshWorkbook, scheduleSelectionChromePatch, scheduleSerialize, setSheetContextMenu])
}

function useApplySelectedStyle({
  refreshWorkbook,
  scheduleSerialize,
  setSheetContextMenu,
  workbookRef,
}: Omit<UseSheetContextMenuActionsOptions, 'scheduleSelectionChromePatch'>): ApplySelectedStyle {
  return useCallback((stylePath: string, value: string) => {
    withWorkbookModel(workbookRef, (model) => {
      model.updateRangeStyle(selectedRangeArea(model), stylePath, value)
      refreshWorkbook()
      scheduleSerialize(STYLE_ONLY_SERIALIZE)
      setSheetContextMenu(null)
    })
  }, [refreshWorkbook, scheduleSerialize, setSheetContextMenu, workbookRef])
}

function useContextLayoutActions(workbookRef: WorkbookRef, finish: FinishContextWorkbookMutation) {
  return useMemo(() => {
    const mutate = (mutation: (model: SheetWorkbookModel) => void) => () => {
      withWorkbookModel(workbookRef, (model) => {
        mutation(model)
        finish(STYLE_ONLY_SERIALIZE)
      })
    }
    return {
      handleContextClearFormatting: mutate(clearSelectedFormatting),
      handleContextFreezeColumns: mutate(freezeSelectedColumns),
      handleContextFreezeRows: mutate(freezeSelectedRows),
      handleContextStructureAction: (action: SheetStructureAction) => {
        withWorkbookModel(workbookRef, (model) => {
          applySheetStructureAction(model, action)
          finish()
        })
      },
      handleContextToggleWrapText: mutate(toggleSelectedWrapText),
      handleContextUnfreezeColumns: mutate(unfreezeColumns),
      handleContextUnfreezeRows: mutate(unfreezeRows),
    }
  }, [finish, workbookRef])
}

function useContextStyleActions(workbookRef: WorkbookRef, applySelectedStyle: ApplySelectedStyle) {
  return useMemo(() => {
    const applyFromStyle = (stylePath: string, value: (model: SheetWorkbookModel) => string) => () => {
      withWorkbookModel(workbookRef, (model) => applySelectedStyle(stylePath, value(model)))
    }
    return {
      handleContextBold: applyFromStyle('font.b', (model) => String(!selectedCellStyle(model).font.b)),
      handleContextDecreaseDecimals: applyFromStyle('num_fmt', (model) => decreaseDecimalPlaces(selectedCellStyle(model).num_fmt)),
      handleContextIncreaseDecimals: applyFromStyle('num_fmt', (model) => increaseDecimalPlaces(selectedCellStyle(model).num_fmt)),
      handleContextItalic: applyFromStyle('font.i', (model) => String(!selectedCellStyle(model).font.i)),
      handleContextNumberFormat: (format: string) => applySelectedStyle('num_fmt', format),
    }
  }, [applySelectedStyle, workbookRef])
}

export function useSheetContextMenuActions(options: UseSheetContextMenuActionsOptions) {
  const finishContextWorkbookMutation = useFinishContextWorkbookMutation(options)
  const applySelectedStyle = useApplySelectedStyle(options)
  const layoutActions = useContextLayoutActions(options.workbookRef, finishContextWorkbookMutation)
  const styleActions = useContextStyleActions(options.workbookRef, applySelectedStyle)
  return { ...layoutActions, ...styleActions }
}
