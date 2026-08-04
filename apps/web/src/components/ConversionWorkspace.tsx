import { useRef, type DragEvent } from 'react'
import {
  Brush,
  ChevronDown,
  Download,
  Eraser,
  Eye,
  ImagePlus,
  LockKeyhole,
  MousePointer2,
  PanelRight,
  Redo2,
  RotateCcw,
  Sparkles,
  Undo2,
  UnlockKeyhole,
  Upload,
  WandSparkles,
  X,
} from 'lucide-react'
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  IconButton,
  Input,
  Progress,
  Select,
  Slider,
  StatusBadge,
} from '@bead/design-system'
import { basicPalette } from '@bead/palette'
import { useI18n } from '../i18n/useI18n'
import { useConversionStore } from '../state/conversion'
import { useWorkspaceStore } from '../state/workbench'
import { BackgroundMaskPreview, CropPreview, PixelPreview } from './ImportPreview'

function useRequestApply() {
  const pattern = useWorkspaceStore((state) => state.pattern)
  const applyAsPattern = useConversionStore((state) => state.applyAsPattern)
  const setReplacementOpen = useConversionStore((state) => state.setReplacementOpen)
  return () => {
    if (pattern) setReplacementOpen(true)
    else void applyAsPattern()
  }
}

function FilePicker({ compact = false }: { compact?: boolean }) {
  const inputRef = useRef<HTMLInputElement>(null)
  const selectFile = useConversionStore((state) => state.selectFile)
  const { t } = useI18n()
  const acceptFile = (file?: File) => {
    if (file) selectFile(file)
  }
  return (
    <>
      <input
        accept="image/png,image/jpeg,image/webp"
        className="visually-hidden"
        onChange={(event) => acceptFile(event.target.files?.[0])}
        ref={inputRef}
        type="file"
      />
      {compact ? (
        <Button onClick={() => inputRef.current?.click()} size="sm" variant="secondary">
          <ImagePlus size={16} />
          {t('import.chooseFile')}
        </Button>
      ) : (
        <button
          className="conversion-dropzone"
          onClick={() => inputRef.current?.click()}
          onDragOver={(event) => event.preventDefault()}
          onDrop={(event: DragEvent<HTMLButtonElement>) => {
            event.preventDefault()
            acceptFile(event.dataTransfer.files[0])
          }}
          type="button"
        >
          <Upload size={34} strokeWidth={1.5} />
          <strong>{t('import.noFile')}</strong>
          <span>{t('import.fileHint')}</span>
          <span className="conversion-dropzone-action">{t('import.chooseFile')}</span>
        </button>
      )}
    </>
  )
}

