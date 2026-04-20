import React, { useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { api, setSessionToken } from "@/lib/api";
import { useAuth } from "@/contexts/AuthContext";

/** REMINDER: DO NOT HARDCODE THE URL, OR ADD ANY FALLBACKS OR REDIRECT URLS, THIS BREAKS THE AUTH */
export default function AuthCallback() {
  const nav = useNavigate();
  const { setUser } = useAuth();
  const processed = useRef(false);

  useEffect(() => {
    if (processed.current) return;
    processed.current = true;
    (async () => {
      const hash = window.location.hash || "";
      const m = hash.match(/session_id=([^&]+)/);
      if (!m) { nav("/login"); return; }
      const session_id = decodeURIComponent(m[1]);
      try {
        const r = await api.post("/auth/session", { session_id });
        setUser(r.data);
        // Also keep header-based auth as fallback for Safari / third-party cookie blocks
        // We need a token – the cookie is set. For header fallback, request /auth/me after.
        window.history.replaceState(null, "", window.location.pathname);
        nav("/dashboard", { state: { user: r.data } });
      } catch (e) {
        console.error("Auth exchange failed", e);
        nav("/login");
      }
    })();
  }, [nav, setUser]);

  return (
    <div className="min-h-screen flex items-center justify-center bg-background">
      <div className="text-center">
        <div className="w-10 h-10 mx-auto rounded-full border-2 border-primary border-t-transparent animate-spin" />
        <p className="mt-4 label-caps">Accesso in corso…</p>
      </div>
    </div>
  );
}
