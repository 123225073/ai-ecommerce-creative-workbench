const MAIN_IMAGE_MODULE = "content-factory/main-image";

const MAIN_IMAGE_TASK_TYPE = "content_factory.main_image.generate";
const MAIN_IMAGE_MULTIVIEW_TASK_TYPE = "content_factory.main_image.multiview_reference";

const MAIN_IMAGE_FILE_PURPOSES = new Set([
  "main_image_reference",
  "main_image_product_original",
  "main_image_product_cutout",
  "main_image_multiview_reference",
  "main_image_generated",
]);

const MAIN_IMAGE_RATIOS = {
  "1:1": { width: 1440, height: 1440, label: "1:1 主图" },
  "3:4": { width: 1440, height: 1920, label: "3:4 主图" },
};

module.exports = {
  MAIN_IMAGE_MODULE,
  MAIN_IMAGE_TASK_TYPE,
  MAIN_IMAGE_MULTIVIEW_TASK_TYPE,
  MAIN_IMAGE_FILE_PURPOSES,
  MAIN_IMAGE_RATIOS,
};
