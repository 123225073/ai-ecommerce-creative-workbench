const DEFAULT_LOCAL_API_BASE = "http://127.0.0.1:3100";

export function getApiBaseUrl() {
  const configured = (import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_API_BASE_URL;
  if (configured) return String(configured).replace(/\/$/, "");

  if (typeof window === "undefined") return "";
  const { hostname, port } = window.location;
  if ((hostname === "127.0.0.1" || hostname === "localhost") && port !== "3100") {
    return DEFAULT_LOCAL_API_BASE;
  }
  return "";
}

export function apiUrl(path: string) {
  if (/^(https?:|data:|blob:)/i.test(path)) return path;
  return `${getApiBaseUrl()}${path.startsWith("/") ? path : `/${path}`}`;
}

export function apiAssetUrl(path?: string) {
  return path ? apiUrl(path) : undefined;
}
