import React, { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";
import { Compass } from "lucide-react";

const HERO = "https://images.unsplash.com/photo-1753898464732-85e0f3df8a53?crop=entropy&cs=srgb&fm=jpg&q=85&w=1800";

export default function Login() {
  const { user, loading } = useAuth();
  const nav = useNavigate();

  useEffect(() => {
    if (!loading && user) nav("/dashboard");
  }, [user, loading, nav]);

  const handleLogin = () => {
    /** REMINDER: DO NOT HARDCODE THE URL, OR ADD ANY FALLBACKS OR REDIRECT URLS, THIS BREAKS THE AUTH */
    const redirectUrl = window.location.origin + "/dashboard";
    window.location.href = `https://auth.emergentagent.com/?redirect=${encodeURIComponent(redirectUrl)}`;
  };

  return (
    <div className="min-h-screen grid lg:grid-cols-2">
      {/* Left: hero image */}
      <div className="relative hidden lg:block overflow-hidden">
        <img src={HERO} alt="Voyager travel" className="absolute inset-0 w-full h-full object-cover" />
        <div className="absolute inset-0 bg-gradient-to-br from-black/20 to-black/60" />
        <div className="relative z-10 h-full flex flex-col justify-between p-10 text-white">
          <div className="flex items-center gap-2">
            <div className="w-9 h-9 rounded-full bg-[var(--terracotta)] flex items-center justify-center">
              <Compass size={18} />
            </div>
            <span className="font-display text-2xl">Voyager</span>
          </div>
          <div>
            <p className="label-caps text-white/70 mb-2">Smart Travel Planner</p>
            <h1 className="font-display text-5xl xl:text-6xl leading-[1.02] tracking-tight">
              Pianifica ogni giorno.<br />
              <span className="italic">Esplora ogni miglio.</span>
            </h1>
            <p className="mt-5 max-w-md text-white/80 leading-relaxed">
              Itinerari multi-giorno con drag &amp; drop, routing in tempo reale, suggerimenti AI calibrati sul tuo vibe e un modulo meteo stile Apple. Offline-ready, esportabile in PDF.
            </p>
          </div>
        </div>
      </div>

      {/* Right: auth */}
      <div className="flex items-center justify-center p-8 bg-background relative">
        <div className="w-full max-w-md">
          <div className="lg:hidden flex items-center gap-2 mb-10">
            <div className="w-8 h-8 rounded-full bg-[var(--terracotta)] text-white flex items-center justify-center">
              <Compass size={16} />
            </div>
            <span className="font-display text-xl">Voyager</span>
          </div>
          <p className="label-caps mb-3">Benvenuto</p>
          <h2 className="font-display text-4xl sm:text-5xl tracking-tight leading-[1.05] mb-4">
            Accedi e pianifica il tuo prossimo viaggio.
          </h2>
          <p className="text-muted-foreground mb-10">
            Usa il tuo account Google. Nessuna password, nessun attrito — solo i tuoi viaggi sincronizzati su tutti i dispositivi.
          </p>

          <Button
            onClick={handleLogin}
            className="w-full h-12 rounded-full bg-foreground text-background hover:bg-foreground/90 text-base"
            data-testid="google-login-btn"
          >
            <svg className="w-5 h-5 mr-3" viewBox="0 0 24 24">
              <path fill="#EA4335" d="M12 10.2v3.6h5.1c-.2 1.3-1.5 3.7-5.1 3.7-3.1 0-5.6-2.5-5.6-5.6s2.5-5.6 5.6-5.6c1.7 0 2.9.7 3.6 1.4l2.5-2.4C16.4 3.8 14.4 3 12 3 6.9 3 2.8 7.1 2.8 12.2S6.9 21.4 12 21.4c6.9 0 9.5-4.8 9.5-8.7 0-.6-.1-1-.1-1.5H12z"/>
            </svg>
            Continua con Google
          </Button>

          <p className="mt-6 text-xs text-muted-foreground">Continuando, accetti i nostri termini e la privacy policy.</p>
        </div>
      </div>
    </div>
  );
}
