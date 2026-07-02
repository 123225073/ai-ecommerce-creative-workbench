import { CheckCircle2, CheckSquare, Download, ImageIcon, RefreshCw, Square, Trash2, Wand2, ZoomIn } from "lucide-react";
import { useMemo, useState } from "react";
import type { ReactNode } from "react";
import type { ImageLightboxItem } from "../../../../shared/components/ImageLightbox";
import type { MainImageFormState, MainImageGeneratedAsset, MainImageRecord, MainImageTaskSnapshot } from "../types";

type HistoryAssetRef = {
  recordId: string;
  assetId: string;
};

type HistoryAssetRow = {
  key: string;
  record: MainImageRecord;
  asset: MainImageGeneratedAsset;
  isMock: boolean;
};

export function MainImageResultGallery({
  task,
  records,
  form,
  referenceCount,
  productCount,
  cutoutCount,
  busy,
  eyebrow = "STEP 3",
  title = "历史与下载",
  emptyTitle = "还没有生成记录",
  emptyDescription = "生成后会在这里显示，支持放大、下载和二次生成。",
  leadingContent,
  showRefineActions = true,
  showBatchDownload = false,
  qualityMode = "manual",
  onPreviewImage,
  onOptimizeAsset,
  onRegenerateAsset,
  onDeleteAsset,
  onDeleteAssets,
}: {
  task: MainImageTaskSnapshot | null;
  records: MainImageRecord[];
  form: MainImageFormState;
  referenceCount: number;
  productCount: number;
  cutoutCount: number;
  busy?: boolean;
  eyebrow?: string;
  title?: string;
  emptyTitle?: string;
  emptyDescription?: string;
  leadingContent?: ReactNode;
  showRefineActions?: boolean;
  showBatchDownload?: boolean;
  qualityMode?: "manual" | "agent";
  onPreviewImage?: (image: ImageLightboxItem) => void;
  onOptimizeAsset?: (asset: MainImageGeneratedAsset) => void;
  onRegenerateAsset?: (asset: MainImageGeneratedAsset) => void;
  onDeleteAsset?: (recordId: string, assetId: string) => void;
  onDeleteAssets?: (assets: HistoryAssetRef[], options?: { confirmMessage?: string; successMessage?: string }) => Promise<void> | void;
}) {
  const [selectedAssetKeys, setSelectedAssetKeys] = useState<string[]>([]);
  const latestRecord = task?.result || records[0];
  const history = records.length ? records : latestRecord ? [latestRecord] : [];
  const historyItems = useMemo<HistoryAssetRow[]>(() => (
    history.flatMap((record) => (record.generatedAssets || []).map((asset) => ({
      key: `${record.id}:${asset.id}`,
      record,
      asset,
      isMock: isMockHistoryRecord(record),
    })))
  ), [history]);
  const mockItems = historyItems.filter((item) => item.isMock);
  const visibleItems = historyItems.filter((item) => !item.isMock);
  const selectedItems = visibleItems.filter((item) => selectedAssetKeys.includes(item.key));
  const allVisibleSelected = visibleItems.length > 0 && selectedItems.length === visibleItems.length;

  const sourceReady = productCount > 0 || cutoutCount > 0;
  const checks = qualityMode === "agent"
    ? [
        { text: "图片模型已选择", ok: Boolean(form.modelConfigId) },
        { text: `产品图已上传 ${productCount + cutoutCount} 张`, ok: sourceReady },
        { text: "自动规划可基于产品图启动", ok: sourceReady },
        { text: `当前参考源：${cutoutCount ? "抠图商品图" : referenceCount ? "参考图" : "商品原图"}`, ok: sourceReady || referenceCount > 0 },
        { text: "未填写参数时禁止编造信息", ok: true },
        { text: "已有可下载生成图", ok: visibleItems.length > 0 },
      ]
    : [
        { text: "图片模型已选择", ok: Boolean(form.modelConfigId) },
        { text: `商品素材已上传 ${productCount + cutoutCount} 张`, ok: sourceReady },
        { text: `当前参考源：${cutoutCount ? "抠图商品图" : referenceCount ? "参考图" : "商品原图"}`, ok: sourceReady || referenceCount > 0 },
        { text: "抠图商品图可用于主图", ok: cutoutCount > 0 },
        { text: "标题或设计要求已填写", ok: Boolean(form.productTitle || form.requirements) },
        { text: "生成图尽量控制在 3M 内", ok: true },
        { text: "已有可下载生成图", ok: visibleItems.length > 0 },
      ];
  const deleteSelected = async () => {
    await onDeleteAssets?.(selectedItems.map(assetRef));
    setSelectedAssetKeys([]);
  };
  const deleteMockAssets = async () => {
    await onDeleteAssets?.(mockItems.map(assetRef), {
      confirmMessage: `确认清理 ${mockItems.length} 张模拟占位图吗？这些通常来自本地测试，不会删除文件中心原文件。`,
      successMessage: `已清理 ${mockItems.length} 张模拟占位图，文件中心记录仍然保留。`,
    });
    setSelectedAssetKeys((current) => current.filter((key) => !mockItems.some((item) => item.key === key)));
  };
  const toggleAllVisible = () => {
    setSelectedAssetKeys(allVisibleSelected ? [] : visibleItems.map((item) => item.key));
  };

  return (
    <section className="mi-panel mi-history-panel">
      <div className="mi-panel-heading">
        <div>
          <p className="mi-eyebrow">{eyebrow}</p>
          <h2>{title}</h2>
        </div>
        {showBatchDownload ? (
          <button className="mi-secondary compact" type="button">
            <Download size={14} />
            批量下载
          </button>
        ) : null}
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

        {leadingContent}

        {visibleItems.length || mockItems.length ? (
          <div className="mi-history-bulkbar">
            {visibleItems.length ? (
              <>
                <button type="button" onClick={toggleAllVisible}>
                  {allVisibleSelected ? <CheckSquare size={14} /> : <Square size={14} />}
                  {allVisibleSelected ? "取消全选" : "全选可见"}
                </button>
                <button type="button" disabled={!selectedItems.length || busy} onClick={deleteSelected}>
                  <Trash2 size={14} />
                  删除选中{selectedItems.length ? ` ${selectedItems.length}` : ""}
                </button>
              </>
            ) : null}
            {mockItems.length ? (
              <button type="button" disabled={busy} onClick={deleteMockAssets}>
                <Trash2 size={14} />
                清理模拟图{mockItems.length ? ` ${mockItems.length}` : ""}
              </button>
            ) : null}
          </div>
        ) : null}

        {visibleItems.length === 0 ? (
          <div className="mi-empty mi-empty-large">
            <ImageIcon size={30} />
            <strong>{emptyTitle}</strong>
            <span>{emptyDescription}</span>
          </div>
        ) : (
          <div className="mi-history-list">
            {visibleItems.map(({ key, record, asset, isMock }) => {
              const selected = selectedAssetKeys.includes(key);
              return (
              <article key={key} className={`mi-history-card ${selected ? "is-selected" : ""} ${isMock ? "is-mock" : ""}`}>
                <label className="mi-history-check" aria-label="选择历史图片">
                  <input
                    type="checkbox"
                    checked={selected}
                    onChange={(event) => {
                      setSelectedAssetKeys((current) => (
                        event.currentTarget.checked
                          ? [...new Set([...current, key])]
                          : current.filter((item) => item !== key)
                      ));
                    }}
                  />
                  <span>{selected ? <CheckSquare size={15} /> : <Square size={15} />}</span>
                </label>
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
                  <span className={isMock ? "mi-history-badge warning" : "mi-history-badge"}>
                    {isMock ? "模拟占位图" : record.modelName || "正式生成"}
                  </span>
                  <div className="mi-history-actions">
                    <a href={asset.downloadUrl || "#"}><Download size={13} />下载</a>
                    {showRefineActions ? (
                      <>
                        <button type="button" disabled={busy || !asset.previewUrl} onClick={() => onOptimizeAsset?.(asset)}><Wand2 size={13} />基于此图优化</button>
                        <button type="button" disabled={busy} onClick={() => onRegenerateAsset?.(asset)}><RefreshCw size={13} />重新生成</button>
                      </>
                    ) : null}
                    <button className="danger" type="button" disabled={busy} onClick={() => {
                      setSelectedAssetKeys((current) => current.filter((item) => item !== key));
                      onDeleteAsset?.(record.id, asset.id);
                    }}><Trash2 size={13} />删除</button>
                  </div>
                </div>
              </article>
            );})}
          </div>
        )}
      </div>
    </section>
  );
}

function assetRef(item: HistoryAssetRow): HistoryAssetRef {
  return { recordId: item.record.id, assetId: item.asset.id };
}

function isMockHistoryRecord(record: MainImageRecord) {
  const text = [
    record.modelName,
    record.modelConfigId,
    record.createdBy,
    record.productTitle,
  ].filter(Boolean).join(" ").toLowerCase();
  return text.includes("mock") || text.includes("placeholder") || text.includes("qa-smoke");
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
