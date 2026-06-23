import type { IncomingMessage } from "node:http";
import { badRequest, notFound } from "../../common/errors";
import { readJsonBody, type RequestContext } from "../../common/http";
import { InMemoryStore } from "../../common/in-memory-store";
import type {
  CustomerServiceAnswerSuggestion,
  CustomerServiceIngestTask,
  CustomerServiceKnowledgeSource,
  CustomerServiceSourceType,
} from "../../../../../packages/shared/src";

type KnowledgeSourceRecord = CustomerServiceKnowledgeSource & Record<string, unknown>;
type IngestTaskRecord = CustomerServiceIngestTask & Record<string, unknown>;
type AnswerSuggestionRecord = CustomerServiceAnswerSuggestion & Record<string, unknown>;

const RISK_KEYWORDS = ["赔付", "投诉", "退款", "仅退款", "纠纷", "差评", "威胁", "举报", "平台介入"];

const seedSource: KnowledgeSourceRecord = {
  id: "cs_source_demo_manual",
  tenantId: "tenant_demo",
  originalName: "客服FAQ-基础版.docx",
  sourceType: "manual" as CustomerServiceSourceType,
  contentText: "电饭煲内胆建议手洗保养，避免高温洗碗机长期清洗影响涂层寿命。清洁前请断电并等待内胆冷却。",
  status: "indexed" as const,
  chunkCount: 2,
  createdBy: "system",
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
};

function normalizeText(value: unknown) {
  return String(value || "").trim();
}

function splitChunks(text: string) {
  return text
    .split(/[\n。！？!?；;]/)
    .map((item) => item.trim())
    .filter(Boolean)
    .slice(0, 80);
}

function extractSearchTerms(text: string) {
  const terms = new Set(
    text
      .split(/[\s，。！？,.!?、/\\；;：:（）()[\]{}]+/)
      .map((item) => item.trim())
      .filter((item) => item.length >= 2),
  );
  const cjkRuns = text.match(/[\u4e00-\u9fa5]{2,}/g) || [];
  cjkRuns.forEach((run) => {
    for (let size = 2; size <= 4; size += 1) {
      for (let index = 0; index <= run.length - size; index += 1) {
        terms.add(run.slice(index, index + size));
      }
    }
  });
  return Array.from(terms);
}

function keywordScore(question: string, content: string) {
  const tokens = extractSearchTerms(question);
  if (!tokens.length) return 0;
  return tokens.reduce((score, token) => score + (content.includes(token) ? 1 : 0), 0);
}

function formatSourceType(type: CustomerServiceSourceType) {
  const map: Record<CustomerServiceSourceType, string> = {
    faq: "FAQ",
    manual: "说明书",
    detail_page: "详情页",
    after_sales_policy: "售后政策",
    platform_rule: "平台规则",
    other: "其他资料",
  };
  return map[type] || "资料";
}

export class CustomerServiceModule {
  private readonly sources = new InMemoryStore<KnowledgeSourceRecord>([seedSource]);
  private readonly tasks = new InMemoryStore<IngestTaskRecord>();
  private readonly suggestions = new InMemoryStore<AnswerSuggestionRecord>();

  listSources(context: RequestContext) {
    return {
      items: this.sources.list(context.tenantId),
      pagination: { page: 1, pageSize: 50, total: this.sources.list(context.tenantId).length },
    };
  }

  async createSource(req: IncomingMessage, context: RequestContext) {
    const body = await readJsonBody<{
      originalName?: string;
      sourceType?: CustomerServiceSourceType;
      contentText?: string;
    }>(req);
    const originalName = normalizeText(body.originalName);
    const contentText = normalizeText(body.contentText);
    const sourceType = body.sourceType || "other";

    if (!originalName) throw badRequest("请填写资料名称。");
    if (!contentText) throw badRequest("请提供可解析的知识资料文本。");
    if (contentText.length > 120_000) throw badRequest("单份知识资料文本不能超过 12 万字。");

    const source = this.sources.create({
      originalName,
      sourceType,
      contentText,
      status: "uploaded",
      chunkCount: 0,
      createdBy: context.userId,
    } as KnowledgeSourceRecord, context.tenantId);

    const task = this.runIngest(source.id, context);
    return { source, task };
  }

