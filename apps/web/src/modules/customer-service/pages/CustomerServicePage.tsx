import { AlertTriangle, Bot, CheckCircle2, Search, Upload } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import {
  DataTable,
  PageHeader,
  StatusTag,
} from "@ai-ecommerce-workbench/ui";
import { type CustomerServiceAnswerSuggestion, type CustomerServiceKnowledgeSource, type WorkbenchStatus } from "@ai-ecommerce-workbench/shared";
import {
  createAnswerSuggestion,
  createKnowledgeSource,
  listAnswerSuggestions,
  listKnowledgeSources,
} from "../api/customerServiceApi";

const defaultQuestion = "这款电饭煲内胆可以放洗碗机吗？";

function fileToText(file: File) {
  return new Promise<string>((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => resolve("");
    reader.readAsText(file, "utf-8");
  });
}

function sourceTypeFromName(name: string): CustomerServiceKnowledgeSource["sourceType"] {
  const lower = name.toLowerCase();
  if (lower.includes("faq")) return "faq";
  if (name.includes("说明书")) return "manual";
  if (name.includes("详情")) return "detail_page";
  if (name.includes("售后")) return "after_sales_policy";
  if (name.includes("规则") || name.includes("平台")) return "platform_rule";
  return "other";
}

function fallbackContent(file: File) {
  return [
    `资料名称：${file.name}`,
    "这是一份客服知识资料，后续正式版本会接入 PDF/Word 解析。",
    "当前本地演示阶段建议上传 txt 文本资料，以便系统直接检索并生成推荐回复。",
  ].join("\n");
}

function sourceStatusToTagStatus(status: CustomerServiceKnowledgeSource["status"]): WorkbenchStatus {
  if (status === "indexed") return "succeeded";
  if (status === "failed") return "failed";
  return "running";
}

