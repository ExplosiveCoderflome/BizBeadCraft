import { useMemo } from 'react'
import {
  ArrowLeft,
  Check,
  ChevronDown,
  Download,
  Eraser,
  FileImage,
  Grid3X3,
  Hand,
  ImagePlus,
  MapPin,
  PanelRight,
  PanelRightClose,
  PanelRightOpen,
  PaintBucket,
  Pencil,
  Redo2,
  Rotate3d,
  Scan,
  Save,
  Sparkles,
  Undo2,
  Upload,
  WandSparkles,
} from 'lucide-react'
import {
  Button,
  EmptyState,
  IconButton,
  Progress,
  Select,
  Slider,
  StatusBadge,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Tooltip,
} from '@bead/design-system'
import { countBeads, countColors, getRelativePatternCoordinate } from '@bead/pattern-core'
import { basicPalette, getPaletteColor } from '@bead/palette'
import { useI18n } from '../i18n/useI18n'
import {
  loadMockProject,
  useWorkspaceStore,
  type SaveStatus,
  type ToolId,
} from '../state/workbench'
import { PreviewSurface } from './PreviewSurface'
import {
  ConversionMobileActions,
  ConversionMobileSheet,
  ConversionSettingsPanel,
  ConversionWorkspace,
} from './ConversionWorkspace'

const tools: Array<{ id: ToolId; label: string; icon: typeof Upload }> = [
  { id: 'import', label: '导入', icon: Upload },
  { id: 'convert', label: '转换', icon: WandSparkles },
  { id: 'edit', label: '编辑', icon: Pencil },
  { id: 'preview', label: '预览', icon: Rotate3d },
  { id: 'export', label: '导出', icon: Download },
]

function SaveIndicator({ status }: { status: SaveStatus }) {
  const { t } = useI18n()
  const labels: Record<SaveStatus, string> = {
    saved: t('status.saved'),
    saving: t('status.saving'),
    error: t('status.error'),
    unsaved: t('status.unsaved'),
  }
  const tones: Record<SaveStatus, 'success' | 'warning' | 'danger' | 'neutral'> = {
    saved: 'success',
    saving: 'warning',
    error: 'danger',
    unsaved: 'neutral',
  }
  return (
    <StatusBadge tone={tones[status]}>
      {status === 'saved' ? <Check size={13} /> : null}
      {labels[status]}
    </StatusBadge>
  )
}

function ProjectHeader() {
  const { t } = useI18n()
  const projectName = useWorkspaceStore((state) => state.projectName)
  const saveStatus = useWorkspaceStore((state) => state.saveStatus)
  const setSaveStatus = useWorkspaceStore((state) => state.setSaveStatus)
  const setMobileSheetOpen = useWorkspaceStore((state) => state.setMobileSheetOpen)
  const setMobileSheetMode = useWorkspaceStore((state) => state.setMobileSheetMode)
  const undo = useWorkspaceStore((state) => state.undo)
  const redo = useWorkspaceStore((state) => state.redo)
  const canUndo = useWorkspaceStore((state) => state.canUndo)
  const canRedo = useWorkspaceStore((state) => state.canRedo)
  return (
    <header className="workspace-header">
      <div className="header-project">
        <IconButton label="返回项目列表">
          <ArrowLeft size={17} />
        </IconButton>
        <div className="project-title">
          <strong>{projectName}</strong>
          <span>{t('app.subtitle')}</span>
        </div>
      </div>
      <div className="header-actions">
        <div className="history-actions">
          <Tooltip label={t('edit.undo')}>
            <IconButton disabled={!canUndo} label={t('edit.undo')} onClick={undo}>
              <Undo2 size={17} />
            </IconButton>
          </Tooltip>
          <Tooltip label={t('edit.redo')}>
            <IconButton disabled={!canRedo} label={t('edit.redo')} onClick={redo}>
              <Redo2 size={17} />
            </IconButton>
          </Tooltip>
        </div>
        <SaveIndicator status={saveStatus} />
        <Button
          className="desktop-action"
          size="sm"
          variant="secondary"
          onClick={() => {
            setSaveStatus('saving')
            window.setTimeout(() => setSaveStatus('saved'), 450)
          }}
        >
          <Save size={15} />
          {t('action.save')}
        </Button>
        <Button
          size="sm"
          onClick={() => {
            setMobileSheetMode('export')
            setMobileSheetOpen(true)
          }}
        >
          <Download size={15} />
          {t('action.export')}
        </Button>
      </div>
    </header>
  )
}

