import React from "react";
import "@/App.css";
import { BrowserRouter, Routes, Route, useLocation } from "react-router-dom";
import { AuthProvider } from "@/contexts/AuthContext";
import AuthCallback from "@/components/AuthCallback";
import ProtectedRoute from "@/components/ProtectedRoute";
import Login from "@/pages/Login";
import Dashboard from "@/pages/Dashboard";
import NewTrip from "@/pages/NewTrip";
import TripHome from "@/pages/TripHome";
import TrophiesPage from "@/pages/TrophiesPage";
import JoinTrip from "@/pages/JoinTrip";
import { Toaster } from "@/components/ui/sonner";

function AppRouter() {
  const location = useLocation();
  // Synchronous check for session_id in URL fragment (prevents race conditions)
  if (location.hash?.includes("session_id=")) return <AuthCallback />;

  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/" element={<Login />} />
      <Route path="/dashboard" element={<ProtectedRoute><Dashboard /></ProtectedRoute>} />
      <Route path="/trip/new" element={<ProtectedRoute><NewTrip /></ProtectedRoute>} />
      <Route path="/trip/:id/join" element={<ProtectedRoute><JoinTrip /></ProtectedRoute>} />
      <Route path="/i/:token" element={<ProtectedRoute><JoinTrip /></ProtectedRoute>} />
      <Route path="/trip/:id" element={<ProtectedRoute><TripHome /></ProtectedRoute>} />
      <Route path="/trofei" element={<ProtectedRoute><TrophiesPage /></ProtectedRoute>} />
    </Routes>
  );
}

export default function App() {
  return (
    <div className="App">
      <BrowserRouter>
        <AuthProvider>
          <AppRouter />
          <Toaster position="top-right" richColors />
        </AuthProvider>
      </BrowserRouter>
    </div>
  );
}