function PreviewComparison() {
  const sourceUrl = useConversionStore((state) => state.sourceUrl)
  const preparedImage = useConversionStore((state) => state.preparedImage)
  const originalPreparedImage = useConversionStore((state) => state.originalPreparedImage)
  const backgroundMask = useConversionStore((state) => state.backgroundMask)
  const backgroundEditing = useConversionStore((state) => state.backgroundEditing)
  const backgroundView = useConversionStore((state) => state.backgroundView)
  const maskTool = useConversionStore((state) => state.maskTool)
  const applyMaskStroke = useConversionStore((state) => state.applyMaskStroke)
  const applyBackgroundPicker = useConversionStore((state) => state.applyBackgroundPicker)
  const width = useConversionStore((state) => Number(state.width))
  const height = useConversionStore((state) => Number(state.height))
  const fit = useConversionStore((state) => state.fit)
  const crop = useConversionStore((state) => state.crop)
  const setCrop = useConversionStore((state) => state.setCrop)
  const previewPattern = useConversionStore((state) => state.previewPattern)
  const showCompositionGuides = useConversionStore((state) => state.showCompositionGuides)
  const showPixelGrid = useConversionStore((state) => state.showPixelGrid)
  const status = useConversionStore((state) => state.status)
  const mobilePreview = useConversionStore((state) => state.mobilePreview)
  const setMobilePreview = useConversionStore((state) => state.setMobilePreview)
  const { t } = useI18n()
  if (!sourceUrl || !preparedImage || !Number.isFinite(width) || !Number.isFinite(height)) {
    return (
      <div className="conversion-preparing" role="status">
        <Progress label={t('import.preparing')} value={30} />
        <strong>{t('import.preparing')}</strong>
      </div>
    )
  }
  const frameWidth = `${Math.min(1, width / height) * 100}%`
  return (
    <div className="conversion-preview-comparison" data-mobile-preview={mobilePreview}>
      <div className="import-preview-tabs" role="tablist">
        {!backgroundEditing ? (
          <button
            aria-selected={mobilePreview === 'source'}
            onClick={() => setMobilePreview('source')}
            role="tab"
            type="button"
          >
            {t('import.sourcePreview')}
          </button>
        ) : null}
        {backgroundMask ? (
          <button
            aria-selected={mobilePreview === 'background'}
            onClick={() => setMobilePreview('background')}
            role="tab"
            type="button"
          >
            背景
          </button>
        ) : null}
        <button
          aria-selected={mobilePreview === 'pixels'}
          onClick={() => setMobilePreview('pixels')}
          role="tab"
          type="button"
        >
          {t('import.pixelPreview')}
        </button>
      </div>
      {!backgroundEditing ? (
        <figure data-preview="source">
          <figcaption>{t('import.sourcePreview')}</figcaption>
          <div
            className="conversion-preview-frame"
            style={{ aspectRatio: `${width} / ${height}`, width: frameWidth }}
          >
            <CropPreview
              crop={crop}
              fit={fit}
              height={height}
              onCropChange={setCrop}
              showGuides={showCompositionGuides}
              sourceHeight={preparedImage.height}
              sourceImage={backgroundMask ? preparedImage : undefined}
              sourceUrl={sourceUrl}
              sourceWidth={preparedImage.width}
              width={width}
            />
          </div>
        </figure>
      ) : null}
      {backgroundEditing && backgroundMask && originalPreparedImage ? (
        <figure data-preview="background">
          <figcaption>背景遮罩编辑</figcaption>
          <div className="conversion-preview-frame background-preview-frame">
            <BackgroundMaskPreview
              image={originalPreparedImage}
              mask={backgroundMask}
              onPick={applyBackgroundPicker}
              onStroke={applyMaskStroke}
              processedImage={preparedImage}
              tool={maskTool}
              view={backgroundView}
            />
          </div>
        </figure>
      ) : null}
      <figure data-preview="pixels">
        <figcaption>
          {t('import.pixelPreview')}
          {status === 'previewing' ? ` · ${t('import.previewUpdating')}` : ''}
        </figcaption>
        <div
          className="conversion-preview-frame"
          style={{ aspectRatio: `${width} / ${height}`, width: frameWidth }}
        >
          <PixelPreview pattern={previewPattern} showGrid={showPixelGrid} />
          {status === 'previewing' ? (
            <span className="import-preview-loading">{t('import.previewUpdating')}</span>
          ) : null}
        </div>
      </figure>
    </div>
  )
}

export function ConversionWorkspace() {
  const file = useConversionStore((state) => state.file)
  const preparedImage = useConversionStore((state) => state.preparedImage)
  const status = useConversionStore((state) => state.status)
  const error = useConversionStore((state) => state.error)
  const { t } = useI18n()
  return (
    <>
      <div className="conversion-toolbar">
        <div>
          <WandSparkles size={17} />
          <strong>图片转换</strong>
          <StatusBadge tone={status === 'error' ? 'danger' : 'neutral'}>
            {status === 'previewing' || status === 'preparing' ? '处理中' : '实时预览'}
          </StatusBadge>
        </div>
        {file ? <FilePicker compact /> : null}
      </div>
      <section className="conversion-canvas" aria-label="图片转换操作层">
        {!file ? <FilePicker /> : <PreviewComparison />}
        {file ? (
          <div className="conversion-file-meta">
            <div>
              <strong>{file.name}</strong>
              <span>
                {preparedImage
                  ? `${preparedImage.originalWidth} × ${preparedImage.originalHeight}`
                  : t('import.readingDimensions')}{' '}
                · {Math.ceil(file.size / 1024)} KB
              </span>
            </div>
            <small>拖动原图调整主体位置，像素结果会自动更新。</small>
          </div>
        ) : null}
        {error ? (
          <p className="import-error" role="alert">
            {error}
          </p>
        ) : null}
      </section>
      <footer className="workspace-footer">
        <span>
          <span className="status-dot" />
          {file ? '转换草稿已保留' : '请选择一张图片'}
        </span>
        <span>{preparedImage ? '本地处理 · 不上传原图' : t('import.fileHint')}</span>
      </footer>
      <ReplacementConfirmation />
    </>
  )
}