  createIngestTask(sourceId: string, context: RequestContext) {
    const source = this.sources.get(sourceId, context.tenantId);
    if (!source) throw notFound("知识资料不存在。");
    return this.runIngest(sourceId, context);
  }

  async createAnswerSuggestion(req: IncomingMessage, context: RequestContext) {
    const body = await readJsonBody<{
      question?: string;
      modelConfigId?: string;
    }>(req);
    const question = normalizeText(body.question);
    if (!question) throw badRequest("请先输入顾客问题。");

    const riskFlags = RISK_KEYWORDS.filter((keyword) => question.includes(keyword));
    const indexedSources = this.sources
      .list(context.tenantId)
      .filter((source) => source.status === "indexed");
    const scored = indexedSources
      .map((source) => ({
        source,
        score: keywordScore(question, source.contentText),
      }))
      .sort((a, b) => b.score - a.score);
    const matched = scored.filter((item) => item.score > 0).slice(0, 2);
    const fallback = scored.slice(0, 2);
    const rows = matched.length ? matched : fallback;
    const hasKnowledge = rows.length > 0;
    const confidence = riskFlags.length ? "low" : matched.length ? "medium" : "low";
    const shouldHandoff = riskFlags.length > 0 || !matched.length;
    const sources = rows.map(({ source, score }) => {
      const excerpt = splitChunks(source.contentText)[0] || source.contentText.slice(0, 80);
      return {
        sourceId: source.id,
        title: `${formatSourceType(source.sourceType)} / ${source.originalName}`,
        excerpt,
        matchScore: matched.length ? Math.min(98, 72 + score * 8) : 56,
      };
    });

    const answer = this.buildAnswer({ question, hasKnowledge, riskFlags, sources, shouldHandoff });
    const suggestion = this.suggestions.create({
      question,
      answer,
      sources,
      confidence,
      shouldHandoff,
      riskFlags,
      modelConfigId: body.modelConfigId,
      createdBy: context.userId,
    } as AnswerSuggestionRecord, context.tenantId);

    return suggestion;
  }

  listSuggestions(context: RequestContext) {
    return {
      items: this.suggestions.list(context.tenantId).slice().reverse(),
      pagination: { page: 1, pageSize: 20, total: this.suggestions.list(context.tenantId).length },
    };
  }

  private runIngest(sourceId: string, context: RequestContext) {
    const source = this.sources.get(sourceId, context.tenantId);
    if (!source) throw notFound("知识资料不存在。");
    const chunks = splitChunks(source.contentText);
    const task = this.tasks.create({
      sourceId,
      jobId: `cs_ingest_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      type: "customer_service.knowledge.ingest",
      status: "succeeded",
      progress: 100,
      inputSummary: `知识入库：${source.originalName}`,
      outputSummary: `已解析 ${chunks.length || 1} 个知识片段。`,
    } as IngestTaskRecord, context.tenantId);

    this.sources.patch(sourceId, context.tenantId, {
      status: "indexed",
      chunkCount: Math.max(1, chunks.length),
      errorMessage: undefined,
    } as Partial<KnowledgeSourceRecord>);

    return task;
  }

  private buildAnswer(input: {
    question: string;
    hasKnowledge: boolean;
    riskFlags: string[];
    sources: Array<{ excerpt: string }>;
    shouldHandoff: boolean;
  }) {
    if (input.riskFlags.length) {
      return `这个问题涉及${input.riskFlags.join("、")}，建议先安抚顾客并转人工核对，不要直接承诺赔付或处理结果。`;
    }
    if (!input.hasKnowledge) {
      return "当前知识库资料不足，建议转人工确认后再回复顾客。";
    }
    const excerpt = input.sources[0]?.excerpt || "";
    return `${excerpt} 如顾客需要确认具体型号或订单情况，请客服人工核对后再回复。`;
  }
}
