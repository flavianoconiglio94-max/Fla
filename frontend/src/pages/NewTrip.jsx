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
  { id: "adventure", name: "Avventura",  Icon: Mountain, img: "https://images.unsplash.com/photo-1692685820422-61b43dff3fca?crop=entropy&cs=srgb&fm=jpg&q=85&w=1200", desc: "Outdoor, attivo, fuori dai circuiti" },
  { id: "relax",     name: "Relax",      Icon: Waves,    img: "https://images.unsplash.com/photo-1693812049402-aa914fe44074?crop=entropy&cs=srgb&fm=jpg&q=85&w=1200", desc: "Spa, parchi, slow food" },
  { id: "budget",    name: "Low Budget", Icon: PiggyBank,img: "https://images.pexels.com/photos/7968957/pexels-photo-7968957.jpeg?auto=compress&cs=tinysrgb&w=1200", desc: "Gemme locali, street food" },
  { id: "luxury",    name: "Lusso",      Icon: Gem,      img: "https://images.pexels.com/photos/14150566/pexels-photo-14150566.jpeg?auto=compress&cs=tinysrgb&w=1200", desc: "Premium, esclusivo" },
];

const TRANSPORTS = [
  { id: "walk", label: "A piedi" },
  { id: "bike", label: "Bici" },
  { id: "car", label: "Auto" },
  { id: "moto", label: "Moto" },
  { id: "transit", label: "Mezzi pubblici" },
  { id: "plane", label: "Aereo" },
];

const CURRENCIES = ["EUR", "USD", "GBP", "CHF", "JPY", "CAD", "AUD"];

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
    base_currency: "EUR",
    budget_target: "",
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
    if (!form.title || !form.destination) { toast.error("Titolo e destinazione obbligatori"); return; }
    setSaving(true);
    try {
      const r = await api.post("/trips", {
        ...form,
        budget_target: form.budget_target ? parseFloat(form.budget_target) : null,
        cover_image: form.cover_image || VIBES.find(v => v.id === form.vibe)?.img,
      });
      toast.success("Viaggio creato");
      nav(`/trip/${r.data.id}`);
    } catch { toast.error("Impossibile creare il viaggio"); }
    finally { setSaving(false); }
  };

  return (
    <div className="min-h-screen bg-background">
      <Navbar />
      <main className="max-w-4xl mx-auto px-4 sm:px-6 py-10" data-testid="new-trip-page">
        <p className="label-caps mb-2">Passo {step} di 2</p>
        <h1 className="font-display text-4xl sm:text-5xl tracking-tight mb-8">
          {step === 1 ? "Scegli il vibe." : "Raccontaci le basi."}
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
                Continua <ArrowRight size={16} className="ml-2" />
              </Button>
            </div>
          </>
        )}

        {step === 2 && (
          <div className="space-y-6 max-w-2xl">
            <div>
              <Label className="label-caps">Titolo viaggio</Label>
              <Input
                className="mt-2 h-12 rounded-xl"
                placeholder="es. Autunno a Kyoto"
                value={form.title}
                onChange={e => setForm({ ...form, title: e.target.value })}
                data-testid="trip-title-input"
              />
            </div>
            <div className="relative">
              <Label className="label-caps">Destinazione</Label>
              <Input
                className="mt-2 h-12 rounded-xl"
                placeholder="Città, nazione…"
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
                <Label className="label-caps">Data inizio</Label>
                <Input type="date" className="mt-2 h-12 rounded-xl" value={form.start_date} onChange={e => setForm({ ...form, start_date: e.target.value })} data-testid="trip-start-input" />
              </div>
              <div>
                <Label className="label-caps">Data fine</Label>
                <Input type="date" className="mt-2 h-12 rounded-xl" value={form.end_date} onChange={e => setForm({ ...form, end_date: e.target.value })} data-testid="trip-end-input" />
              </div>
            </div>
            <div>
              <Label className="label-caps">Trasporto predefinito</Label>
              <Select value={form.preferred_transport} onValueChange={v => setForm({ ...form, preferred_transport: v })}>
                <SelectTrigger className="mt-2 h-12 rounded-xl" data-testid="trip-transport-select">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {TRANSPORTS.map(t => (<SelectItem key={t.id} value={t.id}>{t.label}</SelectItem>))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid sm:grid-cols-[1fr_160px] gap-4">
              <div>
                <Label className="label-caps">Budget target (opzionale)</Label>
                <Input
                  type="number"
                  min="0"
                  step="10"
                  placeholder="es. 800"
                  className="mt-2 h-12 rounded-xl"
                  value={form.budget_target}
                  onChange={e => setForm({ ...form, budget_target: e.target.value })}
                  data-testid="trip-budget-input"
                />
              </div>
              <div>
                <Label className="label-caps">Valuta base</Label>
                <Select value={form.base_currency} onValueChange={v => setForm({ ...form, base_currency: v })}>
                  <SelectTrigger className="mt-2 h-12 rounded-xl" data-testid="trip-currency-select">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {CURRENCIES.map(c => (<SelectItem key={c} value={c}>{c}</SelectItem>))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="flex justify-between pt-4">
              <Button variant="outline" onClick={() => setStep(1)} className="rounded-full h-11 px-6">Indietro</Button>
              <Button onClick={save} disabled={saving} className="rounded-full bg-[var(--terracotta)] hover:bg-[#C46B4D] text-white h-11 px-6" data-testid="trip-save-btn">
                {saving ? "Creazione…" : "Crea viaggio"}
              </Button>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
