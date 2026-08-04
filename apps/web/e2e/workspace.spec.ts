import { expect, test } from '@playwright/test'

const redPixelPng = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADUlEQVR42mP8z8BQDwAF/gL+z6q9AAAAAElFTkSuQmCC',
  'base64',
)

async function installMockBackgroundWorker(page: import('@playwright/test').Page) {
  await page.addInitScript(() => {
    const NativeWorker = window.Worker
    class MockBackgroundWorker extends EventTarget {
      onmessage: ((event: MessageEvent) => void) | null = null
      onerror: ((event: ErrorEvent) => void) | null = null

      postMessage(message: {
        type?: string
        id?: string
        model?: string
        source?: { width: number; height: number }
      }) {
        if (message.type !== 'remove-background' || !message.id || !message.source) return
        const emit = (data: object) => {
          const event = new MessageEvent('message', { data })
          this.dispatchEvent(event)
          this.onmessage?.(event)
        }
        emit({
          type: 'progress',
          id: message.id,
          stage: 'inference',
          progress: 50,
          overallProgress: 85,
        })
        setTimeout(() => {
          const data = new Uint8ClampedArray(message.source!.width * message.source!.height)
          emit({
            type: 'complete',
            id: message.id,
            model: message.model,
            modelId: 'mock/background-removal',
            modelRevision: 'test',
            mask: {
              width: message.source!.width,
              height: message.source!.height,
              data: data.buffer,
            },
          })
        }, 10)
      }

      terminate() {}
    }

    window.Worker = new Proxy(NativeWorker, {
      construct(Target, argumentsList) {
        const [scriptUrl, options] = argumentsList as [string | URL, WorkerOptions | undefined]
        if (String(scriptUrl).includes('backgroundRemoval.worker')) {
          return new MockBackgroundWorker() as unknown as Worker
        }
        return new Target(scriptUrl, options)
      },
    })
  })
}

test('opens the empty workbench and loads the mock project', async ({ page }, testInfo) => {
  await page.goto('/workspace')
  await expect(page.getByText('从一张图片开始')).toBeVisible()
  await page.getByRole('button', { name: '打开示例' }).click()
  await expect(page.getByText('晨光小屋 · 示例项目')).toBeVisible()
  const canvas = page.locator('.pattern-pixi-host canvas, .pattern-fallback-canvas')
  await expect(canvas).toBeVisible()
  await expect(page.locator('[data-pattern-renderer="pixi"]')).toHaveAttribute(
    'data-cell-count',
    '432',
  )
  await expect(page.locator('[data-pattern-renderer="pixi"]')).toHaveAttribute(
    'data-texture-ready',
    'true',
  )
  await expect(page.locator('.pattern-cell')).toHaveCount(0)
  if (testInfo.project.name !== 'mobile') {
    const undo = page.getByRole('button', { name: '撤销' })
    await expect(undo).toBeDisabled()
    const bounds = await canvas.boundingBox()
    if (!bounds) throw new Error('Pattern canvas is not measurable')
    await canvas.click({ position: { x: bounds.width / 2, y: bounds.height / 2 } })
    await expect(undo).toBeEnabled()
    await undo.click()
    await expect(undo).toBeDisabled()
  }
})

test('switches between 2D and the M0 3D placeholder', async ({ page }) => {
  await page.goto('/workspace')
  await page.getByRole('button', { name: '打开示例' }).click()
  await page.getByRole('tab', { name: '3D 预览' }).click()
  await expect(page.getByText('3D 预览占位')).toBeVisible()
  await page.getByRole('tab', { name: '2D 图纸' }).click()
  await expect(page.locator('[data-pattern-renderer="pixi"]')).toHaveAttribute(
    'data-cell-count',
    '432',
  )
})

test('zooms, pans, and resets the Pixi viewport without changing the pattern', async ({
  page,
}, testInfo) => {
  test.skip(
    testInfo.project.name === 'mobile',
    'Mobile gestures are exercised by the responsive canvas suite.',
  )
  await page.goto('/workspace')
  await page.getByRole('button', { name: '打开示例' }).click()
  const host = page.locator('[data-pattern-renderer="pixi"]')
  const canvas = host.locator('canvas')
  await expect(canvas).toBeVisible()
  const initialScale = await host.getAttribute('data-viewport-scale')
  await canvas.hover()
  await page.mouse.wheel(0, -320)
  await expect(host).not.toHaveAttribute('data-viewport-scale', initialScale ?? '')
  await page.getByRole('button', { name: '平移画布' }).click()
  const bounds = await canvas.boundingBox()
  if (!bounds) throw new Error('Pattern canvas is not measurable')
  await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2)
  await page.mouse.down()
  await page.mouse.move(bounds.x + bounds.width / 2 + 40, bounds.y + bounds.height / 2 + 28)
  await page.mouse.up()
  await page.getByRole('button', { name: '重置视图' }).click()
  await expect(host).toHaveAttribute('data-cell-count', '432')
  await expect(host).toHaveAttribute('data-rendering-stats', '24x18:1-texture')
})

