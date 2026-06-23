import { removeBackground, type Config as BackgroundRemovalConfig } from "@imgly/background-removal";

type WorkerRequest = {
  id: string;
  buffer: ArrayBuffer;
  mimeType: string;
};

type WorkerResponse =
  | {
      id: string;
      ok: true;
      buffer: ArrayBuffer;
      mimeType: string;
      engine: "ai" | "fallback";
    }
  | {
      id: string;
      ok: false;
      error: string;
    };

const postWorkerMessage = self.postMessage as unknown as (message: WorkerResponse, transfer?: Transferable[]) => void;

const config: BackgroundRemovalConfig = {
  model: "isnet_quint8",
  output: {
    format: "image/png",
    quality: 0.95,
  },
};

const AI_REMOVAL_TIMEOUT_MS = 60000;

self.onmessage = (event: MessageEvent<WorkerRequest>) => {
  void removeBackgroundOffMainThread(event.data);
};

async function removeBackgroundOffMainThread(message: WorkerRequest) {
  try {
    const sourceBlob = new Blob([message.buffer], { type: message.mimeType || "image/png" });
    const result = await removeBackgroundWithFallback(sourceBlob);
    await postSuccess(message.id, result.blob, result.engine);
  } catch (error) {
    postWorkerMessage({
      id: message.id,
      ok: false,
      error: error instanceof Error ? error.message : "抠图处理失败，请重新尝试。",
    } satisfies WorkerResponse);
  }
}

async function postSuccess(id: string, blob: Blob, engine: "ai" | "fallback") {
  const output = await strengthenCutoutOpacity(blob);
  const buffer = await output.arrayBuffer();
  postWorkerMessage({
    id,
    ok: true,
    buffer,
    mimeType: output.type || "image/png",
    engine,
  } satisfies WorkerResponse, [buffer]);
}

async function removeBackgroundWithFallback(blob: Blob): Promise<{ blob: Blob; engine: "ai" | "fallback" }> {
  try {
    const output = await withTimeout(removeBackground(blob, config), AI_REMOVAL_TIMEOUT_MS);
    return { blob: output, engine: "ai" };
  } catch {
    return { blob: await removeEdgeConnectedBackground(blob), engine: "fallback" };
  }
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number) {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("AI 抠图模型加载超时，已切换到本地透明背景抠图。")), timeoutMs);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

async function softRemoveWhiteBackground(blob: Blob) {
  if (typeof createImageBitmap !== "function" || typeof OffscreenCanvas === "undefined") {
    throw new Error("当前浏览器不支持后台兜底抠图。");
  }

  const image = await createImageBitmap(blob);
  try {
    const canvas = new OffscreenCanvas(image.width, image.height);
    const context = canvas.getContext("2d");
    if (!context) throw new Error("当前浏览器不支持图片处理。");

    context.drawImage(image, 0, 0);
    const imageData = context.getImageData(0, 0, canvas.width, canvas.height);
    const data = imageData.data;
    for (let index = 0; index < data.length; index += 4) {
      const red = data[index];
      const green = data[index + 1];
      const blue = data[index + 2];
      const max = Math.max(red, green, blue);
      const min = Math.min(red, green, blue);
      if (red > 235 && green > 235 && blue > 235 && max - min < 18) {
        data[index + 3] = 0;
      }
    }
    context.putImageData(imageData, 0, 0);
    return canvas.convertToBlob({ type: "image/png", quality: 0.95 });
  } finally {
    image.close();
  }
}

