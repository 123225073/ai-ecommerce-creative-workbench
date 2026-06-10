import express from 'express';
import sharp from 'sharp';
import archiver from 'archiver';
import { PassThrough } from 'node:stream';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';

const app = express();
const PORT = Number(process.env.PORT || 3001);
const DEFAULT_IMAGE_MODEL = 'gpt-image-2';

app.use(express.json({ limit: '60mb' }));

function normalizeBaseUrl(value) {
  let base = String(value || '').trim();
  if (!base) throw new Error('请先填写 CPA 服务 URL。');
  base = base.replace(/\/+$/, '');
  if (/github\.com\/router-for-me\/CLIProxyAPI/i.test(base)) {
    throw new Error('这里要填部署后的 CPA API 服务地址，不是 GitHub 仓库地址。');
  }
  if (!/^https?:\/\//i.test(base)) {
    throw new Error('CPA 服务 URL 必须以 http:// 或 https:// 开头。');
  }
  return base;
}

function joinApiUrl(base, endpoint) {
  let cleanBase = normalizeBaseUrl(base);
  const cleanEndpoint = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
  if (cleanBase.endsWith('/v1') && cleanEndpoint.startsWith('/v1/')) {
    cleanBase = cleanBase.slice(0, -3);
  }
  return cleanBase + cleanEndpoint;
}

function buildHeaders(apiKey, withJson = false) {
  const headers = { Accept: 'application/json' };
  if (withJson) headers['Content-Type'] = 'application/json';
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
  return headers;
}

async function readJsonOrText(response) {
  const text = await response.text();
  try {
    return text ? JSON.parse(text) : {};
  } catch {
    return { text };
  }
}

function parseModelList(data) {
  let list = [];
  if (Array.isArray(data?.data)) list = data.data;
  else if (Array.isArray(data?.models)) list = data.models;
  else if (Array.isArray(data)) list = data;
  return [...new Set(list.map((item) => {
    if (typeof item === 'string') return item;
    return item?.id || item?.name || item?.model || item?.alias || '';
  }).filter(Boolean))];
}

function toSafeMessage(err) {
  const raw = String(err?.message || err || '请求失败');
  if (/401|unauthorized|api key/i.test(raw)) return 'API Key 可能不正确，或者这个 Key 没有权限访问该模型。';
  if (/404|not found/i.test(raw)) return 'CPA 地址或接口路径不正确，请确认 URL 是否填写为 https://cpa.fengsha.online/v1。';
  if (/timeout|aborted/i.test(raw)) return '请求等待太久已取消，请降低生成数量或稍后再试。';
  if (/fetch failed|ENOTFOUND|ECONNREFUSED/i.test(raw)) return '当前电脑无法连接到 CPA 服务，请检查网络、代理或 URL。';
  return raw.replace(/Bearer\s+[A-Za-z0-9._-]+/g, 'Bearer <已隐藏>');
}

function dataUrlToBuffer(dataUrl) {
  const match = /^data:([^;]+);base64,(.+)$/i.exec(String(dataUrl || ''));
  if (!match) throw new Error('图片数据格式不正确。');
  return { mime: match[1], buffer: Buffer.from(match[2], 'base64') };
}

function bufferToDataUrl(buffer, mime = 'image/jpeg') {
  return `data:${mime};base64,${buffer.toString('base64')}`;
}

function parseImageResults(data) {
  const rows = Array.isArray(data?.data) ? data.data : Array.isArray(data?.images) ? data.images : [];
  return rows.map((item) => {
    if (typeof item === 'string') return item;
    if (item?.url) return item.url;
    if (item?.b64_json) return `data:image/png;base64,${item.b64_json}`;
    if (item?.image_url?.url) return item.image_url.url;
    if (item?.image?.url) return item.image.url;
    if (item?.image?.b64_json) return `data:image/png;base64,${item.image.b64_json}`;
    return '';
  }).filter(Boolean);
}

