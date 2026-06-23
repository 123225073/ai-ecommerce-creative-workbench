import { AlertTriangle, ImageIcon, Scissors, Sparkles, Trash2, Upload, ZoomIn } from "lucide-react";
import { useEffect, useState } from "react";
import type { ImageLightboxItem } from "../../../../shared/components/ImageLightbox";
import type { MainImageFileAsset, MainImageTaskSnapshot } from "../types";

export function FileCenterUpload({
  title,
  description,
  purpose,
  files,
  disabled,
  onUpload,
  cutoutFiles = [],
  cutoutProcessingFileId,
  cutoutProcessingFileIds = [],
  cutoutBatchProgress,
  cutoutFailureMessages = {},
  multiViewFiles = [],
  multiViewBusy = false,
  multiViewTask,
  onCreateCutout,
  onCreateMissingCutouts,
  onCreateMultiViewReference,
  onUploadCutoutFiles,
  onRemoveCutout,
  onRemoveFile,
  onPreviewImage,
  showCutoutPreview = false,
  compact = false,
}: {
  title: string;
  description: string;
  purpose: MainImageFileAsset["purpose"];
  files: MainImageFileAsset[];
  disabled?: boolean;
  onUpload: (files: FileList | null, purpose: MainImageFileAsset["purpose"]) => void | Promise<void>;
  cutoutFiles?: MainImageFileAsset[];
  cutoutProcessingFileId?: string | null;
  cutoutProcessingFileIds?: string[];
  cutoutBatchProgress?: { done: number; total: number } | null;
  cutoutFailureMessages?: Record<string, string>;
  multiViewFiles?: MainImageFileAsset[];
  multiViewBusy?: boolean;
  multiViewTask?: MainImageTaskSnapshot | null;
  onCreateCutout?: (file: MainImageFileAsset) => void;
  onCreateMissingCutouts?: () => void;
  onCreateMultiViewReference?: () => void;
  onUploadCutoutFiles?: (files: FileList | null) => void | Promise<void>;
  onRemoveCutout?: (file: MainImageFileAsset) => void;
  onRemoveFile?: (file: MainImageFileAsset) => void;
  onPreviewImage?: (image: ImageLightboxItem) => void;
  showCutoutPreview?: boolean;
  compact?: boolean;
}) {
  const missingCutoutCount = showCutoutPreview
    ? files.filter((file) => !cutoutFiles.some((item) => isCutoutForProduct(item, file.fileId))).length
    : 0;
  const isBatchProcessing = Boolean(cutoutBatchProgress);

  return (
    <section className={`mi-block ${compact ? "compact" : ""}`}>
      <div className="mi-card-head">
        <div>
          <h3>{title}</h3>
          <p>{description}</p>
        </div>
        <div className={`mi-upload-actions ${showCutoutPreview ? "has-cutout-tools" : ""}`}>
          {showCutoutPreview && onCreateMissingCutouts ? (
            <button
              className="mi-cutout-batch-button"
              type="button"
              onClick={onCreateMissingCutouts}
              disabled={disabled || missingCutoutCount === 0 || isBatchProcessing}
            >
              <Scissors size={15} className={isBatchProcessing ? "mi-spin" : ""} />
              {isBatchProcessing
                ? `抠图中 ${cutoutBatchProgress?.done ?? 0}/${cutoutBatchProgress?.total ?? files.length}`
                : files.length === 0
                  ? "上传后抠图"
                  : missingCutoutCount > 0
                  ? `一键抠全部 ${missingCutoutCount}`
                  : "全部已抠图"}
            </button>
          ) : null}
          <label className="mi-upload-button">
          <Upload size={16} />
          {showCutoutPreview ? "上传商品" : "上传"}
          <input
            disabled={disabled}
            type="file"
            accept="image/*"
            multiple
            onChange={(event) => {
              const input = event.currentTarget;
              void Promise.resolve(onUpload(input.files, purpose)).finally(() => {
                input.value = "";
              });
            }}
          />
          </label>
          {showCutoutPreview && onUploadCutoutFiles ? (
            <label className="mi-upload-button">
              <Upload size={16} />
              上传抠图
              <input
                disabled={disabled}
                type="file"
                accept="image/*"
                multiple
                onChange={(event) => {
                  const input = event.currentTarget;
                  void Promise.resolve(onUploadCutoutFiles(input.files)).finally(() => {
                    input.value = "";
                  });
                }}
              />
            </label>
          ) : null}
        </div>
      </div>
      {showCutoutPreview ? (
        <div className="mi-product-list">
          {files.length === 0 ? (
            <div className="mi-empty">
              <ImageIcon size={24} />
              <span>还没有商品图</span>
            </div>
          ) : files.map((file, index) => {
            const cutout = cutoutFiles.find((item) => isCutoutForProduct(item, file.fileId));
            const isProcessing = cutoutProcessingFileId === file.fileId || cutoutProcessingFileIds.includes(file.fileId);
            const failureMessage = cutoutFailureMessages[file.fileId];
            const originalPreviewUrl = file.localPreviewUrl || file.previewUrl || file.downloadUrl;
            const originalFallbackUrl = file.localPreviewUrl && file.previewUrl ? file.previewUrl : file.downloadUrl;
            const cutoutPreviewUrl = cutout?.localPreviewUrl || cutout?.previewUrl || cutout?.downloadUrl;
            const cutoutFallbackUrl = cutout?.localPreviewUrl && cutout?.previewUrl ? cutout.previewUrl : cutout?.downloadUrl;
            return (
              <article key={file.fileId} className="mi-product-card">
                <div className="mi-product-card-head">
                  <div>
                    <strong>商品图 {index + 1}</strong>
                    <span title={file.originalName}>{file.originalName}</span>
                  </div>
                  <button type="button" aria-label="移除商品图" onClick={() => onRemoveFile?.(file)} disabled={disabled || isProcessing}>
                    <Trash2 size={15} />
                  </button>
                </div>
                <div className="mi-product-images">
                  <div>
                    <span className="mi-image-label">原图</span>
                    <PreviewBox
                      src={originalPreviewUrl}
                      fallbackSrc={originalFallbackUrl}
                      alt={`${file.originalName} 原图`}
                      title={`商品图 ${index + 1} / 原图`}
                      downloadUrl={file.downloadUrl}
                      onPreviewImage={onPreviewImage}
                    />
                  </div>
                  <div>
                    <span className="mi-image-label">抠图</span>
                    {cutout ? (
                      <PreviewBox
                        src={cutoutPreviewUrl}
                        fallbackSrc={cutoutFallbackUrl}
                        alt={`${file.originalName} 抠图`}
                        title={`商品图 ${index + 1} / 抠图`}
                        downloadUrl={cutout.downloadUrl}
                        checker
                        onPreviewImage={onPreviewImage}
                      />
                    ) : (
                      <div className={`mi-image-box checker waiting ${isProcessing ? "is-processing" : ""} ${failureMessage ? "is-failed" : ""}`}>
                        {failureMessage ? <AlertTriangle size={22} /> : <Scissors size={22} className={isProcessing ? "mi-spin" : ""} />}
                        <strong>{failureMessage ? "抠图失败" : isProcessing ? "正在抠图" : "等待抠图结果"}</strong>
                        <span>{failureMessage || "点击“一键抠图”后生成透明背景参考"}</span>
                      </div>
                    )}
                  </div>
                </div>
                <div className="mi-product-actions">
                  <button type="button" onClick={() => onCreateCutout?.(file)} disabled={disabled || isProcessing}>
                    <Scissors size={14} />
                    {isProcessing ? "抠图中" : cutout ? "重新抠图" : failureMessage ? "重试抠图" : "一键抠图"}
                  </button>
                  <button type="button" onClick={() => onRemoveCutout?.(file)} disabled={disabled || !cutout}>
                    移除抠图
                  </button>
                  <span className={isProcessing ? "is-processing" : cutout ? "is-done" : failureMessage ? "is-failed" : "is-waiting"}>{isProcessing ? "抠图中" : cutout ? "抠图完成" : failureMessage ? "失败" : "待抠图"}</span>
                </div>
              </article>
            );
          })}
          <section className="mi-reference-pool">
            <div className="mi-reference-pool-head">
              <div>
                <strong>抠图与融合参考池</strong>
                <span>{cutoutFiles.length ? `${cutoutFiles.length} 张抠图可作为主图参考` : "抠图完成后会自动汇总到这里"}</span>
              </div>
              <button
                className="mi-fusion-action"
                type="button"
                onClick={onCreateMultiViewReference}
                disabled={disabled || multiViewBusy || (!files.length && !cutoutFiles.length)}
              >
                <Sparkles size={14} />
                {multiViewBusy ? "生成中" : "生成融合图"}
              </button>
            </div>
            <div className="mi-reference-strip">
              {(cutoutFiles.length ? cutoutFiles : [null]).map((file, index) => (
                <button
                  key={file?.fileId || `cutout-empty-${index}`}
                  className={`mi-reference-thumb checker ${file?.previewUrl || file?.localPreviewUrl || file?.downloadUrl ? "has-image" : ""}`}
                  type="button"
                  disabled={!file?.previewUrl && !file?.localPreviewUrl && !file?.downloadUrl}
                  onClick={() => {
                    const src = file?.localPreviewUrl || file?.previewUrl || file?.downloadUrl;
                    if (!src || !file) return;
                    onPreviewImage?.({
                      src,
                      alt: file.originalName,
                      title: "抠图参考",
                      downloadUrl: file.downloadUrl,
                    });
                  }}
                >
                  {file?.previewUrl || file?.localPreviewUrl || file?.downloadUrl
                    ? <img src={(file.localPreviewUrl || file.previewUrl || file.downloadUrl) as string} alt={file.originalName} />
                    : multiViewBusy
                      ? <Sparkles size={16} className="mi-spin" />
                      : <ImageIcon size={16} />}
                </button>
              ))}
            </div>
            <div className="mi-reference-pool-head secondary">
              <div>
                <strong>融合结果</strong>
                <span>
                  {multiViewBusy
                    ? `后台生成中 ${Math.max(0, Math.min(100, Math.round(multiViewTask?.progress ?? 10)))}%`
                    : multiViewFiles.length
                      ? `已生成 ${multiViewFiles.length} 张，可自动参与主图生成`
                      : "生成后会出现在这里"}
                </span>
              </div>
            </div>
            <div className="mi-reference-strip compact is-single">
              {([multiViewFiles[0] || null]).map((file, index) => (
                <button
                  key={file?.fileId || `fusion-empty-${index}`}
                  className={`mi-reference-thumb ${file?.previewUrl || file?.localPreviewUrl || file?.downloadUrl ? "has-image" : ""}`}
                  type="button"
                  disabled={!file?.previewUrl && !file?.localPreviewUrl && !file?.downloadUrl}
                  onClick={() => {
                    const src = file?.localPreviewUrl || file?.previewUrl || file?.downloadUrl;
                    if (!src || !file) return;
                    onPreviewImage?.({
                      src,
                      alt: file.originalName,
                      title: "多视角融合参考图",
                      downloadUrl: file.downloadUrl,
                    });
                  }}
                >
                  {file?.previewUrl || file?.localPreviewUrl || file?.downloadUrl ? <img src={(file.localPreviewUrl || file.previewUrl || file.downloadUrl) as string} alt={file.originalName} /> : <ImageIcon size={16} />}
                </button>
              ))}
            </div>
          </section>
        </div>
      ) : (
        <div className={`mi-asset-list ${compact ? "is-compact" : "is-visual"}`}>
          {files.length === 0 ? (
            <div className="mi-empty">
              <ImageIcon size={24} />
              <span>还没有图片</span>
            </div>
          ) : files.map((file) => (
            <article key={file.fileId} className={`mi-asset ${compact ? "is-compact" : "is-visual"}`}>
              {(() => {
                const src = file.localPreviewUrl || file.previewUrl || file.downloadUrl;
                const fallbackSrc = file.localPreviewUrl && file.previewUrl ? file.previewUrl : file.downloadUrl;
                return (
              <button
                className={`mi-asset-thumb ${compact ? "" : "is-large"}`}
                type="button"
                disabled={!src}
                onClick={() => src && onPreviewImage?.({
                  src,
                  alt: file.originalName,
                  title,
                  downloadUrl: file.downloadUrl,
                })}
              >
                {src ? <img src={src} alt={file.originalName} onError={(event) => {
                  if (fallbackSrc && event.currentTarget.src !== fallbackSrc) event.currentTarget.src = fallbackSrc;
                }} /> : <ImageIcon size={18} />}
              </button>
                );
              })()}
              <div>
                <strong title={file.originalName}>{file.originalName}</strong>
                <span>{Math.round(file.sizeBytes / 1024)} KB · 文件中心</span>
              </div>
              {onRemoveFile ? (
                <button
                  className="mi-asset-remove"
                  type="button"
                  aria-label={`移除 ${file.originalName}`}
                  onClick={() => onRemoveFile(file)}
                  disabled={disabled}
                >
                  <Trash2 size={14} />
                </button>
              ) : null}
            </article>
          ))}
        </div>
      )}
    </section>
  );
}

