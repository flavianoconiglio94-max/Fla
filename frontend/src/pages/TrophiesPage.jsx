import React, { useEffect, useMemo, useState } from "react";
import Navbar from "@/components/Navbar";
import { api } from "@/lib/api";
import { Compass, Map, UtensilsCrossed, Moon, Sun, Trophy, PiggyBank, Camera, Wand2, ListChecks, Lock, Sunrise, Flame, Footprints, Globe, BookOpen, Users, Award } from "lucide-react";
import { Link } from "react-router-dom";
import { formatDate } from "@/lib/dates";

const ICON_MAP = {
  Compass, Map, UtensilsCrossed, Moon, Sun, Trophy, PiggyBank, Camera, Wand2,
  ListChecks, Sunrise, Flame, Footprints, Globe, BookOpen, Users, Award,
};

export default function TrophiesPage() {
  const [data, setData] = useState({ badges: [], definitions: [] });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.get("/badges").then(r => {
      setData(r.data);
    }).catch(() => {}).finally(() => setLoading(false));
  }, []);

  const unlockedByTrip = useMemo(() => {
    const m = {};
    for (const b of data.badges) {
      const key = b.trip_id || "global";
      (m[key] = m[key] || { title: b.trip_title || "Senza viaggio", destination: b.trip_destination, items: [] }).items.push(b);
    }
    return m;
  }, [data.badges]);

  const unlockedSlugs = new Set(data.badges.map(b => b.slug));
  const lockedDefs = data.definitions.filter(d => !unlockedSlugs.has(d.slug));

  return (
    <div className="min-h-screen bg-background">
      <Navbar />
      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-10" data-testid="trophies-page">
        <Link to="/dashboard" className="label-caps text-muted-foreground hover:text-foreground" data-testid="trophies-back">← Tutti i viaggi</Link>
        <div className="flex items-end justify-between flex-wrap gap-4 mt-3 mb-8">
          <div>
            <p className="label-caps">Profilo</p>
            <h1 className="font-display text-5xl sm:text-6xl tracking-tight">La mia vetrina</h1>
            <p className="text-muted-foreground mt-2">
              {data.badges.length} di {data.definitions.length} trofei sbloccati
            </p>
          </div>
          <div className="flex items-center gap-3">
            <div className="rounded-full bg-[var(--terracotta)]/10 text-[var(--terracotta)] px-5 py-3 font-display text-3xl" data-testid="trophy-count">
              {data.badges.length}
            </div>
          </div>
        </div>

        {loading ? (
          <div className="h-64 rounded-3xl bg-muted animate-pulse" />
        ) : (
          <>
            {/* Grouped by trip */}
            {Object.entries(unlockedByTrip).map(([tripId, group]) => (
              <section key={tripId} className="mb-10" data-testid={`trophy-group-${tripId}`}>
                <div className="flex items-baseline gap-3 mb-4">
                  {tripId !== "global" ? (
                    <Link to={`/trip/${tripId}`} className="font-display text-3xl tracking-tight hover:text-[var(--terracotta)]">
                      {group.title}
                    </Link>
                  ) : (
                    <span className="font-display text-3xl tracking-tight">{group.title}</span>
                  )}
                  {group.destination && <span className="label-caps text-muted-foreground">· {group.destination}</span>}
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                  {group.items.map(b => {
                    const Icon = ICON_MAP[b.icon] || Trophy;
                    return (
                      <div key={b.id} className="rounded-2xl p-5 text-center bg-[var(--terracotta)]/10 border border-[var(--terracotta)]/30" data-testid={`trophy-${b.slug}`}>
                        <div className="mx-auto w-14 h-14 rounded-full flex items-center justify-center mb-2 bg-background">
                          <Icon size={26} className="text-[var(--terracotta)]" />
                        </div>
                        <div className="font-display text-base font-semibold">{b.name}</div>
                        <p className="text-[11px] text-muted-foreground mt-1 leading-tight">{b.description}</p>
                        <p className="text-[10px] text-muted-foreground mt-2 font-mono">
                          {formatDate(b.unlocked_at)}
                        </p>
                      </div>
                    );
                  })}
                </div>
              </section>
            ))}

            {/* Locked */}
            {lockedDefs.length > 0 && (
              <section data-testid="trophy-locked">
                <h2 className="font-display text-2xl tracking-tight mb-4">Ancora da sbloccare</h2>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                  {lockedDefs.map(def => (
                    <div key={def.slug} className="rounded-2xl p-5 text-center bg-secondary/50 border border-border opacity-70" data-testid={`trophy-locked-${def.slug}`}>
                      <div className="mx-auto w-14 h-14 rounded-full flex items-center justify-center mb-2 bg-background">
                        <Lock size={22} className="text-muted-foreground" />
                      </div>
                      <div className="font-display text-base font-semibold">{def.name}</div>
                      <p className="text-[11px] text-muted-foreground mt-1 leading-tight">{def.description}</p>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {data.badges.length === 0 && (
              <p className="text-muted-foreground text-center py-16">
                Nessun trofeo ancora. Fai il tuo primo check-in per iniziare a collezionarli.
              </p>
            )}
          </>
        )}
      </main>
    </div>
  );
}
