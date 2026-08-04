import { create } from 'zustand'
import {
  applyPatternCommand,
  createMockPattern,
  type Pattern,
  type PatternCommand,
} from '@bead/pattern-core'
import type { PatternViewport } from '@bead/rendering'

export type SaveStatus = 'saved' | 'saving' | 'error' | 'unsaved'
export type ToolId = 'import' | 'convert' | 'edit' | 'preview' | 'export'
export type EditMode = 'paint' | 'fill' | 'erase' | 'pan' | 'start'

type ProjectSlice = {
  projectName: string
  saveStatus: SaveStatus
  setProjectName: (projectName: string) => void
  setSaveStatus: (saveStatus: SaveStatus) => void
}

type PatternSlice = {
  pattern: Pattern | null
  selectedColorId: number
  selectedCellIndex: number | null
  undoStack: Pattern[]
  redoStack: Pattern[]
  loadPattern: (pattern: Pattern, projectName?: string) => void
  clearPattern: () => void
  setSelectedColorId: (selectedColorId: number) => void
  setSelectedCellIndex: (selectedCellIndex: number | null) => void
  applyCommand: (command: PatternCommand) => void
  undo: () => void
  redo: () => void
  canUndo: boolean
  canRedo: boolean
}

type PreviewSlice = {
  mode: '2d' | '3d'
  ironingLevel: number
  material: 'plastic'
  setMode: (mode: '2d' | '3d') => void
  setIroningLevel: (ironingLevel: number) => void
}

type UiSlice = {
  activeTool: ToolId
  rightPanelOpen: boolean
  mobileSheetOpen: boolean
  mobileSheetMode: 'properties' | 'export'
  editMode: EditMode
  viewport: PatternViewport | null
  startPointHint: string
  setActiveTool: (activeTool: ToolId) => void
  toggleRightPanel: () => void
  setMobileSheetOpen: (mobileSheetOpen: boolean) => void
  setMobileSheetMode: (mobileSheetMode: 'properties' | 'export') => void
  setEditMode: (editMode: EditMode) => void
  setViewport: (viewport: PatternViewport | null) => void
  setStartPointHint: (startPointHint: string) => void
}

export type WorkspaceState = ProjectSlice & PatternSlice & PreviewSlice & UiSlice

export const useWorkspaceStore = create<WorkspaceState>((set) => ({
  projectName: '未命名项目',
  saveStatus: 'saved',
  setProjectName: (projectName) => set({ projectName, saveStatus: 'unsaved' }),
  setSaveStatus: (saveStatus) => set({ saveStatus }),
  pattern: null,
  selectedColorId: 1,
  selectedCellIndex: null,
  undoStack: [] as Pattern[],
  redoStack: [] as Pattern[],
  canUndo: false,
  canRedo: false,
  loadPattern: (pattern, projectName = '晨光小屋 · 示例项目') =>
    set({
      pattern,
      projectName,
      saveStatus: 'unsaved',
      activeTool: 'edit',
      selectedCellIndex: null,
      undoStack: [],
      redoStack: [],
      canUndo: false,
      canRedo: false,
      viewport: null,
      startPointHint: '',
    }),
  clearPattern: () =>
    set({
      pattern: null,
      projectName: '未命名项目',
      saveStatus: 'saved',
      selectedCellIndex: null,
      undoStack: [],
      redoStack: [],
      canUndo: false,
      canRedo: false,
      viewport: null,
      startPointHint: '',
    }),
  setSelectedColorId: (selectedColorId) => set({ selectedColorId }),
  setSelectedCellIndex: (selectedCellIndex) => set({ selectedCellIndex }),
  applyCommand: (command) =>
    set((state) => {
      if (!state.pattern) return state
      const selectedCellIndex =
        command.type === 'set-cell'
          ? command.index
          : command.type === 'set-start-point'
            ? command.startPoint.index
            : state.selectedCellIndex
      return {
        pattern: applyPatternCommand(state.pattern, command),
        saveStatus: 'unsaved',
        selectedCellIndex,
        undoStack: [...state.undoStack.slice(-49), state.pattern],
        redoStack: [],
        canUndo: true,
        canRedo: false,
      }
    }),
  undo: () =>
    set((state) => {
      const previous = state.undoStack.at(-1)
      if (!state.pattern || !previous) return state
      const undoStack = state.undoStack.slice(0, -1)
      const redoStack = [state.pattern, ...state.redoStack]
      return {
        pattern: previous,
        undoStack,
        redoStack,
        canUndo: undoStack.length > 0,
        canRedo: true,
        saveStatus: 'unsaved',
      }
    }),
  redo: () =>
    set((state) => {
      const next = state.redoStack[0]
      if (!state.pattern || !next) return state
      const undoStack = [...state.undoStack.slice(-49), state.pattern]
      const redoStack = state.redoStack.slice(1)
      return {
        pattern: next,
        undoStack,
        redoStack,
        canUndo: true,
        canRedo: redoStack.length > 0,
        saveStatus: 'unsaved',
      }
    }),
  mode: '2d',
  ironingLevel: 0,
  material: 'plastic',
  setMode: (mode) => set({ mode }),
  setIroningLevel: (ironingLevel) => set({ ironingLevel }),
  activeTool: 'edit',
  rightPanelOpen: true,
  mobileSheetOpen: false,
  mobileSheetMode: 'export',
  editMode: 'paint',
  viewport: null,
  startPointHint: '',
  setActiveTool: (activeTool) => set({ activeTool }),
  toggleRightPanel: () => set((state) => ({ rightPanelOpen: !state.rightPanelOpen })),
  setMobileSheetOpen: (mobileSheetOpen) => set({ mobileSheetOpen }),
  setMobileSheetMode: (mobileSheetMode) => set({ mobileSheetMode }),
  setEditMode: (editMode) => set({ editMode }),
  setViewport: (viewport) => set({ viewport }),
  setStartPointHint: (startPointHint) => set({ startPointHint }),
}))

export function loadMockProject(): void {
  useWorkspaceStore.getState().loadPattern(createMockPattern())
}
