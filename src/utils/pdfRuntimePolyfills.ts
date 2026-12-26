// PDF.js's legacy build still calls a few APIs that older system webviews lack
// (macOS 13 WebKit: Safari 16.6). Install only the missing ones, in both the
// renderer and the PDF worker, before PDF.js runs.

type PolyfillTarget = object | undefined

interface PromiseResolvers<T> {
  promise: Promise<T>
  reject: (reason?: unknown) => void
  resolve: (value: T | PromiseLike<T>) => void
}

function definePolyfill(target: PolyfillTarget, name: PropertyKey, value: unknown): void {
  if (!target || name in target) return
  Object.defineProperty(target, name, { configurable: true, value, writable: true })
}

function withResolvers<T>(): PromiseResolvers<T> {
  let resolve!: PromiseResolvers<T>['resolve']
  let reject!: PromiseResolvers<T>['reject']
  const promise = new Promise<T>((onResolve, onReject) => {
    resolve = onResolve
    reject = onReject
  })
  return { promise, reject, resolve }
}

function transferToFixedLength(this: ArrayBuffer, newLength = this.byteLength): ArrayBuffer {
  const copy = new ArrayBuffer(newLength)
  new Uint8Array(copy).set(new Uint8Array(this, 0, Math.min(newLength, this.byteLength)))
  return copy
}

function readableStreamValues<T>(this: ReadableStream<T>): AsyncIterableIterator<T> {
  const reader = this.getReader()
  const finish = (): IteratorReturnResult<undefined> => {
    reader.releaseLock()
    return { done: true, value: undefined }
  }
  const iterator: AsyncIterableIterator<T> = {
    next: () => reader.read().then(
      (chunk) => (chunk.done ? finish() : { done: false, value: chunk.value }),
      (error: unknown) => {
        finish()
        throw error
      },
    ),
    return: () => Promise.resolve(finish()),
    [Symbol.asyncIterator]: () => iterator,
  }
  return iterator
}

async function bodyBytes(this: Blob | Response): Promise<Uint8Array> {
  return new Uint8Array(await this.arrayBuffer())
}

function anyAbortSignal(signals: Iterable<AbortSignal>): AbortSignal {
  const controller = new AbortController()
  for (const signal of signals) {
    if (signal.aborted) {
      controller.abort(signal.reason)
      break
    }
    signal.addEventListener('abort', () => controller.abort(signal.reason), { once: true, signal: controller.signal })
  }
  return controller.signal
}

export function installPdfRuntimePolyfills(scope: typeof globalThis = globalThis): void {
  definePolyfill(scope.Promise, 'withResolvers', withResolvers)
  definePolyfill(scope.ArrayBuffer?.prototype, 'transferToFixedLength', transferToFixedLength)
  definePolyfill(scope.ReadableStream?.prototype, Symbol.asyncIterator, readableStreamValues)
  definePolyfill(scope.Response?.prototype, 'bytes', bodyBytes)
  definePolyfill(scope.Blob?.prototype, 'bytes', bodyBytes)
  definePolyfill(scope.AbortSignal, 'any', anyAbortSignal)
}
