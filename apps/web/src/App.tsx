import { useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import {
  Bot,
  ClipboardList,
  Database,
  Film,
  Home,
  Image as ImageIcon,
  Languages,
  PackageCheck,
  Settings,
  Sparkles,
} from "lucide-react";
import {
  AppShell,
  AuditDrawer,
  DataTable,
  MetricCard,
  PageHeader,
  StatusTag,
} from "../../../packages/ui/src";
import { statusText, type WorkbenchStatus } from "../../../packages/shared/src/workbench";
import { MainImagePage } from "./modules/content-factory/main-image";
import DetailPagePage from "./modules/content-factory/detail-page/pages/DetailPagePage";
import { ImageTranslationPage } from "./modules/content-factory/image-translation";
import { BasicVideoPage } from "./modules/content-factory/basic-video";
import { AdvancedVideoPage } from "./modules/content-factory/advanced-video";

type RouteKey =
  | "dashboard"
  | "content-factory"
  | "content-factory/main-image"
  | "content-factory/detail-page"
  | "content-factory/image-translation"
  | "content-factory/basic-video"
  | "content-factory/advanced-video"
  | "settings";

type TaskRow = {
  id: string;
  module: string;
  name: string;
  status: WorkbenchStatus;
  owner: string;
  updatedAt: string;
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
  detailPageImagePrompt: string;
  imageMaxConcurrency: number;
  updatedAt?: string;
};

const DEFAULT_CPA_URL = "https://cpa.fengsha.online/v1";

function defaultDetailPageImagePrompt() {
  return [
    "你是资深京东/天猫商品详情页视觉总监，任务是把商品资料、真实参考、分屏文案和设计要求，整理成一条可直接交给图片模型生成的最终提示词。",
    "最终图片应像电商详情页中的单屏商品卖点图：干净高级、商品居中突出、留白清楚、信息层级明确，每一屏突出不同重点，例如首屏卖点、场景痛点、核心功能、参数细节、使用场景或信任背书。",
    "产品图是商品主体依据：必须保持商品颜色、结构、材质、比例和核心细节一致；参考图只用于学习风格、光感、场景氛围、详情页质感和可信感，不复制参考图里的商品、品牌、平台标识或版式。",
    "输出必须描述一张独立完整的电商详情页单屏素材图：一个主场景、一个清晰商品主体、商品完整可见、可有少量标题/卖点文字，不要长详情页截图、拼贴、多宫格、分栏、很多小图或明显分割线。",
    "请明确主体、场景、构图、镜头/视角、光线、背景、材质质感、信息层级、文字限制、比例尺寸和质量要求。",
    "禁止编造没有输入依据的参数、功效、认证、医疗效果、绝对化承诺和未授权品牌。只输出最终生图提示词正文。",
  ].join("\n");
}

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
        id: "content-factory/main-image:main_image_prompt_generation:chat",
        module: "content-factory/main-image",
        purpose: "main_image_prompt_generation",
        label: "AI-002 生图提示词生成",
        modelType: "chat",
        modelConfigId: "model_cpa_chat_default",
      },
      {
        id: "content-factory/main-image:agent_campaign_planning:chat",
        module: "content-factory/main-image",
        purpose: "agent_campaign_planning",
        label: "AI-002 自动方案策划",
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
        id: "content-factory/detail-page:product_input_parse:chat",
        module: "content-factory/detail-page",
        purpose: "product_input_parse",
        label: "AI-003 商品信息识别",
        modelType: "chat",
        modelConfigId: "model_cpa_chat_default",
      },
      {
        id: "content-factory/detail-page:screen_image_prompt_generation:chat",
        module: "content-factory/detail-page",
        purpose: "screen_image_prompt_generation",
        label: "AI-003 分屏生图提示词",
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
        id: "content-factory/image-translation:design_reverse_prompt:chat",
        module: "content-factory/image-translation",
        purpose: "design_reverse_prompt",
        label: "AI-007 图片设计反推",
        modelType: "chat",
        modelConfigId: "model_cpa_chat_default",
      },
      {
        id: "content-factory/image-translation:generative_translate_render:image",
        module: "content-factory/image-translation",
        purpose: "generative_translate_render",
        label: "AI-007 高保真翻译重绘",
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
      "你是电商产品图提示词生成专家，请把用户上传的产品图片、文字需求、平台/场景和候选方向整理成可直接用于 gpt-image-2 的最终中文生图提示词。",
      "只输出最终生图提示词正文，不要 Markdown，不要 JSON，不要解释，不要输出系统分析过程。",
      "最终提示词必须包含产品主体、画面目标、背景环境、构图方式、光线效果、画面风格、细节要求和负面限制。",
      "必须强调保持产品主体外观、颜色、材质、比例、结构和关键细节与参考图一致。",
      "不得编造产品功能、部件、用途、认证标识、销量、价格或夸大效果。",
      "当用户要求较简单时，可以补充合适背景、构图、灯光、质感、景深和氛围，但不得改变产品本身。",
    ].join("\n"),
    detailPageImagePrompt: defaultDetailPageImagePrompt(),
    imageMaxConcurrency: 3,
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
    key: "settings",
    label: "系统设置",
    description: "模型、文件和任务",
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
    module: "AI-003 详情页",
    name: "五屏详情页结构生成",
    status: "succeeded",
    owner: "设计运营",
    updatedAt: "09:42",
  },
  {
    id: "JOB-2391",
    module: "AI-007 图片翻译",
    name: "跨境图 OCR 与译文回填",
    status: "reviewing",
    owner: "跨境运营",
    updatedAt: "昨天",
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
            <strong>09:42 AI-003 详情页结构完成</strong>
            <span>商品资料已拆成 5 个分屏，等待生成详情页图片。</span>
          </li>
          <li>
            <strong>昨天 AI-007 图片翻译待复核</strong>
            <span>OCR 和译文已完成，建议人工确认价格、参数和品牌名。</span>
          </li>
        </ul>
      </AuditDrawer>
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
  const mainImagePromptGenerationModel = routeConfig(actions.settings, "content-factory/main-image", "main_image_prompt_generation", "chat").config;
  const mainImagePlannerModel = routeConfig(actions.settings, "content-factory/main-image", "agent_campaign_planning", "chat").config;
  switch (key) {
    case "content-factory/main-image":
      return (
        <MainImagePage
          onOpenSettings={actions.openSettings}
          imageModelName={mainImageModel ? `${mainImageModel.name} / ${mainImageModel.modelName || "未填写模型"}` : "未配置图片模型"}
          imageModelConfigId={mainImageModel?.id}
          designPrompt={actions.settings.designPrompt}
          promptModelConfigId={mainImagePromptModel?.id}
          imagePromptModelConfigId={mainImagePromptGenerationModel?.id}
          plannerModelConfigId={mainImagePlannerModel?.id}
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
          <p>围绕电商内容生产的真实工作流组织页面：素材先入库，模型统一走网关，生成结果可预览、可追踪，人工稳定模式和 AI 自动模式并行。</p>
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
        <MetricCard delta="主图 2 个任务正在生成" label="内容任务" tone="good" value="17" />
        <MetricCard delta="AI 自动模式新增" label="候选方案" tone="info" value="8" />
        <MetricCard delta="本周新增 42 个" label="素材入库" tone="neutral" value="236" />
        <MetricCard delta="五个核心模块" label="创作工位" tone="good" value="5" />
      </section>

      <section className="commerce-command">
        <div className="commerce-command-head">
          <div>
            <p>AI COMMERCE LINE</p>
            <h2>创作生产线</h2>
          </div>
          <span>先批量出候选，再由人挑图和微调</span>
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
          <SectionTitle title="最近任务" description="只保留主图、详情页、图片翻译、短视频基础、短视频进阶五条内容生产线。" />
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
  const [promptEditor, setPromptEditor] = useState<"mainImage" | "detailPage" | null>(null);
  const patchSettings = (patch: Partial<WorkbenchModelSettings>) => {
    onSettingsChange({ ...settings, ...patch, updatedAt: new Date().toISOString() });
  };
  const enabledCount = settings.configs.filter((config) => config.enabled).length;
  const mainImageModel = routeConfig(settings, "content-factory/main-image", "main_image_generation", "image").config;
  const mainImageMultiviewModel = routeConfig(settings, "content-factory/main-image", "main_image_multiview_reference", "image").config;
  const promptModel = routeConfig(settings, "content-factory/main-image", "prompt_optimize", "chat").config;
  const imagePromptModel = routeConfig(settings, "content-factory/main-image", "main_image_prompt_generation", "chat").config;
  const detailPromptModel = routeConfig(settings, "content-factory/detail-page", "screen_image_prompt_generation", "chat").config;
  const detailImageModel = routeConfig(settings, "content-factory/detail-page", "screen_image_generation", "image").config;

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
        <MetricCard label="AI-002 主图生成" value={mainImageModel?.id || "未选择配置"} tone="info" />
        <MetricCard label="AI-002 融合参考" value={mainImageMultiviewModel?.id || "未选择配置"} tone="info" />
        <MetricCard label="AI-002 生图提示词" value={imagePromptModel?.id || "未选择配置"} tone="neutral" />
        <MetricCard label="AI-002 提示词优化" value={promptModel?.id || "未选择配置"} tone="neutral" />
        <MetricCard label="AI-003 提示词生成" value={detailPromptModel?.id || "未选择配置"} tone="neutral" />
        <MetricCard label="AI-003 分屏生图" value={detailImageModel?.id || "未选择配置"} tone="info" />
      </section>

      <section className="settings-section-card">
        <div className="settings-section-head">
          <div>
            <p>图片生成并发</p>
            <h2>全局最高并发数</h2>
          </div>
          <span className="settings-soft-pill">AI-002 / AI-003 / AI-007 共用</span>
        </div>
        <label className="settings-route-row">
          <span>
            <strong>同时调用图片模型数量</strong>
            <em>建议 2 到 3；过高容易触发模型限流或费用峰值。</em>
          </span>
          <input
            type="number"
            min={1}
            max={8}
            value={settings.imageMaxConcurrency || 3}
            onChange={(event) => patchSettings({ imageMaxConcurrency: Math.max(1, Math.min(8, Number(event.target.value) || 1)) })}
          />
        </label>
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
                      {config.id} / {config.name} / {config.modelName || "未填写模型"}{config.enabled ? "" : "（已关闭）"}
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
            <h2>系统提示词（最终生图提示词生成规则）</h2>
          </div>
          <div className="settings-prompt-actions">
            <button className="button button-secondary" type="button" onClick={() => setPromptEditor("mainImage")}>放大编辑</button>
            <span>{settings.updatedAt ? "已保存" : "默认配置"}</span>
          </div>
        </div>
        <textarea
          value={settings.designPrompt}
          onChange={(event) => patchSettings({ designPrompt: event.target.value })}
          rows={8}
          aria-label="AI-002 主图设计系统提示词"
        />
        <p className="settings-hint">这里是 AI-002 后台系统提示词：语言模型会先按这段规则，把产品图和用户需求整理成“最终生图提示词”，再把最终提示词交给图片模型；查看提示词时只显示最终生图提示词正文。</p>
      </section>

      <section className="settings-prompt-card">
        <div className="settings-prompt-head">
          <div>
            <p>AI-003 详情页分屏</p>
            <h2>系统提示词（最终生图提示词生成规则）</h2>
          </div>
          <div className="settings-prompt-actions">
            <button className="button button-secondary" type="button" onClick={() => setPromptEditor("detailPage")}>放大编辑</button>
            <span>{settings.updatedAt ? "已保存" : "默认配置"}</span>
          </div>
        </div>
        <textarea
          value={settings.detailPageImagePrompt}
          onChange={(event) => patchSettings({ detailPageImagePrompt: event.target.value })}
          rows={9}
          aria-label="AI-003 详情页系统提示词"
        />
        <p className="settings-hint">这里是 AI-003 的后台系统提示词：语言模型会先按这段规则生成“最终生图提示词”，再把最终提示词交给图片模型；默认偏京东/天猫详情页单屏商品卖点图风格。</p>
      </section>

      {promptEditor ? (
        <SettingsPromptEditor
          eyebrow={promptEditor === "mainImage" ? "AI-002 主图设计" : "AI-003 详情页分屏"}
          hint={promptEditor === "mainImage"
            ? "这是 AI-002 最终生图提示词生成规则，不会直接展示给图片模型；后台会先用它生成最终提示词正文。"
            : "这是 AI-003 后台系统提示词，会决定最终生图提示词质量；保存后新生成的详情页分屏图会按它执行。"}
          value={promptEditor === "mainImage" ? settings.designPrompt : settings.detailPageImagePrompt}
          onChange={(value) => patchSettings(promptEditor === "mainImage" ? { designPrompt: value } : { detailPageImagePrompt: value })}
          onClose={() => setPromptEditor(null)}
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
        <code>{config.id}</code>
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
  eyebrow,
  hint,
  value,
  onChange,
  onClose,
}: {
  eyebrow: string;
  hint: string;
  value: string;
  onChange: (value: string) => void;
  onClose: () => void;
}) {
  return (
    <div className="settings-prompt-dialog-backdrop" role="presentation">
      <section className="settings-prompt-dialog" role="dialog" aria-modal="true" aria-labelledby="settings-prompt-dialog-title">
        <div className="settings-prompt-dialog-head">
          <div>
            <span>{eyebrow}</span>
            <h2 id="settings-prompt-dialog-title">放大编辑系统提示词</h2>
          </div>
          <button type="button" onClick={onClose}>关闭</button>
        </div>
        <textarea
          value={value}
          onChange={(event) => onChange(event.currentTarget.value)}
          rows={18}
          aria-label={`放大编辑 ${eyebrow} 系统提示词`}
        />
        <p>{hint}</p>
        <div className="settings-prompt-dialog-actions">
          <button className="button button-primary" type="button" onClick={onClose}>完成</button>
        </div>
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