async function fetchImageBuffer(src) {
  if (/^data:/i.test(src)) {
    return dataUrlToBuffer(src).buffer;
  }
  const response = await fetch(src);
  if (!response.ok) throw new Error(`图片下载失败：${response.status}`);
  return Buffer.from(await response.arrayBuffer());
}

async function exportImage(dataUrl, width, height, format = 'jpeg', quality = 88) {
  const { buffer } = dataUrlToBuffer(dataUrl);
  const outputFormat = format === 'png' ? 'png' : 'jpeg';
  let pipeline = sharp(buffer).rotate().resize(width, height, {
    fit: 'cover',
    position: 'center'
  });
  if (outputFormat === 'png') {
    pipeline = pipeline.png({ compressionLevel: 9 });
  } else {
    pipeline = pipeline.jpeg({ quality, mozjpeg: true });
  }
  const out = await pipeline.toBuffer();
  return {
    dataUrl: bufferToDataUrl(out, outputFormat === 'png' ? 'image/png' : 'image/jpeg'),
    byteSize: out.byteLength,
    format: outputFormat,
    width,
    height
  };
}

function buildImagePrompt({ fields, mode, target, revisionPrompt, referenceModeLabel }) {
  const sellingPoints = [fields?.point1, fields?.point2, fields?.point3].filter(Boolean).join('；');
  const lines = [
    `请生成一张电商主图，目标尺寸比例为 ${target.label}。`,
    fields?.title ? `主标题：${fields.title}` : '',
    sellingPoints ? `核心卖点：${sellingPoints}` : '',
    fields?.price ? `价格/活动：${fields.price}` : '',
    fields?.requirements ? `设计要求：${fields.requirements}` : '',
    fields?.style ? `风格模板：${fields.style}` : '',
    referenceModeLabel ? `本次商品参考源：${referenceModeLabel}。` : '',
    '参考图用于学习构图、背景氛围和版式，商品图用于保持商品主体真实清晰。',
    '画面要符合电商主图逻辑：商品主体突出，文字少而醒目，光影清晰，不要出现错字，不要改变商品外观、品牌和结构。',
    mode === 'multiview' ? '请把多张商品参考图整理成一张多视图商品参考图：白色或浅灰背景，同一商品的正面、侧面、局部细节分区展示；不要做营销海报，不要添加夸张文案，不要改变商品真实外观。' : '',
    mode === 'revise' && revisionPrompt ? `请基于当前图片进行二次优化，优化方向：${revisionPrompt}` : ''
  ];
  return lines.filter(Boolean).join('\n');
}

async function callImageGeneration({ config, prompt, size, sourceImages = [], preferEdit = true }) {
  const model = config.model || DEFAULT_IMAGE_MODEL;
  const apiKey = config.apiKey || '';

  if (sourceImages.length && preferEdit) {
    try {
      const form = new FormData();
      form.append('model', model);
      form.append('prompt', prompt);
      form.append('n', '1');
      form.append('size', size);
      sourceImages.slice(0, 8).forEach((image, index) => {
        const { buffer, mime } = dataUrlToBuffer(image.dataUrl);
        const blob = new Blob([buffer], { type: mime || 'image/png' });
        form.append(index === 0 ? 'image' : 'image[]', blob, image.name || `reference-${index + 1}.png`);
      });
      const response = await fetch(joinApiUrl(config.baseUrl, '/v1/images/edits'), {
        method: 'POST',
        headers: apiKey ? { Authorization: `Bearer ${apiKey}` } : undefined,
        body: form,
        signal: AbortSignal.timeout(10 * 60 * 1000)
      });
      const data = await readJsonOrText(response);
      if (!response.ok) throw new Error(data?.error?.message || data?.message || data?.text || `图片编辑失败：${response.status}`);
      const images = parseImageResults(data);
      if (images.length) return images[0];
    } catch (err) {
      if (!/404|not found|unsupported|method/i.test(String(err?.message || err))) throw err;
    }
  }

  const response = await fetch(joinApiUrl(config.baseUrl, '/v1/images/generations'), {
    method: 'POST',
    headers: buildHeaders(apiKey, true),
    body: JSON.stringify({ model, prompt, n: 1, size }),
    signal: AbortSignal.timeout(10 * 60 * 1000)
  });
  const data = await readJsonOrText(response);
  if (!response.ok) throw new Error(data?.error?.message || data?.message || data?.text || `图片生成失败：${response.status}`);
  const images = parseImageResults(data);
  if (!images.length) throw new Error('CPA 已返回结果，但没有解析到图片地址。');
  return images[0];
}