function isCutoutForProduct(cutout: MainImageFileAsset, productFileId: string) {
  return cutout.sourceProductFileId === productFileId || cutout.fileId.startsWith(`${productFileId}_cutout_`);
}

function PreviewBox({
  src,
  fallbackSrc,
  alt,
  title,
  downloadUrl,
  checker = false,
  onPreviewImage,
}: {
  src?: string;
  fallbackSrc?: string;
  alt: string;
  title?: string;
  downloadUrl?: string;
  checker?: boolean;
  onPreviewImage?: (image: ImageLightboxItem) => void;
}) {
  const [imageFailed, setImageFailed] = useState(false);
  const [currentSrc, setCurrentSrc] = useState(src || "");
  useEffect(() => {
    setImageFailed(false);
    setCurrentSrc(src || "");
  }, [src]);

  const className = `mi-image-box ${checker ? "checker" : ""} ${src ? "has-image" : ""}`;
  const previewSrc = currentSrc || "";
  const canShowImage = Boolean(previewSrc && !imageFailed);

  if (!canShowImage) {
    return (
      <div className={`${className} waiting ${src ? "is-failed" : ""}`}>
        {src ? <AlertTriangle size={22} /> : <ImageIcon size={22} />}
        <strong>{src ? "预览读取失败" : "等待图片"}</strong>
        <span>{src ? "文件已记录，可重新上传或稍后重试" : "图片上传后会显示在这里"}</span>
      </div>
    );
  }

  return (
    <button
      className={className}
      type="button"
      onClick={() => onPreviewImage?.({ src: previewSrc, alt, title, downloadUrl })}
      aria-label={`放大查看 ${alt}`}
    >
      <img
        src={previewSrc}
        alt={alt}
        onError={() => {
          if (fallbackSrc && fallbackSrc !== previewSrc) {
            setCurrentSrc(fallbackSrc);
            return;
          }
          setImageFailed(true);
        }}
      />
      <span className="mi-zoom-chip"><ZoomIn size={13} />点击放大</span>
    </button>
  );
}
