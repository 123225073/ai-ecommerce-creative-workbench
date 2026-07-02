function requestId() {
  return `req_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function ok(res, data) {
  res.json({ success: true, data, requestId: requestId() });
}

function fail(res, error) {
  res.status(400).json({
    success: false,
    error: {
      code: "DETAIL_PAGE_BAD_REQUEST",
      message: String(error?.message || error || "详情页请求失败。"),
    },
    requestId: requestId(),
  });
}

function registerDetailPageRoutes(app, service) {
  app.post("/api/v1/content-factory/detail-pages/projects", async (req, res) => {
    try {
      ok(res, service.createProject(req.body, { user: req.user }));
    } catch (error) {
      fail(res, error);
    }
  });

  app.get("/api/v1/content-factory/detail-pages/projects/:projectId", async (req, res) => {
    try {
      ok(res, service.getProjectDetail(req.params.projectId));
    } catch (error) {
      fail(res, error);
    }
  });

  app.post("/api/v1/content-factory/detail-pages/projects/:projectId/structure-tasks", async (req, res) => {
    try {
      ok(res, await service.createStructureTask(req.params.projectId, { user: req.user }));
    } catch (error) {
      fail(res, error);
    }
  });

  app.patch("/api/v1/content-factory/detail-pages/projects/:projectId/screens/:screenId/copy", async (req, res) => {
    try {
      ok(res, service.updateScreenCopy(req.params.projectId, req.params.screenId, req.body, { user: req.user }));
    } catch (error) {
      fail(res, error);
    }
  });

  app.post("/api/v1/content-factory/detail-pages/projects/:projectId/screens/:screenId/image-tasks", async (req, res) => {
    try {
      ok(res, await service.createScreenImageTask(req.params.projectId, req.params.screenId, { user: req.user }, req.body || {}));
    } catch (error) {
      fail(res, error);
    }
  });

  app.post("/api/v1/content-factory/detail-pages/projects/:projectId/export-tasks", async (req, res) => {
    try {
      ok(res, await service.createExportTask(req.params.projectId, { user: req.user }));
    } catch (error) {
      fail(res, error);
    }
  });
}

module.exports = {
  registerDetailPageRoutes,
};