async function buildGeneratedImage({ config, fields, target, sourceImages, mode, revisionPrompt, referenceModeLabel }) {
  const prompt = buildImagePrompt({ fields, target, mode, revisionPrompt, referenceModeLabel });
  const upstreamSize = target.kind === 'square' ? '1024x1024' : '1024x1536';
  const rawSrc = await callImageGeneration({
    config,
    prompt,
    size: upstreamSize,
    sourceImages,
    preferEdit: sourceImages.length > 0
  });
  const rawBuffer = await fetchImageBuffer(rawSrc);
  const rawDataUrl = bufferToDataUrl(rawBuffer, 'image/png');
  const exported = await exportImage(rawDataUrl, target.width, target.height, 'jpeg', 88);
  return {
    id: `${target.kind}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    kind: target.kind,
    label: target.label,
    prompt,
    ...exported
  };
}

app.post('/api/models/list', async (req, res) => {
  try {
    const { baseUrl, apiKey } = req.body || {};
    const response = await fetch(joinApiUrl(baseUrl, '/v1/models'), {
      method: 'GET',
      headers: buildHeaders(apiKey, false),
      signal: AbortSignal.timeout(45 * 1000)
    });
    const data = await readJsonOrText(response);
    if (!response.ok) throw new Error(data?.error?.message || data?.message || data?.text || `获取模型失败：${response.status}`);
    res.json({ models: parseModelList(data) });
  } catch (err) {
    res.status(400).json({ message: toSafeMessage(err) });
  }
});

app.post('/api/llm/optimize-design', async (req, res) => {
  try {
    const { config, systemPrompt, userText } = req.body || {};
    if (!userText?.trim()) throw new Error('请先填写一点设计要求，再点击 AI 优化。');
    const response = await fetch(joinApiUrl(config?.baseUrl, '/v1/chat/completions'), {
      method: 'POST',
      headers: buildHeaders(config?.apiKey, true),
      body: JSON.stringify({
        model: config?.model,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userText }
        ],
        temperature: 0.35,
        max_tokens: 1200
      }),
      signal: AbortSignal.timeout(90 * 1000)
    });
    const data = await readJsonOrText(response);
    if (!response.ok) throw new Error(data?.error?.message || data?.message || data?.text || `优化失败：${response.status}`);
    const content = data?.choices?.[0]?.message?.content || data?.choices?.[0]?.text || '';
    if (!content) throw new Error('语言模型没有返回可用内容。');
    res.json({ text: content.trim() });
  } catch (err) {
    res.status(400).json({ message: toSafeMessage(err) });
  }
});

app.post('/api/images/generate', async (req, res) => {
  try {
    const { config, fields, selectedReferences = [], referenceModeLabel, targets = ['square', 'vertical'] } = req.body || {};
    const targetMap = {
      square: { kind: 'square', label: '1440x1440 / 1:1', width: 1440, height: 1440 },
      vertical: { kind: 'vertical', label: '1440x1920 / 3:4', width: 1440, height: 1920 }
    };
    const images = [];
    for (const key of targets) {
      if (!targetMap[key]) continue;
      images.push(await buildGeneratedImage({
        config,
        fields,
        target: targetMap[key],
        sourceImages: selectedReferences,
        mode: 'generate',
        referenceModeLabel
      }));
    }
    res.json({ images });
  } catch (err) {
    res.status(400).json({ message: toSafeMessage(err) });
  }
});

app.post('/api/images/multiview-reference', async (req, res) => {
  try {
    const { config, fields, sourceImages = [] } = req.body || {};
    if (!sourceImages.length) throw new Error('请先上传商品图，再生成多视图商品参考图。');
    const target = { kind: 'square', label: '1440x1440 / 多视图参考', width: 1440, height: 1440 };
    const image = await buildGeneratedImage({
      config,
      fields: {
        ...fields,
        title: '多视图商品参考图',
        style: '商品多角度参考',
        requirements: [
          '基于上传的多张商品图，生成一张清晰、准确、适合后续生图参考的多视图商品图。',
          '请展示同一个商品的正面、侧面、局部细节或不同角度，布局整齐，主体完整，背景干净。',
          '不要生成营销海报，不要夸张变形，不要改变品牌、外观、颜色和结构。',
          fields?.requirements ? `原始设计要求补充：${fields.requirements}` : ''
        ].filter(Boolean).join('\n')
      },
      target,
      sourceImages,
      mode: 'multiview',
      referenceModeLabel: `多张商品图合成参考（${sourceImages.length} 张）`
    });
    res.json({ image });
  } catch (err) {
    res.status(400).json({ message: toSafeMessage(err) });
  }
});

app.post('/api/images/regenerate-from-image', async (req, res) => {
  try {
    const { config, fields, baseImage, revisionPrompt } = req.body || {};
    if (!baseImage?.dataUrl) throw new Error('请先选择一张要优化的生成图。');
    if (!revisionPrompt?.trim()) throw new Error('请填写这张图要怎么优化。');
    const target = baseImage.kind === 'vertical'
      ? { kind: 'vertical', label: '1440x1920 / 3:4', width: 1440, height: 1920 }
      : { kind: 'square', label: '1440x1440 / 1:1', width: 1440, height: 1440 };
    const image = await buildGeneratedImage({
      config,
      fields,
      target,
      sourceImages: [{ name: 'current-result.png', dataUrl: baseImage.dataUrl }],
      mode: 'revise',
      revisionPrompt
    });
    res.json({ image });
  } catch (err) {
    res.status(400).json({ message: toSafeMessage(err) });
  }
});

app.post('/api/images/export', async (req, res) => {
  try {
    const { dataUrl, width, height, format = 'jpeg' } = req.body || {};
    res.json(await exportImage(dataUrl, Number(width), Number(height), format));
  } catch (err) {
    res.status(400).json({ message: toSafeMessage(err) });
  }
});

app.post('/api/images/batch-download', async (req, res) => {
  try {
    const { images = [] } = req.body || {};
    if (!images.length) throw new Error('当前没有可下载的图片。');
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', 'attachment; filename="ai-main-images.zip"');
    const archive = archiver('zip', { zlib: { level: 9 } });
    archive.on('error', (err) => { throw err; });
    archive.pipe(res);
    images.forEach((image, index) => {
      const { buffer } = dataUrlToBuffer(image.dataUrl);
      const name = image.filename || `main-image-${index + 1}-${image.kind || 'image'}.jpg`;
      archive.append(buffer, { name });
    });
    await archive.finalize();
  } catch (err) {
    if (!res.headersSent) res.status(400).json({ message: toSafeMessage(err) });
  }
});

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const distPath = path.join(__dirname, '..', 'dist');
if (fs.existsSync(distPath)) {
  app.use(express.static(distPath));
  app.get(/.*/, (_req, res) => res.sendFile(path.join(distPath, 'index.html')));
}

app.listen(PORT, '127.0.0.1', () => {
  console.log(`AI ecommerce workbench API running at http://127.0.0.1:${PORT}`);
});
