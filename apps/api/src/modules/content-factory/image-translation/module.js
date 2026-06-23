const { ImageTranslationRepository } = require("./repositories/image-translation.repository.js");
const { ImageTranslationService } = require("./services/image-translation.service.js");

function createImageTranslationModule(dependencies = {}) {
  const repository = dependencies.repository || new ImageTranslationRepository();
  const service = new ImageTranslationService({
    repository,
    modelGateway: dependencies.modelGateway,
    storageRoot: dependencies.storageRoot,
  });

  return {
    name: "ContentFactoryImageTranslationModule",
    repository,
    service,
  };
}

module.exports = {
  createImageTranslationModule,
};
