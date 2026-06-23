import { AlertTriangle, CheckCircle2, Loader2 } from "lucide-react";
import type { MainImageTaskSnapshot } from "../types";

export function TaskProgressPanel({ task }: { task: MainImageTaskSnapshot | null }) {
  if (!task) {
    return (
      <section className="mi-task-card">
        <h3>任务进度</h3>
        <p>点击生成后，会在任务中心创建主图任务。</p>
        <div className="mi-progress"><span style={{ width: "0%" }} /></div>
      </section>
    );
  }

  const done = task.status === "succeeded";
  const failed = task.status === "failed";

  return (
    <section className="mi-task-card">
      <div className="mi-task-title">
        {done ? <CheckCircle2 size={18} /> : failed ? <AlertTriangle size={18} /> : <Loader2 className="mi-spin" size={18} />}
        <h3>{done ? "生成完成" : failed ? "生成失败" : "正在生成"}</h3>
      </div>
      <p>{task.errorMessage || task.message}</p>
      <div className="mi-progress"><span style={{ width: `${task.progress}%` }} /></div>
      <small>任务 ID：{task.taskId}</small>
    </section>
  );
}
