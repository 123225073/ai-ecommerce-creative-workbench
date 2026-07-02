import type { MainImageAspectRatio, MainImageFormState } from "../types";

const stylePresets = ["爆款卖点型", "活动价格型", "品牌质感型", "功能对比型", "极简高级型"];
const ratioOptions: MainImageAspectRatio[] = ["1:1", "3:4"];

export function GenerationSettingsPanel({
  form,
  disabled,
  modelName,
  requirementsOptimizing,
  onChange,
  onOptimizeRequirements,
  onExpandRequirements,
}: {
  form: MainImageFormState;
  disabled?: boolean;
  modelName?: string;
  requirementsOptimizing?: boolean;
  onChange: (form: MainImageFormState) => void;
  onOptimizeRequirements?: () => void;
  onExpandRequirements?: () => void;
}) {
  function patch(patchValue: Partial<MainImageFormState>) {
    onChange({ ...form, ...patchValue });
  }

  function patchPoint(index: number, value: string) {
    const next = [...form.sellingPoints];
    next[index] = value;
    patch({ sellingPoints: next });
  }

  function toggleRatio(ratio: MainImageAspectRatio) {
    const exists = form.outputRatios.includes(ratio);
    patch({
      outputRatios: exists
        ? form.outputRatios.filter((item) => item !== ratio)
        : [...form.outputRatios, ratio],
    });
  }

  return (
    <section className="mi-block">
      <div className="mi-card-head">
        <div>
          <h3>主标题与卖点</h3>
          <p>标题、卖点和设计要求会进入主图生成任务。</p>
        </div>
      </div>
      <div className="mi-form">
        <label>
          商品标题
          <input disabled={disabled} value={form.productTitle} onChange={(event) => patch({ productTitle: event.target.value })} placeholder="例如：毛球修剪器" />
        </label>
        <div className="mi-grid-2">
          {form.sellingPoints.map((point, index) => (
            <label key={index}>
              卖点 {index + 1}
              <input disabled={disabled} value={point} onChange={(event) => patchPoint(index, event.target.value)} placeholder="例如：三档调节" />
            </label>
          ))}
          <label>
            价格/活动
            <input disabled={disabled} value={form.priceText} onChange={(event) => patch({ priceText: event.target.value })} placeholder="可选" />
          </label>
        </div>
        <label>
          当前图片模型
          <input
            disabled={disabled || Boolean(modelName)}
            readOnly={Boolean(modelName)}
            value={modelName || form.modelConfigId}
            onChange={(event) => patch({ modelConfigId: event.target.value })}
            placeholder="由系统设置统一管理"
          />
        </label>
        <div>
          <span className="mi-field-title">风格模板</span>
          <div className="mi-chip-row">
            {stylePresets.map((preset) => (
              <button key={preset} type="button" disabled={disabled} className={form.stylePreset === preset ? "selected" : ""} onClick={() => patch({ stylePreset: preset })}>
                {preset}
              </button>
            ))}
          </div>
        </div>
        <div>
          <span className="mi-field-title">输出尺寸</span>
          <div className="mi-chip-row">
            {ratioOptions.map((ratio) => (
              <button key={ratio} type="button" disabled={disabled} className={form.outputRatios.includes(ratio) ? "selected" : ""} onClick={() => toggleRatio(ratio)}>
                {ratio}
              </button>
            ))}
          </div>
        </div>
        <label>
          设计要求
          <em className="mi-field-help">这是最终生图提示词的一部分，会和商品标题、卖点、价格、风格、素材规则、合规约束一起拼成完整提示词。</em>
          <span className="mi-textarea-wrap">
            <textarea disabled={disabled} rows={5} value={form.requirements} onChange={(event) => patch({ requirements: event.target.value })} placeholder="描述背景、构图、文字重点和平台风格。" />
            <span className="mi-textarea-actions">
              <button type="button" className="mi-expand-inline-button" onClick={onExpandRequirements}>
                放大编辑
              </button>
              <button type="button" className="mi-ai-inline-button" disabled={requirementsOptimizing || !form.requirements.trim()} onClick={onOptimizeRequirements}>
                {requirementsOptimizing ? "优化中" : "AI 优化"}
              </button>
            </span>
          </span>
        </label>
      </div>
    </section>
  );
}
