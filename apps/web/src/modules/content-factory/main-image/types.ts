import type {
  MainImageAgentCampaignInput,
  MainImageAgentCampaignResponse,
  MainImageAgentStep,
  MainImageAgentVariant,
  MainImageAspectRatio,
  MainImageFileAsset,
  MainImageGenerateInput,
  MainImageGenerateResponse,
  MainImageGeneratedAsset,
  MainImageRecord,
  MainImageTaskSnapshot,
} from "@ai-ecommerce-workbench/shared";

export type {
  MainImageAgentCampaignInput,
  MainImageAgentCampaignResponse,
  MainImageAgentStep,
  MainImageAgentVariant,
  MainImageAspectRatio,
  MainImageFileAsset,
  MainImageGenerateInput,
  MainImageGenerateResponse,
  MainImageGeneratedAsset,
  MainImageRecord,
  MainImageTaskSnapshot,
};

export type MainImageFormState = {
  productTitle: string;
  sellingPoints: string[];
  priceText: string;
  stylePreset: string;
  requirements: string;
  outputRatios: MainImageAspectRatio[];
  modelConfigId: string;
};

export type MainImageNotice = {
  type: "ok" | "warn" | "error";
  text: string;
};