test('imports a browser image and creates an editable pattern', async ({ page }, testInfo) => {
  await page.goto('/workspace')
  await page.getByRole('button', { name: '导入图片' }).click()
  await page.locator('input[type="file"]').setInputFiles({
    name: 'red-pixel.png',
    mimeType: 'image/png',
    buffer: redPixelPng,
  })
  await expect(page.getByLabel('原图构图预览')).toBeVisible()
  if (testInfo.project.name === 'mobile') {
    await page.getByRole('tab', { name: '像素预览' }).click()
  }
  await expect(page.getByLabel('实时像素预览')).toBeVisible()
  const controls =
    testInfo.project.name === 'mobile'
      ? page.getByLabel('转换参数')
      : page.locator('.conversion-properties-panel')
  if (testInfo.project.name === 'mobile') {
    await page.getByRole('button', { name: '参数' }).click()
  }
  await expect(controls.getByText('宽高跟随原图比例')).toBeVisible()
  await controls.getByText('宽高跟随原图比例').click()
  await controls.getByRole('spinbutton', { name: '图纸宽度' }).fill('40')
  await controls.getByRole('spinbutton', { name: '图纸高度' }).fill('56')
  await controls.getByRole('button', { name: '应用为图纸' }).click()
  await expect(page.getByText('red-pixel')).toBeVisible()
  const canvas = page.locator('.pattern-pixi-host canvas, .pattern-fallback-canvas')
  await expect(canvas).toBeVisible()
  await expect(page.getByText('40 × 56 ·')).toBeVisible()
  const bounds = await canvas.boundingBox()
  if (!bounds) throw new Error('Pattern canvas is not measurable')
  await canvas.click({ position: { x: bounds.width / 2, y: bounds.height / 2 } })
  if (testInfo.project.name !== 'mobile') {
    await expect(page.getByRole('button', { name: '撤销' })).toBeEnabled()
  }
  await canvas.focus()
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('Enter')
  await expect(page.getByText(/第 \d+ 行，第 \d+ 列/)).toBeVisible()
})

test('keeps the full portrait source and updates crop zoom interactively', async ({
  page,
}, testInfo) => {
  await page.goto('/workspace')
  await page.getByRole('button', { name: '导入图片' }).click()
  const dataUrl = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 1200
    canvas.height = 1800
    const context = canvas.getContext('2d')!
    context.fillStyle = '#ff0000'
    context.fillRect(0, 0, 1200, 1530)
    context.fillStyle = '#0000ff'
    context.fillRect(0, 1530, 1200, 270)
    return canvas.toDataURL('image/png')
  })
  await page.locator('input[type="file"]').setInputFiles({
    name: 'portrait-bands.png',
    mimeType: 'image/png',
    buffer: Buffer.from(dataUrl.split(',')[1], 'base64'),
  })
  const cropCanvas = page.getByLabel('原图构图预览')
  await expect(cropCanvas).toBeVisible()
  const cropBounds = await cropCanvas.boundingBox()
  if (!cropBounds) throw new Error('Crop preview is not measurable')
  expect(Math.abs(cropBounds.width / cropBounds.height - 2 / 3)).toBeLessThan(0.02)
  if (testInfo.project.name === 'mobile') {
    await page.getByRole('tab', { name: '像素预览' }).click()
  }
  const pixels = page.getByLabel('实时像素预览')
  await expect.poll(() => pixels.getAttribute('width')).toBe('64')
  const colors = await pixels.evaluate((canvas: HTMLCanvasElement) => {
    const context = canvas.getContext('2d')!
    return {
      top: [...context.getImageData(32, 8, 1, 1).data],
      bottom: [...context.getImageData(32, canvas.height - 8, 1, 1).data],
    }
  })
  expect(colors.top[0]).toBeGreaterThan(colors.top[2])
  expect(colors.bottom[2]).toBeGreaterThan(colors.bottom[0])
  if (testInfo.project.name === 'mobile') {
    await page.getByRole('tab', { name: '原图构图' }).click()
  }
  await cropCanvas.hover()
  await page.mouse.wheel(0, -400)
  await expect(page.getByText('100%')).not.toBeVisible()
})

