import {
  AlertTriangle,
  BarChart3,
  Bot,
  CheckCircle2,
  ChevronDown,
  Download,
  Eye,
  Film,
  Headphones,
  Image as ImageIcon,
  Layers3,
  Loader2,
  Menu,
  PackageCheck,
  Pause,
  Play,
  RefreshCw,
  Save,
  Scissors,
  Settings,
  Sparkles,
  Trash2,
  Upload,
  Wand2,
  X,
  ZoomIn
} from 'lucide-react';
import { removeBackground as imglyRemoveBackground, type Config as BackgroundRemovalConfig } from '@imgly/background-removal';
import { useEffect, useMemo, useRef, useState } from 'react';

const DEFAULT_CPA_URL = 'https://cpa.fengsha.online/v1';
const DEFAULT_SYSTEM_PROMPT = `你是资深电商主图设计策划。请根据用户输入的原始设计要求，改写成适合图片生成模型理解的清晰指令。要求：
1. 保留商品真实卖点，不夸大、不虚构参数；
2. 明确画面风格、背景氛围、构图重点、商品展示角度；
3. 强调商品主体清晰、不能变形、不能改变品牌和外观；
4. 中文文字要求简短、醒目、适合电商主图；
5. 输出内容直接可用于图片生成，不要解释过程。`;

type ModelConfig = {
  baseUrl: string;
  apiKey: string;
  selectedModel: string;
  manualModel: string;
  models: string[];
  status: 'idle' | 'ok' | 'warn' | 'error';
  message: string;
};

type SettingsState = {
  llm: ModelConfig;
  image: ModelConfig;
  video: ModelConfig;
  designPrompt: string;
};

type ImageAsset = {
  id: string;
  name: string;
  dataUrl: string;
  source: 'reference' | 'product-original' | 'product-cutout' | 'product-multiview' | 'generated';
};

type ProductAsset = {
  id: string;
  name: string;
  original: ImageAsset;
  cutout?: ImageAsset;
  cutoutStatus: 'idle' | 'processing' | 'done' | 'error';
  cutoutMessage?: string;
};

type FieldsState = {
  title: string;
  point1: string;
  point2: string;
  point3: string;
  price: string;
  style: string;
  requirements: string;
};

type GeneratedImage = {
  id: string;
  kind: 'square' | 'vertical';
  label: string;
  dataUrl: string;
  width: number;
  height: number;
  byteSize: number;
  format: string;
  prompt: string;
  createdAt: string;
};

type BusyState = {
  type: 'idle' | 'models' | 'cutout' | 'multiview' | 'optimize' | 'generate' | 'revise' | 'download';
  message: string;
};

type CutoutBatchState = {
  status: 'idle' | 'running' | 'pausing' | 'paused';
  done: number;
  total: number;
  fallbackCount: number;
  failedCount: number;
};

type GenerationTarget = GeneratedImage['kind'] | 'multiview';

type GenerationJob = {
  type: 'generate' | 'revise' | 'multiview';
  targets: GenerationTarget[];
  startedAt: number;
  label: string;
};

type GenerationProgress = {
  label: string;
  percent: number;
  phase: string;
  elapsedText: string;
  remainingText: string;
};

type ProductReferenceMode = 'originals' | 'cutouts' | 'multiview';

const GENERATION_ESTIMATE_MS = 3 * 60 * 1000;

const idleCutoutBatch = (): CutoutBatchState => ({
  status: 'idle',
  done: 0,
  total: 0,
  fallbackCount: 0,
  failedCount: 0
});

const emptyConfig = (): ModelConfig => ({
  baseUrl: DEFAULT_CPA_URL,
  apiKey: '',
  selectedModel: '',
  manualModel: '',
  models: [],
  status: 'idle',
  message: '未连接'
});

const defaultSettings = (): SettingsState => ({
  llm: emptyConfig(),
  image: { ...emptyConfig(), manualModel: 'gpt-image-2' },
  video: emptyConfig(),
  designPrompt: DEFAULT_SYSTEM_PROMPT
});

const defaultFields: FieldsState = {
  title: '去球！超干净',
  point1: '双刀头设计',
  point2: '三档去球模式',
  point3: '智能电量显示',
  price: '',
  style: '爆款卖点型',
  requirements: '参考爆款电商主图风格，商品主体大而清晰，背景干净有质感，卖点文字醒目，整体适合京东/天猫主图。'
};

const styleChips = ['爆款卖点型', '活动价格型', '品牌质感型', '功能对比型', '极简高级型'];

function readLocal<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? { ...fallback, ...JSON.parse(raw) } : fallback;
  } catch {
    return fallback;
  }
}

