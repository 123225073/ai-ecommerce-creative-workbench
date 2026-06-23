const { MAIN_IMAGE_RATIOS } = require("../constants.js");

function svgDataUrl({ label, width, height, prompt }) {
  const safePrompt = String(prompt).slice(0, 140).replace(/[<>&]/g, "");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <rect width="100%" height="100%" fill="#f7fafc"/>
  <rect x="56" y="56" width="${width - 112}" height="${height - 112}" rx="32" fill="#ffffff" stroke="#d6e3ec" stroke-width="4"/>
  <text x="80" y="132" font-family="Arial" font-size="48" font-weight="700" fill="#0f766e">${label}</text>
  <text x="80" y="210" font-family="Arial" font-size="28" fill="#334155">${safePrompt}</text>
</svg>`;
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
}

class MainImageModelGatewayAdapter {
  constructor(modelGateway) {
    this.modelGateway = modelGateway;
  }

  async generateImage(input) {
    if (this.modelGateway?.generateImage) return this.modelGateway.generateImage(input);
    if (process.env.MAIN_IMAGE_REQUIRE_MODEL_GATEWAY !== "1") {
      const ratio = MAIN_IMAGE_RATIOS[input.ratio];
      return {
        dataUrl: svgDataUrl({ ...ratio, prompt: input.prompt }),
        modelName: "local-placeholder-image-gateway",
      };
    }
    throw new Error("模型网关未接入，不能直接调用外部模型。");
  }
}

module.exports = {
  MainImageModelGatewayAdapter,
};
