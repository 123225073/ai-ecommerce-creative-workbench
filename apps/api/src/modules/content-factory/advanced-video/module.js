const { AdvancedVideoRepository } = require("./repositories/advanced-video.repository.js");
const { AdvancedVideoService } = require("./services/advanced-video.service.js");

function createAdvancedVideoModule(dependencies = {}) {
  const repository = dependencies.repository || new AdvancedVideoRepository();
  const service = new AdvancedVideoService({
    repository,
    modelGateway: dependencies.modelGateway,
  });

  return {
    name: "ContentFactoryAdvancedVideoModule",
    repository,
    service,
  };
}

module.exports = {
  createAdvancedVideoModule,
};
