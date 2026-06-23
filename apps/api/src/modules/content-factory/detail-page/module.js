const { registerDetailPageRoutes } = require("./controllers/detail-page.controller.js");
const { DetailPageRepository } = require("./repositories/detail-page.repository.js");
const { DetailPageService } = require("./services/detail-page.service.js");

function createDetailPageModule(dependencies = {}) {
  const repository = dependencies.repository || new DetailPageRepository();
  const service = new DetailPageService({
    repository,
    jobCenter: dependencies.jobCenter,
    moduleConfig: dependencies.moduleConfig,
  });

  return {
    name: "ContentFactoryDetailPageModule",
    repository,
    service,
    registerRoutes(app) {
      registerDetailPageRoutes(app, service);
    },
  };
}

module.exports = {
  createDetailPageModule,
};
