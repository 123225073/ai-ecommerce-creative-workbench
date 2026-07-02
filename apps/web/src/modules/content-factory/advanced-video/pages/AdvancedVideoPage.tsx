import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, BarChart3, CalendarDays, FileVideo, Flame, ListVideo, RefreshCw, Send, ShieldCheck, Sparkles, Target, Upload } from "lucide-react";
import {
  buildActiveTaskSignature,
  clearModuleState,
  isActiveWorkbenchTaskStatus,
  readModuleState,
  writeModuleState,
} from "../../../../shared/workbench/moduleStateCache";
import {
  createAdvancedVideoProject,
  createEpisodeScriptTask,
  createHotspotAnalysisTask,
  createReferenceAnalysisTask,
  createSeriesPlanTask,
  getAdvancedVideoProject,
  sendEpisodeToBasicVideo,
  uploadAdvancedVideoReferenceFile,
} from "../api/advancedVideoApi";
import type { AdvancedVideoEpisode, AdvancedVideoProjectDetail } from "../types";
import "../styles.css";

type ReferenceFile = {
  id: string;
  name: string;
};

const ADVANCED_VIDEO_CACHE_KEY = "ai-ecommerce:content-factory:advanced-video:v1";

type AdvancedVideoWorkbenchCache = {
  projectId?: string;
  productName?: string;
  sellingText?: string;
  targetAudience?: string;
  forbiddenText?: string;
  hotspotText?: string;
  seriesGoal?: string;
  referenceNotes?: string;
  referenceFiles?: ReferenceFile[];
  selectedEpisodeId?: string;
  message?: string;
};

function wait(milliseconds: number) {
  return new Promise((resolve) => window.setTimeout(resolve, milliseconds));
}

function taskText(status?: string) {
  if (!status) return "未开始";
  if (status === "pending") return "排队中";
  if (status === "running") return "处理中";
  if (status === "succeeded") return "已完成";
  if (status === "failed") return "失败";
  return status;
}

