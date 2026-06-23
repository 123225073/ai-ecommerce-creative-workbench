import type {
  CustomerServiceAnswerSuggestion,
  CustomerServiceKnowledgeSource,
} from "@ai-ecommerce-workbench/shared";

const API_PREFIX = "/api/v1/customer-service";

type ApiEnvelope<T> =
  | { success: true; data: T; requestId: string }
  | { success: false; error: { code: string; message: string }; requestId: string };

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers || {}),
    },
  });
  const payload = await response.json() as ApiEnvelope<T>;
  if (!payload.success) throw new Error(payload.error.message);
  return payload.data;
}

export function listKnowledgeSources() {
  return requestJson<{
    items: CustomerServiceKnowledgeSource[];
    pagination: { page: number; pageSize: number; total: number };
  }>(`${API_PREFIX}/knowledge-sources`);
}

export function createKnowledgeSource(input: {
  originalName: string;
  sourceType: CustomerServiceKnowledgeSource["sourceType"];
  contentText: string;
}) {
  return requestJson<{
    source: CustomerServiceKnowledgeSource;
    task: { id: string; status: string; progress: number; outputSummary?: string };
  }>(`${API_PREFIX}/knowledge-sources`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function createAnswerSuggestion(input: {
  question: string;
  modelConfigId?: string;
}) {
  return requestJson<CustomerServiceAnswerSuggestion>(`${API_PREFIX}/answer-suggestions`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function listAnswerSuggestions() {
  return requestJson<{
    items: CustomerServiceAnswerSuggestion[];
    pagination: { page: number; pageSize: number; total: number };
  }>(`${API_PREFIX}/answer-suggestions`);
}
