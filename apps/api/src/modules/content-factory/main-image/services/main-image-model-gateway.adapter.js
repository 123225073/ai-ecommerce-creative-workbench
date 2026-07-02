class MainImageModelGatewayAdapter {
  constructor(modelGateway) {
    this.modelGateway = modelGateway;
  }

  async chat(input) {
    if (this.modelGateway?.chat) return this.modelGateway.chat(input);
    throw new Error("模型网关未接入，不能执行 AI 方案策划。");
  }

  async getSettings() {
    if (this.modelGateway?.getSettings) return this.modelGateway.getSettings();
    return {};
  }

  async generateImage(input) {
    if (this.modelGateway?.generateImage) return this.modelGateway.generateImage(input);
    throw new Error("模型网关未接入，不能直接调用外部模型。");
  }
}

module.exports = {
  MainImageModelGatewayAdapter,
};