function ToolRail() {
  const activeTool = useWorkspaceStore((state) => state.activeTool)
  const setActiveTool = useWorkspaceStore((state) => state.setActiveTool)
  const { t } = useI18n()
  return (
    <nav aria-label="工作台步骤" className="tool-rail">
      <div className="rail-label">工作流</div>
      {tools.map(({ id, icon: Icon }) => {
        const label = t(`tool.${id}` as Parameters<typeof t>[0])
        return (
          <button
            aria-current={activeTool === id ? 'step' : undefined}
            className="tool-rail-item"
            data-active={activeTool === id}
            key={id}
            onClick={() => {
              setActiveTool(id)
            }}
          >
            <Icon size={18} />
            <span>{label}</span>
          </button>
        )
      })}
      <div className="rail-bottom">
        <StatusBadge tone="neutral">M1</StatusBadge>
      </div>
    </nav>
  )
}

function CanvasToolbar() {
  const pattern = useWorkspaceStore((state) => state.pattern)
  const mode = useWorkspaceStore((state) => state.mode)
  const setMode = useWorkspaceStore((state) => state.setMode)
  const editMode = useWorkspaceStore((state) => state.editMode)
  const setEditMode = useWorkspaceStore((state) => state.setEditMode)
  const setViewport = useWorkspaceStore((state) => state.setViewport)
  const rightPanelOpen = useWorkspaceStore((state) => state.rightPanelOpen)
  const toggleRightPanel = useWorkspaceStore((state) => state.toggleRightPanel)
  const { t } = useI18n()
  return (
    <div className="canvas-toolbar">
      <Tabs value={mode} onValueChange={(value) => setMode(value as '2d' | '3d')}>
        <TabsList>
          <TabsTrigger value="2d">
            <Grid3X3 size={15} />
            {t('view.2d')}
          </TabsTrigger>
          <TabsTrigger value="3d">
            <Rotate3d size={15} />
            {t('view.3d')}
          </TabsTrigger>
        </TabsList>
        <TabsContent value="2d" />
        <TabsContent value="3d" />
      </Tabs>
      <div className="canvas-actions">
        {pattern && mode === '2d' ? (
          <div className="edit-tool-actions">
            <Tooltip label={t('edit.paint')}>
              <IconButton
                aria-pressed={editMode === 'paint'}
                data-active={editMode === 'paint'}
                label={t('edit.paint')}
                onClick={() => setEditMode('paint')}
              >
                <Pencil size={17} />
              </IconButton>
            </Tooltip>
            <Tooltip label={t('edit.fill')}>
              <IconButton
                aria-pressed={editMode === 'fill'}
                data-active={editMode === 'fill'}
                label={t('edit.fill')}
                onClick={() => setEditMode('fill')}
              >
                <PaintBucket size={17} />
              </IconButton>
            </Tooltip>
            <Tooltip label={t('edit.erase')}>
              <IconButton
                aria-pressed={editMode === 'erase'}
                data-active={editMode === 'erase'}
                label={t('edit.erase')}
                onClick={() => setEditMode('erase')}
              >
                <Eraser size={17} />
              </IconButton>
            </Tooltip>
            <Tooltip label={t('edit.pan')}>
              <IconButton
                aria-pressed={editMode === 'pan'}
                data-active={editMode === 'pan'}
                label={t('edit.pan')}
                onClick={() => setEditMode('pan')}
              >
                <Hand size={17} />
              </IconButton>
            </Tooltip>
            <Tooltip label="设置制作起点">
              <IconButton
                aria-pressed={editMode === 'start'}
                data-active={editMode === 'start'}
                label="设置制作起点"
                onClick={() => setEditMode('start')}
              >
                <MapPin size={17} />
              </IconButton>
            </Tooltip>
            <Tooltip label={t('edit.resetView')}>
              <IconButton label={t('edit.resetView')} onClick={() => setViewport(null)}>
                <Scan size={17} />
              </IconButton>
            </Tooltip>
          </div>
        ) : null}
        <Tooltip label={rightPanelOpen ? '收起属性面板' : '打开属性面板'}>
          <IconButton
            label={rightPanelOpen ? '收起属性面板' : '打开属性面板'}
            onClick={toggleRightPanel}
          >
            {rightPanelOpen ? <PanelRightClose size={17} /> : <PanelRightOpen size={17} />}
          </IconButton>
        </Tooltip>
      </div>
    </div>
  )
}

