import React, { useEffect, useState } from "react";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { api } from "@/lib/api";
import { toast } from "sonner";
import { Clock, ExternalLink, Save, Sparkles, Star, Trash2 } from "lucide-react";

const TYPES = ["attraction", "restaurant", "bar", "hotel", "transport", "other"];

export default function StopDetailDrawer({ stop, onClose, reload, trip }) {
  const [form, setForm] = useState({ ...stop });
  const [loadingAi, setLoadingAi] = useState(false);
  const [placeQ, setPlaceQ] = useState(stop.address || "");
  const [placeSugg, setPlaceSugg] = useState([]);

  useEffect(() => {
    setForm({ ...stop });
    setPlaceQ(stop.address || "");
    setPlaceSugg([]);
  }, [stop]);

  const searchPlace = async (q) => {
    setPlaceQ(q);
    if (q.length < 3) { setPlaceSugg([]); return; }
    try {
      const r = await api.get("/places/search", { params: { q: `${q} ${trip.destination}`, limit: 6 } });
      setPlaceSugg(r.data.results || []);
    } catch {}
  };

  const pickPlace = (p) => {
    setForm(f => ({ ...f, lat: p.lat, lng: p.lng, address: p.display_name }));
    setPlaceQ(p.display_name);
    setPlaceSugg([]);
  };

  const save = async () => {
    try {
      const payload = {
        name: form.name,
        type: form.type,
        time: form.time || null,
        duration_min: form.duration_min || 60,
        notes: form.notes || null,
        description: form.description || null,
        lat: form.lat,
        lng: form.lng,
        address: form.address || null,
      };
      await api.patch(`/stops/${stop.id}`, payload);
      toast.success("Saved");
      reload();
      onClose();
    } catch { toast.error("Save failed"); }
  };

  const del = async () => {
    if (!window.confirm("Delete this stop?")) return;
    try {
      await api.delete(`/stops/${stop.id}`);
      toast.success("Deleted");
      reload();
      onClose();
    } catch { toast.error("Delete failed"); }
  };

  const genDescription = async () => {
    setLoadingAi(true);
    try {
      const r = await api.post("/ai/describe", { name: form.name, location: trip.destination, type: form.type });
      let desc = r.data.description;
      let photo = null;
      try {
        const w = await api.get("/places/wiki", { params: { name: form.name } });
        photo = w.data.photo_url;
        if (w.data.description && !desc) desc = w.data.description;
      } catch {}
      const update = { description: desc };
      if (photo) update.photo_url = photo;
      await api.patch(`/stops/${stop.id}`, update);
      setForm(f => ({ ...f, ...update }));
      toast.success("AI description added");
      reload();
    } catch { toast.error("AI failed"); }
    finally { setLoadingAi(false); }
  };

  const genRating = async () => {
    setLoadingAi(true);
    try {
      const r = await api.post("/ai/rating", { name: form.name, location: trip.destination, type: form.type });
      await api.patch(`/stops/${stop.id}`, { rating: r.data.rating, notes: (form.notes || "") + (form.notes ? "\n" : "") + (r.data.reviews_summary || "") });
      setForm(f => ({ ...f, rating: r.data.rating }));
      toast.success(`${r.data.rating}★ added`);
      reload();
    } catch { toast.error("AI failed"); }
    finally { setLoadingAi(false); }
  };

  const gmapsUrl = stop.lat
    ? `https://www.google.com/maps/search/?api=1&query=${stop.lat},${stop.lng}`
    : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent((stop.name || "") + " " + trip.destination)}`;

  return (
    <Sheet open={true} onOpenChange={(o) => !o && onClose()}>
      <SheetContent side="right" className="w-full sm:max-w-md overflow-y-auto" data-testid="stop-detail-drawer">
        <SheetHeader>
          <SheetTitle className="font-display text-2xl tracking-tight">{form.name}</SheetTitle>
          <SheetDescription>
            {form.type} {form.rating && <span className="inline-flex items-center gap-1 ml-2 text-amber-600"><Star size={12} className="fill-current" /> {form.rating.toFixed(1)}</span>}
          </SheetDescription>
        </SheetHeader>

        {form.photo_url && (
          <div className="my-4 rounded-2xl overflow-hidden">
            <img src={form.photo_url} alt={form.name} className="w-full h-44 object-cover" />
          </div>
        )}

        {form.description && (
          <p className="text-sm text-muted-foreground leading-relaxed my-3" data-testid="stop-description">{form.description}</p>
        )}

        <div className="flex gap-2 my-3 flex-wrap">
          <Button size="sm" variant="outline" className="rounded-full" onClick={genDescription} disabled={loadingAi} data-testid="stop-ai-describe-btn">
            <Sparkles size={12} className="mr-1" /> AI describe + photo
          </Button>
          {["restaurant", "bar"].includes(form.type) && (
            <Button size="sm" variant="outline" className="rounded-full" onClick={genRating} disabled={loadingAi} data-testid="stop-ai-rate-btn">
              <Star size={12} className="mr-1" /> AI rating
            </Button>
          )}
          <a href={gmapsUrl} target="_blank" rel="noreferrer">
            <Button size="sm" variant="outline" className="rounded-full" data-testid="stop-gmaps-link">
              <ExternalLink size={12} className="mr-1" /> Google Maps
            </Button>
          </a>
        </div>

        <div className="space-y-4 mt-5">
          <div>
            <Label className="label-caps">Name</Label>
            <Input value={form.name || ""} onChange={e => setForm({ ...form, name: e.target.value })} className="mt-2" data-testid="stop-name-input" />
          </div>
          <div className="relative">
            <Label className="label-caps">Precise place (Maps)</Label>
            <Input
              value={placeQ}
              onChange={e => searchPlace(e.target.value)}
              placeholder="Search location…"
              className={`mt-2 ${form.lat ? "border-[var(--sage)]" : ""}`}
              data-testid="stop-place-input"
            />
            {form.lat && (
              <span className="absolute right-3 top-9 text-xs text-[var(--sage)] font-mono">✓ pinned</span>
            )}
            {placeSugg.length > 0 && (
              <div className="absolute z-20 left-0 right-0 mt-1 rounded-xl border border-border bg-popover shadow-lg max-h-56 overflow-y-auto">
                {placeSugg.map((p, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => pickPlace(p)}
                    className="block w-full text-left px-4 py-2 text-sm hover:bg-secondary"
                    data-testid={`stop-place-sugg-${i}`}
                  >
                    <div className="font-medium">{p.name}</div>
                    <div className="text-xs text-muted-foreground line-clamp-1">{p.display_name}</div>
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label className="label-caps">Time</Label>
              <Input type="time" value={form.time || ""} onChange={e => setForm({ ...form, time: e.target.value })} className="mt-2" data-testid="stop-time-input" />
            </div>
            <div>
              <Label className="label-caps">Duration (min)</Label>
              <Input type="number" value={form.duration_min || 60} onChange={e => setForm({ ...form, duration_min: parseInt(e.target.value) || 0 })} className="mt-2" data-testid="stop-duration-input" />
            </div>
          </div>
          <div>
            <Label className="label-caps">Type</Label>
            <Select value={form.type} onValueChange={v => setForm({ ...form, type: v })}>
              <SelectTrigger className="mt-2" data-testid="stop-type-select"><SelectValue /></SelectTrigger>
              <SelectContent>
                {TYPES.map(t => <SelectItem key={t} value={t}>{t}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label className="label-caps">Notes</Label>
            <Textarea value={form.notes || ""} onChange={e => setForm({ ...form, notes: e.target.value })} rows={4} className="mt-2" data-testid="stop-notes-input" />
          </div>
        </div>

        <div className="flex gap-2 mt-6">
          <Button onClick={save} className="rounded-full bg-foreground text-background flex-1" data-testid="stop-save-btn">
            <Save size={14} className="mr-2" /> Save
          </Button>
          <Button onClick={del} variant="outline" className="rounded-full text-destructive border-destructive/30 hover:bg-destructive/10" data-testid="stop-delete-btn">
            <Trash2 size={14} />
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  );
}