test('opens conversion in the workspace instead of a large dialog', async ({ page }, testInfo) => {
  await page.goto('/workspace')
  await page.getByRole('button', { name: '导入图片' }).click()
  await expect(page.getByLabel('图片转换操作层')).toBeVisible()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  if (testInfo.project.name === 'mobile') {
    await expect(page.getByRole('button', { name: '参数' })).toBeVisible()
  } else {
    await expect(page.locator('.conversion-properties-panel').getByText('转换参数')).toBeVisible()
  }
})

test('toggles conversion guides without changing preview data', async ({ page }, testInfo) => {
  await page.goto('/workspace')
  await page.getByRole('button', { name: '导入图片' }).click()
  await page.locator('input[type="file"]').setInputFiles({
    name: 'guides.png',
    mimeType: 'image/png',
    buffer: redPixelPng,
  })
  if (testInfo.project.name === 'mobile') await page.getByRole('button', { name: '参数' }).click()
  const controls =
    testInfo.project.name === 'mobile'
      ? page.getByLabel('转换参数')
      : page.locator('.conversion-properties-panel')
  await expect(controls.getByText('原图构图九宫格')).toBeVisible()
  const compositionCanvas = page.getByLabel('原图构图预览')
  const pixelCanvas = page.getByLabel('实时像素预览')
  await expect(compositionCanvas).toHaveAttribute('data-composition-guides', 'visible')
  await expect(pixelCanvas).toHaveAttribute('data-pixel-grid', 'visible')
  await controls.getByText('原图构图九宫格').click()
  await controls.getByText('像素豆格线').click()
  await expect(compositionCanvas).toHaveAttribute('data-composition-guides', 'hidden')
  await expect(pixelCanvas).toHaveAttribute('data-pixel-grid', 'hidden')
})

test('sets a production start point and changes its coordinate directions', async ({
  page,
}, testInfo) => {
  await page.goto('/workspace')
  await page.getByRole('button', { name: '打开示例' }).click()
  await page.getByRole('button', { name: '设置制作起点' }).click()
  const canvas = page.locator('[data-pattern-renderer="pixi"] canvas')
  await expect(canvas).toBeVisible()
  const bounds = await canvas.boundingBox()
  if (!bounds) throw new Error('Pattern canvas is not measurable')
  await canvas.click({ position: { x: bounds.width / 2, y: bounds.height / 2 } })
  await expect(page.locator('[data-pattern-renderer="pixi"]')).not.toHaveAttribute(
    'data-start-point',
    '',
  )
  if (testInfo.project.name === 'mobile') {
    await page.getByRole('button', { name: '属性', exact: true }).click({ force: true })
  }
  const properties =
    testInfo.project.name === 'mobile'
      ? page.getByLabel('属性', { exact: true })
      : page.locator('.properties-panel')
  await expect(properties.getByText('当前起点')).toBeVisible()
  const horizontal = properties.getByRole('combobox', { name: '横向坐标' })
  await horizontal.click()
  await page.getByRole('option', { name: '向左增长' }).click()
  await expect(horizontal).toHaveText('向左增长')
  await properties.getByRole('button', { name: '清除制作起点' }).click()
  await expect(page.locator('[data-pattern-renderer="pixi"]')).toHaveAttribute(
    'data-start-point',
    '',
  )
})

test('changes image fit options in the conversion settings panel', async ({ page }, testInfo) => {
  await page.goto('/workspace')
  await page.getByRole('button', { name: '导入图片' }).click()
  if (testInfo.project.name === 'mobile') {
    await page.getByRole('button', { name: '参数' }).click()
  }
  const controls =
    testInfo.project.name === 'mobile'
      ? page.getByLabel('转换参数')
      : page.locator('.conversion-properties-panel')
  const fitSelect = controls.getByRole('combobox', { name: '图片适配' })
  await fitSelect.click()
  await expect(page.getByRole('option', { name: '完整显示，保留留白' })).toBeVisible()
  await page.getByRole('option', { name: '完整显示，保留留白' }).click()
  await expect(fitSelect).toHaveText('完整显示，保留留白')
  await expect(controls.getByText('构图缩放')).not.toBeVisible()
  await fitSelect.click()
  await page.getByRole('option', { name: '居中裁切，铺满图纸' }).click()
  await expect(fitSelect).toHaveText('居中裁切，铺满图纸')
  await expect(controls.getByText('构图缩放')).toBeVisible()
})

