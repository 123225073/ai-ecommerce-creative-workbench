import { useMemo, useState } from "react";
import type { ReactNode } from "react";
import type { WorkbenchStatus } from "../../shared/src/workbench";

const statusLabel: Record<WorkbenchStatus, string> = {
  pending: "等待中",
  running: "处理中",
  succeeded: "已完成",
  failed: "失败",
  cancelled: "已取消",
  retrying: "重试中",
  reviewing: "待人工确认",
  draft: "草稿",
  enabled: "已启用",
  disabled: "已停用",
};

export interface NavigationItem {
  key: string;
  label: string;
  description?: string;
  icon?: ReactNode;
  children?: NavigationItem[];
}

export interface AppShellProps {
  navItems: NavigationItem[];
  activeKey: string;
  onNavigate: (key: string) => void;
  topStatus?: ReactNode;
  children: ReactNode;
}

export function AppShell({ navItems, activeKey, onNavigate, topStatus, children }: AppShellProps) {
  const [collapsed, setCollapsed] = useState(() => typeof window !== "undefined" && window.innerWidth <= 820);
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>(() => {
    const initial: Record<string, boolean> = {};
    navItems.forEach((item) => {
      if (item.children?.length) initial[item.key] = true;
    });
    return initial;
  });

  const activeParent = useMemo(() => {
    return navItems.find((item) => item.children?.some((child) => child.key === activeKey))?.key;
  }, [activeKey, navItems]);

  function toggleGroup(key: string) {
    setOpenGroups((prev) => ({ ...prev, [key]: !prev[key] }));
  }

  return (
    <div className={`app-shell ${collapsed ? "is-sidebar-collapsed" : ""}`}>
      <aside className="app-sidebar" aria-label="主导航">
        <div className="brand-block">
          <div className="brand-mark">AI</div>
          <div>
            <div className="brand-name">电商运营工作台</div>
            <div className="brand-subtitle">内容增长工具</div>
          </div>
        </div>

        <button
          className="sidebar-toggle"
          type="button"
          onClick={() => setCollapsed((value) => !value)}
          aria-label={collapsed ? "展开左侧目录" : "折叠左侧目录"}
        >
          ☰
          <span>{collapsed ? "展开目录" : "折叠目录"}</span>
        </button>

        <nav className="nav-list">
          {navItems.map((item) => {
            const hasChildren = Boolean(item.children?.length);
            const isOpen = openGroups[item.key] ?? false;
            const isActive = activeKey === item.key || activeParent === item.key;

            return (
              <div className="nav-group" key={item.key}>
                <button
                  className={`nav-item ${isActive ? "is-active" : ""} ${hasChildren ? "has-children" : ""}`}
                  onClick={() => {
                    if (hasChildren) {
                      toggleGroup(item.key);
                      if (activeKey !== item.key && !activeParent) onNavigate(item.key);
                    } else {
                      onNavigate(item.key);
                    }
                  }}
                  type="button"
                  title={item.label}
                >
                  <span className="nav-icon" aria-hidden="true">
                    {item.icon}
                  </span>
                  <span className="nav-copy">
                    <span className="nav-label">{item.label}</span>
                    {item.description ? <span className="nav-description">{item.description}</span> : null}
                  </span>
                  {hasChildren ? <span className="nav-caret">{isOpen ? "▾" : "▸"}</span> : null}
                </button>

                {hasChildren && isOpen ? (
                  <div className="nav-sub-list">
                    {item.children?.map((child) => (
                      <button
                        className={`nav-sub ${activeKey === child.key ? "is-active" : ""}`}
                        key={child.key}
                        onClick={() => onNavigate(child.key)}
                        type="button"
                        title={child.label}
                      >
                        <span className="nav-sub-label">{child.label}</span>
                        {child.description ? <span>{child.description}</span> : null}
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>
            );
          })}
        </nav>

        <div className="sidebar-note">内容工厂按独立模块接入，主图、详情页、翻译和视频各自保留清晰入口。</div>
      </aside>

      <div className="app-main">
        <header className="top-status">{topStatus}</header>
        <main className="page-canvas">{children}</main>
      </div>
    </div>
  );
}

export interface PageHeaderProps {
  eyebrow?: string;
  title: string;
  description?: string;
  actions?: ReactNode;
}

export function PageHeader({ eyebrow, title, description, actions }: PageHeaderProps) {
  return (
    <section className="page-header">
      <div>
        {eyebrow ? <div className="page-eyebrow">{eyebrow}</div> : null}
        <h1>{title}</h1>
        {description ? <p>{description}</p> : null}
      </div>
      {actions ? <div className="page-actions">{actions}</div> : null}
    </section>
  );
}

export function FilterBar({ children }: { children: ReactNode }) {
  return <section className="filter-bar">{children}</section>;
}

export interface DataTableColumn<T extends object> {
  key: keyof T;
  label: string;
  align?: "left" | "right" | "center";
  render?: (value: T[keyof T], row: T) => ReactNode;
}

export function DataTable<T extends object>({
  columns,
  rows,
  emptyText = "暂无数据",
}: {
  columns: DataTableColumn<T>[];
  rows: T[];
  emptyText?: string;
}) {
  return (
    <div className="table-frame">
      <table className="data-table">
        <thead>
          <tr>
            {columns.map((column) => (
              <th className={`align-${column.align ?? "left"}`} key={String(column.key)}>
                {column.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <tr>
              <td className="table-empty" colSpan={columns.length}>
                {emptyText}
              </td>
            </tr>
          ) : (
            rows.map((row, index) => (
              <tr key={index}>
                {columns.map((column) => (
                  <td className={`align-${column.align ?? "left"}`} key={String(column.key)}>
                    {column.render ? column.render(row[column.key], row) : String(row[column.key] ?? "")}
                  </td>
                ))}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}

export function MetricCard({
  label,
  value,
  delta,
  tone = "neutral",
}: {
  label: string;
  value: string;
  delta?: string;
  tone?: "neutral" | "good" | "warning" | "danger" | "info";
}) {
  const longValueClass = value.length > 14 ? " is-long-value" : "";

  return (
    <article className={`metric-card tone-${tone}${longValueClass}`}>
      <div className="metric-label">{label}</div>
      <div className="metric-value">{value}</div>
      {delta ? <div className="metric-delta">{delta}</div> : null}
    </article>
  );
}

export function StatusTag({ status, children }: { status: WorkbenchStatus; children?: ReactNode }) {
  return <span className={`status-tag status-${status}`}>{children ?? statusLabel[status]}</span>;
}

export function TaskProgress({
  label,
  progress,
  status,
}: {
  label: string;
  progress: number;
  status: WorkbenchStatus;
}) {
  const safeProgress = Math.max(0, Math.min(100, progress));

  return (
    <div className="task-progress">
      <div className="task-progress-head">
        <span>{label}</span>
        <StatusTag status={status} />
      </div>
      <div className="progress-track" aria-label={`${label} 进度 ${safeProgress}%`}>
        <span style={{ width: `${safeProgress}%` }} />
      </div>
      <div className="progress-value">{safeProgress}%</div>
    </div>
  );
}

export function FileUploader({
  title = "上传到文件中心",
  description = "图片、Excel、文档和视频统一进入文件中心，业务模块只引用文件记录。",
  accept,
}: {
  title?: string;
  description?: string;
  accept?: string;
}) {
  return (
    <label className="file-uploader">
      <input accept={accept} type="file" />
      <span className="file-title">{title}</span>
      <span className="file-description">{description}</span>
      <span className="file-button">选择文件</span>
    </label>
  );
}

export function AiResultPanel({
  title,
  result,
  meta,
  actions,
}: {
  title: string;
  result: ReactNode;
  meta: Array<{ label: string; value: ReactNode }>;
  actions?: ReactNode;
}) {
  return (
    <section className="ai-result-panel">
      <div className="ai-result-header">
        <div>
          <div className="panel-kicker">AI 结果区</div>
          <h2>{title}</h2>
        </div>
        {actions ? <div className="panel-actions">{actions}</div> : null}
      </div>
      <div className="ai-result-body">{result}</div>
      <dl className="ai-result-meta">
        {meta.map((item) => (
          <div key={item.label}>
            <dt>{item.label}</dt>
            <dd>{item.value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

export function AuditDrawer({
  open,
  title,
  children,
  onClose,
}: {
  open: boolean;
  title: string;
  children: ReactNode;
  onClose: () => void;
}) {
  if (!open) return null;

  return (
    <div className="drawer-layer" role="presentation">
      <button aria-label="关闭日志抽屉" className="drawer-scrim" onClick={onClose} type="button" />
      <aside aria-label={title} className="audit-drawer">
        <div className="drawer-head">
          <h2>{title}</h2>
          <button className="icon-button" onClick={onClose} type="button">
            ×
          </button>
        </div>
        <div className="drawer-body">{children}</div>
      </aside>
    </div>
  );
}

export function ConfirmActionModal({
  open,
  title,
  impact,
  confirmText = "确认",
  cancelText = "取消",
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  impact: string;
  confirmText?: string;
  cancelText?: string;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  if (!open) return null;

  return (
    <div className="modal-layer" role="presentation">
      <div aria-modal="true" className="confirm-modal" role="dialog">
        <h2>{title}</h2>
        <p>{impact}</p>
        <div className="modal-actions">
          <button className="button button-secondary" onClick={onCancel} type="button">
            {cancelText}
          </button>
          <button className="button button-danger" onClick={onConfirm} type="button">
            {confirmText}
          </button>
        </div>
      </div>
    </div>
  );
}