function PalettePanel() {
  const pattern = useWorkspaceStore((state) => state.pattern)
  const selectedColorId = useWorkspaceStore((state) => state.selectedColorId)
  const setSelectedColorId = useWorkspaceStore((state) => state.setSelectedColorId)
  const { t } = useI18n()
  const colorCounts = useMemo(
    () => (pattern ? countColors(pattern) : new Map<number, number>()),
    [pattern],
  )
  return (
    <section className="property-section">
      <div className="section-heading">
        <div>
          <span className="eyebrow">PALETTE</span>
          <h2>{t('panel.materials')}</h2>
        </div>
        <PanelRight size={16} />
      </div>
      <div className="palette-list">
        {basicPalette.map((color) => (
          <button
            aria-label={`${color.displayName}，${colorCounts.get(color.id) ?? 0} 颗`}
            className="palette-swatch"
            data-selected={selectedColorId === color.id}
            key={color.id}
            onClick={() => setSelectedColorId(color.id)}
          >
            <span className="swatch-color" style={{ background: color.hex }} />
            <span className="swatch-info">
              <strong>{color.displayName}</strong>
              <small>{color.brandCode}</small>
            </span>
            <span className="swatch-count">{colorCounts.get(color.id) ?? 0}</span>
          </button>
        ))}
      </div>
    </section>
  )
}

