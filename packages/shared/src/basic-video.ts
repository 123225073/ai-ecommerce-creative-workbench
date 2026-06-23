import type { JobStatus } from "./common-foundation";

export type BasicVideoProject = {
  id: string;
  tenantId: string;
  productName: string;
  status:
    | "draft"
    | "script_running"
    | "script_ready"
    | "storyboard_running"
    | "storyboard_ready"
    | "cover_running"
    | "cover_ready"
    | "voiceover_running"
    | "voiceover_ready"
    | "video_waiting"
    | "rendering"
    | "succeeded"
    | "failed";
  sellingPoints: string[];
  designRequirement: string;
  sourceFileIds: string[];
  targetRatio: "1:1" | "3:4" | "9:16" | "16:9";
  targetDurationSeconds: number;
  targetPlatform?: string;
  videoType: "product_showcase" | "explainer" | "scenario" | "talking_head";
  sourceModule?: "content-factory/advanced-video";
  sourceProjectId?: string;
  sourceEpisodeId?: string;
  createdAt: string;
  updatedAt: string;
  errorMessage?: string;
};

export type BasicVideoScript = {
  id: string;
  tenantId: string;
  projectId: string;
  hook: string;
  body: string;
  cta: string;
  subtitles: string[];
  voiceoverText: string;
  riskNotes: string[];
  createdAt: string;
  updatedAt: string;
};

export type BasicVideoShot = {
  id: string;
  projectId: string;
  shotNo: number;
  durationSeconds: number;
  visualPrompt: string;
  subtitleText: string;
  sourceFileIds: string[];
  status: JobStatus;
  enabled: boolean;
  riskNotes: string[];
};

export type BasicVideoTask = {
  id: string;
  tenantId: string;
  projectId: string;
  jobId: string;
  type: "script" | "storyboard" | "cover" | "voiceover" | "video_generation" | "composition";
  status: JobStatus;
  progress: number;
  inputSummary: string;
  outputSummary?: string;
  errorMessage?: string;
  modelTaskId?: string;
  modelStatus?: string;
  modelConfigId?: string;
  modelName?: string;
  lastModelPollAt?: string;
  createdAt: string;
  updatedAt: string;
};

export type BasicVideoAsset = {
  id?: string;
  fileId: string;
  tenantId: string;
  projectId: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  purpose:
    | "basic_video_source"
    | "basic_video_cover"
    | "basic_video_voiceover"
    | "basic_video_subtitle"
    | "basic_video_output";
  module: "content-factory/basic-video";
  createdBy: string;
  taskId?: string;
  previewUrl?: string;
  downloadUrl?: string;
  externalUrl?: string;
  modelTaskId?: string;
  status?: string;
  storagePath?: string;
  createdAt: string;
};

export type BasicVideoProjectInput = {
  productName: string;
  sellingPoints: string[];
  designRequirement: string;
  sourceFileIds?: string[];
  targetRatio: BasicVideoProject["targetRatio"];
  targetDurationSeconds: number;
  targetPlatform?: string;
  videoType: BasicVideoProject["videoType"];
};

export type BasicVideoProjectDetail = {
  project: BasicVideoProject;
  script: BasicVideoScript | null;
  shots: BasicVideoShot[];
  tasks: BasicVideoTask[];
  assets: BasicVideoAsset[];
};
