import { useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import {
  AlertTriangle,
  Archive,
  BarChart3,
  Bot,
  ClipboardList,
  Database,
  Film,
  Headphones,
  Home,
  Image as ImageIcon,
  Languages,
  PackageCheck,
  PlayCircle,
  Settings,
  Sparkles,
} from "lucide-react";
import {
  AppShell,
  AuditDrawer,
  ConfirmActionModal,
  DataTable,
  FilterBar,
  MetricCard,
  PageHeader,
  StatusTag,
  TaskProgress,
} from "../../../packages/ui/src";
import { statusText, type WorkbenchStatus } from "../../../packages/shared/src/workbench";
import { MainImagePage } from "./modules/content-factory/main-image";
import DetailPagePage from "./modules/content-factory/detail-page/pages/DetailPagePage";
import { ImageTranslationPage } from "./modules/content-factory/image-translation";
import { BasicVideoPage } from "./modules/content-factory/basic-video";
import { AdvancedVideoPage } from "./modules/content-factory/advanced-video";
import CustomerServicePage from "./modules/customer-service";

type RouteKey =
  | "dashboard"
  | "content-factory"
  | "content-factory/main-image"
  | "content-factory/detail-page"
  | "content-factory/image-translation"
  | "content-factory/basic-video"
  | "content-factory/advanced-video"
  | "data-center"
  | "risk-alert"
  | "customer-service"
  | "automation-center"
  | "asset-center"
  | "settings";

type TaskRow = {
  id: string;
  module: string;
  name: string;
  status: WorkbenchStatus;
  owner: string;
  updatedAt: string;
};

type FileRow = {
  name: string;
  type: string;
  module: string;
  purpose: string;
  status: WorkbenchStatus;
};

type PipelineRow = {
  module: string;
  metric: string;
  status: string;
  action: string;
  route: RouteKey;
  statusTone: WorkbenchStatus;
};

type NavItem = {
  key: RouteKey;
  label: string;
  description?: string;
  icon?: ReactNode;
  children?: NavItem[];
};

type WorkbenchModelType = "chat" | "image" | "video" | "embedding" | "ocr" | "speech";

type WorkbenchModelConfig = {
  id: string;
  name: string;
  provider: "cpa";
  modelType: WorkbenchModelType;
  modelName: string;
  baseUrl: string;
  apiKey?: string;
  hasApiKey?: boolean;
  enabled: boolean;
  description?: string;
  createdAt?: string;
  updatedAt?: string;
};

type WorkbenchModelRoute = {
  id: string;
  module: string;
  purpose: string;
  label: string;
  modelType: WorkbenchModelType;
  modelConfigId: string;
};

type WorkbenchModelSettings = {
  configs: WorkbenchModelConfig[];
  routes: WorkbenchModelRoute[];
  designPrompt: string;
  updatedAt?: string;
};

const DEFAULT_CPA_URL = "https://cpa.fengsha.online/v1";

function defaultWorkbenchSettings(): WorkbenchModelSettings {
  return {
    configs: [
      {
        id: "model_cpa_chat_default",
        name: "CPA 默认语言模型",
        provider: "cpa",
        modelType: "chat",
        modelName: "gpt-5.5",
        baseUrl: DEFAULT_CPA_URL,
        enabled: true,
        description: "用于提示词优化、文案生成和结构规划。",
      },
      {
        id: "model_cpa_image_default",
        name: "CPA 默认图片模型",
        provider: "cpa",
        modelType: "image",
        modelName: "gpt-image-2",
        baseUrl: DEFAULT_CPA_URL,
        enabled: true,
        description: "用于主图、详情页分屏图和图片类生成。",
      },
      {
        id: "model_cpa_video_default",
        name: "CPA 视频模型预留",
        provider: "cpa",
        modelType: "video",
        modelName: "",
        baseUrl: DEFAULT_CPA_URL,
        enabled: false,
        description: "预留给短视频生成；默认不启用。",
      },
      {
        id: "model_cpa_ocr_default",
        name: "CPA OCR 模型预留",
        provider: "cpa",
        modelType: "ocr",
        modelName: "",
        baseUrl: DEFAULT_CPA_URL,
        enabled: false,
        description: "预留给图片翻译 OCR；未配置前使用可编辑兜底区域。",
      },
      {
        id: "model_cpa_speech_default",
        name: "CPA 语音模型预留",
        provider: "cpa",
        modelType: "speech",
        modelName: "",
        baseUrl: DEFAULT_CPA_URL,
        enabled: false,
        description: "预留给短视频配音；默认不启用。",
      },
    ],
    routes: [
      {
        id: "content-factory/main-image:prompt_optimize:chat",
        module: "content-factory/main-image",
        purpose: "prompt_optimize",
        label: "AI-002 提示词优化",
        modelType: "chat",
        modelConfigId: "model_cpa_chat_default",
      },
      {
        id: "content-factory/main-image:main_image_generation:image",
        module: "content-factory/main-image",
        purpose: "main_image_generation",
        label: "AI-002 主图生成",
        modelType: "image",
        modelConfigId: "model_cpa_image_default",
      },
      {
        id: "content-factory/main-image:main_image_multiview_reference:image",
        module: "content-factory/main-image",
        purpose: "main_image_multiview_reference",
        label: "AI-002 多视角融合参考图",
        modelType: "image",
        modelConfigId: "model_cpa_image_default",
      },
      {
        id: "content-factory/detail-page:structure_generation:chat",
        module: "content-factory/detail-page",
        purpose: "structure_generation",
        label: "AI-003 详情页结构/文案",
        modelType: "chat",
        modelConfigId: "model_cpa_chat_default",
      },
      {
        id: "content-factory/detail-page:screen_image_generation:image",
        module: "content-factory/detail-page",
        purpose: "screen_image_generation",
        label: "AI-003 详情页分屏图",
        modelType: "image",
        modelConfigId: "model_cpa_image_default",
      },
      {
        id: "content-factory/image-translation:ocr_text_extract:ocr",
        module: "content-factory/image-translation",
        purpose: "ocr_text_extract",
        label: "AI-007 OCR 文字识别",
        modelType: "ocr",
        modelConfigId: "model_cpa_ocr_default",
      },
      {
        id: "content-factory/image-translation:translate_copy:chat",
        module: "content-factory/image-translation",
        purpose: "translate_copy",
        label: "AI-007 图片文字翻译",
        modelType: "chat",
        modelConfigId: "model_cpa_chat_default",
      },
      {
        id: "content-factory/image-translation:text_inpaint:image",
        module: "content-factory/image-translation",
        purpose: "text_inpaint",
        label: "AI-007 原文擦除与修补",
        modelType: "image",
        modelConfigId: "model_cpa_image_default",
      },
      {
        id: "content-factory/basic-video:script_generation:chat",
        module: "content-factory/basic-video",
        purpose: "script_generation",
        label: "AI-004 短视频脚本",
        modelType: "chat",
        modelConfigId: "model_cpa_chat_default",
      },
      {
        id: "content-factory/basic-video:storyboard_generation:chat",
        module: "content-factory/basic-video",
        purpose: "storyboard_generation",
        label: "AI-004 短视频分镜",
        modelType: "chat",
        modelConfigId: "model_cpa_chat_default",
      },
      {
        id: "content-factory/basic-video:cover_image_generation:image",
        module: "content-factory/basic-video",
        purpose: "cover_image_generation",
        label: "AI-004 短视频封面",
        modelType: "image",
        modelConfigId: "model_cpa_image_default",
      },
      {
        id: "content-factory/basic-video:voiceover_generation:speech",
        module: "content-factory/basic-video",
        purpose: "voiceover_generation",
        label: "AI-004 短视频配音",
        modelType: "speech",
        modelConfigId: "model_cpa_speech_default",
      },
      {
        id: "content-factory/basic-video:video_generation:video",
        module: "content-factory/basic-video",
        purpose: "video_generation",
        label: "AI-004 短视频生成",
        modelType: "video",
        modelConfigId: "model_cpa_video_default",
      },
      {
        id: "content-factory/advanced-video:hotspot_analysis:chat",
        module: "content-factory/advanced-video",
        purpose: "hotspot_analysis",
        label: "AI-005 热点匹配分析",
        modelType: "chat",
        modelConfigId: "model_cpa_chat_default",
      },
      {
        id: "content-factory/advanced-video:series_plan_generation:chat",
        module: "content-factory/advanced-video",
        purpose: "series_plan_generation",
        label: "AI-005 系列视频策划",
        modelType: "chat",
        modelConfigId: "model_cpa_chat_default",
      },
      {
        id: "content-factory/advanced-video:advanced_video_generation:video",
        module: "content-factory/advanced-video",
        purpose: "advanced_video_generation",
        label: "AI-005 进阶视频生成",
        modelType: "video",
        modelConfigId: "model_cpa_video_default",
      },
    ],
    designPrompt: [
      "你是资深电商主图设计策划，请把用户的设计要求改写成图片模型容易理解的主图生成指令。",
      "要求：商品主体真实可信、结构不变；画面干净高级；卖点文字短、醒目、不过度夸张；避免未授权品牌、平台标识和虚假功效。",
      "输出时同时兼顾 1:1 与 3:4 两种主图构图，保留足够留白，适合京东、天猫等主流电商审美。",
    ].join("\n"),
  };
}

type ApiEnvelope<T> =
  | { success: true; data: T; requestId: string }
  | { success: false; error: { code: string; message: string }; requestId: string };

async function requestApi<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers || {}),
    },
  });
  const payload = await response.json() as ApiEnvelope<T>;
  if (!payload.success) throw new Error(payload.error.message);
  return payload.data;
}

