import axios from "axios";

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;
export const API = `${BACKEND_URL}/api`;

export const api = axios.create({
  baseURL: API,
  withCredentials: true,
});

// Allow also using Authorization header fallback in case cookies blocked
export function setSessionToken(token) {
  if (token) {
    api.defaults.headers.common["Authorization"] = `Bearer ${token}`;
    try { localStorage.setItem("stp_token", token); } catch {}
  } else {
    delete api.defaults.headers.common["Authorization"];
    try { localStorage.removeItem("stp_token"); } catch {}
  }
}

try {
  const t = localStorage.getItem("stp_token");
  if (t) api.defaults.headers.common["Authorization"] = `Bearer ${t}`;
} catch {}