async function removeEdgeConnectedBackground(blob: Blob) {
  if (typeof createImageBitmap !== "function" || typeof OffscreenCanvas === "undefined") {
    return softRemoveWhiteBackground(blob);
  }

  const image = await createImageBitmap(blob);
  try {
    const canvas = new OffscreenCanvas(image.width, image.height);
    const context = canvas.getContext("2d");
    if (!context) throw new Error("当前浏览器不支持图片处理。");

    context.drawImage(image, 0, 0);
    const imageData = context.getImageData(0, 0, canvas.width, canvas.height);
    const { data, width, height } = imageData;
    const background = estimateBackgroundColor(data, width, height);
    const visited = new Uint8Array(width * height);
    const queue: number[] = [];

    const enqueue = (x: number, y: number) => {
      if (x < 0 || y < 0 || x >= width || y >= height) return;
      const point = y * width + x;
      if (visited[point]) return;
      const offset = point * 4;
      if (!isBackgroundLike(data, offset, background)) return;
      visited[point] = 1;
      queue.push(point);
    };

    for (let x = 0; x < width; x += 1) {
      enqueue(x, 0);
      enqueue(x, height - 1);
    }
    for (let y = 0; y < height; y += 1) {
      enqueue(0, y);
      enqueue(width - 1, y);
    }

    for (let cursor = 0; cursor < queue.length; cursor += 1) {
      const point = queue[cursor];
      const x = point % width;
      const y = Math.floor(point / width);
      enqueue(x + 1, y);
      enqueue(x - 1, y);
      enqueue(x, y + 1);
      enqueue(x, y - 1);
    }

    for (let point = 0; point < visited.length; point += 1) {
      if (!visited[point]) continue;
      const offset = point * 4;
      data[offset + 3] = 0;
    }

    context.putImageData(imageData, 0, 0);
    return canvas.convertToBlob({ type: "image/png", quality: 0.95 });
  } finally {
    image.close();
  }
}

function estimateBackgroundColor(data: Uint8ClampedArray, width: number, height: number) {
  const samples: Array<[number, number, number]> = [];
  const stepX = Math.max(1, Math.floor(width / 32));
  const stepY = Math.max(1, Math.floor(height / 32));

  for (let x = 0; x < width; x += stepX) {
    samples.push(readPixel(data, x, 0, width));
    samples.push(readPixel(data, x, height - 1, width));
  }
  for (let y = 0; y < height; y += stepY) {
    samples.push(readPixel(data, 0, y, width));
    samples.push(readPixel(data, width - 1, y, width));
  }

  const sum = samples.reduce((total, sample) => {
    total[0] += sample[0];
    total[1] += sample[1];
    total[2] += sample[2];
    return total;
  }, [0, 0, 0]);

  return {
    red: sum[0] / samples.length,
    green: sum[1] / samples.length,
    blue: sum[2] / samples.length,
  };
}

function readPixel(data: Uint8ClampedArray, x: number, y: number, width: number): [number, number, number] {
  const offset = (y * width + x) * 4;
  return [data[offset], data[offset + 1], data[offset + 2]];
}

function isBackgroundLike(
  data: Uint8ClampedArray,
  offset: number,
  background: { red: number; green: number; blue: number },
) {
  const red = data[offset];
  const green = data[offset + 1];
  const blue = data[offset + 2];
  const alpha = data[offset + 3];
  if (alpha < 12) return true;

  const distance = Math.sqrt(
    (red - background.red) ** 2 +
    (green - background.green) ** 2 +
    (blue - background.blue) ** 2,
  );
  const max = Math.max(red, green, blue);
  const min = Math.min(red, green, blue);
  const isNeutralLight = red > 246 && green > 246 && blue > 246 && max - min < 12 && distance <= 42;
  return distance <= 34 || isNeutralLight;
}

async function strengthenCutoutOpacity(blob: Blob) {
  if (typeof createImageBitmap !== "function" || typeof OffscreenCanvas === "undefined") {
    return blob;
  }

  const image = await createImageBitmap(blob);
  try {
    const canvas = new OffscreenCanvas(image.width, image.height);
    const context = canvas.getContext("2d");
    if (!context) return blob;

    context.drawImage(image, 0, 0);
    const imageData = context.getImageData(0, 0, canvas.width, canvas.height);
    const data = imageData.data;
    let visiblePixels = 0;
    let transparentPixels = 0;

    for (let index = 0; index < data.length; index += 4) {
      const alpha = data[index + 3];
      if (alpha <= 12) {
        data[index + 3] = 0;
        transparentPixels += 1;
        continue;
      }
      visiblePixels += 1;
      if (alpha < 230) data[index + 3] = Math.min(255, Math.round(alpha * 1.35));
    }

    const totalPixels = data.length / 4;
    if (visiblePixels / totalPixels < 0.035 || transparentPixels / totalPixels > 0.94) {
      context.clearRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0);
      return canvas.convertToBlob({ type: "image/png", quality: 0.98 });
    }

    context.putImageData(imageData, 0, 0);
    return canvas.convertToBlob({ type: "image/png", quality: 0.98 });
  } finally {
    image.close();
  }
}