function routeConfig(settings: WorkbenchModelSettings, module: string, purpose: string, modelType: WorkbenchModelType) {
  const route = settings.routes.find((item) =>
    item.module === module &&
    item.purpose === purpose &&
    item.modelType === modelType
  );
  const config = settings.configs.find((item) => item.id === route?.modelConfigId);
  return { route, config };
}

function createModelConfig(modelType: WorkbenchModelType): WorkbenchModelConfig {
  const id = `model_${modelType}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const displayName: Record<WorkbenchModelType, string> = {
    chat: "新的语言模型",
    image: "新的图片模型",
    video: "新的视频模型",
    embedding: "新的向量模型",
    ocr: "新的 OCR 模型",
    speech: "新的语音模型",
  };
  return {
    id,
    name: displayName[modelType],
    provider: "cpa",
    modelType,
    modelName: modelType === "chat" ? "gpt-5.5" : modelType === "image" ? "gpt-image-2" : "",
    baseUrl: DEFAULT_CPA_URL,
    enabled: true,
    description: "",
  };
}

const navItems: NavItem[] = [
  {
    key: "dashboard",
    label: "首页工作台",
    description: "今日目标、待办和任务队列",
    icon: <Home />,
  },
  {
    key: "content-factory",
    label: "内容创作",
    description: "主图、详情页、翻译和视频",
    icon: <Sparkles />,
    children: [
      {
        key: "content-factory/main-image",
        label: "AI-002 主图设计",
        description: "上传素材，生成 1:1 / 3:4 主图",
        icon: <ImageIcon />,
      },
      {
        key: "content-factory/detail-page",
        label: "AI-003 详情页",
        description: "结构、文案、分屏图",
        icon: <ClipboardList />,
      },
      {
        key: "content-factory/image-translation",
        label: "AI-007 图片翻译",
        description: "OCR、翻译、重排版",
        icon: <Languages />,
      },
      {
        key: "content-factory/basic-video",
        label: "AI-004 短视频基础",
        description: "脚本、分镜、封面、字幕和配音",
        icon: <Film />,
      },
      {
        key: "content-factory/advanced-video",
        label: "AI-005 短视频进阶",
        description: "热点匹配、系列脚本和矩阵计划",
        icon: <Film />,
      },
    ],
  },
  {
    key: "data-center",
    label: "数据增长",
    description: "Excel、报表和经营总结",
    icon: <BarChart3 />,
  },
  {
    key: "risk-alert",
    label: "风险预警",
    description: "差评、售后和退款异常",
    icon: <AlertTriangle />,
  },
  {
    key: "customer-service",
    label: "客服知识",
    description: "知识库、问答和人工接管",
    icon: <Headphones />,
  },
  {
    key: "automation-center",
    label: "自动执行",
    description: "草稿、填写、确认和日志",
    icon: <PlayCircle />,
  },
  {
    key: "asset-center",
    label: "素材中心",
    description: "图片、文档、视频统一入库",
    icon: <Archive />,
  },
  {
    key: "settings",
    label: "系统设置",
    description: "模型、文件、任务和模块开关",
    icon: <Settings />,
  },
];

const taskRows: TaskRow[] = [
  {
    id: "JOB-2401",
    module: "AI-002 主图设计",
    name: "双尺寸主图生成",
    status: "running",
    owner: "设计运营",
    updatedAt: "10:18",
  },
  {
    id: "JOB-2398",
    module: "数据增长",
    name: "日销售 Excel 清洗",
    status: "succeeded",
    owner: "运营",
    updatedAt: "09:42",
  },
  {
    id: "JOB-2391",
    module: "自动执行",
    name: "发布草稿待确认",
    status: "reviewing",
    owner: "店铺负责人",
    updatedAt: "昨天",
  },
];

const fileRows: FileRow[] = [
  {
    name: "纯米电器-商品图组.zip",
    type: "图片素材",
    module: "AI-002 主图设计",
    purpose: "商品原图和抠图结果",
    status: "succeeded",
  },
  {
    name: "5月售后明细.xlsx",
    type: "Excel",
    module: "数据增长",
    purpose: "报表导入",
    status: "running",
  },
  {
    name: "客服FAQ-基础版.docx",
    type: "文档",
    module: "客服知识",
    purpose: "知识库入库",
    status: "pending",
  },
];

const pipelineRows: PipelineRow[] = [
  {
    module: "AI-002 主图设计",
    metric: "2 个双尺寸任务",
    status: "模型路由正常",
    action: "进入主图工位",
    route: "content-factory/main-image",
    statusTone: "running",
  },
  {
    module: "AI-003 详情页",
    metric: "5 屏结构可生成",
    status: "导出包已修复",
    action: "生成详情分屏",
    route: "content-factory/detail-page",
    statusTone: "succeeded",
  },
  {
    module: "AI-007 图片翻译",
    metric: "OCR / 翻译 / 重排版",
    status: "本地兜底可用",
    action: "处理跨境图",
    route: "content-factory/image-translation",
    statusTone: "succeeded",
  },
  {
    module: "AI-004/005 短视频",
    metric: "脚本、分镜、配音、成片",
    status: "视频模型待配置",
    action: "进入视频工位",
    route: "content-factory/basic-video",
    statusTone: "reviewing",
  },
];

function App() {
  const [activeKey, setActiveKey] = useState<RouteKey>(() => getHashKey());
  const [auditOpen, setAuditOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [settings, setSettings] = useState<WorkbenchModelSettings>(defaultWorkbenchSettings);
  const [settingsStatus, setSettingsStatus] = useState<{ type: "ok" | "warn" | "error"; text: string } | null>(null);

  useEffect(() => {
    const onHashChange = () => setActiveKey(getHashKey());
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);

  useEffect(() => {
    void loadModelSettings();
  }, []);

  const shellNavItems = useMemo(() => navItems, []);

  const navigate = (key: string) => {
    window.location.hash = key === "dashboard" ? "" : key;
    setActiveKey(key as RouteKey);
  };

  async function loadModelSettings() {
    try {
      const data = await requestApi<WorkbenchModelSettings>("/api/v1/model-gateway/settings");
      setSettings(data);
    } catch (error) {
      setSettingsStatus({ type: "warn", text: error instanceof Error ? error.message : "模型配置读取失败，已使用默认配置。" });
    }
  }

  async function saveModelSettings(next: WorkbenchModelSettings) {
    try {
      const data = await requestApi<WorkbenchModelSettings>("/api/v1/model-gateway/settings", {
        method: "POST",
        body: JSON.stringify(next),
      });
      setSettings(data);
      setSettingsStatus({ type: "ok", text: "模型配置已保存到后端，后续模块会按功能路由使用。" });
    } catch (error) {
      setSettingsStatus({ type: "error", text: error instanceof Error ? error.message : "模型配置保存失败。" });
    }
  }

  async function testModelConfig(config: WorkbenchModelConfig) {
    try {
      const data = await requestApi<{ message: string; models: string[] }>("/api/v1/model-gateway/test-call", {
        method: "POST",
        body: JSON.stringify({
          modelType: config.modelType,
          config,
          inputSummary: `测试模型配置：${config.name}`,
        }),
      });
      setSettingsStatus({ type: "ok", text: `${data.message} 已识别 ${data.models.length} 个模型。` });
    } catch (error) {
      setSettingsStatus({ type: "error", text: error instanceof Error ? error.message : "模型连接测试失败。" });
    }
  }

  return (
    <AppShell activeKey={activeKey} navItems={shellNavItems} onNavigate={navigate} topStatus={<TopStatus settings={settings} />}>
      {renderPage(activeKey, {
        openAudit: () => setAuditOpen(true),
        openConfirm: () => setConfirmOpen(true),
        openSettings: () => navigate("settings"),
        settings,
        setSettings,
        settingsStatus,
        onSaveSettings: saveModelSettings,
        onTestModelConfig: testModelConfig,
      })}

      <AuditDrawer open={auditOpen} title="执行日志" onClose={() => setAuditOpen(false)}>
        <ul className="log-list">
          <li>
            <strong>10:18 AI-002 创建主图任务</strong>
            <span>素材已进入文件中心，任务进入队列生成双尺寸主图。</span>
          </li>
          <li>
            <strong>09:42 数据增长完成导入</strong>
            <span>Excel 文件完成清洗，等待经营报表生成。</span>
          </li>
          <li>
            <strong>昨天 自动执行待确认</strong>
            <span>只有发布、投放、自动回复等外部动作需要人工确认。</span>
          </li>
        </ul>
      </AuditDrawer>

      <ConfirmActionModal
        open={confirmOpen}
        title="发布前确认"
        impact="这个确认只用于自动执行中心，不用于普通图片、文案和视频素材生成。确认后仍然不会无人值守发布。"
        confirmText="确认进入队列"
        onCancel={() => setConfirmOpen(false)}
        onConfirm={() => setConfirmOpen(false)}
      />
    </AppShell>
  );
}

function getHashKey(): RouteKey {
  const hash = window.location.hash.replace("#", "");
  return navItems.flatMap((item) => [item, ...(item.children || [])]).some((item) => item.key === hash)
    ? hash as RouteKey
    : "dashboard";
}

function TopStatus({ settings }: { settings: WorkbenchModelSettings }) {
  const selected = routeConfig(settings, "content-factory/main-image", "main_image_generation", "image").config;
  return (
    <div className="status-strip">
      <div className="status-left">
        <span className="status-pill status-pill-model">图片模型：{selected?.modelName || "未配置"}</span>
        <span className="status-pill">文件中心</span>
        <span className="status-pill">任务中心</span>
      </div>
      <div className="status-right">
        <span className="status-pill">正式工作台</span>
      </div>
    </div>
  );
}

function renderPage(
  key: RouteKey,
  actions: {
    openAudit: () => void;
    openConfirm: () => void;
    openSettings: () => void;
    settings: WorkbenchModelSettings;
    setSettings: (settings: WorkbenchModelSettings) => void;
    settingsStatus: { type: "ok" | "warn" | "error"; text: string } | null;
    onSaveSettings: (settings: WorkbenchModelSettings) => Promise<void>;
    onTestModelConfig: (config: WorkbenchModelConfig) => Promise<void>;
  },
) {
  const mainImageModel = routeConfig(actions.settings, "content-factory/main-image", "main_image_generation", "image").config;
  const mainImagePromptModel = routeConfig(actions.settings, "content-factory/main-image", "prompt_optimize", "chat").config;
  switch (key) {
    case "content-factory/main-image":
      return (
        <MainImagePage
          onOpenSettings={actions.openSettings}
          imageModelName={mainImageModel ? `${mainImageModel.name} / ${mainImageModel.modelName || "未填写模型"}` : "未配置图片模型"}
          imageModelConfigId={mainImageModel?.id}
          designPrompt={actions.settings.designPrompt}
          promptModelConfigId={mainImagePromptModel?.id}
        />
      );
    case "content-factory/detail-page":
      return <DetailPagePage />;
    case "content-factory/image-translation":
      return <ImageTranslationPage />;
    case "content-factory/basic-video":
      return <BasicVideoPage />;
    case "content-factory/advanced-video":
      return <AdvancedVideoPage />;
    case "content-factory":
      return <ContentFactoryPage />;
    case "data-center":
      return <DataCenterPage openAudit={actions.openAudit} />;
    case "risk-alert":
      return <RiskAlertPage openAudit={actions.openAudit} />;
    case "customer-service":
      return <CustomerServicePage />;
    case "automation-center":
      return <AutomationCenterPage openAudit={actions.openAudit} openConfirm={actions.openConfirm} />;
    case "asset-center":
      return <AssetCenterPage />;
    case "settings":
      return (
        <SettingsPage
          openAudit={actions.openAudit}
          settings={actions.settings}
          status={actions.settingsStatus}
          onSettingsChange={actions.setSettings}
          onSave={actions.onSaveSettings}
          onTestConfig={actions.onTestModelConfig}
        />
      );
    default:
      return <DashboardPage openAudit={actions.openAudit} />;
  }
}

function DashboardPage({ openAudit }: { openAudit: () => void }) {
  return (
    <div className="content-stack">
      <section className="commerce-hero">
        <div className="commerce-hero-copy">
          <div className="commerce-hero-kicker">
            <Sparkles size={16} />
            AI 电商内容指挥台
          </div>
          <h1>从商品素材到主图、详情页和短视频，统一排队生产</h1>
          <p>围绕电商运营的真实工作流组织页面：素材先入库，模型统一走网关，生成结果可预览、可追踪，发布和自动回复再人工确认。</p>
          <div className="commerce-hero-actions">
            <button className="button button-primary" type="button" onClick={() => { window.location.hash = "content-factory/main-image"; }}>进入主图工位</button>
            <button className="button button-secondary" onClick={openAudit} type="button">执行日志</button>
          </div>
          <div className="commerce-hero-flow" aria-label="AI 电商内容生产流程">
            <span><ImageIcon size={16} />商品素材</span>
            <span><Database size={16} />模型网关</span>
            <span><PackageCheck size={16} />质量检查</span>
            <span><Film size={16} />多端输出</span>
          </div>
        </div>
        <div className="commerce-hero-board" aria-label="今日创作任务概览">
          <div className="commerce-preview-card">
            <div className="commerce-preview-top">
              <span>主图预览</span>
              <b>1440 x 1440</b>
            </div>
            <div className="commerce-product-stage">
              <div className="commerce-product-shadow" />
              <div className="commerce-product-body">
                <span />
                <strong>AI</strong>
              </div>
              <em>¥128</em>
            </div>
            <div className="commerce-preview-caption">
              <strong>手持毛球修剪器</strong>
              <span>卖点、价格、场景图已进入生成队列</span>
            </div>
          </div>
          <div className="commerce-queue-list">
            <div>
              <span>AI-002</span>
              <strong>主图双尺寸</strong>
              <StatusTag status="running" />
            </div>
            <div>
              <span>AI-003</span>
              <strong>详情页 5 屏</strong>
              <StatusTag status="succeeded" />
            </div>
            <div>
              <span>AI-004</span>
              <strong>短视频成片</strong>
              <StatusTag status="reviewing" />
            </div>
          </div>
        </div>
      </section>

      <section className="metric-grid">
        <MetricCard delta="较昨日 +8.4%" label="今日销售额" tone="info" value="¥128,430" />
        <MetricCard delta="主图 2 个任务正在生成" label="内容任务" tone="good" value="17" />
        <MetricCard delta="高风险 1 个" label="风险预警" tone="warning" value="9" />
        <MetricCard delta="本周新增 42 个" label="素材入库" tone="neutral" value="236" />
      </section>

      <section className="commerce-command">
        <div className="commerce-command-head">
          <div>
            <p>AI COMMERCE LINE</p>
            <h2>创作生产线</h2>
          </div>
          <span>素材生成不审核，发布和自动回复才人工确认</span>
        </div>
        <div className="pipeline-grid">
          {pipelineRows.map((item) => (
            <button className="pipeline-card" key={item.module} type="button" onClick={() => { window.location.hash = item.route; }}>
              <span className="pipeline-card-kicker">{item.module}</span>
              <strong>{item.metric}</strong>
              <em>{item.status}</em>
              <span className="pipeline-card-foot">
                <StatusTag status={item.statusTone} />
                <b>{item.action}</b>
              </span>
            </button>
          ))}
        </div>
      </section>

      <section className="two-column">
        <div className="content-stack">
          <SectionTitle title="最近任务" description="生成类任务只展示进度；发布、投放、自动回复才需要人工确认。" />
          <TaskTable />
        </div>
        <ModuleEntryGrid />
      </section>
    </div>
  );
}

function ContentFactoryPage() {
  return (
    <div className="content-stack">
      <PageHeader
        eyebrow="内容创作"
        title="内容工厂"
        description="每个需求是独立模块：主图、详情页、图片翻译、短视频各自进入，不混成一个大页面。"
      />
      <section className="module-grid">
        {navItems.find((item) => item.key === "content-factory")?.children?.map((item) => (
          <button className="module-card" key={item.key} onClick={() => { window.location.hash = item.key; }} type="button">
            <span className="module-icon">{item.icon}</span>
            <strong>{item.label}</strong>
            <span>{item.description}</span>
          </button>
        ))}
      </section>
    </div>
  );
}

function DataCenterPage({ openAudit }: { openAudit: () => void }) {
  return (
    <div className="content-stack">
      <PageHeader
        eyebrow="数据增长"
        title="数据增长"
        description="第一版适合从 Excel 导入数据，生成指标、报表和经营总结。"
        actions={<button className="button button-secondary" onClick={openAudit} type="button">执行日志</button>}
      />
      <FilterBar>
        <input aria-label="关键词" placeholder="搜索报表或文件" />
        <select aria-label="数据类型">
          <option>全部类型</option>
          <option>销售</option>
          <option>售后</option>
          <option>客服</option>
        </select>
        <button className="button button-primary" type="button">查询</button>
      </FilterBar>
      <TaskTable />
    </div>
  );
}

function RiskAlertPage({ openAudit }: { openAudit: () => void }) {
  return (
    <div className="content-stack">
      <PageHeader
        eyebrow="风险预警"
        title="风险预警"
        description="差评、售后、退款和库存异常统一查看，不自动修改平台数据。"
        actions={<button className="button button-secondary" onClick={openAudit} type="button">执行日志</button>}
      />
      <section className="metric-grid">
        <MetricCard label="严重风险" value="1" tone="warning" />
        <MetricCard label="处理中" value="5" tone="info" />
        <MetricCard label="今日关闭" value="8" tone="good" />
        <MetricCard label="待复核" value="3" tone="neutral" />
      </section>
      <TaskTable />
    </div>
  );
}

function AutomationCenterPage({ openAudit, openConfirm }: { openAudit: () => void; openConfirm: () => void }) {
  return (
    <div className="content-stack">
      <PageHeader
        eyebrow="自动执行"
        title="自动执行"
        description="草稿、自动填写、人工确认和执行日志集中在这里。只有外部发布、投放、回复需要确认。"
        actions={
          <div className="button-row">
            <button className="button button-primary" onClick={openConfirm} type="button">创建草稿任务</button>
            <button className="button button-secondary" onClick={openAudit} type="button">执行日志</button>
          </div>
        }
      />
      <section className="three-column">
        <TaskProgress label="草稿生成" progress={100} status="succeeded" />
        <TaskProgress label="平台自动填写" progress={45} status="running" />
        <TaskProgress label="人工发布确认" progress={0} status="reviewing" />
      </section>
      <TaskTable />
    </div>
  );
}

function AssetCenterPage() {
  return (
    <div className="content-stack">
      <PageHeader
        eyebrow="素材中心"
        title="素材中心"
        description="图片、Excel、文档和视频统一入库，业务模块只引用文件记录。"
        actions={<button className="button button-primary" type="button">上传文件</button>}
      />
      <DataTable
        columns={[
          { key: "name", label: "文件名" },
          { key: "type", label: "类型" },
          { key: "module", label: "来源模块" },
          { key: "purpose", label: "用途" },
          { key: "status", label: "状态", render: (value) => <StatusTag status={value as WorkbenchStatus}>{statusText[value as WorkbenchStatus]}</StatusTag> },
        ]}
        rows={fileRows}
      />
    </div>
  );
}

function SettingsPage({
  openAudit,
  settings,
  status,
  onSettingsChange,
  onSave,
  onTestConfig,
}: {
  openAudit: () => void;
  settings: WorkbenchModelSettings;
  status: { type: "ok" | "warn" | "error"; text: string } | null;
  onSettingsChange: (settings: WorkbenchModelSettings) => void;
  onSave: (settings: WorkbenchModelSettings) => Promise<void>;
  onTestConfig: (config: WorkbenchModelConfig) => Promise<void>;
}) {
  const [promptEditorOpen, setPromptEditorOpen] = useState(false);
  const patchSettings = (patch: Partial<WorkbenchModelSettings>) => {
    onSettingsChange({ ...settings, ...patch, updatedAt: new Date().toISOString() });
  };
  const enabledCount = settings.configs.filter((config) => config.enabled).length;
  const mainImageModel = routeConfig(settings, "content-factory/main-image", "main_image_generation", "image").config;
  const mainImageMultiviewModel = routeConfig(settings, "content-factory/main-image", "main_image_multiview_reference", "image").config;
  const promptModel = routeConfig(settings, "content-factory/main-image", "prompt_optimize", "chat").config;

  function patchConfig(id: string, patch: Partial<WorkbenchModelConfig>) {
    patchSettings({
      configs: settings.configs.map((config) => config.id === id ? { ...config, ...patch } : config),
    });
  }

  function addConfig(modelType: WorkbenchModelType) {
    patchSettings({ configs: [...settings.configs, createModelConfig(modelType)] });
  }

  function patchRoute(id: string, modelConfigId: string) {
    patchSettings({
      routes: settings.routes.map((route) => route.id === id ? { ...route, modelConfigId } : route),
    });
  }

  return (
    <div className="content-stack">
      <PageHeader
        eyebrow="系统设置"
        title="系统设置"
        description="统一管理多个 CPA 模型配置，并按模块、功能单独选择调用哪个模型。"
        actions={
          <div className="button-row">
            <button className="button button-primary" onClick={() => void onSave(settings)} type="button">保存配置</button>
            <button className="button button-secondary" onClick={openAudit} type="button">配置日志</button>
          </div>
        }
      />
      {status && (
        <div className={`settings-status ${status.type}`}>
          {status.text}
        </div>
      )}
      <section className="metric-grid">
        <MetricCard label="已启用模型" value={`${enabledCount}/${settings.configs.length}`} tone="good" />
        <MetricCard label="AI-002 主图生成" value={mainImageModel?.modelName || "未选择"} tone="info" />
        <MetricCard label="AI-002 融合参考" value={mainImageMultiviewModel?.modelName || "未选择"} tone="info" />
        <MetricCard label="AI-002 提示词优化" value={promptModel?.modelName || "未选择"} tone="neutral" />
      </section>

      <section className="settings-section-card">
        <div className="settings-section-head">
          <div>
            <p>模型配置池</p>
            <h2>CPA API 调用模型</h2>
          </div>
          <div className="button-row">
            <button className="button button-secondary" type="button" onClick={() => addConfig("chat")}>新增语言模型</button>
            <button className="button button-secondary" type="button" onClick={() => addConfig("image")}>新增图片模型</button>
            <button className="button button-secondary" type="button" onClick={() => addConfig("video")}>新增视频模型</button>
          </div>
        </div>
        <div className="settings-model-list">
          {settings.configs.map((config) => (
            <ModelConfigCard
              key={config.id}
              config={config}
              onPatch={(patch) => patchConfig(config.id, patch)}
              onTest={() => void onTestConfig(config)}
            />
          ))}
        </div>
      </section>

      <section className="settings-section-card">
        <div className="settings-section-head">
          <div>
            <p>功能调用路由</p>
            <h2>不同模块单独选择模型</h2>
          </div>
          <span className="settings-soft-pill">业务模块只保存配置 ID</span>
        </div>
        <div className="settings-route-list">
          {settings.routes.map((route) => {
            const options = settings.configs.filter((config) => config.modelType === route.modelType);
            return (
              <label className="settings-route-row" key={route.id}>
                <span>
                  <strong>{route.label}</strong>
                  <em>{route.module} / {route.purpose} / {route.modelType}</em>
                </span>
                <select value={route.modelConfigId} onChange={(event) => patchRoute(route.id, event.target.value)}>
                  <option value="">不指定</option>
                  {options.map((config) => (
                    <option key={config.id} value={config.id} disabled={!config.enabled}>
                      {config.name} / {config.modelName || "未填写模型"}{config.enabled ? "" : "（已关闭）"}
                    </option>
                  ))}
                </select>
              </label>
            );
          })}
        </div>
      </section>

      <section className="settings-prompt-card">
        <div className="settings-prompt-head">
          <div>
            <p>AI-002 主图设计</p>
            <h2>系统提示词</h2>
          </div>
          <div className="settings-prompt-actions">
            <button className="button button-secondary" type="button" onClick={() => setPromptEditorOpen(true)}>放大编辑</button>
            <span>{settings.updatedAt ? "已保存" : "默认配置"}</span>
          </div>
        </div>
        <textarea
          value={settings.designPrompt}
          onChange={(event) => patchSettings({ designPrompt: event.target.value })}
          rows={8}
          aria-label="AI-002 主图设计系统提示词"
        />
        <p className="settings-hint">这里是 AI-002 最终生图的系统提示词，会和页面里的商品标题、卖点、价格、风格、设计要求、素材规则一起拼接后提交；AI 优化设计要求使用独立的优化提示词。</p>
      </section>

      {promptEditorOpen ? (
        <SettingsPromptEditor
          value={settings.designPrompt}
          onChange={(value) => patchSettings({ designPrompt: value })}
          onClose={() => setPromptEditorOpen(false)}
        />
      ) : null}

      <section className="metric-grid">
        <MetricCard label="文件中心" value="已接入" tone="good" />
        <MetricCard label="任务中心" value="已接入" tone="info" />
        <MetricCard label="审计日志" value="外部动作" tone="neutral" />
        <MetricCard label="主图联动" value="已接入" tone="good" />
      </section>
    </div>
  );
}

function ModelConfigCard({
  config,
  onPatch,
  onTest,
}: {
  config: WorkbenchModelConfig;
  onPatch: (patch: Partial<WorkbenchModelConfig>) => void;
  onTest: () => void;
}) {
  const icon = config.modelType === "chat" ? <Bot /> : config.modelType === "image" ? <ImageIcon /> : <Film />;
  return (
    <article className="settings-model-card">
      <div className="settings-model-icon">{icon}</div>
      <div className="settings-model-copy">
        <strong>{config.name}</strong>
        <span>{config.description || "CPA 模型配置"}</span>
      </div>
      <label>
        配置名称
        <input value={config.name} onChange={(event) => onPatch({ name: event.target.value })} />
      </label>
      <label>
        类型
        <select value={config.modelType} onChange={(event) => onPatch({ modelType: event.target.value as WorkbenchModelType })}>
          <option value="chat">语言</option>
          <option value="image">图片</option>
          <option value="video">视频</option>
          <option value="ocr">OCR</option>
          <option value="embedding">Embedding</option>
          <option value="speech">语音</option>
        </select>
      </label>
      <label>
        CPA URL
        <input value={config.baseUrl} placeholder={DEFAULT_CPA_URL} onChange={(event) => onPatch({ baseUrl: event.target.value })} />
      </label>
      <label>
        模型名称
        <input value={config.modelName} placeholder={config.modelType === "image" ? "gpt-image-2" : config.modelType === "chat" ? "gpt-5.5" : "可留空"} onChange={(event) => onPatch({ modelName: event.target.value })} />
      </label>
      <label>
        API Key
        <input
          type="password"
          value={config.apiKey || ""}
          placeholder={config.hasApiKey ? "已保存，留空则沿用后端密钥" : "请输入 CPA API Key"}
          onChange={(event) => onPatch({ apiKey: event.target.value })}
        />
      </label>
      <label>
        说明
        <input value={config.description || ""} placeholder="这个模型用于什么场景" onChange={(event) => onPatch({ description: event.target.value })} />
      </label>
      <div className="settings-model-actions">
        <label className="settings-toggle">
          <input checked={config.enabled} type="checkbox" onChange={(event) => onPatch({ enabled: event.target.checked })} />
          <span>{config.enabled ? "已启用" : "已关闭"}</span>
        </label>
        <button className="button button-secondary" type="button" onClick={onTest}>测试连接</button>
      </div>
    </article>
  );
}

function SettingsPromptEditor({
  value,
  onChange,
  onClose,
}: {
  value: string;
  onChange: (value: string) => void;
  onClose: () => void;
}) {
  return (
    <div className="settings-prompt-dialog-backdrop" role="presentation">
      <section className="settings-prompt-dialog" role="dialog" aria-modal="true" aria-labelledby="settings-prompt-dialog-title">
        <div className="settings-prompt-dialog-head">
          <div>
            <span>AI-002 主图设计</span>
            <h2 id="settings-prompt-dialog-title">放大编辑系统提示词</h2>
          </div>
          <button type="button" onClick={onClose}>关闭</button>
        </div>
        <textarea
          value={value}
          onChange={(event) => onChange(event.currentTarget.value)}
          rows={18}
          aria-label="放大编辑 AI-002 主图设计系统提示词"
        />
        <p>这是最终生图提示词的系统规则部分，不是 AI 优化设计要求的默认提示词。</p>
        <div className="settings-prompt-dialog-actions">
          <button className="button button-primary" type="button" onClick={onClose}>完成</button>
        </div>
      </section>
    </div>
  );
}

function PlaceholderModule({ title, icon }: { title: string; icon: ReactNode }) {
  return (
    <div className="content-stack">
      <PageHeader eyebrow="内容创作" title={title} description="这个模块会保持独立页面和独立任务流，不会和主图生成混在一起。" />
      <section className="placeholder-module">
        <span>{icon}</span>
        <strong>模块入口已预留</strong>
        <p>后续开发会按独立模块接入文件中心、模型网关和任务中心。</p>
      </section>
    </div>
  );
}

function ModuleEntryGrid() {
  const modules = navItems.filter((item) => item.key !== "dashboard");
  return (
    <div className="content-stack">
      <SectionTitle title="模块入口" description="大类在左侧，具体需求进入各自独立页面。" />
      <div className="quick-grid">
        {modules.map((item) => (
          <button className="quick-entry quick-entry-button" key={item.key} onClick={() => { window.location.hash = item.key; }} type="button">
            <h3>{item.label}</h3>
            <p>{item.description}</p>
          </button>
        ))}
      </div>
    </div>
  );
}

function SectionTitle({ title, description }: { title: string; description: string }) {
  return (
    <div className="section-title">
      <div>
        <h2>{title}</h2>
        <p>{description}</p>
      </div>
    </div>
  );
}

function TaskTable() {
  return (
    <DataTable
      columns={[
        { key: "id", label: "任务 ID" },
        { key: "module", label: "模块" },
        { key: "name", label: "任务名称" },
        {
          key: "status",
          label: "状态",
          render: (value) => (
            <StatusTag status={value as WorkbenchStatus}>{statusText[value as WorkbenchStatus]}</StatusTag>
          ),
        },
        { key: "owner", label: "负责人" },
        { key: "updatedAt", label: "更新时间", align: "right" },
      ]}
      rows={taskRows}
    />
  );
}

export default App;