function asObject(value: unknown) {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

function readStored(key: string) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function sanitizeModelConfig(value: unknown, fallback = emptyConfig()): ModelConfig {
  const raw = asObject(value);
  if (!raw) return fallback;
  return {
    baseUrl: typeof raw.baseUrl === 'string' && raw.baseUrl.trim() ? raw.baseUrl : fallback.baseUrl,
    apiKey: typeof raw.apiKey === 'string' ? raw.apiKey : fallback.apiKey,
    selectedModel: typeof raw.selectedModel === 'string' ? raw.selectedModel : fallback.selectedModel,
    manualModel: typeof raw.manualModel === 'string' ? raw.manualModel : fallback.manualModel,
    models: Array.isArray(raw.models) ? raw.models.filter((item): item is string => typeof item === 'string') : fallback.models,
    status: ['idle', 'ok', 'warn', 'error'].includes(String(raw.status)) ? raw.status as ModelConfig['status'] : fallback.status,
    message: typeof raw.message === 'string' ? raw.message : fallback.message
  };
}

function readSettings(): SettingsState {
  const fallback = defaultSettings();
  const raw = asObject(readStored('ai-workbench-settings'));
  if (!raw) return fallback;
  return {
    llm: sanitizeModelConfig(raw.llm, fallback.llm),
    image: sanitizeModelConfig(raw.image, fallback.image),
    video: sanitizeModelConfig(raw.video, fallback.video),
    designPrompt: typeof raw.designPrompt === 'string' && raw.designPrompt.trim() ? raw.designPrompt : fallback.designPrompt
  };
}

function readFields(): FieldsState {
  const raw = asObject(readStored('ai-workbench-fields'));
  if (!raw) return defaultFields;
  return {
    title: typeof raw.title === 'string' ? raw.title : defaultFields.title,
    point1: typeof raw.point1 === 'string' ? raw.point1 : defaultFields.point1,
    point2: typeof raw.point2 === 'string' ? raw.point2 : defaultFields.point2,
    point3: typeof raw.point3 === 'string' ? raw.point3 : defaultFields.point3,
    price: typeof raw.price === 'string' ? raw.price : defaultFields.price,
    style: typeof raw.style === 'string' ? raw.style : defaultFields.style,
    requirements: typeof raw.requirements === 'string' ? raw.requirements : defaultFields.requirements
  };
}

function readHistory(): GeneratedImage[] {
  const raw = readStored('ai-workbench-history');
  if (!Array.isArray(raw)) return [];
  return raw.filter((item): item is GeneratedImage => {
    const row = asObject(item);
    return Boolean(
      row &&
      typeof row.id === 'string' &&
      (row.kind === 'square' || row.kind === 'vertical') &&
      typeof row.label === 'string' &&
      typeof row.dataUrl === 'string' &&
      typeof row.width === 'number' &&
      typeof row.height === 'number'
    );
  }).slice(0, 12);
}

function uid(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function yieldToBrowser() {
  return new Promise<void>((resolve) => window.setTimeout(resolve, 0));
}

function activeModel(config: ModelConfig) {
  return (config.manualModel.trim() || config.selectedModel || '').trim();
}

function fileToDataUrl(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

function dataUrlToBlob(dataUrl: string) {
  const [header, base64] = dataUrl.split(',');
  const mime = header.match(/data:([^;]+)/)?.[1] || 'image/png';
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}

function blobToDataUrl(blob: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

function bytesToText(bytes: number) {
  if (!bytes) return '-';
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)}KB`;
  return `${(bytes / 1024 / 1024).toFixed(2)}M`;
}

function durationText(milliseconds: number) {
  const totalSeconds = Math.max(0, Math.ceil(milliseconds / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  if (minutes <= 0) return `${seconds} 秒`;
  return `${minutes} 分 ${String(seconds).padStart(2, '0')} 秒`;
}

function generationPhase(percent: number) {
  if (percent < 18) return '读取参考图';
  if (percent < 42) return '设计构图中';
  if (percent < 68) return '细化商品主体';
  if (percent < 90) return '高清渲染中';
  return '等待模型返回';
}

function buildGenerationProgress(job: GenerationJob, now: number): GenerationProgress {
  const elapsed = Math.max(0, now - job.startedAt);
  const percent = Math.min(96, Math.max(3, Math.round((elapsed / GENERATION_ESTIMATE_MS) * 96)));
  const remaining = Math.max(0, GENERATION_ESTIMATE_MS - elapsed);
  return {
    label: job.label,
    percent,
    phase: generationPhase(percent),
    elapsedText: durationText(elapsed),
    remainingText: remaining > 0 ? durationText(remaining) : '即将完成'
  };
}

async function softRemoveWhiteBackground(dataUrl: string) {
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const node = new Image();
    node.onload = () => resolve(node);
    node.onerror = reject;
    node.src = dataUrl;
  });
  const canvas = document.createElement('canvas');
  canvas.width = img.naturalWidth;
  canvas.height = img.naturalHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('浏览器不支持图片处理。');
  ctx.drawImage(img, 0, 0);
  const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const data = imageData.data;
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    if (r > 235 && g > 235 && b > 235 && max - min < 18) {
      data[i + 3] = 0;
    }
  }
  ctx.putImageData(imageData, 0, 0);
  return canvas.toDataURL('image/png');
}

async function removeBackground(asset: ImageAsset): Promise<{ dataUrl: string; engine: 'ai' | 'fallback' }> {
  const config: BackgroundRemovalConfig = {
    model: 'isnet_quint8',
    output: {
      format: 'image/png',
      quality: 0.95
    }
  };

  try {
    const blob = await imglyRemoveBackground(dataUrlToBlob(asset.dataUrl), config);
    return { dataUrl: await blobToDataUrl(blob), engine: 'ai' };
  } catch (err) {
    console.warn('AI background removal failed, fallback to light removal.', err);
    return { dataUrl: await softRemoveWhiteBackground(asset.dataUrl), engine: 'fallback' };
  }
}

async function apiPost<T>(url: string, payload: unknown): Promise<T> {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data?.message || '请求失败，请稍后再试。');
  return data;
}

function modelPayload(config: ModelConfig) {
  return {
    baseUrl: config.baseUrl,
    apiKey: config.apiKey,
    model: activeModel(config)
  };
}

function ImageButton({
  image,
  label,
  onOpen,
  className = ''
}: {
  image?: ImageAsset | GeneratedImage | null;
  label: string;
  onOpen: (dataUrl: string, title: string) => void;
  className?: string;
}) {
  if (!image?.dataUrl) {
    return (
      <div className={`image-empty ${className}`}>
        <ImageIcon size={18} />
        <span>{label}</span>
      </div>
    );
  }

  return (
    <button className={`image-button ${className}`} type="button" onClick={() => onOpen(image.dataUrl, label)}>
      <img src={image.dataUrl} alt={label} />
      <span className="zoom-mark"><ZoomIn size={14} />点击放大</span>
    </button>
  );
}

function App() {
  const [settings, setSettings] = useState<SettingsState>(readSettings);
  const [fields, setFields] = useState<FieldsState>(readFields);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [referenceImage, setReferenceImage] = useState<ImageAsset | null>(null);
  const [products, setProducts] = useState<ProductAsset[]>([]);
  const [multiViewImage, setMultiViewImage] = useState<ImageAsset | null>(null);
  const [productReferenceMode, setProductReferenceMode] = useState<ProductReferenceMode>('originals');
  const [generated, setGenerated] = useState<GeneratedImage[]>(readHistory);
  const [modalImage, setModalImage] = useState<{ dataUrl: string; title: string } | null>(null);
  const [reviseTarget, setReviseTarget] = useState<GeneratedImage | null>(null);
  const [revisionPrompt, setRevisionPrompt] = useState('');
  const [busy, setBusy] = useState<BusyState>({ type: 'idle', message: '' });
  const [cutoutBatch, setCutoutBatch] = useState<CutoutBatchState>(idleCutoutBatch);
  const [generationJob, setGenerationJob] = useState<GenerationJob | null>(null);
  const [generationNow, setGenerationNow] = useState(Date.now());
  const [notice, setNotice] = useState<{ type: 'ok' | 'warn' | 'error'; text: string } | null>(null);
  const referenceInputRef = useRef<HTMLInputElement>(null);
  const productInputRef = useRef<HTMLInputElement>(null);
  const cutoutPauseRef = useRef(false);

  useEffect(() => {
    localStorage.setItem('ai-workbench-settings', JSON.stringify(settings));
  }, [settings]);

  useEffect(() => {
    localStorage.setItem('ai-workbench-fields', JSON.stringify(fields));
  }, [fields]);

  useEffect(() => {
    localStorage.setItem('ai-workbench-history', JSON.stringify(generated.slice(0, 12)));
  }, [generated]);

  useEffect(() => {
    if (!generationJob) return;
    setGenerationNow(Date.now());
    const timer = window.setInterval(() => setGenerationNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [generationJob]);

  const selectedReferences = useMemo(() => {
    const images: ImageAsset[] = [];
    const originalProducts = products.map((item) => item.original);
    const cutoutProducts = products.map((item) => item.cutout).filter(Boolean) as ImageAsset[];
    if (referenceImage) images.push(referenceImage);
    if (productReferenceMode === 'originals') images.push(...originalProducts);
    if (productReferenceMode === 'cutouts') images.push(...cutoutProducts);
    if (productReferenceMode === 'multiview' && multiViewImage) images.push(multiViewImage);
    return images;
  }, [referenceImage, products, productReferenceMode, multiViewImage]);

  const originalProductImages = useMemo(() => products.map((item) => item.original), [products]);
  const cutoutProductImages = useMemo(() => products.map((item) => item.cutout).filter(Boolean) as ImageAsset[], [products]);
  const activeProductImages = useMemo(() => {
    if (productReferenceMode === 'cutouts') return cutoutProductImages;
    if (productReferenceMode === 'multiview') return multiViewImage ? [multiViewImage] : [];
    return originalProductImages;
  }, [productReferenceMode, cutoutProductImages, multiViewImage, originalProductImages]);

  const referenceModeLabel = useMemo(() => {
    if (productReferenceMode === 'cutouts') return `抠图商品组（${cutoutProductImages.length} 张）`;
    if (productReferenceMode === 'multiview') return multiViewImage ? '多视图商品参考图' : '多视图商品参考图（未生成）';
    return `原始商品组（${originalProductImages.length} 张）`;
  }, [productReferenceMode, cutoutProductImages.length, multiViewImage, originalProductImages.length]);

  const latestSquare = generated.find((item) => item.kind === 'square');
  const latestVertical = generated.find((item) => item.kind === 'vertical');
  const generationProgress = generationJob ? buildGenerationProgress(generationJob, generationNow) : null;
  const squareProgress = generationJob?.targets.includes('square') ? generationProgress : null;
  const verticalProgress = generationJob?.targets.includes('vertical') ? generationProgress : null;
  const multiViewProgress = generationJob?.targets.includes('multiview') ? generationProgress : null;
  const isCutoutBatchRunning = cutoutBatch.status === 'running' || cutoutBatch.status === 'pausing';
  const cutoutActionDisabled = isCutoutBatchRunning || busy.type === 'cutout' || busy.type === 'multiview' || busy.type === 'generate' || busy.type === 'revise';
  const allProductsHaveCutouts = products.length > 0 && cutoutProductImages.length === products.length;
  const cutoutBatchButtonLabel = cutoutBatch.status === 'paused' ? '继续抠图' : allProductsHaveCutouts ? '全部重抠' : '全部抠图';
  const cutoutBatchStatusText = cutoutBatch.status === 'idle'
    ? ''
    : cutoutBatch.status === 'paused'
      ? `已暂停：${cutoutBatch.done} / ${cutoutBatch.total}`
      : cutoutBatch.status === 'pausing'
        ? `暂停中：${cutoutBatch.done} / ${cutoutBatch.total}`
        : `批量抠图：${cutoutBatch.done} / ${cutoutBatch.total}`;

  function patchSettings(section: keyof Pick<SettingsState, 'llm' | 'image' | 'video'>, patch: Partial<ModelConfig>) {
    setSettings((prev) => ({
      ...prev,
      [section]: { ...prev[section], ...patch }
    }));
  }

  async function chooseImage(file: File | undefined, kind: 'reference') {
    if (!file) return;
    const dataUrl = await fileToDataUrl(file);
    const asset: ImageAsset = { id: uid(kind), name: file.name, dataUrl, source: kind };
    setReferenceImage(asset);
  }

  async function chooseProductImages(fileList: FileList | null) {
    const files = Array.from(fileList || []).filter((file) => file.type.startsWith('image/'));
    if (!files.length) return;
    const rows = await Promise.all(files.map(async (file) => {
      const dataUrl = await fileToDataUrl(file);
      const original: ImageAsset = {
        id: uid('product-original'),
        name: file.name,
        dataUrl,
        source: 'product-original'
      };
      return {
        id: uid('product'),
        name: file.name,
        original,
        cutoutStatus: 'idle' as const
      };
    }));
    setProducts((prev) => [...prev, ...rows].slice(0, 8));
    setProductReferenceMode('originals');
    setNotice({ type: 'ok', text: `已加入 ${rows.length} 张商品图，可批量抠图或直接作为商品参考。` });
  }

  function patchProduct(id: string, patch: Partial<ProductAsset>) {
    setProducts((prev) => prev.map((item) => (item.id === id ? { ...item, ...patch } : item)));
  }

  function removeProduct(id: string) {
    setProducts((prev) => prev.filter((item) => item.id !== id));
  }

  function removeProductCutout(id: string) {
    setProducts((prev) => prev.map((item) => {
      if (item.id !== id) return item;
      return { ...item, cutout: undefined, cutoutStatus: 'idle', cutoutMessage: '' };
    }));
  }

  async function loadModels(section: keyof Pick<SettingsState, 'llm' | 'image' | 'video'>) {
    const config = settings[section];
    setBusy({ type: 'models', message: '正在获取模型列表...' });
    patchSettings(section, { status: 'warn', message: '获取中' });
    try {
      const data = await apiPost<{ models: string[] }>('/api/models/list', {
        baseUrl: config.baseUrl,
        apiKey: config.apiKey
      });
      patchSettings(section, {
        models: data.models,
        selectedModel: data.models.includes(config.selectedModel) ? config.selectedModel : data.models[0] || '',
        status: data.models.length ? 'ok' : 'warn',
        message: data.models.length ? `已获取 ${data.models.length} 个模型` : '未解析到模型，可手动填写'
      });
      setNotice({ type: 'ok', text: '模型列表已更新。' });
    } catch (err) {
      patchSettings(section, { status: 'error', message: String((err as Error).message) });
      setNotice({ type: 'error', text: String((err as Error).message) });
    } finally {
      setBusy({ type: 'idle', message: '' });
    }
  }

  async function testModel(section: keyof Pick<SettingsState, 'llm' | 'image' | 'video'>) {
    await loadModels(section);
  }

  function saveModel(section: keyof Pick<SettingsState, 'llm' | 'image' | 'video'>) {
    patchSettings(section, { status: 'ok', message: '已保存到浏览器本地' });
    setNotice({ type: 'ok', text: '配置已保存到浏览器本地。' });
  }

  async function handleCutout(productId: string) {
    if (isCutoutBatchRunning) {
      setNotice({ type: 'warn', text: '批量抠图正在进行中，请先暂停或等待这一轮结束。' });
      return;
    }
    const product = products.find((item) => item.id === productId);
    if (!product) {
      setNotice({ type: 'warn', text: '请先上传商品图。' });
      return;
    }
    setBusy({ type: 'cutout', message: '正在去背景，首次加载模型会稍慢...' });
    patchProduct(productId, { cutoutStatus: 'processing', cutoutMessage: '正在抠图' });
    try {
      const result = await removeBackground(product.original);
      const asset: ImageAsset = {
        id: uid('cutout'),
        name: `${product.name}-去背景.png`,
        dataUrl: result.dataUrl,
        source: 'product-cutout'
      };
      patchProduct(productId, {
        cutout: asset,
        cutoutStatus: 'done',
        cutoutMessage: result.engine === 'ai' ? 'AI 抠图完成' : '已用轻量方式兜底'
      });
      setProductReferenceMode('cutouts');
      setNotice({
        type: result.engine === 'ai' ? 'ok' : 'warn',
        text: result.engine === 'ai'
          ? '去背景完成，已切换到抠图商品组。'
          : 'AI 抠图模型加载失败，已生成轻量兜底抠图；复杂背景建议稍后重抠。'
      });
    } catch (err) {
      patchProduct(productId, { cutoutStatus: 'error', cutoutMessage: '抠图失败' });
      setNotice({ type: 'error', text: `去背景失败：${String((err as Error).message)}` });
    } finally {
      setBusy({ type: 'idle', message: '' });
    }
  }

  async function handleCutoutAll() {
    if (!products.length) {
      setNotice({ type: 'warn', text: '请先上传商品图。' });
      return;
    }
    if (isCutoutBatchRunning) return;

    const isResume = cutoutBatch.status === 'paused';
    const candidates = isResume
      ? products.filter((item) => item.cutoutStatus !== 'done' || !item.cutout)
      : products;
    const total = isResume ? Math.max(cutoutBatch.total, products.length) : candidates.length;
    let done = isResume ? Math.min(cutoutBatch.done, total) : 0;
    let fallbackCount = isResume ? cutoutBatch.fallbackCount : 0;
    let failedCount = isResume ? cutoutBatch.failedCount : 0;

    if (!candidates.length) {
      setCutoutBatch(idleCutoutBatch());
      setProductReferenceMode('cutouts');
      setNotice({ type: 'ok', text: '抠图商品组已经准备好了。' });
      return;
    }

    cutoutPauseRef.current = false;
    setBusy({ type: 'cutout', message: `正在批量抠图：${done} / ${total}` });
    setCutoutBatch({ status: 'running', done, total, fallbackCount, failedCount });

    for (const product of candidates) {
      if (cutoutPauseRef.current) break;
      setBusy({ type: 'cutout', message: `正在批量抠图：${done + 1} / ${total}` });
      setCutoutBatch({ status: 'running', done, total, fallbackCount, failedCount });
      patchProduct(product.id, { cutoutStatus: 'processing', cutoutMessage: '正在抠图' });
      await yieldToBrowser();
      try {
        const result = await removeBackground(product.original);
        if (result.engine === 'fallback') fallbackCount += 1;
        patchProduct(product.id, {
          cutout: {
            id: uid('cutout'),
            name: `${product.name}-去背景.png`,
            dataUrl: result.dataUrl,
            source: 'product-cutout'
          },
          cutoutStatus: 'done',
          cutoutMessage: result.engine === 'ai' ? 'AI 抠图完成' : '已用轻量方式兜底'
        });
        setProductReferenceMode('cutouts');
      } catch {
        failedCount += 1;
        patchProduct(product.id, { cutoutStatus: 'error', cutoutMessage: '抠图失败' });
      }
      done += 1;
      setBusy({ type: 'cutout', message: `正在批量抠图：${done} / ${total}` });
      setCutoutBatch({ status: cutoutPauseRef.current ? 'pausing' : 'running', done, total, fallbackCount, failedCount });
      await yieldToBrowser();
      if (cutoutPauseRef.current && done < total) {
        setCutoutBatch({ status: 'paused', done, total, fallbackCount, failedCount });
        setBusy({ type: 'idle', message: '' });
        setNotice({ type: 'warn', text: `批量抠图已暂停，当前进度 ${done} / ${total}。` });
        return;
      }
    }

    setProductReferenceMode('cutouts');
    setBusy({ type: 'idle', message: '' });
    setCutoutBatch(idleCutoutBatch());
    setNotice({
      type: fallbackCount || failedCount ? 'warn' : 'ok',
      text: failedCount
        ? `批量抠图完成，${failedCount} 张失败，${fallbackCount} 张使用轻量兜底。`
        : fallbackCount
          ? `批量抠图完成，其中 ${fallbackCount} 张使用了轻量兜底。`
          : '批量抠图完成，已切换到抠图商品组。'
    });
  }

  function pauseCutoutBatch() {
    if (!isCutoutBatchRunning) return;
    cutoutPauseRef.current = true;
    setCutoutBatch((prev) => ({ ...prev, status: 'pausing' }));
    setBusy({ type: 'cutout', message: '正在暂停批量抠图，当前这张完成后停止...' });
  }

  async function generateMultiViewReference() {
    if (generationJob) {
      setNotice({ type: 'warn', text: '当前还有图片正在生成，请等这一轮完成后再开始新的生图。' });
      return;
    }
    if (!activeModel(settings.image)) {
      setNotice({ type: 'warn', text: '请先在右上角设置里选择图片模型。' });
      setSettingsOpen(true);
      return;
    }
    const sourceImages = cutoutProductImages.length ? cutoutProductImages : originalProductImages;
    if (!sourceImages.length) {
      setNotice({ type: 'warn', text: '请先上传至少 1 张商品图。' });
      return;
    }
    setBusy({ type: 'multiview', message: '正在生成多视图商品参考图...' });
    setGenerationJob({
      type: 'multiview',
      targets: ['multiview'],
      startedAt: Date.now(),
      label: '正在生成多视图商品参考图'
    });
    try {
      const data = await apiPost<{ image: Omit<GeneratedImage, 'createdAt'> }>('/api/images/multiview-reference', {
        config: modelPayload(settings.image),
        fields,
        sourceImages
      });
      const asset: ImageAsset = {
        id: uid('product-multiview'),
        name: '多视图商品参考图',
        dataUrl: data.image.dataUrl,
        source: 'product-multiview'
      };
      setMultiViewImage(asset);
      setProductReferenceMode('multiview');
      setNotice({ type: 'ok', text: '多视图商品参考图已生成，后续主图会优先使用这张图作为商品参考。' });
    } catch (err) {
      setNotice({ type: 'error', text: String((err as Error).message) });
    } finally {
      setGenerationJob(null);
      setBusy({ type: 'idle', message: '' });
    }
  }

  async function optimizeRequirements() {
    if (!fields.requirements.trim()) {
      setNotice({ type: 'warn', text: '请先填写一点设计要求。' });
      return;
    }
    if (!activeModel(settings.llm)) {
      setNotice({ type: 'warn', text: '请先在右上角设置里选择语言模型。' });
      setSettingsOpen(true);
      return;
    }
    setBusy({ type: 'optimize', message: '正在用语言模型优化设计要求...' });
    try {
      const data = await apiPost<{ text: string }>('/api/llm/optimize-design', {
        config: modelPayload(settings.llm),
        systemPrompt: settings.designPrompt,
        userText: fields.requirements
      });
      setFields((prev) => ({ ...prev, requirements: data.text }));
      setNotice({ type: 'ok', text: '设计要求已优化。' });
    } catch (err) {
      setNotice({ type: 'error', text: String((err as Error).message) });
    } finally {
      setBusy({ type: 'idle', message: '' });
    }
  }

  async function generateImages(targets: Array<'square' | 'vertical'> = ['square', 'vertical']) {
    if (generationJob) {
      setNotice({ type: 'warn', text: '当前还有图片正在生成，请等这一轮完成后再开始新的生图。' });
      return;
    }
    if (!activeModel(settings.image)) {
      setNotice({ type: 'warn', text: '请先在右上角设置里选择图片模型。' });
      setSettingsOpen(true);
      return;
    }
    if (!activeProductImages.length) {
      setNotice({ type: 'warn', text: '请先上传商品图，或生成/选择一组商品参考源。' });
      return;
    }
    const label = targets.length > 1 ? '正在生成双尺寸主图' : `正在生成 ${targets[0] === 'square' ? '1:1' : '3:4'} 主图`;
    setBusy({ type: 'generate', message: targets.length > 1 ? '正在生成双尺寸主图...' : '正在生成主图...' });
    setGenerationJob({
      type: 'generate',
      targets,
      startedAt: Date.now(),
      label
    });
    try {
      const data = await apiPost<{ images: Omit<GeneratedImage, 'createdAt'>[] }>('/api/images/generate', {
        config: modelPayload(settings.image),
        fields,
        selectedReferences,
        referenceModeLabel,
        targets
      });
      const stamped = data.images.map((image) => ({ ...image, createdAt: new Date().toLocaleString() }));
      setGenerated((prev) => [...stamped, ...prev].slice(0, 12));
      setNotice({ type: 'ok', text: `已生成 ${stamped.length} 张主图。` });
    } catch (err) {
      setNotice({ type: 'error', text: String((err as Error).message) });
    } finally {
      setGenerationJob(null);
      setBusy({ type: 'idle', message: '' });
    }
  }

  async function reviseImage() {
    if (generationJob) {
      setNotice({ type: 'warn', text: '当前还有图片正在生成，请等这一轮完成后再开始新的生图。' });
      return;
    }
    if (!reviseTarget) return;
    if (!revisionPrompt.trim()) {
      setNotice({ type: 'warn', text: '请填写这张图要怎么优化。' });
      return;
    }
    setBusy({ type: 'revise', message: '正在基于当前图片二次生成...' });
    setGenerationJob({
      type: 'revise',
      targets: [reviseTarget.kind],
      startedAt: Date.now(),
      label: '正在基于此图二次生成'
    });
    try {
      const data = await apiPost<{ image: Omit<GeneratedImage, 'createdAt'> }>('/api/images/regenerate-from-image', {
        config: modelPayload(settings.image),
        fields,
        baseImage: reviseTarget,
        revisionPrompt
      });
      setGenerated((prev) => [{ ...data.image, createdAt: new Date().toLocaleString() }, ...prev].slice(0, 12));
      setReviseTarget(null);
      setRevisionPrompt('');
      setNotice({ type: 'ok', text: '已基于当前图片生成新的优化版本。' });
    } catch (err) {
      setNotice({ type: 'error', text: String((err as Error).message) });
    } finally {
      setGenerationJob(null);
      setBusy({ type: 'idle', message: '' });
    }
  }

  function downloadSingle(image: GeneratedImage) {
    const link = document.createElement('a');
    link.href = image.dataUrl;
    link.download = `AI-002-${image.kind}-${image.width}x${image.height}.jpg`;
    link.click();
  }

  async function batchDownload() {
    if (!generated.length) {
      setNotice({ type: 'warn', text: '当前没有可下载的图片。' });
      return;
    }
    setBusy({ type: 'download', message: '正在打包图片...' });
    try {
      const response = await fetch('/api/images/batch-download', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          images: generated.map((image, index) => ({
            dataUrl: image.dataUrl,
            kind: image.kind,
            filename: `AI-002-${index + 1}-${image.kind}-${image.width}x${image.height}.jpg`
          }))
        })
      });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data?.message || '批量下载失败。');
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'AI-002-main-images.zip';
      link.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setNotice({ type: 'error', text: String((err as Error).message) });
    } finally {
      setBusy({ type: 'idle', message: '' });
    }
  }

  const checklist = [
    { ok: Boolean(activeModel(settings.image)), text: '图片模型已选择' },
    { ok: products.length > 0, text: `商品图已上传 ${products.length} 张` },
    { ok: activeProductImages.length > 0, text: `当前参考源：${referenceModeLabel}` },
    { ok: productReferenceMode !== 'cutouts' || cutoutProductImages.length > 0, text: '抠图商品组可用于生图' },
    { ok: Boolean(fields.title.trim() || fields.requirements.trim()), text: '标题或设计要求已填写' },
    { ok: generated.every((img) => img.byteSize <= 3 * 1024 * 1024), text: '生成图尽量控制在 3M 内' },
    { ok: generated.length > 0, text: '已有可下载生成图' }
  ];

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="sidebar-brand">
          <span className="brand-mark">AI</span>
          <div>
            <strong>电商工作台</strong>
            <small>内容增长工具</small>
          </div>
        </div>
        <nav className="nav-groups">
          <button className="nav-item active" type="button"><Layers3 size={18} /><span>内容创作</span></button>
          <button className="nav-sub active" type="button">AI-002 主图设计</button>
          <button className="nav-sub" type="button">AI-003 详情页</button>
          <button className="nav-sub" type="button">AI-004/005 短视频</button>
          <button className="nav-item" type="button"><BarChart3 size={18} /><span>数据增长</span></button>
          <button className="nav-item" type="button"><Headphones size={18} /><span>客服知识</span></button>
          <button className="nav-item" type="button"><Bot size={18} /><span>自动执行</span></button>
        </nav>
        <div className="sidebar-note">
          <PackageCheck size={16} />
          <span>第一版专注主图生成，其他模块预留入口。</span>
        </div>
      </aside>

      <main className="workbench">
        <header className="topbar">
          <div className="topbar-left">
            <button className="icon-button ghost" type="button" aria-label="菜单"><Menu size={18} /></button>
            <div>
              <div className="breadcrumb">内容创作 / 主图设计</div>
              <h1>AI-002 主图设计</h1>
            </div>
          </div>
          <div className="topbar-actions">
            <div className={`status-pill ${activeModel(settings.image) ? 'ok' : 'warn'}`}>
              {activeModel(settings.image) ? `图片模型：${activeModel(settings.image)}` : '待选择图片模型'}
            </div>
            <button className="settings-button" type="button" onClick={() => setSettingsOpen(true)}>
              <Settings size={18} />
              设置
            </button>
          </div>
        </header>

        {notice && (
          <div className={`notice ${notice.type}`}>
            {notice.type === 'ok' ? <CheckCircle2 size={16} /> : <AlertTriangle size={16} />}
            <span>{notice.text}</span>
            <button type="button" onClick={() => setNotice(null)}><X size={14} /></button>
          </div>
        )}

        <section className="workspace-grid">
          <section className="panel input-panel">
            <div className="panel-heading">
              <div>
                <p className="eyebrow">Step 1</p>
                <h2>素材与卖点</h2>
              </div>
              <span className="tiny-badge">{selectedReferences.length} 张参考</span>
            </div>

            <div className="panel-scroll">
              <div className="block">
                <label className="block-title">参考主图</label>
                <input ref={referenceInputRef} hidden type="file" accept="image/*" onChange={(event) => chooseImage(event.target.files?.[0], 'reference')} />
                <div className="upload-row">
                  <ImageButton image={referenceImage} label="参考主图" onOpen={(dataUrl, title) => setModalImage({ dataUrl, title })} />
                  <div className="upload-actions">
                    <button className="secondary-button" type="button" onClick={() => referenceInputRef.current?.click()}><Upload size={15} />上传</button>
                    <button className="text-button danger" type="button" onClick={() => setReferenceImage(null)} disabled={!referenceImage}><Trash2 size={14} />移除</button>
                  </div>
                </div>
                <p className="micro-copy">参考图只学习风格、构图、背景和排版。</p>
              </div>

              <div className="block">
                <label className="block-title">商品图处理</label>
                <input
                  ref={productInputRef}
                  hidden
                  multiple
                  type="file"
                  accept="image/*"
                  onChange={(event) => {
                    chooseProductImages(event.target.files);
                    event.currentTarget.value = '';
                  }}
                />
                <div className="button-line">
                  <button className="secondary-button" type="button" onClick={() => productInputRef.current?.click()}>
                    <Upload size={15} />上传多张商品图
                  </button>
                  <div className="cutout-batch-actions">
                    <button className="secondary-button" type="button" onClick={handleCutoutAll} disabled={!products.length || isCutoutBatchRunning || busy.type === 'cutout'}>
                      {cutoutBatch.status === 'paused' ? <Play size={15} /> : busy.type === 'cutout' ? <Loader2 className="spin" size={15} /> : <Scissors size={15} />}
                      {cutoutBatchButtonLabel}
                    </button>
                    {isCutoutBatchRunning && (
                      <button className="secondary-button pause" type="button" onClick={pauseCutoutBatch} disabled={cutoutBatch.status === 'pausing'}>
                        {cutoutBatch.status === 'pausing' ? <Loader2 className="spin" size={15} /> : <Pause size={15} />}
                        {cutoutBatch.status === 'pausing' ? '暂停中' : '暂停'}
                      </button>
                    )}
                  </div>
                  {cutoutBatchStatusText && (
                    <span className={`batch-status ${cutoutBatch.status}`}>{cutoutBatchStatusText}</span>
                  )}
                </div>

                <div className="product-list">
                  {products.length === 0 ? (
                    <div className="product-empty">
                      <ImageIcon size={24} />
                      <strong>还没有商品图</strong>
                      <span>建议上传 2-6 张不同角度，后续商品形态会更准确。</span>
                    </div>
                  ) : products.map((product, index) => (
                    <ProductCard
                      key={product.id}
                      index={index}
                      product={product}
                      disabled={cutoutActionDisabled}
                      onOpen={(dataUrl, title) => setModalImage({ dataUrl, title })}
                      onCutout={() => handleCutout(product.id)}
                      onRemove={() => removeProduct(product.id)}
                      onRemoveCutout={() => removeProductCutout(product.id)}
                    />
                  ))}
                </div>

                <div className="source-selector">
                  <button
                    className={`source-card ${productReferenceMode === 'originals' ? 'selected' : ''}`}
                    type="button"
                    disabled={!originalProductImages.length}
                    onClick={() => setProductReferenceMode('originals')}
                  >
                    <strong>原始商品组</strong>
                    <span>{originalProductImages.length} 张原图，保留真实拍摄细节</span>
                  </button>
                  <button
                    className={`source-card ${productReferenceMode === 'cutouts' ? 'selected' : ''}`}
                    type="button"
                    disabled={!cutoutProductImages.length}
                    onClick={() => setProductReferenceMode('cutouts')}
                  >
                    <strong>抠图商品组</strong>
                    <span>{cutoutProductImages.length} 张透明底，更适合重新设计背景</span>
                  </button>
                  <button
                    className={`source-card ${productReferenceMode === 'multiview' ? 'selected' : ''}`}
                    type="button"
                    disabled={!multiViewImage}
                    onClick={() => setProductReferenceMode('multiview')}
                  >
                    <strong>多视图参考图</strong>
                    <span>{multiViewImage ? '已生成，可作为下一轮商品参考' : '先生成后可选择'}</span>
                  </button>
                </div>

                <div className={`multiview-strip ${multiViewProgress ? 'processing' : ''}`}>
                  <div className="multiview-preview">
                    {multiViewProgress ? (
                      <GenerationProgressPanel kind="multiview" progress={multiViewProgress} compact />
                    ) : (
                      <ImageButton image={multiViewImage} label="多视图商品参考图" onOpen={(dataUrl, title) => setModalImage({ dataUrl, title })} className="checker-soft" />
                    )}
                  </div>
                  <div className="multiview-actions">
                    <button className="primary-button small" type="button" onClick={generateMultiViewReference} disabled={!products.length || Boolean(generationJob)}>
                      {busy.type === 'multiview' ? <Loader2 className="spin" size={15} /> : <Sparkles size={15} />}生成多视图
                    </button>
                    <div className="multiview-note">
                      <strong>{multiViewImage ? '可作为商品参考' : '先生成后可选择'}</strong>
                      <span>整合多个角度，帮助后续主图更稳定地保持商品外观。</span>
                    </div>
                  </div>
                </div>
                <p className="micro-copy">后续主图生成会使用：{referenceModeLabel}。</p>
              </div>

              <div className="block">
                <label className="block-title">主标题与卖点</label>
                <input value={fields.title} onChange={(event) => setFields({ ...fields, title: event.target.value })} placeholder="例如：去球！超干净" />
                <div className="mini-grid">
                  <input value={fields.point1} onChange={(event) => setFields({ ...fields, point1: event.target.value })} placeholder="卖点 1" />
                  <input value={fields.point2} onChange={(event) => setFields({ ...fields, point2: event.target.value })} placeholder="卖点 2" />
                </div>
                <div className="mini-grid">
                  <input value={fields.point3} onChange={(event) => setFields({ ...fields, point3: event.target.value })} placeholder="卖点 3" />
                  <input value={fields.price} onChange={(event) => setFields({ ...fields, price: event.target.value })} placeholder="价格/活动，可选" />
                </div>
              </div>

              <div className="block">
                <label className="block-title">风格模板</label>
                <div className="chips">
                  {styleChips.map((chip) => (
                    <button key={chip} className={fields.style === chip ? 'chip selected' : 'chip'} type="button" onClick={() => setFields({ ...fields, style: chip })}>
                      {chip}
                    </button>
                  ))}
                </div>
              </div>

              <div className="block">
                <label className="block-title">设计要求</label>
                <div className="textarea-wrap">
                  <textarea value={fields.requirements} onChange={(event) => setFields({ ...fields, requirements: event.target.value })} rows={5} placeholder="描述你希望画面怎么设计..." />
                  <button className="ai-polish" type="button" onClick={optimizeRequirements} disabled={busy.type === 'optimize'}>
                    {busy.type === 'optimize' ? <Loader2 className="spin" size={14} /> : <Wand2 size={14} />}
                    AI优化
                  </button>
                </div>
              </div>
            </div>
          </section>

          <section className="panel preview-panel">
            <div className="panel-heading">
              <div>
                <p className="eyebrow">Step 2</p>
                <h2>双尺寸主图预览</h2>
              </div>
              <span className="tiny-badge">1440 输出</span>
            </div>

            <div className="preview-stage">
              <GeneratedCard
                title="1:1 主图"
                subtitle="1440×1440"
                image={latestSquare}
                placeholderKind="square"
                progress={squareProgress}
                onOpen={(dataUrl, title) => setModalImage({ dataUrl, title })}
                onDownload={downloadSingle}
                onRegenerate={() => generateImages(['square'])}
                onRevise={(image) => setReviseTarget(image)}
              />
              <GeneratedCard
                title="3:4 主图"
                subtitle="1440×1920"
                image={latestVertical}
                placeholderKind="vertical"
                progress={verticalProgress}
                onOpen={(dataUrl, title) => setModalImage({ dataUrl, title })}
                onDownload={downloadSingle}
                onRegenerate={() => generateImages(['vertical'])}
                onRevise={(image) => setReviseTarget(image)}
              />
            </div>

            <div className="generate-actions">
              <button className="primary-button" type="button" onClick={() => generateImages()} disabled={Boolean(generationJob)}>
                {busy.type === 'generate' ? <Loader2 className="spin" size={17} /> : <Sparkles size={17} />}
                生成双尺寸主图
              </button>
              <button className="secondary-button" type="button" onClick={() => generateImages(['square'])} disabled={Boolean(generationJob)}>只生成 1:1</button>
              <button className="secondary-button" type="button" onClick={() => generateImages(['vertical'])} disabled={Boolean(generationJob)}>只生成 3:4</button>
            </div>
            <p className="flow-note">重新生成：基于原始参考图和当前表单重新出图。基于此图优化：用当前生成图 + 新要求做二次生成。</p>
          </section>

          <section className="panel output-panel">
            <div className="panel-heading">
              <div>
                <p className="eyebrow">Step 3</p>
                <h2>历史与下载</h2>
              </div>
              <button className="secondary-button compact" type="button" onClick={batchDownload}><Download size={14} />批量下载</button>
            </div>

            <div className="quality-box">
              {checklist.map((item) => (
                <div key={item.text} className={item.ok ? 'quality-row ok' : 'quality-row'}>
                  {item.ok ? <CheckCircle2 size={15} /> : <AlertTriangle size={15} />}
                  <span>{item.text}</span>
                </div>
              ))}
            </div>

            <div className="history-list">
              {generated.length === 0 ? (
                <div className="empty-history">
                  <ImageIcon size={28} />
                  <strong>还没有生成记录</strong>
                  <span>生成后会在这里显示，支持放大、下载和二次生成。</span>
                </div>
              ) : generated.map((image) => (
                <article className="history-card" key={image.id}>
                  <ImageButton image={image} label={`${image.label} 生成图`} onOpen={(dataUrl, title) => setModalImage({ dataUrl, title })} />
                  <div className="history-meta">
                    <strong>{image.label}</strong>
                    <span>{image.createdAt}</span>
                    <span>{bytesToText(image.byteSize)} / {image.format}</span>
                  </div>
                  <div className="history-actions">
                    <button type="button" onClick={() => downloadSingle(image)}><Download size={14} />下载</button>
                    <button type="button" disabled={Boolean(generationJob)} onClick={() => setReviseTarget(image)}><Wand2 size={14} />基于此图优化</button>
                    <button type="button" disabled={Boolean(generationJob)} onClick={() => generateImages([image.kind])}><RefreshCw size={14} />重新生成</button>
                  </div>
                </article>
              ))}
            </div>
          </section>
        </section>

        {busy.type !== 'idle' && (
          <div className="busy-toast">
            <Loader2 className="spin" size={16} />
            <span>{busy.message}</span>
          </div>
        )}
      </main>

      <SettingsDrawer
        open={settingsOpen}
        settings={settings}
        onClose={() => setSettingsOpen(false)}
        onPatch={patchSettings}
        onLoadModels={loadModels}
        onSave={saveModel}
        onTest={testModel}
        onPromptChange={(value) => setSettings((prev) => ({ ...prev, designPrompt: value }))}
      />

      {modalImage && (
        <div className="modal-backdrop" onClick={() => setModalImage(null)}>
          <div className="image-modal" onClick={(event) => event.stopPropagation()}>
            <div className="modal-head">
              <strong>{modalImage.title}</strong>
              <button type="button" onClick={() => setModalImage(null)}><X size={18} /></button>
            </div>
            <img src={modalImage.dataUrl} alt={modalImage.title} />
            <p>图片放大查看</p>
          </div>
        </div>
      )}

      {reviseTarget && (
        <div className="modal-backdrop" onClick={() => setReviseTarget(null)}>
          <div className="revise-modal" onClick={(event) => event.stopPropagation()}>
            <div className="modal-head">
              <div>
                <strong>基于此图优化</strong>
                <span>这会用当前图片 + 新要求做二次生成</span>
              </div>
              <button type="button" onClick={() => setReviseTarget(null)}><X size={18} /></button>
            </div>
            <div className="revise-body">
              <ImageButton image={reviseTarget} label="待优化图片" onOpen={(dataUrl, title) => setModalImage({ dataUrl, title })} />
              <textarea value={revisionPrompt} onChange={(event) => setRevisionPrompt(event.target.value)} rows={7} placeholder="例如：保留商品和整体构图，把背景改得更高级，减少底部文字，突出智能电量显示。" />
            </div>
            {generationJob?.type === 'revise' && generationProgress && (
              <GenerationProgressPanel kind={reviseTarget.kind} progress={generationProgress} compact />
            )}
            <div className="modal-actions">
              <button className="secondary-button" type="button" onClick={() => setReviseTarget(null)}>取消</button>
              <button className="primary-button" type="button" onClick={reviseImage} disabled={busy.type === 'revise'}>
                {busy.type === 'revise' ? <Loader2 className="spin" size={16} /> : <Wand2 size={16} />}
                开始二次生成
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function ProductCard({
  product,
  index,
  disabled,
  onOpen,
  onCutout,
  onRemove,
  onRemoveCutout
}: {
  product: ProductAsset;
  index: number;
  disabled: boolean;
  onOpen: (dataUrl: string, title: string) => void;
  onCutout: () => void;
  onRemove: () => void;
  onRemoveCutout: () => void;
}) {
  const processing = product.cutoutStatus === 'processing';

  return (
    <article className="product-card">
      <div className="product-card-head">
        <div>
          <strong>商品图 {index + 1}</strong>
          <span title={product.name}>{product.name}</span>
        </div>
        <button type="button" onClick={onRemove} disabled={processing} aria-label="移除商品图">
          <Trash2 size={13} />
        </button>
      </div>

      <div className="product-images">
        <div>
          <span className="image-label">原图</span>
          <ImageButton image={product.original} label={`商品原图 ${index + 1}`} onOpen={onOpen} className="checker-soft product-thumb" />
        </div>
        <div>
          <span className="image-label">抠图</span>
          <ImageButton image={product.cutout} label={`抠图结果 ${index + 1}`} onOpen={onOpen} className="checker product-thumb" />
        </div>
      </div>

      <div className="product-actions">
        <button type="button" onClick={onCutout} disabled={disabled || processing}>
          {processing ? <Loader2 className="spin" size={14} /> : <Scissors size={14} />}
          {product.cutout ? '重新抠图' : '去背景'}
        </button>
        <button type="button" onClick={onRemoveCutout} disabled={!product.cutout || processing}>
          <X size={14} />移除抠图
        </button>
        <span className={`cutout-state ${product.cutoutStatus}`}>{product.cutoutMessage || '待处理'}</span>
      </div>
    </article>
  );
}

function GeneratedCard({
  title,
  subtitle,
  image,
  placeholderKind,
  progress,
  onOpen,
  onDownload,
  onRegenerate,
  onRevise
}: {
  title: string;
  subtitle: string;
  image?: GeneratedImage;
  placeholderKind: 'square' | 'vertical';
  progress?: GenerationProgress | null;
  onOpen: (dataUrl: string, title: string) => void;
  onDownload: (image: GeneratedImage) => void;
  onRegenerate: () => void;
  onRevise: (image: GeneratedImage) => void;
}) {
  const isGenerating = Boolean(progress);

  return (
    <article className={`generated-card ${placeholderKind}`}>
      <div className="generated-head">
        <div>
          <strong>{title}</strong>
          <span>{subtitle}</span>
        </div>
        <span className="click-tip"><Eye size={13} />点击放大</span>
      </div>
      {progress ? (
        <GenerationProgressPanel kind={placeholderKind} progress={progress} />
      ) : image ? (
        <ImageButton image={image} label={title} onOpen={onOpen} />
      ) : (
        <EmptyPreviewCanvas kind={placeholderKind} subtitle={subtitle} />
      )}
      <div className="generated-actions">
        <button type="button" disabled={isGenerating} onClick={onRegenerate}><RefreshCw size={14} />重新生成</button>
        <button type="button" disabled={!image || isGenerating} onClick={() => image && onRevise(image)}><Wand2 size={14} />基于此图优化</button>
        <button type="button" disabled={!image || isGenerating} onClick={() => image && onDownload(image)}><Download size={14} />下载</button>
      </div>
    </article>
  );
}

function EmptyPreviewCanvas({ kind, subtitle }: { kind: 'square' | 'vertical'; subtitle: string }) {
  return (
    <div className={`empty-preview-canvas ${kind}`}>
      <div className="empty-preview-grid" />
      <div className="empty-preview-mark">
        <Sparkles size={22} />
      </div>
      <strong>等待生成</strong>
      <span>{subtitle}</span>
    </div>
  );
}

function GenerationProgressPanel({
  kind,
  progress,
  compact = false
}: {
  kind: GenerationTarget;
  progress: GenerationProgress;
  compact?: boolean;
}) {
  return (
    <div className={`generation-progress-panel ${kind} ${compact ? 'compact' : ''}`}>
      <div className="generation-field">
        <span className="generation-scan" />
        <span className="generation-spark s1" />
        <span className="generation-spark s2" />
        <span className="generation-spark s3" />
        <div className="generation-core">
          <Sparkles size={compact ? 18 : 24} />
        </div>
      </div>
      <div className="generation-copy">
        <span>AI 正在生图</span>
        <strong>{progress.label}</strong>
      </div>
      <div className="generation-bar" aria-label={`生成进度 ${progress.percent}%`}>
        <span style={{ width: `${progress.percent}%` }} />
      </div>
      <div className="generation-meta">
        <strong>{progress.percent}%</strong>
        <span>{progress.phase}</span>
        <span>预计剩余 {progress.remainingText}</span>
      </div>
    </div>
  );
}

function SettingsDrawer({
  open,
  settings,
  onClose,
  onPatch,
  onLoadModels,
  onSave,
  onTest,
  onPromptChange
}: {
  open: boolean;
  settings: SettingsState;
  onClose: () => void;
  onPatch: (section: keyof Pick<SettingsState, 'llm' | 'image' | 'video'>, patch: Partial<ModelConfig>) => void;
  onLoadModels: (section: keyof Pick<SettingsState, 'llm' | 'image' | 'video'>) => void;
  onSave: (section: keyof Pick<SettingsState, 'llm' | 'image' | 'video'>) => void;
  onTest: (section: keyof Pick<SettingsState, 'llm' | 'image' | 'video'>) => void;
  onPromptChange: (value: string) => void;
}) {
  return (
    <div className={`drawer-layer ${open ? 'open' : ''}`} aria-hidden={!open}>
      <button className="drawer-scrim" type="button" onClick={onClose} aria-label="关闭设置" />
      <aside className="settings-drawer">
        <div className="drawer-head">
          <div>
            <p className="eyebrow">统一配置</p>
            <h2>模型设置中心</h2>
          </div>
          <button className="icon-button" type="button" onClick={onClose}><X size={18} /></button>
        </div>
        <div className="drawer-scroll">
          <ModelCard
            title="语言模型"
            desc="用于优化设计要求、后续文案生成"
            section="llm"
            config={settings.llm}
            onPatch={onPatch}
            onLoadModels={onLoadModels}
            onSave={onSave}
            onTest={onTest}
          />
          <ModelCard
            title="图片模型"
            desc="用于主图生成与二次生成"
            section="image"
            config={settings.image}
            onPatch={onPatch}
            onLoadModels={onLoadModels}
            onSave={onSave}
            onTest={onTest}
          />
          <ModelCard
            title="视频模型"
            desc="预留给短视频生成"
            section="video"
            config={settings.video}
            onPatch={onPatch}
            onLoadModels={onLoadModels}
            onSave={onSave}
            onTest={onTest}
          />

          <section className="settings-card">
            <div className="settings-card-head">
              <div>
                <strong>设计要求优化提示词</strong>
                <span>点击“AI优化”时使用</span>
              </div>
            </div>
            <textarea className="prompt-editor" value={settings.designPrompt} onChange={(event) => onPromptChange(event.target.value)} rows={9} />
          </section>
        </div>
      </aside>
    </div>
  );
}

function ModelCard({
  title,
  desc,
  section,
  config,
  onPatch,
  onLoadModels,
  onSave,
  onTest
}: {
  title: string;
  desc: string;
  section: keyof Pick<SettingsState, 'llm' | 'image' | 'video'>;
  config: ModelConfig;
  onPatch: (section: keyof Pick<SettingsState, 'llm' | 'image' | 'video'>, patch: Partial<ModelConfig>) => void;
  onLoadModels: (section: keyof Pick<SettingsState, 'llm' | 'image' | 'video'>) => void;
  onSave: (section: keyof Pick<SettingsState, 'llm' | 'image' | 'video'>) => void;
  onTest: (section: keyof Pick<SettingsState, 'llm' | 'image' | 'video'>) => void;
}) {
  return (
    <section className="settings-card">
      <div className="settings-card-head">
        <div>
          <strong>{title}</strong>
          <span>{desc}</span>
        </div>
        <span className={`config-status ${config.status}`}>{config.message || '未连接'}</span>
      </div>
      <label>
        URL
        <input value={config.baseUrl} onChange={(event) => onPatch(section, { baseUrl: event.target.value })} placeholder={DEFAULT_CPA_URL} />
      </label>
      <label>
        API Key
        <input type="password" value={config.apiKey} onChange={(event) => onPatch(section, { apiKey: event.target.value })} placeholder="Bearer Key，会保存在浏览器本地" />
      </label>
      <div className="model-row">
        <label>
          模型列表
          <span className="select-wrap">
            <select value={config.selectedModel} onChange={(event) => onPatch(section, { selectedModel: event.target.value, manualModel: '' })}>
              <option value="">未选择</option>
              {config.models.map((model) => <option key={model} value={model}>{model}</option>)}
            </select>
            <ChevronDown size={14} />
          </span>
        </label>
        <label>
          手动模型
          <input value={config.manualModel} onChange={(event) => onPatch(section, { manualModel: event.target.value })} placeholder={section === 'image' ? 'gpt-image-2' : '可手动填写'} />
        </label>
      </div>
      <div className="settings-actions">
        <button className="secondary-button" type="button" onClick={() => onLoadModels(section)}><RefreshCw size={14} />获取模型</button>
        <button className="secondary-button" type="button" onClick={() => onTest(section)}><CheckCircle2 size={14} />测试连接</button>
        <button className="primary-button small" type="button" onClick={() => onSave(section)}><Save size={14} />保存</button>
      </div>
    </section>
  );
}

export default App;
