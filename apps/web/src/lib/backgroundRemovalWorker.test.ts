import { describe, expect, it, vi } from 'vitest'

import {
  BACKGROUND_MODEL_CONFIGS,
  BackgroundRemovalError,
  BackgroundRemovalWorkerController,
  type BackgroundRemovalWorkerLike,
  type BackgroundRemovalWorkerRequest,
  type BackgroundRemovalWorkerResponse,
} from './backgroundRemovalWorker'

class MockWorker implements BackgroundRemovalWorkerLike {
  readonly requests: BackgroundRemovalWorkerRequest[] = []
  terminated = false
  private messageListeners = new Set<
    (event: MessageEvent<BackgroundRemovalWorkerResponse>) => void
  >()
  private errorListeners = new Set<(event: ErrorEvent) => void>()

  addEventListener(
    type: 'message' | 'error',
    listener:
      | ((event: MessageEvent<BackgroundRemovalWorkerResponse>) => void)
      | ((event: ErrorEvent) => void),
  ): void {
    if (type === 'message') {
      this.messageListeners.add(
        listener as (event: MessageEvent<BackgroundRemovalWorkerResponse>) => void,
      )
    } else {
      this.errorListeners.add(listener as (event: ErrorEvent) => void)
    }
  }

  removeEventListener(
    type: 'message' | 'error',
    listener:
      | ((event: MessageEvent<BackgroundRemovalWorkerResponse>) => void)
      | ((event: ErrorEvent) => void),
  ): void {
    if (type === 'message') {
      this.messageListeners.delete(
        listener as (event: MessageEvent<BackgroundRemovalWorkerResponse>) => void,
      )
    } else {
      this.errorListeners.delete(listener as (event: ErrorEvent) => void)
    }
  }

  postMessage(message: BackgroundRemovalWorkerRequest): void {
    this.requests.push(message)
  }

  terminate(): void {
    this.terminated = true
  }

  emit(response: BackgroundRemovalWorkerResponse): void {
    for (const listener of this.messageListeners) {
      listener(new MessageEvent('message', { data: response }))
    }
  }

  fail(): void {
    for (const listener of this.errorListeners) listener(new ErrorEvent('error'))
  }
}

const source = () => ({ width: 1, height: 1, data: new Uint8ClampedArray([1, 2, 3, 255]) })

function complete(worker: MockWorker, mask = 190): void {
  const request = worker.requests.at(-1)
  if (!request) throw new Error('Expected a worker request')
  const data = new Uint8ClampedArray([mask])
  const config = BACKGROUND_MODEL_CONFIGS[request.model]
  worker.emit({
    type: 'complete',
    id: request.id,
    model: request.model,
    modelId: config.id,
    modelRevision: config.revision,
    mask: { width: 1, height: 1, data: data.buffer },
  })
}