function PropertiesPanel() {
  const pattern = useWorkspaceStore((state) => state.pattern)
  const selectedColorId = useWorkspaceStore((state) => state.selectedColorId)
  const selectedCellIndex = useWorkspaceStore((state) => state.selectedCellIndex)
  const ironingLevel = useWorkspaceStore((state) => state.ironingLevel)
  const setIroningLevel = useWorkspaceStore((state) => state.setIroningLevel)
  const applyCommand = useWorkspaceStore((state) => state.applyCommand)
  const startPointHint = useWorkspaceStore((state) => state.startPointHint)
  const { t } = useI18n()
  const beadTotal = pattern ? countBeads(pattern) : 0
  const colorTotal = pattern ? countColors(pattern).size : 0
  const relativeCoordinate =
    pattern && selectedCellIndex !== null
      ? getRelativePatternCoordinate(pattern, selectedCellIndex)
      : null
  return (
    <aside className="properties-panel">
      <Tabs defaultValue="properties">
        <TabsList>
          <TabsTrigger value="properties">{t('panel.properties')}</TabsTrigger>
          <TabsTrigger value="materials">{t('panel.materials')}</TabsTrigger>
          <TabsTrigger value="preview">{t('panel.preview')}</TabsTrigger>
        </TabsList>
        <TabsContent className="tab-panel-content" value="properties">
          <div className="property-section">
            <div className="section-heading">
              <div>
                <span className="eyebrow">PROJECT</span>
                <h2>{t('panel.properties')}</h2>
              </div>
              <ChevronDown size={16} />
            </div>
            <div className="summary-grid">
              <div>
                <span>{t('summary.size')}</span>
                <strong>{pattern ? `${pattern.width} × ${pattern.height}` : '—'}</strong>
              </div>
              <div>
                <span>{t('summary.total')}</span>
                <strong>{beadTotal || '—'}</strong>
              </div>
              <div>
                <span>{t('summary.colors')}</span>
                <strong>{colorTotal || '—'}</strong>
              </div>
              <div>
                <span>{t('summary.selection')}</span>
                <strong>
                  {pattern
                    ? `${getPaletteColor(selectedColorId)?.displayName ?? '—'}`
                    : t('selection.none')}
                </strong>
              </div>
            </div>
          </div>
          <div className="property-section start-point-settings">
            <div className="section-heading">
              <div>
                <span className="eyebrow">BUILD ORIGIN</span>
                <h2>制作起点</h2>
              </div>
              <MapPin size={16} />
            </div>
            {pattern?.startPoint ? (
              <>
                <div className="start-point-summary">
                  <span>当前起点</span>
                  <strong>
                    第 {Math.floor(pattern.startPoint.index / pattern.width) + 1} 行，第{' '}
                    {(pattern.startPoint.index % pattern.width) + 1} 列
                  </strong>
                  {relativeCoordinate ? (
                    <span>
                      当前选择相对坐标：第 {relativeCoordinate.row} 行，第{' '}
                      {relativeCoordinate.column} 列
                    </span>
                  ) : null}
                </div>
                <div className="field-stack">
                  <Select
                    label="横向坐标"
                    onValueChange={(horizontalDirection) =>
                      applyCommand({
                        type: 'set-start-point',
                        startPoint: {
                          ...pattern.startPoint!,
                          horizontalDirection: horizontalDirection as 'left' | 'right',
                        },
                      })
                    }
                    options={[
                      { value: 'right', label: '向右增长' },
                      { value: 'left', label: '向左增长' },
                    ]}
                    value={pattern.startPoint.horizontalDirection}
                  />
                  <Select
                    label="纵向坐标"
                    onValueChange={(verticalDirection) =>
                      applyCommand({
                        type: 'set-start-point',
                        startPoint: {
                          ...pattern.startPoint!,
                          verticalDirection: verticalDirection as 'up' | 'down',
                        },
                      })
                    }
                    options={[
                      { value: 'down', label: '向下增长' },
                      { value: 'up', label: '向上增长' },
                    ]}
                    value={pattern.startPoint.verticalDirection}
                  />
                </div>
                <Button
                  onClick={() => applyCommand({ type: 'clear-start-point' })}
                  size="sm"
                  variant="secondary"
                >
                  清除制作起点
                </Button>
              </>
            ) : (
              <p className="start-point-empty">
                选择工具栏中的“设置制作起点”，再点击一个已有豆格。
              </p>
            )}
            {startPointHint ? (
              <p className="start-point-hint" role="status">
                {startPointHint}
              </p>
            ) : null}
          </div>
          <div className="property-section">
            <div className="field-stack">
              <Select
                label={t('field.palette')}
                value="basic"
                onValueChange={() => undefined}
                options={[
                  {
                    value: 'basic',
                    label: t('value.palette', { count: basicPalette.length }),
                  },
                ]}
              />
              <Select
                label={t('field.board')}
                value="29"
                onValueChange={() => undefined}
                options={[{ value: '29', label: t('value.board') }]}
              />
              <Select
                label={t('field.material')}
                value="plastic"
                onValueChange={() => undefined}
                options={[{ value: 'plastic', label: t('value.plastic') }]}
              />
            </div>
          </div>
          <div className="property-section">
            <Slider
              label={t('field.ironing')}
              valueLabel={
                ironingLevel === 0 ? '未熨烫' : ironingLevel < 0.5 ? '轻熨' : t('value.standard')
              }
              min={0}
              max={1}
              step={0.01}
              value={[ironingLevel]}
              onValueChange={([value]) => setIroningLevel(value)}
            />
          </div>
        </TabsContent>
        <TabsContent className="tab-panel-content" value="materials">
          <PalettePanel />
        </TabsContent>
        <TabsContent className="tab-panel-content" value="preview">
          <div className="preview-settings">
            <StatusBadge tone="warning">模拟预览</StatusBadge>
            <p>熨烫程度和材质是 M0 的交互占位，真实模型将在 M2 接入。</p>
            <Progress value={62} label="预览准备度" />
          </div>
        </TabsContent>
      </Tabs>
    </aside>
  )
}