function BackgroundSettings() {
  const preparedImage = useConversionStore((state) => state.preparedImage)
  const mask = useConversionStore((state) => state.backgroundMask)
  const maskUndo = useConversionStore((state) => state.maskUndo)
  const maskRedo = useConversionStore((state) => state.maskRedo)
  const model = useConversionStore((state) => state.backgroundModel)
  const output = useConversionStore((state) => state.backgroundOutput)
  const solidColor = useConversionStore((state) => state.solidColor)
  const maskThreshold = useConversionStore((state) => state.maskThreshold)
  const edgeFeather = useConversionStore((state) => state.edgeFeather)
  const edgeExpansion = useConversionStore((state) => state.edgeExpansion)
  const defringe = useConversionStore((state) => state.defringe)
  const pickerTolerance = useConversionStore((state) => state.pickerTolerance)
  const pickerConnectedOnly = useConversionStore((state) => state.pickerConnectedOnly)
  const brushSize = useConversionStore((state) => state.brushSize)
  const brushHardness = useConversionStore((state) => state.brushHardness)
  const tool = useConversionStore((state) => state.maskTool)
  const view = useConversionStore((state) => state.backgroundView)
  const editing = useConversionStore((state) => state.backgroundEditing)
  const status = useConversionStore((state) => state.backgroundStatus)
  const stage = useConversionStore((state) => state.backgroundStage)
  const progress = useConversionStore((state) => state.backgroundProgress)
  const error = useConversionStore((state) => state.backgroundError)
  const webGpuAvailable = useConversionStore((state) => state.webGpuAvailable)
  const store = useConversionStore.getState()
  const busy = ['downloading', 'initializing', 'inferencing', 'processing'].includes(status)
  const rerun = () => {
    if (maskUndo.length > 0 && !window.confirm('重新抠图会覆盖当前手动修改，是否继续？')) return
    void useConversionStore.getState().startBackgroundRemoval()
  }
  return (
    <section className="background-settings" aria-label="背景处理">
      <div className="background-settings-heading">
        <div>
          <strong>背景处理</strong>
          <small>本地运行 · 图片不会上传</small>
        </div>
        <StatusBadge tone={status === 'error' ? 'danger' : 'neutral'}>
          {mask ? '已启用' : '可选'}
        </StatusBadge>
      </div>
      <Select
        label="本地模型"
        onValueChange={(value) => store.setBackgroundModel(value as typeof model)}
        options={[
          { value: 'portrait-fast', label: '人像快速 · 约 6.6 MB' },
          { value: 'general-balanced', label: '通用均衡 · 约 44 MB' },
          ...(webGpuAvailable ? [{ value: 'general-detail', label: '通用精细 · 约 115 MB' }] : []),
        ]}
        value={model}
      />
      {!webGpuAvailable ? (
        <small className="background-model-hint">
          通用精细档需要支持 FP16 的 WebGPU，当前设备请使用通用均衡档。
        </small>
      ) : null}
      {busy ? (
        <div className="background-progress" role="status">
          <Progress label={stage || '正在移除背景'} value={progress} />
          <div>
            <small>{stage}</small>
            <button onClick={store.cancelBackgroundRemoval} type="button">
              取消
            </button>
          </div>
        </div>
      ) : (
        <Button
          disabled={!preparedImage}
          onClick={rerun}
          size="sm"
          variant={mask ? 'secondary' : 'primary'}
        >
          <Sparkles size={15} />
          {mask ? '重新抠图' : '移除背景'}
        </Button>
      )}
      {error ? (
        <p className="background-error" role="alert">
          {error}
        </p>
      ) : null}
      {mask ? (
        <>
          <div className="background-output" role="radiogroup" aria-label="背景输出方式">
            <button
              aria-checked={output === 'transparent'}
              onClick={() => store.setBackgroundOutput('transparent')}
              role="radio"
              type="button"
            >
              透明背景
            </button>
            <button
              aria-checked={output === 'solid'}
              onClick={() => store.setBackgroundOutput('solid')}
              role="radio"
              type="button"
            >
              纯色背景
            </button>
          </div>
          {output === 'solid' ? (
            <label className="background-color-field">
              <span>背景颜色</span>
              <input
                onChange={(event) => store.setSolidColor(event.target.value)}
                type="color"
                value={solidColor}
              />
              <code>{solidColor.toUpperCase()}</code>
            </label>
          ) : null}
          <Button
            onClick={() => store.setBackgroundEditing(!editing)}
            size="sm"
            variant="secondary"
          >
            <Brush size={15} />
            {editing ? '完成遮罩编辑' : '编辑遮罩'}
          </Button>
          {editing ? (
            <div className="mask-editor-controls">
              <div className="mask-view-options" aria-label="遮罩视图">
                {(
                  [
                    ['original', '原图'],
                    ['overlay', '遮罩'],
                    ['result', '结果'],
                  ] as const
                ).map(([value, label]) => (
                  <button
                    aria-pressed={view === value}
                    key={value}
                    onClick={() => store.setBackgroundView(value)}
                    type="button"
                  >
                    {label}
                  </button>
                ))}
              </div>
              <div className="mask-tool-options" aria-label="遮罩工具">
                <IconButton
                  aria-pressed={tool === 'keep'}
                  label="保留画笔"
                  onClick={() => store.setMaskTool('keep')}
                >
                  <Brush size={15} />
                </IconButton>
                <IconButton
                  aria-pressed={tool === 'erase'}
                  label="擦除画笔"
                  onClick={() => store.setMaskTool('erase')}
                >
                  <Eraser size={15} />
                </IconButton>
                <IconButton
                  aria-pressed={tool === 'background-picker'}
                  label="背景吸管"
                  onClick={() => store.setMaskTool('background-picker')}
                >
                  <MousePointer2 size={15} />
                </IconButton>
                <IconButton
                  aria-pressed={tool === 'pan'}
                  label="平移"
                  onClick={() => store.setMaskTool('pan')}
                >
                  <Eye size={15} />
                </IconButton>
                <span />
                <IconButton
                  disabled={maskUndo.length === 0}
                  label="撤销遮罩"
                  onClick={store.undoMask}
                >
                  <Undo2 size={15} />
                </IconButton>
                <IconButton
                  disabled={maskRedo.length === 0}
                  label="重做遮罩"
                  onClick={store.redoMask}
                >
                  <Redo2 size={15} />
                </IconButton>
              </div>
              {tool === 'keep' || tool === 'erase' ? (
                <>
                  <Slider
                    label="画笔大小"
                    max={160}
                    min={2}
                    onValueChange={([value]) => store.setBrushSize(value)}
                    step={1}
                    value={[brushSize]}
                    valueLabel={`${brushSize}px`}
                  />
                  <Slider
                    label="画笔硬度"
                    max={100}
                    min={0}
                    onValueChange={([value]) => store.setBrushHardness(value / 100)}
                    step={1}
                    value={[Math.round(brushHardness * 100)]}
                    valueLabel={`${Math.round(brushHardness * 100)}%`}
                  />
                </>
              ) : null}
              {tool === 'background-picker' ? (
                <>
                  <Slider
                    label="吸管容差"
                    max={60}
                    min={1}
                    onValueChange={([value]) => store.setPickerTolerance(value)}
                    step={1}
                    value={[pickerTolerance]}
                    valueLabel={String(pickerTolerance)}
                  />
                  <label className="import-checkbox">
                    <input
                      checked={pickerConnectedOnly}
                      onChange={(event) => store.setPickerConnectedOnly(event.target.checked)}
                      type="checkbox"
                    />
                    <span>仅删除与点击点连通的背景</span>
                  </label>
                </>
              ) : null}
              <div className="mask-history-actions">
                <Button
                  disabled={!useConversionStore.getState().aiMask}
                  onClick={store.resetMaskToAi}
                  size="sm"
                  variant="secondary"
                >
                  <RotateCcw size={14} />
                  重置到 AI
                </Button>
              </div>
            </div>
          ) : null}
          <details className="background-edge-settings">
            <summary>边缘优化</summary>
            <div>
              <Slider
                label="遮罩阈值"
                max={100}
                min={0}
                onValueChange={([value]) => store.setMaskThreshold(value)}
                step={1}
                value={[maskThreshold]}
                valueLabel={`${maskThreshold}%`}
              />
              <Slider
                label="边缘扩缩"
                max={8}
                min={-8}
                onValueChange={([value]) => store.setEdgeExpansion(value)}
                step={1}
                value={[edgeExpansion]}
                valueLabel={`${edgeExpansion}px`}
              />
              <Slider
                label="边缘羽化"
                max={8}
                min={0}
                onValueChange={([value]) => store.setEdgeFeather(value)}
                step={1}
                value={[edgeFeather]}
                valueLabel={`${edgeFeather}px`}
              />
              <Slider
                label="去边缘杂色"
                max={6}
                min={0}
                onValueChange={([value]) => store.setDefringe(value)}
                step={1}
                value={[defringe]}
                valueLabel={`${defringe}px`}
              />
            </div>
          </details>
          <div className="background-actions">
            <Button
              onClick={() => void store.downloadBackgroundPng()}
              size="sm"
              variant="secondary"
            >
              <Download size={14} />
              下载抠图 PNG
            </Button>
            <Button onClick={store.restoreOriginalBackground} size="sm" variant="ghost">
              恢复原图
            </Button>
          </div>
        </>
      ) : null}
    </section>
  )
}