describe('BackgroundRemovalWorkerController', () => {
  it('reuses the loaded model worker for consecutive images', async () => {
    const workers: MockWorker[] = []
    const controller = new BackgroundRemovalWorkerController(() => {
      const worker = new MockWorker()
      workers.push(worker)
      return worker
    })

    const first = controller.removeBackground(source(), 'general-balanced')
    complete(workers[0], 100)
    await expect(first).resolves.toMatchObject({ data: new Uint8ClampedArray([100]) })

    const second = controller.removeBackground(source(), 'general-balanced')
    complete(workers[0], 220)
    await expect(second).resolves.toMatchObject({ data: new Uint8ClampedArray([220]) })
    expect(workers).toHaveLength(1)
    expect(workers[0].terminated).toBe(false)
  })

  it('terminates the old worker before switching models', async () => {
    const workers: MockWorker[] = []
    const controller = new BackgroundRemovalWorkerController(
      () => {
        const worker = new MockWorker()
        workers.push(worker)
        return worker
      },
      async () => true,
    )

    const first = controller.removeBackground(source(), 'portrait-fast')
    complete(workers[0])
    await first
    const second = controller.removeBackground(source(), 'general-detail')
    await Promise.resolve()
    expect(workers[0].terminated).toBe(true)
    expect(workers).toHaveLength(2)
    complete(workers[1])
    await second
  })

  it('terminates the worker on AbortSignal and creates a fresh one next time', async () => {
    const workers: MockWorker[] = []
    const controller = new BackgroundRemovalWorkerController(() => {
      const worker = new MockWorker()
      workers.push(worker)
      return worker
    })
    const abort = new AbortController()
    const pending = controller.removeBackground(source(), 'general-balanced', {
      signal: abort.signal,
    })

    abort.abort()
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' })
    expect(workers[0].terminated).toBe(true)

    const retry = controller.removeBackground(source(), 'general-balanced')
    expect(workers).toHaveLength(2)
    complete(workers[1])
    await retry
  })

  it('ignores stale request IDs and forwards current progress', async () => {
    const worker = new MockWorker()
    const onProgress = vi.fn()
    const controller = new BackgroundRemovalWorkerController(() => worker)
    const pending = controller.removeBackground(source(), 'general-balanced', { onProgress })
    const request = worker.requests[0]

    worker.emit({
      type: 'progress',
      id: 'stale-request',
      stage: 'inference',
      progress: 50,
      overallProgress: 85,
    })
    worker.emit({
      type: 'progress',
      id: request.id,
      stage: 'inference',
      progress: 50,
      overallProgress: 85,
    })
    expect(onProgress).toHaveBeenCalledTimes(1)
    expect(onProgress).toHaveBeenCalledWith(
      expect.objectContaining({ stage: 'inference', progress: 50 }),
    )
    complete(worker)
    await pending
  })

  it('blocks the detail model when WebGPU is unavailable', async () => {
    const factory = vi.fn(() => new MockWorker())
    const controller = new BackgroundRemovalWorkerController(factory, async () => false)

    await expect(controller.removeBackground(source(), 'general-detail')).rejects.toMatchObject({
      name: 'BackgroundRemovalError',
      code: 'webgpu-unavailable',
      recoverable: true,
    })
    expect(factory).not.toHaveBeenCalled()
  })

  it('does not let an older WebGPU check replace a newer request', async () => {
    let finishDetection: ((supported: boolean) => void) | undefined
    const detection = new Promise<boolean>((resolve) => {
      finishDetection = resolve
    })
    const worker = new MockWorker()
    const controller = new BackgroundRemovalWorkerController(
      () => worker,
      () => detection,
    )

    const older = controller.removeBackground(source(), 'general-detail')
    const latest = controller.removeBackground(source(), 'general-balanced')
    finishDetection?.(true)
    await expect(older).rejects.toMatchObject({ name: 'AbortError' })
    complete(worker, 230)
    await expect(latest).resolves.toMatchObject({ data: new Uint8ClampedArray([230]) })
    expect(worker.terminated).toBe(false)
  })

  it('surfaces structured model errors and worker failures', async () => {
    const workers: MockWorker[] = []
    const controller = new BackgroundRemovalWorkerController(() => {
      const worker = new MockWorker()
      workers.push(worker)
      return worker
    })
    const modelFailure = controller.removeBackground(source(), 'general-balanced')
    const request = workers[0].requests[0]
    workers[0].emit({
      type: 'error',
      id: request.id,
      code: 'model-load-failed',
      message: 'offline',
      stage: 'download',
      model: 'general-balanced',
      recoverable: true,
    })
    await expect(modelFailure).rejects.toBeInstanceOf(BackgroundRemovalError)

    const workerFailure = controller.removeBackground(source(), 'general-balanced')
    workers[0].fail()
    await expect(workerFailure).rejects.toMatchObject({
      code: 'worker-unavailable',
      recoverable: true,
    })
    expect(workers[0].terminated).toBe(true)
  })
})