export function CustomerServicePage() {
  const [sources, setSources] = useState<CustomerServiceKnowledgeSource[]>([]);
  const [suggestion, setSuggestion] = useState<CustomerServiceAnswerSuggestion | null>(null);
  const [question, setQuestion] = useState(defaultQuestion);
  const [status, setStatus] = useState<{ type: "ok" | "warn" | "error"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void refreshCustomerService();
  }, []);

  const latestIndexedSource = useMemo(
    () => sources.find((source) => source.status === "indexed"),
    [sources],
  );
  const indexedCount = sources.filter((source) => source.status === "indexed").length;
  const progress = sources.length ? 100 : 38;
  const displaySuggestion = suggestion || buildDemoSuggestion();

  async function refreshCustomerService() {
    try {
      const [sourceData, suggestionData] = await Promise.all([
        listKnowledgeSources(),
        listAnswerSuggestions(),
      ]);
      setSources(sourceData.items);
      setSuggestion(suggestionData.items[0] || null);
    } catch (error) {
      setStatus({ type: "warn", text: error instanceof Error ? error.message : "客服知识数据读取失败，当前显示演示数据。" });
    }
  }

  async function uploadKnowledgeFiles(files: FileList | null) {
    const selected = Array.from(files || []);
    if (!selected.length) return;
    setBusy(true);
    try {
      for (const file of selected) {
        const text = (await fileToText(file)).trim() || fallbackContent(file);
        await createKnowledgeSource({
          originalName: file.name,
          sourceType: sourceTypeFromName(file.name),
          contentText: text,
        });
      }
      await refreshCustomerService();
      setStatus({ type: "ok", text: `已导入 ${selected.length} 份客服知识资料，并完成本地入库任务。` });
    } catch (error) {
      setStatus({ type: "error", text: error instanceof Error ? error.message : "知识资料上传失败。" });
    } finally {
      setBusy(false);
    }
  }

  async function generateSuggestion() {
    setBusy(true);
    try {
      const data = await createAnswerSuggestion({ question });
      setSuggestion(data);
      setStatus({
        type: data.shouldHandoff ? "warn" : "ok",
        text: data.shouldHandoff ? "已生成推荐回复，但建议人工确认或转人工处理。" : "已生成带来源的推荐回复。",
      });
    } catch (error) {
      setStatus({ type: "error", text: error instanceof Error ? error.message : "推荐回复生成失败。" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="content-stack">
      <PageHeader
        eyebrow="AI-001 客服知识"
        title="客服知识库"
        description="先做客服辅助：上传资料、生成推荐回复、展示来源。不确定的问题提示转人工，不自动回复真实用户。"
      />
      {status ? <div className={`settings-status ${status.type}`}>{status.text}</div> : null}
      <section className="customer-layout">
        <div className="customer-left">
          <label className="file-uploader">
            <input
              accept=".txt,.md,.csv,.json,.pdf,.doc,.docx"
              disabled={busy}
              multiple
              type="file"
              onChange={(event) => {
                const input = event.currentTarget;
                void uploadKnowledgeFiles(input.files).finally(() => {
                  input.value = "";
                });
              }}
            />
            <span className="file-title">上传知识资料</span>
            <span className="file-description">FAQ、说明书、详情页文本先进入文件中心，再由任务中心处理入库。</span>
            <span className="file-button"><Upload size={15} />选择文件</span>
          </label>
          <section className="customer-card">
            <div className="customer-card-head">
              <div>
                <p>知识入库任务</p>
                <h2>{latestIndexedSource?.originalName || "客服 FAQ 入库"}</h2>
              </div>
              <StatusTag status={sources.length ? "succeeded" : "running"}>{sources.length ? "已入库" : "处理中"}</StatusTag>
            </div>
            <div className="customer-progress" aria-label={`知识入库进度 ${progress}%`}>
              <div>
                <span>{sources.length ? `已入库 ${indexedCount} 份资料` : "解析、切片、建立索引"}</span>
                <strong>{progress}%</strong>
              </div>
              <i><b style={{ width: `${progress}%` }} /></i>
            </div>
            <ul className="customer-check-list">
              <li><CheckCircle2 size={15} /> {sources.length ? "已接收知识资料" : "等待上传 FAQ 文档"}</li>
              <li><CheckCircle2 size={15} /> {sources.length ? "已完成本地解析和切片" : "正在准备商品、售后和物流问题索引"}</li>
              <li><AlertTriangle size={15} /> 推荐回复仍需人工确认后使用</li>
            </ul>
          </section>
        </div>

        <section className="knowledge-panel">
          <div className="customer-card-head">
            <div>
              <p>问答预览</p>
              <h2>推荐回复测试</h2>
            </div>
            <span className="customer-mode">人工确认后使用</span>
          </div>

          <label className="customer-question">
            <span>顾客问题</span>
            <div>
              <Search size={16} />
              <input value={question} onChange={(event) => setQuestion(event.target.value)} />
            </div>
          </label>

          <article className="answer-preview">
            <div className="answer-avatar"><Bot size={18} /></div>
            <div>
              <strong>推荐回复</strong>
              <p>{displaySuggestion.answer}</p>
            </div>
          </article>

          <div className="button-row">
            <button className="button button-primary" type="button" disabled={busy || !question.trim()} onClick={() => void generateSuggestion()}>
              生成推荐回复
            </button>
            <button className="button button-secondary" type="button" disabled={busy} onClick={() => void refreshCustomerService()}>
              刷新资料
            </button>
          </div>

          <div className="source-grid">
            {displaySuggestion.sources.map((source, index) => (
              <article key={`${source.sourceId}-${index}`}>
                <span>来源 {index + 1}</span>
                <strong>{source.title}</strong>
                <p>匹配度 {source.matchScore}%，{source.excerpt}</p>
              </article>
            ))}
          </div>

          <div className="handoff-note">
            <AlertTriangle size={17} />
            <span>{displaySuggestion.shouldHandoff ? "该问题建议转人工处理，避免直接承诺赔付、退款或平台处理结果。" : "答案不确定、涉及赔付、投诉或平台纠纷时，只给客服参考，并提示转人工处理。"}</span>
          </div>
        </section>

        <section className="customer-card recent-docs">
          <div className="customer-card-head">
            <div>
              <p>最近资料</p>
              <h2>知识来源</h2>
            </div>
          </div>
          <DataTable
            columns={[
              { key: "originalName", label: "资料名" },
              { key: "sourceType", label: "类型" },
              { key: "chunkCount", label: "片段数" },
              {
                key: "status",
                label: "状态",
                render: (value) => (
                  <StatusTag status={sourceStatusToTagStatus(value as CustomerServiceKnowledgeSource["status"])}>
                    {value === "indexed" ? "已入库" : value === "failed" ? "失败" : "处理中"}
                  </StatusTag>
                ),
              },
            ]}
            rows={sources}
            emptyText="暂无客服知识资料"
          />
        </section>
      </section>
    </div>
  );
}

function buildDemoSuggestion(): CustomerServiceAnswerSuggestion {
  const now = new Date().toISOString();
  return {
    id: "cs_suggestion_demo",
    tenantId: "tenant_demo",
    question: defaultQuestion,
    answer: "这款内胆建议按说明书手洗保养，避免高温洗碗机长期清洗影响涂层寿命。若您需要确认具体型号，我可以帮您转人工核对。",
    sources: [
      {
        sourceId: "cs_source_demo_manual",
        title: "商品说明书 / 内胆保养",
        excerpt: "来自上传资料。",
        matchScore: 92,
      },
      {
        sourceId: "cs_source_demo_faq",
        title: "售后 FAQ / 清洁方式",
        excerpt: "建议客服确认型号。",
        matchScore: 81,
      },
    ],
    confidence: "medium",
    shouldHandoff: false,
    riskFlags: [],
    createdBy: "system",
    createdAt: now,
    updatedAt: now,
  };
}

export default CustomerServicePage;