function ConversionSettings({ mobile = false }: { mobile?: boolean }) {
  const width = useConversionStore((state) => state.width)
  const height = useConversionStore((state) => state.height)
  const dimensionsLocked = useConversionStore((state) => state.dimensionsLocked)
  const fit = useConversionStore((state) => state.fit)
  const crop = useConversionStore((state) => state.crop)
  const maxColors = useConversionStore((state) => state.maxColors)
  const sampling = useConversionStore((state) => state.sampling)
  const colorMetric = useConversionStore((state) => state.colorMetric)
  const ditherMode = useConversionStore((state) => state.ditherMode)
  const ditherStrength = useConversionStore((state) => state.ditherStrength)
  const cleanupMode = useConversionStore((state) => state.cleanupMode)
  const cleanupSize = useConversionStore((state) => state.cleanupSize)
  const mergeSimilarColors = useConversionStore((state) => state.mergeSimilarColors)
  const mergeThreshold = useConversionStore((state) => state.mergeThreshold)
  const showCompositionGuides = useConversionStore((state) => state.showCompositionGuides)
  const showPixelGrid = useConversionStore((state) => state.showPixelGrid)
  const preparedImage = useConversionStore((state) => state.preparedImage)
  const status = useConversionStore((state) => state.status)
  const progress = useConversionStore((state) => state.progress)
  const setWidth = useConversionStore((state) => state.setWidth)
  const setHeight = useConversionStore((state) => state.setHeight)
  const setPresetSize = useConversionStore((state) => state.setPresetSize)
  const toggleDimensionsLocked = useConversionStore((state) => state.toggleDimensionsLocked)
  const setFit = useConversionStore((state) => state.setFit)
  const setCrop = useConversionStore((state) => state.setCrop)
  const resetCrop = useConversionStore((state) => state.resetCrop)
  const setMaxColors = useConversionStore((state) => state.setMaxColors)
  const setSampling = useConversionStore((state) => state.setSampling)
  const setColorMetric = useConversionStore((state) => state.setColorMetric)
  const setDitherMode = useConversionStore((state) => state.setDitherMode)
  const setDitherStrength = useConversionStore((state) => state.setDitherStrength)
  const setCleanupMode = useConversionStore((state) => state.setCleanupMode)
  const setCleanupSize = useConversionStore((state) => state.setCleanupSize)
  const setMergeSimilarColors = useConversionStore((state) => state.setMergeSimilarColors)
  const setMergeThreshold = useConversionStore((state) => state.setMergeThreshold)
  const toggleCompositionGuides = useConversionStore((state) => state.toggleCompositionGuides)
  const togglePixelGrid = useConversionStore((state) => state.togglePixelGrid)
  const requestApply = useRequestApply()
  const { t } = useI18n()
  return (
    <div className="conversion-settings">
      {!mobile ? (
        <div className="section-heading">
          <div>
            <span className="eyebrow">IMAGE TO PATTERN</span>
            <h2>转换参数</h2>
          </div>
          <PanelRight size={16} />
        </div>
      ) : null}
      <BackgroundSettings />
      <div className="import-field-group">
        <span className="import-field-label">{t('import.sizePresets')}</span>
        <div aria-label={t('import.sizePresets')} className="import-segmented" role="radiogroup">
          {[32, 64, 128, 256].map((value) => (
            <button
              aria-checked={width === String(value)}
              key={value}
              onClick={() => setPresetSize(value)}
              role="radio"
              type="button"
            >
              {value}
            </button>
          ))}
        </div>
      </div>
      <div className="import-dimensions">
        <Input
          id={`${mobile ? 'mobile' : 'desktop'}-pattern-width`}
          label={t('import.width')}
          max={256}
          min={8}
          onChange={(event) => setWidth(event.target.value)}
          step={1}
          type="number"
          value={width}
        />
        <Input
          id={`${mobile ? 'mobile' : 'desktop'}-pattern-height`}
          label={t('import.height')}
          max={256}
          min={8}
          onChange={(event) => setHeight(event.target.value)}
          step={1}
          type="number"
          value={height}
        />
      </div>
      <button
        aria-pressed={dimensionsLocked}
        className="import-dimension-lock"
        onClick={toggleDimensionsLocked}
        type="button"
      >
        {dimensionsLocked ? <LockKeyhole size={14} /> : <UnlockKeyhole size={14} />}
        {dimensionsLocked ? t('import.aspectLocked') : t('import.aspectUnlocked')}
      </button>
      <Select
        label={t('import.fit')}
        onValueChange={(value) => setFit(value as 'cover' | 'contain')}
        options={[
          { value: 'cover', label: t('import.fitCover') },
          { value: 'contain', label: t('import.fitContain') },
        ]}
        value={fit}
      />
      {fit === 'cover' ? (
        <div className="import-crop-controls">
          <Slider
            label={t('import.cropZoom')}
            max={6}
            min={1}
            onValueChange={([zoom]) => setCrop({ ...crop, zoom })}
            step={0.05}
            value={[crop.zoom]}
            valueLabel={`${Math.round(crop.zoom * 100)}%`}
          />
          <div>
            <small>{t('import.cropHint')}</small>
            <Button onClick={resetCrop} size="sm" variant="secondary">
              <RotateCcw size={14} />
              {t('import.cropReset')}
            </Button>
          </div>
        </div>
      ) : null}
      <div className="import-color-control">
        <Slider
          label={t('import.maxColors')}
          max={basicPalette.length}
          min={4}
          onValueChange={([value]) => setMaxColors(value)}
          step={1}
          value={[maxColors]}
          valueLabel={t('import.maxColorsValue', { count: maxColors })}
        />
        <div
          aria-label={t('import.colorPresets')}
          className="import-color-presets"
          role="radiogroup"
        >
          {[12, 18, 24, 36, 48].map((value) => (
            <button
              aria-checked={maxColors === value}
              key={value}
              onClick={() => setMaxColors(value)}
              role="radio"
              type="button"
            >
              {t('import.maxColorsValue', { count: value })}
            </button>
          ))}
        </div>
      </div>
      <details className="conversion-advanced-settings">
        <summary>
          <span>
            <strong>{t('import.advancedAlgorithms')}</strong>
            <small>{t('import.advancedAlgorithmsHint')}</small>
          </span>
          <ChevronDown aria-hidden="true" size={16} />
        </summary>
        <div className="conversion-advanced-settings-content">
          <Select
            label={t('import.sampling')}
            onValueChange={(value) => setSampling(value as typeof sampling)}
            options={[
              { value: 'area-average', label: t('import.samplingAreaAverage') },
              { value: 'nearest', label: t('import.samplingNearest') },
            ]}
            value={sampling}
          />
          <Select
            label={t('import.colorMetric')}
            onValueChange={(value) => setColorMetric(value as typeof colorMetric)}
            options={[
              { value: 'oklab', label: t('import.colorMetricOklab') },
              { value: 'ciede2000', label: t('import.colorMetricCiede2000') },
              { value: 'rgb', label: t('import.colorMetricRgb') },
            ]}
            value={colorMetric}
          />
          <Select
            label={t('import.ditherMode')}
            onValueChange={(value) => setDitherMode(value as typeof ditherMode)}
            options={[
              { value: 'none', label: t('import.ditherNone') },
              { value: 'floyd-steinberg', label: 'Floyd–Steinberg' },
              { value: 'atkinson', label: 'Atkinson' },
              { value: 'bayer-2x2', label: 'Bayer 2×2' },
              { value: 'bayer-4x4', label: 'Bayer 4×4' },
              { value: 'clustered-4x4', label: 'Clustered 4×4' },
            ]}
            value={ditherMode}
          />
          {ditherMode !== 'none' ? (
            <Slider
              label={t('import.ditherStrength')}
              max={100}
              min={0}
              onValueChange={([value]) => setDitherStrength(value)}
              step={1}
              value={[ditherStrength]}
              valueLabel={`${ditherStrength}%`}
            />
          ) : null}
          <Select
            label={t('import.cleanupMode')}
            onValueChange={(value) => setCleanupMode(value as typeof cleanupMode)}
            options={[
              { value: 'none', label: t('import.cleanupNone') },
              { value: 'isolated', label: t('import.cleanupIsolated') },
              { value: 'small-regions', label: t('import.cleanupSmallRegions') },
            ]}
            value={cleanupMode}
          />
          {cleanupMode === 'small-regions' ? (
            <Slider
              label={t('import.cleanupSize')}
              max={12}
              min={2}
              onValueChange={([value]) => setCleanupSize(value)}
              step={1}
              value={[cleanupSize]}
              valueLabel={t('import.cleanupSizeValue', { count: cleanupSize })}
            />
          ) : null}
          <label className="import-checkbox">
            <input
              checked={mergeSimilarColors}
              onChange={(event) => setMergeSimilarColors(event.target.checked)}
              type="checkbox"
            />
            <span>{t('import.mergeSimilarColors')}</span>
          </label>
          {mergeSimilarColors ? (
            <Slider
              label={t('import.mergeThreshold')}
              max={0.1}
              min={0.005}
              onValueChange={([value]) => setMergeThreshold(value)}
              step={0.005}
              value={[mergeThreshold]}
              valueLabel={mergeThreshold.toFixed(3)}
            />
          ) : null}
        </div>
      </details>
      <div className="conversion-guide-controls">
        <span className="import-field-label">预览辅助线</span>
        <label>
          <input
            checked={showCompositionGuides}
            onChange={toggleCompositionGuides}
            type="checkbox"
          />
          <span>原图构图九宫格</span>
        </label>
        <label>
          <input checked={showPixelGrid} onChange={togglePixelGrid} type="checkbox" />
          <span>像素豆格线</span>
        </label>
      </div>
      {status === 'applying' ? (
        <div className="conversion-apply-progress">
          <Progress label={t('import.converting')} value={progress} />
          <small>{progress}%</small>
        </div>
      ) : null}
      <Button
        className="conversion-apply-button"
        disabled={!preparedImage || status === 'preparing' || status === 'applying'}
        onClick={requestApply}
      >
        <WandSparkles size={16} />
        应用为图纸
      </Button>
    </div>
  )
}

