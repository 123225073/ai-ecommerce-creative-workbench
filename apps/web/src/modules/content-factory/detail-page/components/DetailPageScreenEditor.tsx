import { Download, Eye, Image as ImageIcon, Sparkles } from "lucide-react";
import type { DetailPageScreen } from "../types";

const roleText: Record<DetailPageScreen["role"], string> = {
  hero: "首屏卖点",
  problem: "痛点场景",
  selling_point: "核心功能",
  parameter: "参数细节",
  scene: "使用场景",
  comparison: "对比说明",
  trust: "信任背书",
  after_sale: "售后说明",
  cta: "行动引导",
};

export function DetailPageScreenEditor({
  screen,
  saving,
  imageStatus = "idle",
  imageProgress = 0,
  imageStatusText,
  finalImagePrompt,
  generatedPreviewUrl,
  generatedDownloadUrl,
  onChange,
  onSave,
  onGenerateImage,
  onPreviewImage,
}: {
  screen: DetailPageScreen;
  saving?: boolean;
  imageStatus?: "idle" | "queued" | "running" | "retrying" | "failed";
  imageProgress?: number;
  imageStatusText?: string;
  finalImagePrompt?: string;
  generatedPreviewUrl?: string;
  generatedDownloadUrl?: string;
  onChange: (screen: DetailPageScreen) => void;
  onSave: () => void;
  onGenerateImage: () => void;
  onPreviewImage: () => void;
}) {
  const imageBusy = imageStatus === "queued" || imageStatus === "running" || imageStatus === "retrying";
  const statusLabel = imageStatus === "queued"
    ? "排队中"
    : imageStatus === "running"
      ? "图片生成中"
      : imageStatus === "retrying"
        ? "重试中"
        : imageStatus === "failed"
          ? "生成失败"
          : "还没有生成图片";
  return (
    <article className="detail-screen-card">
      <header className="detail-screen-head">
        <div>
          <span>第 {screen.screenNo} 屏</span>
          <strong>{roleText[screen.role] || screen.role}</strong>
        </div>
        <em className={screen.riskNotes.length ? "risk" : "ok"}>
          {screen.riskNotes.length ? "风险提示" : "草稿可编辑"}
        </em>
      </header>

      <div className="detail-screen-layout">
        <section className="detail-screen-form">
          <label>
            分屏标题
            <input
              value={screen.title}
              onChange={(event) => onChange({ ...screen, title: event.target.value })}
            />
          </label>

          <label>
            分屏文案
            <textarea
              rows={4}
              value={screen.bodyCopy}
              onChange={(event) => onChange({ ...screen, bodyCopy: event.target.value })}
            />
          </label>

          <label>
            图片生成要求
            <textarea
              rows={4}
              value={screen.visualPrompt}
              onChange={(event) => onChange({ ...screen, visualPrompt: event.target.value })}
            />
          </label>

          <label>
            完整最终生图提示词
            <textarea
              className="detail-final-prompt"
              rows={7}
              value={finalImagePrompt || "生成图片后，这里会显示后台最终交给图片模型的完整提示词。"}
              readOnly
            />
          </label>
        </section>

        <section className={`detail-screen-preview ${generatedPreviewUrl ? "has-image" : ""} ${imageBusy ? "is-generating" : ""} ${imageStatus === "failed" ? "is-failed" : ""}`}>
          {generatedPreviewUrl ? (
            <button type="button" onClick={onPreviewImage}>
              <img src={generatedPreviewUrl} alt={`第 ${screen.screenNo} 屏生成图`} />
            </button>
          ) : imageBusy ? (
            <div className="detail-generation-preview" aria-live="polite">
              <span className="detail-generation-scan" aria-hidden="true" />
              <span className="detail-generation-spark spark-a" aria-hidden="true" />
              <span className="detail-generation-spark spark-b" aria-hidden="true" />
              <span className="detail-generation-spark spark-c" aria-hidden="true" />
              <span className="detail-generation-core" aria-hidden="true">
                <Sparkles size={28} />
              </span>
              <strong>{statusLabel}</strong>
              <span>{imageStatusText || "后台正在处理，完成后会自动显示。"}</span>
              <b>{Math.round(Math.max(8, Math.min(100, imageProgress)))}%</b>
              <em>
                <i style={{ width: `${Math.max(8, Math.min(100, imageProgress))}%` }} />
              </em>
            </div>
          ) : (
            <div>
              {imageStatus === "failed" ? <Sparkles size={26} /> : <ImageIcon size={26} />}
              <strong>{statusLabel}</strong>
              <span>{imageStatus === "failed" ? imageStatusText || "可调整提示词或素材后重新生成。" : "生成后会在这里直接显示，可点击放大。"}</span>
            </div>
          )}
        </section>
      </div>

      {screen.riskNotes.length > 0 && (
        <div className="detail-risk-box">
          {screen.riskNotes.map((note) => (
            <p key={note}>{note}</p>
          ))}
        </div>
      )}

      <footer className="detail-screen-actions">
        <button type="button" onClick={onSave} disabled={saving}>保存文案</button>
        <button type="button" onClick={onGenerateImage} disabled={imageBusy}>{imageBusy ? statusLabel : "生成这一屏图片"}</button>
        <button type="button" onClick={onPreviewImage} disabled={!generatedPreviewUrl}><Eye size={14} /> 放大</button>
        {generatedDownloadUrl ? <a href={generatedDownloadUrl} download><Download size={14} /> 下载</a> : <span>图片待生成</span>}
      </footer>
    </article>
  );
}
