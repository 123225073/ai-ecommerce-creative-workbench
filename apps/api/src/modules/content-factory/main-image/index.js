const { createMainImageModule } = require("./module.js");
const { MainImageRecordRepository } = require("./repositories/main-image-record.repository.js");
const { MainImageService } = require("./services/main-image.service.js");
const { registerMainImageRoutes } = require("./controllers/main-image.controller.js");

module.exports = {
  createMainImageModule,
  MainImageRecordRepository,
  MainImageService,
  registerMainImageRoutes,
};