export function ConversionSettingsPanel() {
  return (
    <aside className="properties-panel conversion-properties-panel">
      <ConversionSettings />
    </aside>
  )
}

export function ConversionMobileSheet() {
  const open = useConversionStore((state) => state.mobileControlsOpen)
  const setOpen = useConversionStore((state) => state.setMobileControlsOpen)
  if (!open) return null
  return (
    <div className="mobile-sheet-backdrop" role="presentation" onClick={() => setOpen(false)}>
      <section
        aria-label="转换参数"
        className="mobile-sheet conversion-mobile-sheet"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="sheet-handle" />
        <div className="section-heading">
          <div>
            <span className="eyebrow">IMAGE TO PATTERN</span>
            <h2>转换参数</h2>
          </div>
          <IconButton label="关闭" onClick={() => setOpen(false)}>
            <X size={16} />
          </IconButton>
        </div>
        <ConversionSettings mobile />
      </section>
    </div>
  )
}

export function ConversionMobileActions() {
  const setControlsOpen = useConversionStore((state) => state.setMobileControlsOpen)
  const preparedImage = useConversionStore((state) => state.preparedImage)
  const requestApply = useRequestApply()
  return (
    <div className="mobile-bottom-bar">
      <Button size="sm" variant="ghost" onClick={() => setControlsOpen(true)}>
        <Sparkles size={16} />
        参数
      </Button>
      <Button disabled={!preparedImage} size="sm" onClick={requestApply}>
        <WandSparkles size={16} />
        应用为图纸
      </Button>
    </div>
  )
}

function ReplacementConfirmation() {
  const open = useConversionStore((state) => state.replacementOpen)
  const setOpen = useConversionStore((state) => state.setReplacementOpen)
  const applyAsPattern = useConversionStore((state) => state.applyAsPattern)
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="replace-pattern-dialog">
        <DialogTitle>替换当前图纸？</DialogTitle>
        <DialogDescription>
          应用新的转换结果会替换当前图纸，并清空现有撤销与重做历史。
        </DialogDescription>
        <div className="replace-pattern-actions">
          <Button onClick={() => setOpen(false)} variant="secondary">
            继续调整
          </Button>
          <Button onClick={() => void applyAsPattern()}>确认替换</Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
