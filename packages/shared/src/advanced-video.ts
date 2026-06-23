import type { JobStatus } from "./common-foundation";
import type { BasicVideoProject, BasicVideoScript, BasicVideoShot } from "./basic-video";

export type AdvancedVideoProject = {
  id: string;
  tenantId: string;
  productName: string;
  status: "draft" | "analyzing" | "planning" | "succeeded" | "failed";
  sellingPoints: string[];
  targetAudience: string;
  forbiddenClaims: string[];
  referenceFileIds: string[];
  referenceNotes?: string;
  hotspotKeywords: string[];
  seriesGoal: string;
  createdBy?: string;
  updatedBy?: string;
  createdAt: string;
  updatedAt: string;
  errorMessage?: string;
};

export type AdvancedVideoReferenceAnalysis = {
  id: string;
  tenantId: string;
  projectId: string;
  structure: string[];
  inspirationPoints: string[];
  riskNotes: string[];
  createdAt: string;
  updatedAt: string;
};

export type AdvancedVideoHotspotAnalysis = {
  id: string;
  tenantId: string;
  projectId: string;
  keywordScores: Array<{
    keyword: string;
    score: number;
    reason: string;
  }>;
  contentAngles: string[];
  rejectedKeywords: string[];
  riskNotes: string[];
  createdAt: string;
  updatedAt: string;
};

export type AdvancedVideoSeriesPlan = {
  id: string;
  tenantId: string;
  projectId: string;
  title: string;
  strategy: string;
  targetAudience: string;
  riskLevel: "low" | "medium" | "high";
  riskNotes: string[];
  schedule: Array<{
    title?: string;
    topic?: string;
    assetRequirements?: string[];
  }>;
  createdAt: string;
  updatedAt: string;
};

export type AdvancedVideoEpisode = {
  id: string;
  tenantId?: string;
  projectId: string;
  seriesPlanId?: string;
  episodeNo: number;
  title: string;
  script: Record<string, unknown>;
  storyboard: Record<string, unknown>;
  assetRequirements: string[];
  riskNotes: string[];
  basicVideoProjectId?: string;
  status: JobStatus | "ready" | "sent_to_basic_video";
  createdAt?: string;
  updatedAt?: string;
};

export type AdvancedVideoTask = {
  id: string;
  tenantId: string;
  projectId: string;
  episodeId?: string;
  jobId: string;
  type: "reference_analysis" | "hotspot_analysis" | "series_plan" | "episode_script" | "advanced_video_generation";
  status: JobStatus;
  progress: number;
  inputSummary: string;
  outputSummary?: string;
  errorMessage?: string;
  createdAt: string;
  updatedAt: string;
};

export type AdvancedVideoProjectInput = {
  productName: string;
  sellingPoints: string[];
  targetAudience: string;
  forbiddenClaims?: string[];
  referenceFileIds?: string[];
  referenceNotes?: string;
  hotspotKeywords: string[];
  seriesGoal: string;
};

export type AdvancedVideoProjectDetail = {
  project: AdvancedVideoProject;
  referenceAnalysis: AdvancedVideoReferenceAnalysis | null;
  hotspotAnalysis: AdvancedVideoHotspotAnalysis | null;
  seriesPlans: AdvancedVideoSeriesPlan[];
  episodes: AdvancedVideoEpisode[];
  tasks: AdvancedVideoTask[];
};

export type AdvancedVideoSendToBasicVideoResult = {
  episode: AdvancedVideoEpisode;
  basicVideoProject: BasicVideoProject;
  script: BasicVideoScript | null;
  shots: BasicVideoShot[];
};
