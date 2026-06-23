const { BasicVideoRepository } = require("./repositories/basic-video.repository.js");
const { BasicVideoService } = require("./services/basic-video.service.js");

function createBasicVideoModule(dependencies = {}) {
  const repository = dependencies.repository || new BasicVideoRepository();
  const service = new BasicVideoService({
    repository,
    modelGateway: dependencies.modelGateway,
    storageRoot: dependencies.storageRoot,
  });

  return {
    name: "ContentFactoryBasicVideoModule",
    repository,
    service,
  };
}

module.exports = {
  createBasicVideoModule,
};