test('configures advanced image conversion algorithms', async ({ page }, testInfo) => {
  await page.goto('/workspace')
  await page.getByRole('button', { name: '导入图片' }).click()
  if (testInfo.project.name === 'mobile') {
    await page.getByRole('button', { name: '参数' }).click()
  }
  const controls =
    testInfo.project.name === 'mobile'
      ? page.getByLabel('转换参数')
      : page.locator('.conversion-properties-panel')

  await controls.getByText('高级算法', { exact: true }).click()
  const sampling = controls.getByRole('combobox', { name: '采样方式' })
  await expect(sampling).toHaveText('区域平均（照片推荐）')
  await sampling.click()
  await page.getByRole('option', { name: '最近邻（像素画推荐）' }).click()
  await expect(sampling).toHaveText('最近邻（像素画推荐）')

  const colorMetric = controls.getByRole('combobox', { name: '色差算法' })
  await colorMetric.click()
  await page.getByRole('option', { name: 'CIEDE2000（高质量）' }).click()
  await expect(colorMetric).toHaveText('CIEDE2000（高质量）')

  const dither = controls.getByRole('combobox', { name: '抖动模式' })
  await dither.click()
  await page.getByRole('option', { name: 'Atkinson' }).click()
  await expect(controls.getByText('抖动强度')).toBeVisible()

  const cleanup = controls.getByRole('combobox', { name: '去噪方式' })
  await cleanup.click()
  await page.getByRole('option', { name: '清理小色块' }).click()
  await expect(controls.getByText('小色块上限')).toBeVisible()

  await controls.getByText('合并相近颜色').click()
  await expect(controls.getByText('颜色合并阈值')).toBeVisible()
})

test('removes a background locally and keeps the pixel conversion usable', async ({
  page,
}, testInfo) => {
  await installMockBackgroundWorker(page)
  await page.goto('/workspace')
  await page.getByRole('button', { name: '导入图片' }).click()
  await page.locator('input[type="file"]').setInputFiles({
    name: 'local-background.png',
    mimeType: 'image/png',
    buffer: redPixelPng,
  })
  await expect(page.getByLabel('原图构图预览')).toBeVisible()
  if (testInfo.project.name === 'mobile') {
    await page.getByRole('button', { name: '参数' }).click()
  }
  const controls =
    testInfo.project.name === 'mobile'
      ? page.getByLabel('转换参数')
      : page.locator('.conversion-properties-panel')
  await controls.getByRole('button', { name: '移除背景' }).click()
  await expect(controls.getByText('已启用', { exact: true })).toBeVisible()
  await expect(controls.getByRole('button', { name: '重新抠图' })).toBeVisible()

  if (testInfo.project.name === 'mobile') {
    await controls.getByRole('button', { name: '关闭' }).click()
    await page.getByRole('tab', { name: '背景' }).click()
  }
  await expect(page.getByLabel('背景遮罩编辑画布')).toBeVisible()

  if (testInfo.project.name === 'mobile') {
    await page.getByRole('button', { name: '参数' }).click()
  }
  await controls.getByRole('radio', { name: '纯色背景' }).click()
  await expect(controls.getByText('#FFFFFF')).toBeVisible()
  await controls.getByRole('button', { name: '完成遮罩编辑' }).click()
  if (testInfo.project.name === 'mobile') {
    await controls.getByRole('button', { name: '关闭' }).click()
    await page.getByRole('tab', { name: '像素预览' }).click()
  }
  await expect(page.getByLabel('实时像素预览')).toBeVisible()
})

test('keeps a conversion draft across tools and confirms replacing a pattern', async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name === 'mobile', 'Replacement confirmation is covered on desktop.')
  await page.goto('/workspace')
  await page.getByRole('button', { name: '打开示例' }).click()
  await page.locator('.tool-rail-item').filter({ hasText: '导入' }).click()
  await page.locator('input[type="file"]').setInputFiles({
    name: 'replacement.png',
    mimeType: 'image/png',
    buffer: redPixelPng,
  })
  await expect(page.getByLabel('原图构图预览')).toBeVisible()
  await page.locator('.tool-rail-item').filter({ hasText: '编辑' }).click()
  await expect(page.locator('[data-pattern-renderer="pixi"]')).toBeVisible()
  await page.locator('.tool-rail-item').filter({ hasText: '转换' }).click()
  await expect(page.getByLabel('原图构图预览')).toBeVisible()
  await page
    .locator('.conversion-properties-panel')
    .getByRole('button', { name: '应用为图纸' })
    .click()
  await expect(page.getByRole('dialog', { name: '替换当前图纸？' })).toBeVisible()
  await page.getByRole('button', { name: '继续调整' }).click()
  await expect(page.getByLabel('图片转换操作层')).toBeVisible()
  await page
    .locator('.conversion-properties-panel')
    .getByRole('button', { name: '应用为图纸' })
    .click()
  await page.getByRole('button', { name: '确认替换' }).click()
  await expect(page.getByText('replacement')).toBeVisible()
})

test('matches the responsive workbench baseline', async ({ page }) => {
  await page.goto('/workspace')
  await page.getByRole('button', { name: '打开示例' }).click()
  await expect(page).toHaveScreenshot('workspace.png', {
    animations: 'disabled',
    fullPage: true,
  })
})
