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
  imageBusy,
  onChange,
  onSave,
  onGenerateImage,
}: {
  screen: DetailPageScreen;
  saving?: boolean;
  imageBusy?: boolean;
  onChange: (screen: DetailPageScreen) => void;
  onSave: () => void;
  onGenerateImage: () => void;
}) {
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

      {screen.riskNotes.length > 0 && (
        <div className="detail-risk-box">
          {screen.riskNotes.map((note) => (
            <p key={note}>{note}</p>
          ))}
        </div>
      )}

      <footer className="detail-screen-actions">
        <button type="button" onClick={onSave} disabled={saving}>保存文案</button>
        <button type="button" onClick={onGenerateImage} disabled={imageBusy}>{imageBusy ? "后台生成中" : "生成这一屏图片"}</button>
        {screen.imageFileId ? <span>图片文件：{screen.imageFileId}</span> : <span>图片待生成</span>}
      </footer>
    </article>
  );
}
