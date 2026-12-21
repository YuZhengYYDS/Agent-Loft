export const LOFT_EDITOR_SAVE_DIRTY_FILES_EVENT = 'loft:editor-save-dirty-files'
export const LOFT_EDITOR_PREPARE_HOT_EXIT_EVENT = 'loft:editor-prepare-hot-exit'

export type EditorSaveDirtyFilesDetail = {
  claim: () => void
  resolve: () => void
  reject: (message: string) => void
}

export type EditorPrepareHotExitDetail = EditorSaveDirtyFilesDetail
