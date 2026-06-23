const { MainImageRecordRepository } = require("./repositories/main-image-record.repository.js");
const { MainImageService } = require("./services/main-image.service.js");
const { registerMainImageRoutes } = require("./controllers/main-image.controller.js");

function createMainImageModule(options = {}) {
  const repository = options.repository || new MainImageRecordRepository(options.repositoryOptions);
  const service = new MainImageService({
    repository,
    fileCenter: options.fileCenter,
    modelGateway: options.modelGateway,
  });

  return {
    repository,
    service,
    register(app) {
      registerMainImageRoutes(app, service);
    },
  };
}

module.exports = {
  createMainImageModule,
};
