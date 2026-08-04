import { Box, Grid3X3, Rotate3d } from 'lucide-react'
import { EmptyState } from '@bead/design-system'
import type { Pattern } from '@bead/pattern-core'
import { PatternPixiCanvas } from './PatternPixiCanvas'
import { useI18n } from '../i18n/useI18n'
import { useWorkspaceStore } from '../state/workbench'

export function PreviewSurface({ pattern }: { pattern: Pattern | null }) {
  const { t } = useI18n()
  const mode = useWorkspaceStore((state) => state.mode)
  if (!pattern) {
    return (
      <EmptyState
        icon={<Grid3X3 size={28} />}
        title={t('workspace.canvasEmpty')}
        description={t('workspace.canvasHint')}
      />
    )
  }

  if (mode === '2d') {
    return (
      <div className="canvas-surface canvas-surface-2d">
        <PatternPixiCanvas pattern={pattern} />
      </div>
    )
  }

  return (
    <div className="canvas-surface canvas-surface-3d">
      <div className="preview-placeholder" role="img" aria-label={t('workspace.mock3d')}>
        <div className="preview-placeholder-orbit">
          <Box size={36} strokeWidth={1.5} />
        </div>
        <strong>{t('workspace.mock3d')}</strong>
        <span>{t('workspace.mock3dHint')}</span>
        <span className="preview-placeholder-control">
          <Rotate3d size={14} /> 可旋转预览容器
        </span>
      </div>
    </div>
  )
}
