export function getApiBase(): string {
  if (typeof window !== "undefined") {
    const origin = window.location.origin;
    if (!origin.includes(":3000")) {
      return `${origin}/api/v1`;
    }
    if (origin.includes("localhost") || origin.includes("127.0.0.1")) {
      return "http://localhost/api/v1";
    }
  }
  let base = process.env.NEXT_PUBLIC_API_URL;
  if (!base) {
    if (typeof window !== "undefined") {
      base = `${window.location.origin}/api/v1`;
    } else {
      base = "http://api:8080/api/v1";
    }
  }
  base = base.replace(/\/+$/, "");
  if (base.endsWith("/api")) {
    base = `${base}/v1`;
  } else if (!base.includes("/api/v1")) {
    base = `${base}/api/v1`;
  }
  return base;
}

export function getStoredToken(): string | null {
  if (typeof window !== "undefined") {
    return localStorage.getItem("x_session_token");
  }
  return null;
}

const R2_DEV_MEDIA_RE = /^https?:\/\/[^/]+\.r2\.dev\/media\/([^/?#]+)$/i;

export function normalizeMediaUrl(url: string): string {
  const m = url.match(R2_DEV_MEDIA_RE);
  return m ? `/uploads/${m[1]}` : url;
}

function normalizePayloadMedia<T>(value: T): T {
  if (typeof value === "string") {
    return normalizeMediaUrl(value) as unknown as T;
  }
  if (Array.isArray(value)) {
    return value.map((item) => normalizePayloadMedia(item)) as unknown as T;
  }
  if (value && typeof value === "object") {
    const obj = value as Record<string, unknown>;
    for (const k of Object.keys(obj)) {
      obj[k] = normalizePayloadMedia(obj[k]);
    }
  }
  return value;
}

export function getStoredUser(): any | null {
  if (typeof window !== "undefined") {
    try {
      const data = localStorage.getItem("x_session_user");
      return data ? normalizePayloadMedia(JSON.parse(data)) : null;
    } catch {
      return null;
    }
  }
  return null;
}

export function setStoredUser(user: any | null) {
  if (typeof window !== "undefined") {
    if (user) {
      localStorage.setItem("x_session_user", JSON.stringify(normalizePayloadMedia(user)));
    } else {
      localStorage.removeItem("x_session_user");
    }
  }
}

export function setStoredToken(token: string | null) {
  if (typeof window !== "undefined") {
    if (token) {
      localStorage.setItem("x_session_token", token);
      document.cookie = `x_session_token=${token}; path=/; max-age=2592000; SameSite=Lax`;
    } else {
      localStorage.removeItem("x_session_token");
      localStorage.removeItem("x_session_user");
      document.cookie = `x_session_token=; path=/; max-age=0; SameSite=Lax`;
    }
    window.dispatchEvent(new Event("x_auth_state_change"));
  }
}

export async function apiRequest<T = any>(
  endpoint: string,
  options: RequestInit = {}
): Promise<T> {
  const token = getStoredToken();
  const headers: Record<string, string> = {
    Accept: "application/json",
    ...(options.headers as Record<string, string>),
  };

  if (!(options.body instanceof FormData)) {
    headers["Content-Type"] = "application/json";
  }

  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }

  const base = getApiBase();
  const normalizedEndpoint = endpoint.startsWith("/") ? endpoint : `/${endpoint}`;
  const url = normalizedEndpoint.startsWith("/api/v1")
    ? (base.endsWith("/api/v1") ? `${base.slice(0, -7)}${normalizedEndpoint}` : `${base}${normalizedEndpoint}`)
    : `${base}${normalizedEndpoint}`;

  const res = await fetch(url, {
    ...options,
    headers,
    credentials: "include",
  });

  if (res.status === 204) {
    return {} as T;
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const latestToken = getStoredToken();
    const tokenWasRotatedElsewhere = Boolean(token && latestToken && latestToken !== token);
    if (res.status === 401 && typeof window !== "undefined" && !tokenWasRotatedElsewhere) {
      setStoredToken(null);
      setStoredUser(null);
      window.dispatchEvent(new Event("x_auth_state_change"));
    }
    throw new Error(data.error || `HTTP ${res.status}`);
  }

  return normalizePayloadMedia(data) as T;
}

let inFlightSessionRefresh: Promise<{ session_token?: string; user?: any } | null> | null = null;

export async function refreshAuthSession(): Promise<{ session_token?: string; user?: any } | null> {
  if (typeof window === "undefined") return null;
  const currentToken = getStoredToken();
  if (!currentToken) return null;

  if (inFlightSessionRefresh) {
    return inFlightSessionRefresh;
  }

  inFlightSessionRefresh = (async () => {
    try {
      const res = await apiRequest<{ session_token?: string; user?: any }>("/auth/refresh", {
        method: "POST",
      });
      if (res?.session_token) {
        localStorage.setItem("x_session_token", res.session_token);
        document.cookie = `x_session_token=${res.session_token}; path=/; max-age=2592000; SameSite=Lax`;
      }
      if (res?.user) {
        setStoredUser(res.user);
      }
      window.dispatchEvent(new Event("x_auth_state_change"));
      return res;
    } catch {
      try {
        const user = await apiRequest<any>("/me");
        if (user) {
          setStoredUser(user);
          window.dispatchEvent(new Event("x_auth_state_change"));
          return { user };
        }
      } catch {
        // Ignore fallback error so callers stay resilient
      }
      return null;
    } finally {
      inFlightSessionRefresh = null;
    }
  })();

  return inFlightSessionRefresh;
}
