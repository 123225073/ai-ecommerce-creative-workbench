function requestId() {
  return `req_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function ok(res, data) {
  res.json({ success: true, data, requestId: requestId() });
}

function fail(res, err) {
  const status = err?.statusCode || (err?.code?.includes("INVALID") ? 400 : 500);
  res.status(status).json({
    success: false,
    error: {
      code: err?.code || "MAIN_IMAGE_ERROR",
      message: err?.message || "主图模块处理失败。",
    },
    requestId: requestId(),
  });
}

function registerMainImageRoutes(app, service) {
  const prefix = "/api/v1/content-factory/main-images";

  app.post(`${prefix}/files`, async (req, res) => {
    try {
      ok(res, await service.uploadFile(req.body));
    } catch (err) {
      fail(res, err);
    }
  });

  app.post(`${prefix}/multiview-references`, async (req, res) => {
    try {
      const created = await service.createMultiViewReference(req.body);
      service.runMultiViewReferenceTask(created.taskId).catch(() => undefined);
      ok(res, created);
    } catch (err) {
      fail(res, err);
    }
  });

  app.post(`${prefix}/generations`, async (req, res) => {
    try {
      const created = await service.createGeneration(req.body);
      service.runGenerationTask(created.taskId).catch(() => undefined);
      ok(res, created);
    } catch (err) {
      fail(res, err);
    }
  });

  app.post(`${prefix}/agent-campaigns`, async (req, res) => {
    try {
      ok(res, await service.createAgentCampaign(req.body));
    } catch (err) {
      fail(res, err);
    }
  });

  app.get(`${prefix}/tasks/:taskId`, async (req, res) => {
    try {
      const snapshot = await service.getTaskSnapshot(req.params.taskId);
      if (!snapshot) {
        res.status(404).json({
          success: false,
          error: { code: "MAIN_IMAGE_TASK_NOT_FOUND", message: "任务不存在。" },
          requestId: requestId(),
        });
        return;
      }
      ok(res, snapshot);
    } catch (err) {
      fail(res, err);
    }
  });

  app.get(`${prefix}/records`, async (req, res) => {
    try {
      ok(res, await service.listRecords({
        page: Number(req.query.page || 1),
        pageSize: Number(req.query.pageSize || 20),
      }));
    } catch (err) {
      fail(res, err);
    }
  });

  app.delete(`${prefix}/records/assets`, async (req, res) => {
    try {
      ok(res, await service.deleteGeneratedAssets(req.body || {}));
    } catch (err) {
      fail(res, err);
    }
  });

  app.delete(`${prefix}/records/:recordId/assets/:assetId`, async (req, res) => {
    try {
      ok(res, await service.deleteGeneratedAsset(req.params.recordId, req.params.assetId));
    } catch (err) {
      fail(res, err);
    }
  });
}

module.exports = {
  registerMainImageRoutes,
};
