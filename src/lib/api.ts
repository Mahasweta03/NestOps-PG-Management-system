import { giveFileToApp, inAndroidApp } from "@/lib/android-app";

const getToken = () => {
  if (typeof window !== "undefined") {
    return localStorage.getItem("nestops_token");
  }
  return null;
};

async function apiFetch<T>(url: string, options: RequestInit = {}): Promise<{ success: boolean; data?: T; error?: string }> {
  const token = getToken();
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(options.headers as Record<string, string> || {}),
  };
  if (token) headers["Authorization"] = `Bearer ${token}`;

  // Remove Content-Type for FormData
  if (options.body instanceof FormData) {
    delete headers["Content-Type"];
  }

  const res = await fetch(url, { ...options, headers });
  const data = await res.json();
  return data;
}

export const api = {
  get: <T>(url: string) => apiFetch<T>(url),
  post: <T>(url: string, body: unknown) => apiFetch<T>(url, { method: "POST", body: JSON.stringify(body) }),
  put: <T>(url: string, body: unknown) => apiFetch<T>(url, { method: "PUT", body: JSON.stringify(body) }),
  delete: <T>(url: string) => apiFetch<T>(url, { method: "DELETE" }),
  upload: <T>(url: string, formData: FormData) => apiFetch<T>(url, { method: "POST", body: formData }),
};

/** Opens a protected file in a new tab. Returns an error message if it could not be opened. */
export async function openFile(url: string): Promise<string | null> {
  // Opened before the request, while the browser still counts this as the user's click.
  const tab = inAndroidApp() ? null : window.open("", "_blank");
  if (!tab && !inAndroidApp()) return "Allow pop-ups for this site to view documents";
  try {
    const res = await fetch(url, { headers: { Authorization: `Bearer ${getToken()}` } });
    if (!res.ok) {
      tab?.close();
      return (await res.json()).error || "Failed to open document";
    }
    const file = await res.blob();
    if (!tab) {
      await giveFileToApp(file, "document");
      return null;
    }
    const blobUrl = URL.createObjectURL(file);
    tab.location.href = blobUrl;
    setTimeout(() => URL.revokeObjectURL(blobUrl), 60_000);
    return null;
  } catch {
    tab?.close();
    return "Failed to open document";
  }
}
