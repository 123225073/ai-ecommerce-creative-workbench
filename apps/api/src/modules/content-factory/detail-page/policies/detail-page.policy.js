function assertDetailPageModuleEnabled(config = {}) {
  if (config.enabled === false) {
    throw new Error("AI-003 详情页生成模块已停用。");
  }
}

function assertCanUseDetailPage(user = {}) {
  const roles = Array.isArray(user.roles) ? user.roles : ["designer"];
  const allowed = ["admin", "manager", "operator", "designer"];
  if (!roles.some((role) => allowed.includes(role))) {
    throw new Error("当前角色不能使用详情页生成。");
  }
}

function assertFileCenterIds(fileIds = []) {
  if (!Array.isArray(fileIds) || !fileIds.every((id) => typeof id === "string" && id.trim())) {
    throw new Error("文件必须先进入文件中心，并使用文件 ID 关联。");
  }
}

module.exports = {
  assertDetailPageModuleEnabled,
  assertCanUseDetailPage,
  assertFileCenterIds,
};
