const API = {
  token: localStorage.getItem("token") || "",

  setToken(token) {
    this.token = token;
    localStorage.setItem("token", token);
  },

  clearToken() {
    this.token = "";
    localStorage.removeItem("token");
  },

  async request(path, options = {}) {
    const headers = options.headers || {};
    if (!(options.body instanceof FormData)) headers["Content-Type"] = "application/json";
    if (this.token) headers.Authorization = `Bearer ${this.token}`;

    const res = await fetch(path, { ...options, headers });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || "Request failed");
    return data;
  }
};

function requireAuth() {
  if (!API.token) window.location.href = "/login.html";
}

function showToast(message, type = "ok") {
  let wrap = document.getElementById("toastWrap");
  if (!wrap) {
    wrap = document.createElement("div");
    wrap.id = "toastWrap";
    wrap.className = "toast-wrap";
    document.body.appendChild(wrap);
  }
  const toast = document.createElement("div");
  toast.className = `toast ${type === "err" ? "err" : "ok"}`;
  toast.textContent = message;
  wrap.appendChild(toast);
  setTimeout(() => toast.remove(), 3200);
}
