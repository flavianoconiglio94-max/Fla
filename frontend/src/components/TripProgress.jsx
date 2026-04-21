import React, { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { Check, Trophy, Wallet } from "lucide-react";

export default function TripProgress({ trip, stops, onBadgesClick }) {
  const [budget, setBudget] = useState({ total: 0, budget: null, currency: "EUR" });
  const [badgeCount, setBadgeCount] = useState(0);

  useEffect(() => {
    api.get(`/trips/${trip.id}/budget-summary`).then(r => setBudget(r.data)).catch(() => {});
    api.get("/badges").then(r => {
      const trofei = (r.data.badges || []).filter(b => b.trip_id === trip.id);
      setBadgeCount(trofei.length);
    }).catch(() => {});
  }, [trip.id, stops]);

  const total = stops?.length || 0;
  const done = stops?.filter(s => s.checked_in).length || 0;
  const pctStops = total ? Math.round((done / total) * 100) : 0;
  const pctBudget = budget.budget ? Math.round(((budget.total || 0) / budget.budget) * 100) : null;
  const overBudget = pctBudget !== null && pctBudget > 100;

  return (
    <div
      className="sticky top-[64px] z-30 -mx-4 sm:mx-0 mb-6 rounded-none sm:rounded-full border border-border bg-background/90 backdrop-blur-md px-4 sm:px-6 py-3 flex items-center gap-4 sm:gap-6 overflow-x-auto"
      data-testid="trip-progress"
    >
      {/* Stops */}
      <div className="flex items-center gap-2 min-w-0">
        <div className="w-9 h-9 rounded-full bg-[var(--sage)]/10 text-[var(--sage)] flex items-center justify-center flex-shrink-0">
          <Check size={16} />
        </div>
        <div className="min-w-0">
          <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Tappe</div>
          <div className="font-display text-lg leading-none">
            <span data-testid="progress-stops-done">{done}</span>
            <span className="text-muted-foreground">/{total}</span>
          </div>
        </div>
      </div>

      {/* Progress bar (hidden on small) */}
      <div className="hidden md:block flex-1 min-w-[120px]">
        <div className="h-2 bg-secondary rounded-full overflow-hidden">
          <div
            className="h-full bg-gradient-to-r from-[var(--sage)] to-[var(--terracotta)] transition-all duration-700"
            style={{ width: `${pctStops}%` }}
            data-testid="progress-bar"
          />
        </div>
        <div className="text-[10px] text-muted-foreground mt-1 font-mono">{pctStops}% completato</div>
      </div>

      {/* Trophies */}
      <button
        onClick={onBadgesClick}
        className="flex items-center gap-2 hover:opacity-80 transition"
        data-testid="progress-trophies-btn"
      >
        <div className="w-9 h-9 rounded-full bg-[var(--terracotta)]/10 text-[var(--terracotta)] flex items-center justify-center flex-shrink-0">
          <Trophy size={16} />
        </div>
        <div className="text-left">
          <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Trofei</div>
          <div className="font-display text-lg leading-none" data-testid="progress-badges">{badgeCount}</div>
        </div>
      </button>

      {/* Budget */}
      <div className="flex items-center gap-2 min-w-0">
        <div className={`w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0 ${overBudget ? "bg-destructive/10 text-destructive" : "bg-[var(--ocean)]/10 text-[var(--ocean)]"}`}>
          <Wallet size={16} />
        </div>
        <div className="min-w-0">
          <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Budget</div>
          <div className="font-display text-lg leading-none whitespace-nowrap" data-testid="progress-budget">
            {(budget.total || 0).toFixed(0)}{budget.budget ? <span className="text-muted-foreground text-sm">/{budget.budget}</span> : null} {budget.currency}
          </div>
        </div>
      </div>
    </div>
  );
}
