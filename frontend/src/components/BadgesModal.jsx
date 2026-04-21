import React, { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { api } from "@/lib/api";
import { Compass, Map, UtensilsCrossed, Moon, Sun, Trophy, PiggyBank, Camera, Wand2, ListChecks, Lock } from "lucide-react";

const ICON_MAP = { Compass, Map, UtensilsCrossed, Moon, Sun, Trophy, PiggyBank, Camera, Wand2, ListChecks };

export default function BadgesModal({ open, onClose }) {
  const [data, setData] = useState({ badges: [], definitions: [] });

  useEffect(() => {
    if (!open) return;
    api.get("/badges").then(r => setData(r.data)).catch(() => {});
  }, [open]);

  const unlocked = new Set(data.badges.map(b => b.slug));

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-2xl" data-testid="badges-modal">
        <DialogHeader>
          <DialogTitle className="font-display text-3xl tracking-tight">Trofei</DialogTitle>
          <DialogDescription>{data.badges.length} di {data.definitions.length} sbloccati</DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 mt-2">
          {data.definitions.map(def => {
            const got = unlocked.has(def.slug);
            const Icon = ICON_MAP[def.icon] || Trophy;
            return (
              <div
                key={def.slug}
                className={`rounded-2xl p-4 text-center border transition ${got ? "bg-[var(--terracotta)]/10 border-[var(--terracotta)]/30" : "bg-secondary/50 border-border opacity-60"}`}
                data-testid={`badge-${def.slug}`}
              >
                <div className="mx-auto w-12 h-12 rounded-full flex items-center justify-center mb-2 bg-background">
                  {got ? <Icon size={22} className="text-[var(--terracotta)]" /> : <Lock size={18} className="text-muted-foreground" />}
                </div>
                <div className="font-display text-sm font-semibold">{def.name}</div>
                <p className="text-[11px] text-muted-foreground mt-1 leading-tight">{def.description}</p>
              </div>
            );
          })}
        </div>
      </DialogContent>
    </Dialog>
  );
}
