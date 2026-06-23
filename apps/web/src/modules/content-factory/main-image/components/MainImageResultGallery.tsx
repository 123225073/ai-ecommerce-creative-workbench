import { CheckCircle2, Download, ImageIcon, RefreshCw, Wand2, ZoomIn } from "lucide-react";
import type { ImageLightboxItem } from "../../../../shared/components/ImageLightbox";
import type { MainImageFormState, MainImageRecord, MainImageTaskSnapshot } from "../types";

export function MainImageResultGallery({
  task,
  records,
  form,
  referenceCount,
  productCount,
  cutoutCount,
  onPreviewImage,
}: {
  task: MainImageTaskSnapshot | null;
  records: MainImageRecord[];
  form: MainImageFormState;
  referenceCount: number;
  productCount: number;
  cutoutCount: number;
  onPreviewImage?: (image: ImageLightboxItem) => void;
}) {
  const latestRecord = task?.result || records[0];
  const history = records.length ? records : latestRecord ? [latestRecord] : [];

  const checks = [
    { text: "图片模型已选择", ok: Boolean(form.modelConfigId) },
    { text: `商品素材已上传 ${productCount + cutoutCount} 张`, ok: productCount > 0 || cutoutCount > 0 },
    { text: `当前参考源：${cutoutCount ? "抠图商品图" : referenceCount ? "参考图" : "商品原图"}`, ok: productCount > 0 || cutoutCount > 0 || referenceCount > 0 },
    { text: "抠图商品图可用于主图", ok: cutoutCount > 0 },
    { text: "标题或设计要求已填写", ok: Boolean(form.productTitle || form.requirements) },
    { text: "生成图尽量控制在 3M 内", ok: true },
    { text: "已有可下载生成图", ok: history.some((record) => record.generatedAssets?.length) },
  ];

  return (
    <section className="mi-panel mi-history-panel">
      <div className="mi-panel-heading">
        <div>
          <p className="mi-eyebrow">STEP 3</p>
          <h2>历史与下载</h2>
        </div>
        <button className="mi-secondary compact" type="button" disabled title="批量下载待接入">
          <Download size={14} />
          批量下载
        </button>
      </div>

      <div className="mi-history-scroll">
        <div className="mi-quality-box">
          {checks.map((item) => (
            <div key={item.text} className={item.ok ? "mi-quality-row ok" : "mi-quality-row"}>
              <CheckCircle2 size={15} />
              <span>{item.text}</span>
            </div>
          ))}
        </div>

        {history.length === 0 ? (
          <div className="mi-empty mi-empty-large">
            <ImageIcon size={30} />
            <strong>还没有生成记录</strong>
            <span>生成后会在这里显示，支持放大、下载和二次生成。</span>
          </div>
        ) : (
          <div className="mi-history-list">
            {history.flatMap((record) => record.generatedAssets.map((asset) => (
              <article key={asset.id} className="mi-history-card">
                <button
                  className="mi-history-thumb"
                  type="button"
                  disabled={!asset.previewUrl}
                  aria-label="点击放大"
                  onClick={() => asset.previewUrl && onPreviewImage?.({
                    src: asset.previewUrl,
                    alt: `${asset.width}x${asset.height} 主图`,
                    title: `${asset.ratio} 生成主图`,
                    downloadUrl: asset.downloadUrl,
                  })}
                >
                  {asset.previewUrl ? <img src={asset.previewUrl} alt={`${asset.width}x${asset.height} 主图`} /> : <ImageIcon size={20} />}
                  <span className="mi-history-zoom">
                    <ZoomIn size={14} />
                  </span>
                </button>
                <div className="mi-history-copy">
                  <strong>{asset.width}x{asset.height} / {asset.ratio}</strong>
                  <span>{formatDate(record.createdAt)}</span>
                  <span>{estimateSize(asset.width, asset.height)} / png</span>
                  <div className="mi-history-actions">
                    <a href={asset.downloadUrl || "#"}><Download size={13} />下载</a>
                    <button type="button" disabled title="二次优化会在下一轮接入"><Wand2 size={13} />基于此图优化</button>
                    <button type="button" disabled title="历史记录重生成功能会在下一轮接入"><RefreshCw size={13} />重新生成</button>
                  </div>
                </div>
              </article>
            )))}
          </div>
        )}
      </div>
    </section>
  );
}

function formatDate(value?: string) {
  if (!value) return "-";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString("zh-CN", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function estimateSize(width: number, height: number) {
  const kb = Math.max(72, Math.round((width * height) / 18000));
  return `${kb}KB`;
}