function MobileSheet() {
  const open = useWorkspaceStore((state) => state.mobileSheetOpen)
  const setOpen = useWorkspaceStore((state) => state.setMobileSheetOpen)
  const mode = useWorkspaceStore((state) => state.mobileSheetMode)
  const { t } = useI18n()
  if (!open) return null
  return (
    <div className="mobile-sheet-backdrop" role="presentation" onClick={() => setOpen(false)}>
      <section
        aria-label={mode === 'properties' ? '属性' : t('action.export')}
        className="mobile-sheet"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="sheet-handle" />
        {mode === 'properties' ? (
          <>
            <div className="section-heading">
              <div>
                <span className="eyebrow">PROJECT</span>
                <h2>属性</h2>
              </div>
              <IconButton label={t('action.close')} onClick={() => setOpen(false)}>
                ×
              </IconButton>
            </div>
            <PropertiesPanel />
          </>
        ) : (
          <>
            <div className="section-heading">
              <div>
                <span className="eyebrow">EXPORT</span>
                <h2>{t('action.export')}</h2>
              </div>
              <IconButton label={t('action.close')} onClick={() => setOpen(false)}>
                ×
              </IconButton>
            </div>
            <Button>
              <FileImage size={16} />
              导出 PNG 图纸
            </Button>
            <Button variant="secondary">
              <Download size={16} />
              导出 PDF 清单
            </Button>
          </>
        )}
      </section>
    </div>
  )
}

export function Workspace() {
  const pattern = useWorkspaceStore((state) => state.pattern)
  const rightPanelOpen = useWorkspaceStore((state) => state.rightPanelOpen)
  const activeTool = useWorkspaceStore((state) => state.activeTool)
  const setMobileSheetOpen = useWorkspaceStore((state) => state.setMobileSheetOpen)
  const setMobileSheetMode = useWorkspaceStore((state) => state.setMobileSheetMode)
  const setActiveTool = useWorkspaceStore((state) => state.setActiveTool)
  const { t } = useI18n()
  const conversionActive = activeTool === 'import' || activeTool === 'convert'
  return (
    <div className="workspace-shell">
      <ProjectHeader />
      <div className="workspace-body">
        <ToolRail />
        <main className="workspace-main">
          {conversionActive ? (
            <ConversionWorkspace />
          ) : (
            <>
              <CanvasToolbar />
              {pattern ? (
                <PreviewSurface pattern={pattern} />
              ) : (
                <EmptyState
                  icon={<ImagePlus size={30} />}
                  title={t('empty.title')}
                  description={t('empty.description')}
                  action={
                    <div className="empty-actions">
                      <Button onClick={loadMockProject}>
                        <Sparkles size={16} />
                        {t('action.openExample')}
                      </Button>
                      <Button variant="secondary" onClick={() => setActiveTool('import')}>
                        <Upload size={16} />
                        {t('action.import')}
                      </Button>
                    </div>
                  }
                />
              )}
              <footer className="workspace-footer">
                <span>
                  <span className="status-dot" />
                  {t('footer.ready')}
                </span>
                <span>
                  {pattern
                    ? `${pattern.width} × ${pattern.height} · ${countBeads(pattern)} 颗豆`
                    : t('footer.mock')}
                </span>
              </footer>
            </>
          )}
        </main>
        {rightPanelOpen ? (
          conversionActive ? (
            <ConversionSettingsPanel />
          ) : (
            <PropertiesPanel />
          )
        ) : null}
      </div>
      {conversionActive ? (
        <ConversionMobileActions />
      ) : (
        <div className="mobile-bottom-bar">
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              setMobileSheetMode('properties')
              setMobileSheetOpen(true)
            }}
          >
            <PanelRight size={16} />
            属性
          </Button>
          <Button size="sm" variant="ghost" onClick={loadMockProject}>
            <Sparkles size={16} />
            示例
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              setMobileSheetMode('export')
              setMobileSheetOpen(true)
            }}
          >
            <Download size={16} />
            导出
          </Button>
        </div>
      )}
      {conversionActive ? <ConversionMobileSheet /> : <MobileSheet />}
    </div>
  )
}
