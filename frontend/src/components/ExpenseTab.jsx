import React, { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { toast } from "sonner";
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip, Legend } from "recharts";
import { Plus, Trash2 } from "lucide-react";

const CATEGORIES = [
  { id: "food", label: "Cibo", color: "#D87A5B" },
  { id: "lodging", label: "Alloggio", color: "#2B5B84" },
  { id: "transport", label: "Trasporti", color: "#6E8371" },
  { id: "attractions", label: "Attrazioni", color: "#E2A55B" },
  { id: "shopping", label: "Shopping", color: "#A5568B" },
  { id: "other", label: "Altro", color: "#8B8B8B" },
];
const CAT_LABEL = Object.fromEntries(CATEGORIES.map(c => [c.id, c.label]));
const CAT_COLOR = Object.fromEntries(CATEGORIES.map(c => [c.id, c.color]));
const CURRENCIES = ["EUR", "USD", "GBP", "CHF", "JPY", "CAD", "AUD"];

export default function ExpenseTab({ trip, reloadTrip }) {
  const [expenses, setExpenses] = useState([]);
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState({ amount: "", currency: trip.base_currency || "EUR", category: "food", day: 1, note: "" });
  const [budgetInput, setBudgetInput] = useState(trip.budget_target || "");
  const [toDel, setToDel] = useState(null);

  const load = async () => {
    try {
      const [e, s] = await Promise.all([
        api.get(`/trips/${trip.id}/expenses`),
        api.get(`/trips/${trip.id}/budget-summary`),
      ]);
      setExpenses(e.data.expenses || []);
      setSummary(s.data);
    } catch {}
    setLoading(false);
  };
  useEffect(() => { load(); }, [trip.id]);

  const add = async () => {
    if (!form.amount) { toast.error("Inserisci importo"); return; }
    try {
      await api.post(`/trips/${trip.id}/expenses`, { ...form, amount: parseFloat(form.amount) });
      setForm({ ...form, amount: "", note: "" });
      toast.success("Spesa aggiunta");
      load();
    } catch { toast.error("Errore"); }
  };

  const saveBudget = async () => {
    try {
      await api.patch(`/trips/${trip.id}`, { budget_target: budgetInput ? parseFloat(budgetInput) : null });
      toast.success("Budget aggiornato");
      reloadTrip();
      load();
    } catch { toast.error("Errore"); }
  };

  const del = async () => {
    if (!toDel) return;
    try {
      await api.delete(`/expenses/${toDel.id}`);
      setToDel(null);
      toast.success("Eliminata");
      load();
    } catch { toast.error("Errore"); }
  };

  const total = summary?.total || 0;
  const budget = summary?.budget || 0;
  const pct = summary?.percent || 0;
  const currency = summary?.currency || "EUR";
  const pieData = Object.entries(summary?.by_category || {}).map(([k, v]) => ({ name: CAT_LABEL[k] || k, value: v, cat: k }));

  if (loading) return <div className="h-64 rounded-3xl bg-muted animate-pulse" />;

  return (
    <div className="space-y-6" data-testid="expense-tab">
      {/* Budget bar */}
      <div className="rounded-3xl border border-border bg-card p-5">
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div>
            <p className="label-caps mb-1">Budget viaggio</p>
            <div className="flex items-baseline gap-3">
              <span className="font-display text-4xl" data-testid="budget-total">{total.toFixed(2)} {currency}</span>
              {budget > 0 && <span className="text-muted-foreground">di {budget.toFixed(2)} {currency}</span>}
            </div>
          </div>
          <div className="flex gap-2 items-center">
            <Input
              type="number"
              placeholder="Budget target"
              value={budgetInput}
              onChange={e => setBudgetInput(e.target.value)}
              className="h-10 rounded-xl w-40"
              data-testid="budget-input"
            />
            <Button onClick={saveBudget} variant="outline" className="rounded-full h-10" data-testid="budget-save">Salva</Button>
          </div>
        </div>
        {budget > 0 && (
          <div className="mt-4">
            <div className="h-3 bg-secondary rounded-full overflow-hidden">
              <div
                className={`h-full transition-all ${pct > 100 ? "bg-destructive" : pct > 80 ? "bg-amber-500" : "bg-[var(--sage)]"}`}
                style={{ width: `${Math.min(pct, 100)}%` }}
                data-testid="budget-bar"
              />
            </div>
            <p className={`text-xs mt-2 ${pct > 100 ? "text-destructive font-medium" : "text-muted-foreground"}`}>
              {pct > 100 ? `Hai superato il budget di ${(total - budget).toFixed(2)} ${currency}` : `${pct}% utilizzato`}
            </p>
          </div>
        )}
      </div>

      <div className="grid lg:grid-cols-[1fr_320px] gap-6">
        {/* Expenses list + add */}
        <div className="space-y-4">
          <div className="rounded-3xl border border-dashed border-border bg-card/50 p-4" data-testid="add-expense-panel">
            <p className="label-caps mb-3">Aggiungi spesa</p>
            <div className="grid sm:grid-cols-[110px_1fr_140px_100px_auto] gap-2">
              <Input type="number" step="0.01" placeholder="0.00" value={form.amount} onChange={e => setForm({ ...form, amount: e.target.value })} className="h-10 rounded-xl" data-testid="exp-amount" />
              <Select value={form.category} onValueChange={v => setForm({ ...form, category: v })}>
                <SelectTrigger className="h-10 rounded-xl" data-testid="exp-category"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {CATEGORIES.map(c => <SelectItem key={c.id} value={c.id}>{c.label}</SelectItem>)}
                </SelectContent>
              </Select>
              <Input placeholder="Nota" value={form.note} onChange={e => setForm({ ...form, note: e.target.value })} className="h-10 rounded-xl" data-testid="exp-note" />
              <Select value={form.currency} onValueChange={v => setForm({ ...form, currency: v })}>
                <SelectTrigger className="h-10 rounded-xl" data-testid="exp-currency"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {CURRENCIES.map(c => <SelectItem key={c} value={c}>{c}</SelectItem>)}
                </SelectContent>
              </Select>
              <Button onClick={add} className="h-10 rounded-xl bg-foreground text-background" data-testid="exp-add-btn"><Plus size={14} /></Button>
            </div>
            <div className="mt-3 flex items-center gap-3 flex-wrap">
              <Label className="label-caps text-xs">Giorno</Label>
              <Input type="number" min="1" value={form.day} onChange={e => setForm({ ...form, day: parseInt(e.target.value) || 1 })} className="h-8 rounded-lg w-16 text-sm" data-testid="exp-day" />
            </div>
          </div>

          <div className="rounded-3xl border border-border bg-card">
            {expenses.length === 0 ? (
              <p className="py-10 text-center text-muted-foreground">Nessuna spesa registrata.</p>
            ) : (
              <div>
                {expenses.map((e) => (
                  <div key={e.id} className="flex items-center gap-4 p-4 border-b border-border last:border-0" data-testid={`expense-row-${e.id}`}>
                    <div className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ background: CAT_COLOR[e.category] || "#888" }} />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-medium">{CAT_LABEL[e.category] || e.category}</span>
                        <span className="text-xs text-muted-foreground">· Giorno {e.day || "?"}</span>
                        {e.added_by_name && <span className="text-xs text-muted-foreground">· {e.added_by_name}</span>}
                      </div>
                      {e.note && <div className="text-xs text-muted-foreground truncate">{e.note}</div>}
                    </div>
                    <div className="text-right font-mono">
                      <div className="font-medium">{e.amount?.toFixed(2)} {e.currency}</div>
                      {e.currency !== currency && e.amount_base && (
                        <div className="text-xs text-muted-foreground">≈ {e.amount_base.toFixed(2)} {currency}</div>
                      )}
                    </div>
                    <button onClick={() => setToDel(e)} className="text-muted-foreground hover:text-destructive" data-testid={`exp-del-${e.id}`}>
                      <Trash2 size={14} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Pie chart */}
        <aside className="rounded-3xl border border-border bg-card p-5" data-testid="expense-chart">
          <p className="label-caps mb-3">Distribuzione</p>
          {pieData.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nessun dato</p>
          ) : (
            <div style={{ height: 260 }}>
              <ResponsiveContainer>
                <PieChart>
                  <Pie data={pieData} cx="50%" cy="50%" outerRadius={80} innerRadius={45} dataKey="value" paddingAngle={2}>
                    {pieData.map((entry, idx) => (
                      <Cell key={idx} fill={CAT_COLOR[entry.cat] || "#888"} />
                    ))}
                  </Pie>
                  <Tooltip formatter={(v) => `${v.toFixed(2)} ${currency}`} />
                  <Legend iconSize={8} wrapperStyle={{ fontSize: 11 }} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          )}
          <div className="mt-2 space-y-1 text-xs">
            {Object.entries(summary?.by_day || {}).sort().map(([d, v]) => (
              <div key={d} className="flex justify-between">
                <span className="text-muted-foreground">{d}</span>
                <span className="font-mono">{v.toFixed(2)} {currency}</span>
              </div>
            ))}
          </div>
        </aside>
      </div>

      <AlertDialog open={!!toDel} onOpenChange={(o) => !o && setToDel(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Eliminare questa spesa?</AlertDialogTitle>
            <AlertDialogDescription>L'operazione non è reversibile.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Annulla</AlertDialogCancel>
            <AlertDialogAction onClick={del} className="bg-destructive text-destructive-foreground" data-testid="exp-del-confirm">Elimina</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
