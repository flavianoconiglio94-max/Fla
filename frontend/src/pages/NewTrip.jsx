import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import Navbar from "@/components/Navbar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { api } from "@/lib/api";
import { toast } from "sonner";
import { Mountain, Waves, PiggyBank, Gem, ArrowRight } from "lucide-react";

const VIBES = [
  { id: "adventure", name: "Adventure", Icon: Mountain, img: "https://images.unsplash.com/photo-1692685820422-61b43dff3fca?crop=entropy&cs=srgb&fm=jpg&q=85&w=1200", desc: "Outdoor, active, off-beat" },
  { id: "relax",     name: "Relax",     Icon: Waves,    img: "https://images.unsplash.com/photo-1693812049402-aa914fe44074?crop=entropy&cs=srgb&fm=jpg&q=85&w=1200", desc: "Spa, parks, slow food" },
  { id: "budget",    name: "Low Budget",Icon: PiggyBank,img: "https://images.pexels.com/photos/7968957/pexels-photo-7968957.jpeg?auto=compress&cs=tinysrgb&w=1200", desc: "Local gems, street bites" },
  { id: "luxury",    name: "Luxury",    Icon: Gem,      img: "https://images.pexels.com/photos/14150566/pexels-photo-14150566.jpeg?auto=compress&cs=tinysrgb&w=1200", desc: "Premium, exclusive" },
];

const TRANSPORTS = [
  { id: "walk", label: "Walk" },
  { id: "bike", label: "Bike" },
  { id: "car", label: "Car" },
  { id: "moto", label: "Motorbike" },
  { id: "transit", label: "Public Transit" },
  { id: "plane", label: "Plane" },
];

export default function NewTrip() {
  const nav = useNavigate();
  const [step, setStep] = useState(1);
  const [form, setForm] = useState({
    title: "",
    destination: "",
    destination_lat: null,
    destination_lng: null,
    start_date: "",
    end_date: "",
    vibe: "adventure",
    preferred_transport: "walk",
    cover_image: "",
  });
  const [destSuggestions, setDestSuggestions] = useState([]);
  const [saving, setSaving] = useState(false);

  const searchDest = async (q) => {
    setForm(f => ({ ...f, destination: q }));
    if (q.length < 3) { setDestSuggestions([]); return; }
    try {
      const r = await api.get("/places/search", { params: { q, limit: 6 } });
      setDestSuggestions(r.data.results || []);
    } catch { setDestSuggestions([]); }
  };

  const pickDest = (p) => {
    setForm(f => ({ ...f, destination: p.name, destination_lat: p.lat, destination_lng: p.lng }));
    setDestSuggestions([]);
  };

  const save = async () => {
    if (!form.title || !form.destination) { toast.error("Title and destination required"); return; }
    setSaving(true);
    try {
      const r = await api.post("/trips", {
        ...form,
        cover_image: form.cover_image || VIBES.find(v => v.id === form.vibe)?.img,
      });
      toast.success("Trip created");
      nav(`/trip/${r.data.id}`);
    } catch { toast.error("Could not create trip"); }
    finally { setSaving(false); }
  };

  return (
    <div className="min-h-screen bg-background">
      <Navbar />
      <main className="max-w-4xl mx-auto px-4 sm:px-6 py-10" data-testid="new-trip-page">
        <p className="label-caps mb-2">Step {step} of 2</p>
        <h1 className="font-display text-4xl sm:text-5xl tracking-tight mb-8">
          {step === 1 ? "Pick the vibe." : "Tell us the basics."}
        </h1>

        {step === 1 && (
          <>
            <div className="grid sm:grid-cols-2 gap-5">
              {VIBES.map((v) => {
                const active = form.vibe === v.id;
                return (
                  <button
                    key={v.id}
                    onClick={() => setForm(f => ({ ...f, vibe: v.id, cover_image: v.img }))}
                    className={`group relative overflow-hidden rounded-3xl h-56 text-left transition ring-offset-2 ${active ? "ring-2 ring-[var(--terracotta)]" : ""}`}
                    data-testid={`vibe-${v.id}`}
                  >
                    <img src={v.img} alt={v.name} className="absolute inset-0 w-full h-full object-cover group-hover:scale-105 transition-transform duration-700" />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/80 to-transparent" />
                    <div className="relative z-10 p-6 flex flex-col justify-between h-full text-white">
                      <v.Icon size={20} />
                      <div>
                        <div className="font-display text-3xl">{v.name}</div>
                        <div className="text-sm text-white/80">{v.desc}</div>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
            <div className="mt-8 flex justify-end">
              <Button onClick={() => setStep(2)} className="rounded-full bg-[var(--terracotta)] hover:bg-[#C46B4D] text-white h-11 px-6" data-testid="vibe-next-btn">
                Continue <ArrowRight size={16} className="ml-2" />
              </Button>
            </div>
          </>
        )}

        {step === 2 && (
          <div className="space-y-6 max-w-2xl">
            <div>
              <Label className="label-caps">Trip title</Label>
              <Input
                className="mt-2 h-12 rounded-xl"
                placeholder="e.g. Autumn in Kyoto"
                value={form.title}
                onChange={e => setForm({ ...form, title: e.target.value })}
                data-testid="trip-title-input"
              />
            </div>
            <div className="relative">
              <Label className="label-caps">Destination</Label>
              <Input
                className="mt-2 h-12 rounded-xl"
                placeholder="City, country…"
                value={form.destination}
                onChange={e => searchDest(e.target.value)}
                data-testid="trip-destination-input"
              />
              {destSuggestions.length > 0 && (
                <div className="absolute z-10 left-0 right-0 mt-1 rounded-xl border border-border bg-popover shadow-lg overflow-hidden max-h-64 overflow-y-auto">
                  {destSuggestions.map((s, i) => (
                    <button
                      key={i}
                      onClick={() => pickDest(s)}
                      className="block w-full text-left px-4 py-2 text-sm hover:bg-secondary"
                      data-testid={`dest-suggestion-${i}`}
                    >
                      <div className="font-medium">{s.name}</div>
                      <div className="text-xs text-muted-foreground line-clamp-1">{s.display_name}</div>
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <Label className="label-caps">Start date</Label>
                <Input type="date" className="mt-2 h-12 rounded-xl" value={form.start_date} onChange={e => setForm({ ...form, start_date: e.target.value })} data-testid="trip-start-input" />
              </div>
              <div>
                <Label className="label-caps">End date</Label>
                <Input type="date" className="mt-2 h-12 rounded-xl" value={form.end_date} onChange={e => setForm({ ...form, end_date: e.target.value })} data-testid="trip-end-input" />
              </div>
            </div>
            <div>
              <Label className="label-caps">Default transport</Label>
              <Select value={form.preferred_transport} onValueChange={v => setForm({ ...form, preferred_transport: v })}>
                <SelectTrigger className="mt-2 h-12 rounded-xl" data-testid="trip-transport-select">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {TRANSPORTS.map(t => (<SelectItem key={t.id} value={t.id}>{t.label}</SelectItem>))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex justify-between pt-4">
              <Button variant="outline" onClick={() => setStep(1)} className="rounded-full h-11 px-6">Back</Button>
              <Button onClick={save} disabled={saving} className="rounded-full bg-[var(--terracotta)] hover:bg-[#C46B4D] text-white h-11 px-6" data-testid="trip-save-btn">
                {saving ? "Creating…" : "Create trip"}
              </Button>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
