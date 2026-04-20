import React, { useEffect, useState } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { api } from "@/lib/api";

export default function ProtectedRoute({ children }) {
  const location = useLocation();
  const [authed, setAuthed] = useState(location.state?.user ? true : null);

  useEffect(() => {
    if (location.state?.user) return;
    (async () => {
      try {
        await api.get("/auth/me");
        setAuthed(true);
      } catch {
        setAuthed(false);
      }
    })();
  }, [location.state]);

  if (authed === null) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="w-8 h-8 rounded-full border-2 border-primary border-t-transparent animate-spin" />
      </div>
    );
  }
  if (authed === false) return <Navigate to="/login" replace />;
  return children;
}