export default function AdvancedVideoPage() {
  const [initialCache] = useState(() => readModuleState<AdvancedVideoWorkbenchCache>(ADVANCED_VIDEO_CACHE_KEY, {}));
  const [cacheReady, setCacheReady] = useState(!initialCache.projectId);
  const [productName, setProductName] = useState("手持毛球修剪器");
  const [sellingText, setSellingText] = useState("三档调节\n可视电量\n安全保护网");
  const [targetAudience, setTargetAudience] = useState("换季衣物护理、家居好物关注人群");
  const [forbiddenText, setForbiddenText] = useState("100%\n永久\n最强\n官方认证");
  const [hotspotText, setHotspotText] = useState("换季衣物护理\n家居好物\n懒人清洁");
  const [seriesGoal, setSeriesGoal] = useState("种草转化，沉淀 2 组可持续更新的短视频系列");
  const [referenceNotes, setReferenceNotes] = useState("参考视频只借鉴节奏：痛点开场、过程演示、结尾总结，不复制台词和镜头。");
  const [referenceFiles, setReferenceFiles] = useState<ReferenceFile[]>([]);
  const [detail, setDetail] = useState<AdvancedVideoProjectDetail | null>(null);
  const [selectedEpisodeId, setSelectedEpisodeId] = useState("");
  const [busyAction, setBusyAction] = useState("");
  const [message, setMessage] = useState("填写商品信息后，先做参考分析和热点匹配。");

  const sellingPoints = useMemo(
    () => sellingText.split(/\r?\n/).map((item) => item.trim()).filter(Boolean),
    [sellingText],
  );
  const forbiddenClaims = useMemo(
    () => forbiddenText.split(/\r?\n/).map((item) => item.trim()).filter(Boolean),
    [forbiddenText],
  );
  const hotspotKeywords = useMemo(
    () => hotspotText.split(/\r?\n/).map((item) => item.trim()).filter(Boolean),
    [hotspotText],
  );
  const selectedEpisode = useMemo(
    () => detail?.episodes.find((episode) => episode.id === selectedEpisodeId) || detail?.episodes[0],
    [detail?.episodes, selectedEpisodeId],
  );
  const latestTask = detail?.tasks.length ? detail.tasks[detail.tasks.length - 1] : undefined;
  const activeTaskSignature = useMemo(() => buildActiveTaskSignature(detail?.tasks), [detail?.tasks]);
  const signalCards = [
    {
      icon: <Target size={18} />,
      label: "\u70ed\u70b9\u547d\u4e2d",
      value: detail?.hotspotAnalysis ? "\u5df2\u5206\u6790" : "\u5f85\u5339\u914d",
      tone: detail?.hotspotAnalysis ? "done" : "idle",
    },
    {
      icon: <CalendarDays size={18} />,
      label: "\u77e9\u9635\u6392\u671f",
      value: detail?.episodes.length ? `${detail.episodes.length} \u6761\u4e3b\u9898` : "\u5f85\u751f\u6210",
      tone: detail?.episodes.length ? "done" : "idle",
    },
    {
      icon: <Sparkles size={18} />,
      label: "\u5355\u6761\u811a\u672c",
      value: selectedEpisode && Object.keys(selectedEpisode.script || {}).length ? "\u5df2\u5c31\u7eea" : "\u5f85\u751f\u6210",
      tone: selectedEpisode && Object.keys(selectedEpisode.script || {}).length ? "active" : "idle",
    },
    {
      icon: <ShieldCheck size={18} />,
      label: "\u539f\u521b\u8fb9\u754c",
      value: "\u4e0d\u590d\u523b\u7d20\u6750",
      tone: "safe",
    },
  ];

  useEffect(() => {
    let cancelled = false;
    if (initialCache.productName) setProductName(initialCache.productName);
    if (initialCache.sellingText) setSellingText(initialCache.sellingText);
    if (initialCache.targetAudience) setTargetAudience(initialCache.targetAudience);
    if (initialCache.forbiddenText) setForbiddenText(initialCache.forbiddenText);
    if (initialCache.hotspotText) setHotspotText(initialCache.hotspotText);
    if (initialCache.seriesGoal) setSeriesGoal(initialCache.seriesGoal);
    if (initialCache.referenceNotes) setReferenceNotes(initialCache.referenceNotes);
    if (initialCache.referenceFiles?.length) setReferenceFiles(initialCache.referenceFiles);
    if (initialCache.selectedEpisodeId) setSelectedEpisodeId(initialCache.selectedEpisodeId);
    if (initialCache.message) setMessage(initialCache.message);

    if (initialCache.projectId) {
      setMessage("已恢复上次进阶视频任务，正在同步最新进度。");
      void getAdvancedVideoProject(initialCache.projectId).then((latest) => {
        if (cancelled) return;
        setDetail(latest);
        if (!initialCache.selectedEpisodeId && latest.episodes.length) setSelectedEpisodeId(latest.episodes[0].id);
        const failedTask = latest.tasks.find((task) => task.status === "failed");
        if (failedTask) {
          setMessage(failedTask.errorMessage || "上次进阶视频任务失败，请调整内容后重试。");
          return;
        }
        if (!latest.tasks.some((task) => isActiveWorkbenchTaskStatus(task.status))) {
          setMessage(initialCache.message || "上次进阶视频任务已恢复。");
        }
        setCacheReady(true);
      }).catch(() => {
        if (cancelled) return;
        clearModuleState(ADVANCED_VIDEO_CACHE_KEY);
        setDetail(null);
        setMessage("上次进阶视频任务已过期，请重新创建。");
        setCacheReady(true);
      });
    }

    return () => {
      cancelled = true;
    };
  }, [initialCache]);

  useEffect(() => {
    const projectId = detail?.project.id;
    if (!projectId || !activeTaskSignature) return undefined;
    const activeProjectId = projectId;

    let cancelled = false;
    async function syncActiveProject() {
      try {
        const latest = await getAdvancedVideoProject(activeProjectId);
        if (cancelled) return;
        setDetail(latest);
        if (!selectedEpisodeId && latest.episodes.length) setSelectedEpisodeId(latest.episodes[0].id);
        const failedTask = latest.tasks.find((task) => task.status === "failed");
        if (failedTask) {
          setMessage(failedTask.errorMessage || "进阶视频任务失败，请调整内容后重试。");
          return;
        }
        if (!latest.tasks.some((task) => isActiveWorkbenchTaskStatus(task.status))) {
          setMessage(latest.episodes.length ? "进阶视频任务已完成，状态已自动恢复。" : "进阶视频任务已同步，暂未生成选题。");
        }
      } catch {
        if (!cancelled) setMessage("进阶视频任务状态同步失败，请稍后重新进入页面查看。");
      }
    }

    void syncActiveProject();
    const timer = window.setInterval(syncActiveProject, 3000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [detail?.project.id, activeTaskSignature, selectedEpisodeId]);

  useEffect(() => {
    if (!cacheReady) return;
    if (!detail?.project.id && !referenceFiles.length && !productName.trim()) return;
    writeModuleState<AdvancedVideoWorkbenchCache>(ADVANCED_VIDEO_CACHE_KEY, {
      projectId: detail?.project.id,
      productName,
      sellingText,
      targetAudience,
      forbiddenText,
      hotspotText,
      seriesGoal,
      referenceNotes,
      referenceFiles,
      selectedEpisodeId,
      message,
    });
  }, [
    cacheReady,
    detail?.project.id,
    productName,
    sellingText,
    targetAudience,
    forbiddenText,
    hotspotText,
    seriesGoal,
    referenceNotes,
    referenceFiles,
    selectedEpisodeId,
    message,
  ]);

  function buildProjectInput() {
    if (!productName.trim()) throw new Error("请先填写商品名称。");
    if (!sellingPoints.length) throw new Error("请至少填写 1 个商品卖点。");
    if (!hotspotKeywords.length) throw new Error("请至少填写 1 个热点词。");
    return {
      productName: productName.trim(),
      sellingPoints,
      targetAudience: targetAudience.trim(),
      forbiddenClaims,
      referenceFileIds: referenceFiles.map((file) => file.id),
      referenceNotes: referenceNotes.trim(),
      hotspotKeywords,
      seriesGoal: seriesGoal.trim(),
    };
  }

  async function ensureProject() {
    if (detail?.project) return detail.project;
    const project = await createAdvancedVideoProject(buildProjectInput());
    setDetail({
      project,
      referenceAnalysis: null,
      hotspotAnalysis: null,
      seriesPlans: [],
      episodes: [],
      tasks: [],
    });
    return project;
  }

  async function refreshProject(projectId = detail?.project.id, attempts = 1, reason: "reference" | "hotspot" | "series" | "episode" | "any" = "any") {
    if (!projectId) return null;
    let latest: AdvancedVideoProjectDetail | null = null;
    for (let index = 0; index < attempts; index += 1) {
      latest = await getAdvancedVideoProject(projectId);
      setDetail(latest);
      if (!selectedEpisodeId && latest.episodes.length) setSelectedEpisodeId(latest.episodes[0].id);
      if (reason === "reference" && latest.referenceAnalysis) return latest;
      if (reason === "hotspot" && latest.hotspotAnalysis) return latest;
      if (reason === "series" && latest.episodes.length) return latest;
      if (reason === "episode" && latest.episodes.some((episode) => Object.keys(episode.script || {}).length)) return latest;
      if (reason === "any" && !latest.tasks.some((task) => task.status === "pending" || task.status === "running")) return latest;
      await wait(600);
    }
    return latest;
  }

  async function uploadFiles(fileList: FileList | null) {
    const selected = Array.from(fileList || []);
    if (!selected.length) return;
    setBusyAction("upload");
    try {
      const uploaded = await Promise.all(selected.map(async (file) => {
        const row = await uploadAdvancedVideoReferenceFile(file);
        return { id: row.id, name: row.originalName || file.name };
      }));
      setReferenceFiles((prev) => [...prev, ...uploaded]);
      setMessage(`已上传 ${uploaded.length} 个参考素材，只用于结构分析。`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "参考素材上传失败。");
    } finally {
      setBusyAction("");
    }
  }

  async function runReferenceAnalysis() {
    setBusyAction("reference");
    try {
      const project = await ensureProject();
      await createReferenceAnalysisTask(project.id);
      setMessage("参考分析任务已创建，只分析结构，不复刻内容。");
      await refreshProject(project.id, 20, "reference");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "参考分析失败。");
    } finally {
      setBusyAction("");
    }
  }

  async function runHotspotAnalysis() {
    setBusyAction("hotspot");
    try {
      const project = await ensureProject();
      await createHotspotAnalysisTask(project.id);
      setMessage("热点匹配任务已创建，正在判断热点和卖点相关性。");
      await refreshProject(project.id, 20, "hotspot");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "热点匹配失败。");
    } finally {
      setBusyAction("");
    }
  }

  async function runSeriesPlan() {
    setBusyAction("series");
    try {
      const project = await ensureProject();
      await createSeriesPlanTask(project.id);
      setMessage("系列计划任务已创建，正在生成视频矩阵。");
      const latest = await refreshProject(project.id, 20, "series");
      setMessage(latest?.episodes.length ? `已生成 ${latest.episodes.length} 条视频主题。` : "系列计划任务已创建，请稍后刷新。");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "系列计划失败。");
    } finally {
      setBusyAction("");
    }
  }

  async function runEpisodeScript(episode: AdvancedVideoEpisode) {
    if (!detail?.project) return;
    setBusyAction(`episode:${episode.id}`);
    try {
      await createEpisodeScriptTask(detail.project.id, episode.id);
      setMessage(`正在生成单条脚本：${episode.title}`);
      await refreshProject(detail.project.id, 20, "episode");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "单条脚本生成失败。");
    } finally {
      setBusyAction("");
    }
  }

  async function sendToBasicVideo(episode: AdvancedVideoEpisode) {
    if (!detail?.project) return;
    setBusyAction(`send:${episode.id}`);
    try {
      const result = await sendEpisodeToBasicVideo(detail.project.id, episode.id);
      setMessage(`已推送到 AI-004 项目 ${result.basicVideoProject.id}，导入 ${result.shots.length} 个镜头，可继续做封面、配音和视频生成。`);
      await refreshProject(detail.project.id, 1, "any");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "推送 AI-004 失败。");
    } finally {
      setBusyAction("");
    }
  }

  async function manualRefresh() {
    if (!detail?.project) return;
    setBusyAction("refresh");
    try {
      await refreshProject(detail.project.id, 1, "any");
      setMessage("项目状态已刷新。");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "刷新失败。");
    } finally {
      setBusyAction("");
    }
  }

  function resetCurrentPage() {
    const confirmed = window.confirm("确认重置进阶短视频当前页面吗？这会清除本页缓存和当前输入，不会删除文件中心或后端历史任务。");
    if (!confirmed) return;
    clearModuleState(ADVANCED_VIDEO_CACHE_KEY);
    setCacheReady(true);
    setProductName("手持毛球修剪器");
    setSellingText("三档调节\n可视电量\n安全保护网");
    setTargetAudience("换季衣物护理、家居好物关注人群");
    setForbiddenText("100%\n永久\n最强\n官方认证");
    setHotspotText("换季衣物护理\n家居好物\n懒人清洁");
    setSeriesGoal("种草转化，沉淀 2 组可持续更新的短视频系列");
    setReferenceNotes("参考视频只借鉴节奏：痛点开场、过程演示、结尾总结，不复制台词和镜头。");
    setReferenceFiles([]);
    setDetail(null);
    setSelectedEpisodeId("");
    setBusyAction("");
    setMessage("已重置进阶短视频页面，可开始处理下一个商品。");
  }

  return (
    <div className="av-page">
      <header className="av-header">
        <div>
          <span>内容工厂 / AI-005</span>
          <h1>短视频进阶</h1>
          <p>先做热点匹配、参考分析、系列脚本和矩阵排期，不做无人值守仿爆款。</p>
        </div>
        <div className="av-status">
          <strong>{taskText(latestTask?.status)}</strong>
          <span>{message}</span>
          <button type="button" onClick={resetCurrentPage}>
            <RefreshCw size={15} />
            重置本页
          </button>
        </div>
      </header>

      <main className="av-workbench">
        <aside className="av-panel av-left">
          <div className="av-panel-head">
            <h2>输入方向</h2>
            <button disabled={!detail?.project || busyAction === "refresh"} onClick={() => void manualRefresh()} type="button">
              <RefreshCw size={15} />
            </button>
          </div>
          <label>
            商品名称
            <input value={productName} onChange={(event) => setProductName(event.target.value)} />
          </label>
          <label>
            商品卖点，每行一个
            <textarea value={sellingText} onChange={(event) => setSellingText(event.target.value)} rows={5} />
          </label>
          <label>
            目标人群
            <input value={targetAudience} onChange={(event) => setTargetAudience(event.target.value)} />
          </label>
          <label>
            热点词，每行一个
            <textarea value={hotspotText} onChange={(event) => setHotspotText(event.target.value)} rows={4} />
          </label>
          <label>
            禁用表达，每行一个
            <textarea value={forbiddenText} onChange={(event) => setForbiddenText(event.target.value)} rows={4} />
          </label>
          <label>
            系列目标
            <textarea value={seriesGoal} onChange={(event) => setSeriesGoal(event.target.value)} rows={3} />
          </label>
          <label>
            参考说明
            <textarea value={referenceNotes} onChange={(event) => setReferenceNotes(event.target.value)} rows={4} />
          </label>
          <label className="av-upload">
            <input
              type="file"
              accept="image/*,video/*"
              multiple
              onChange={(event) => {
                const input = event.currentTarget;
                void uploadFiles(input.files).finally(() => {
                  input.value = "";
                });
              }}
            />
            <Upload size={18} />
            上传参考素材
          </label>
          <div className="av-file-list">
            {referenceFiles.length ? referenceFiles.map((file) => (
              <article key={file.id}><FileVideo size={15} /><span title={file.name}>{file.name}</span></article>
            )) : <p>参考素材只做结构分析，不复制内容。</p>}
          </div>
          <div className="av-action-grid">
            <button className="av-primary" disabled={busyAction === "reference"} onClick={() => void runReferenceAnalysis()} type="button">
              <ListVideo size={15} />
              参考分析
            </button>
            <button disabled={busyAction === "hotspot"} onClick={() => void runHotspotAnalysis()} type="button">
              <Flame size={15} />
              热点匹配
            </button>
            <button disabled={busyAction === "series"} onClick={() => void runSeriesPlan()} type="button">
              <CalendarDays size={15} />
              系列计划
            </button>
          </div>
        </aside>

        <section className="av-panel av-center">
          <h2>系列方向</h2>
          <div className="av-signal-strip">
            {signalCards.map((card) => (
              <article className={`av-signal-card ${card.tone}`} key={card.label}>
                <span>{card.icon}</span>
                <div>
                  <strong>{card.value}</strong>
                  <small>{card.label}</small>
                </div>
              </article>
            ))}
          </div>

          {detail?.hotspotAnalysis ? (
            <div className="av-hotspot-grid">
              {detail.hotspotAnalysis.keywordScores.map((item) => (
                <article key={item.keyword}>
                  <span>{item.score}</span>
                  <strong>{item.keyword}</strong>
                  <p>{item.reason}</p>
                </article>
              ))}
            </div>
          ) : (
            <div className="av-empty">
              <BarChart3 size={30} />
              <strong>等待热点匹配</strong>
              <span>先判断热点和商品真实卖点是否相关。</span>
            </div>
          )}

          <div className="av-series-list">
            {detail?.seriesPlans.length ? detail.seriesPlans.map((plan) => (
              <article key={plan.id}>
                <div>
                  <Sparkles size={17} />
                  <strong>{plan.title}</strong>
                  <span>{plan.riskLevel}</span>
                </div>
                <p>{plan.strategy}</p>
                {plan.riskNotes.length ? <small>{plan.riskNotes.join(" / ")}</small> : null}
              </article>
            )) : null}
          </div>

          <div className="av-episode-list">
            {detail?.episodes.length ? detail.episodes.map((episode) => (
              <button
                className={episode.id === selectedEpisode?.id ? "active" : ""}
                key={episode.id}
                onClick={() => setSelectedEpisodeId(episode.id)}
                type="button"
              >
                <span>第 {episode.episodeNo} 条</span>
                <strong>{episode.title}</strong>
                <small>{episode.status}</small>
              </button>
            )) : null}
          </div>

          {selectedEpisode ? (
            <article className="av-episode-detail">
              <div className="av-panel-head">
                <h3>{selectedEpisode.title}</h3>
                <button disabled={busyAction === `episode:${selectedEpisode.id}`} onClick={() => void runEpisodeScript(selectedEpisode)} type="button">
                  <Sparkles size={15} />
                  生成单条脚本
                </button>
              </div>
              {Object.keys(selectedEpisode.script || {}).length ? (
                <div className="av-script-box">
                  <strong>{String(selectedEpisode.script.hook || "脚本")}</strong>
                  <p>{String(selectedEpisode.script.body || "")}</p>
                  <span>{String(selectedEpisode.script.cta || "")}</span>
                </div>
              ) : <p>生成单条脚本后，可推送到 AI-004 继续成片流程。</p>}
              {selectedEpisode.riskNotes.length ? (
                <div className="av-risk-tags">{selectedEpisode.riskNotes.map((note) => <em key={note}>{note}</em>)}</div>
              ) : null}
              {selectedEpisode.basicVideoProjectId ? (
                <div className="av-basic-link">
                  <span>已进入 AI-004：{selectedEpisode.basicVideoProjectId}</span>
                  <a href="#content-factory/basic-video">打开基础短视频</a>
                </div>
              ) : null}
              <button className="av-primary" disabled={!Object.keys(selectedEpisode.script || {}).length || busyAction === `send:${selectedEpisode.id}`} onClick={() => void sendToBasicVideo(selectedEpisode)} type="button">
                <Send size={15} />
                {selectedEpisode.basicVideoProjectId ? "重新推送 AI-004" : "推送 AI-004"}
              </button>
            </article>
          ) : null}
        </section>

        <aside className="av-panel av-right">
          <h2>风险与任务</h2>
          <div className="av-risk-card">
            <AlertTriangle size={22} />
            <strong>禁止一比一复刻参考视频</strong>
            <p>参考视频只用于结构分析，不复制台词、镜头、音乐、人物和无授权素材。</p>
          </div>
          <div className="av-risk-card av-risk-card--warm">
            <Flame size={22} />
            <strong>热点需匹配商品</strong>
            <p>不相关热点会标记为不建议使用，避免流量误导和违规。</p>
          </div>
          {detail?.referenceAnalysis ? (
            <section className="av-result-card">
              <strong>参考结构</strong>
              {detail.referenceAnalysis.structure.map((item) => <span key={item}>{item}</span>)}
            </section>
          ) : null}
          {detail?.hotspotAnalysis?.contentAngles.length ? (
            <section className="av-result-card">
              <strong>可用角度</strong>
              {detail.hotspotAnalysis.contentAngles.map((item) => <span key={item}>{item}</span>)}
            </section>
          ) : null}
          <div className="av-task-list">
            {detail?.tasks.length ? detail.tasks.map((task) => (
              <article className={task.status === "failed" ? "failed" : ""} key={task.id}>
                <strong>{task.type}</strong>
                <span>{taskText(task.status)} / {task.progress}%</span>
                <small>{task.errorMessage || task.outputSummary || task.inputSummary}</small>
              </article>
            )) : <p>暂无任务。</p>}
          </div>
        </aside>
      </main>
    </div>
  );
}
