import React, { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { api } from "@/lib/api";
import { toast } from "sonner";
import { Save } from "lucide-react";

const VIBES = [
  { id: "adventure", label: "Avventura" },
  { id: "romance", label: "Romantico" },
  { id: "family", label: "Famiglia" },
  { id: "culture", label: "Cultura" },
  { id: "food", label: "Food" },
  { id: "wellness", label: "Wellness" },
  { id: "budget", label: "Budget" },
  { id: "nightlife", label: "Nightlife" },
];

const TRANSPORTS = [
  { id: "walk", label: "A piedi" },
  { id: "bike", label: "Bici" },
  { id: "car", label: "Auto" },
  { id: "moto", label: "Moto" },
  { id: "transit", label: "Mezzi pubblici" },
];

const CURRENCIES = ["EUR", "USD", "GBP", "CHF", "JPY", "CAD", "AUD"];

export default function EditTripDialog({ open, onClose, trip, onSaved }) {
  const [form, setForm] = useState({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open && trip) {
      setForm({
        title: trip.title || "",
        destination: trip.destination || "",
        start_date: trip.start_date || "",
        end_date: trip.end_date || "",
        vibe: trip.vibe || "adventure",
        preferred_transport: trip.preferred_transport || "walk",
        base_currency: trip.base_currency || "EUR",
        budget_target: trip.budget_target ?? "",
      });
    }
  }, [open, trip]);

  const save = async () => {
    if (!form.title?.trim()) { toast.error("Inserisci un titolo"); return; }
    setBusy(true);
    try {
      const payload = {
        ...form,
        budget_target: form.budget_target === "" || form.budget_target == null
          ? null
          : parseFloat(form.budget_target),
      };
      await api.patch(`/trips/${trip.id}`, payload);
      toast.success("Viaggio aggiornato");
      onSaved?.();
      onClose();
    } catch {
      toast.error("Salvataggio fallito");
    } finally { setBusy(false); }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto" data-testid="edit-trip-dialog">
        <DialogHeader>
          <DialogTitle className="font-display text-3xl tracking-tight">Modifica viaggio</DialogTitle>
          <DialogDescription>
            Aggiorna titolo, date, vibe, trasporto e budget. Le modifiche sono visibili a tutti i collaboratori.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 mt-2">
          <div>
            <Label className="label-caps">Titolo</Label>
            <Input
              value={form.title || ""}
              onChange={e => setForm({ ...form, title: e.target.value })}
              className="mt-2 h-11 rounded-xl"
              data-testid="edit-trip-title"
            />
          </div>

          <div>
            <Label className="label-caps">Destinazione</Label>
            <Input
              value={form.destination || ""}
              onChange={e => setForm({ ...form, destination: e.target.value })}
              className="mt-2 h-11 rounded-xl"
              data-testid="edit-trip-destination"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label className="label-caps">Inizio</Label>
              <Input
                type="date"
                value={form.start_date || ""}
                onChange={e => setForm({ ...form, start_date: e.target.value })}
                className="mt-2 h-11 rounded-xl"
                data-testid="edit-trip-start"
              />
            </div>
            <div>
              <Label className="label-caps">Fine</Label>
              <Input
                type="date"
                value={form.end_date || ""}
                onChange={e => setForm({ ...form, end_date: e.target.value })}
                className="mt-2 h-11 rounded-xl"
                data-testid="edit-trip-end"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label className="label-caps">Vibe</Label>
              <Select value={form.vibe} onValueChange={v => setForm({ ...form, vibe: v })}>
                <SelectTrigger className="mt-2 h-11 rounded-xl" data-testid="edit-trip-vibe">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {VIBES.map(v => <SelectItem key={v.id} value={v.id}>{v.label}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label className="label-caps">Trasporto</Label>
              <Select value={form.preferred_transport} onValueChange={v => setForm({ ...form, preferred_transport: v })}>
                <SelectTrigger className="mt-2 h-11 rounded-xl" data-testid="edit-trip-transport">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {TRANSPORTS.map(t => <SelectItem key={t.id} value={t.id}>{t.label}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="grid grid-cols-[1fr_120px] gap-3">
            <div>
              <Label className="label-caps">Budget target</Label>
              <Input
                type="number"
                min="0"
                step="10"
                placeholder="es. 800"
                value={form.budget_target ?? ""}
                onChange={e => setForm({ ...form, budget_target: e.target.value })}
                className="mt-2 h-11 rounded-xl"
                data-testid="edit-trip-budget"
              />
            </div>
            <div>
              <Label className="label-caps">Valuta</Label>
              <Select value={form.base_currency} onValueChange={v => setForm({ ...form, base_currency: v })}>
                <SelectTrigger className="mt-2 h-11 rounded-xl" data-testid="edit-trip-currency">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {CURRENCIES.map(c => <SelectItem key={c} value={c}>{c}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </div>
        </div>

        <div className="flex justify-end gap-2 mt-6">
          <Button variant="outline" onClick={onClose} className="rounded-full" data-testid="edit-trip-cancel">
            Annulla
          </Button>
          <Button onClick={save} disabled={busy} className="rounded-full bg-[var(--terracotta)] hover:bg-[#C46B4D] text-white" data-testid="edit-trip-save">
            <Save size={14} className="mr-2" /> Salva
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
