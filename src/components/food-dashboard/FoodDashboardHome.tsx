import { ArrowRight, Camera, Flame, PieChart, Utensils } from "lucide-react";
import { AuroraBackground } from "@/components/fx/AuroraBackground";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import type { FoodDashboardTab } from "./food-dashboard-types";
import { useFoodDashboard } from "./FoodDashboardContext";

export function FoodDashboardHome({ onNavigate }: { onNavigate: (tab: FoodDashboardTab) => void }) {
  const { entries, entriesLoading, entriesError } = useFoodDashboard();
  const today = new Date().toISOString().slice(0, 10);
  const todays = entries.filter((entry) => entry.date === today);
  const calories = todays.reduce((sum, entry) => sum + entry.calories, 0);
  const protein = todays.reduce((sum, entry) => sum + entry.protein, 0);
  return <div className="relative min-h-full overflow-hidden px-4 py-6 sm:px-6 sm:py-8"><AuroraBackground /><div className="relative z-10 mx-auto max-w-5xl space-y-6">
    <section className="glass-strong overflow-hidden rounded-3xl border border-primary/20 bg-gradient-to-br from-primary/15 via-indigo-500/10 to-violet-500/15 p-6 shadow-lg sm:p-8"><p className="mb-3 text-xs font-semibold uppercase tracking-[0.24em] text-primary">Food intelligence</p><h1 className="font-display text-3xl font-bold text-aurora sm:text-5xl">Understand every meal.</h1><p className="mt-4 max-w-2xl text-sm leading-relaxed text-muted-foreground sm:text-base">Recognize Indian cuisine, review nutrition estimates, and build a clearer picture of your daily food patterns.</p><Button className="mt-6" onClick={() => onNavigate("recognize")}><Camera />Recognize food<ArrowRight /></Button></section>
    {entriesError && <p role="alert" className="rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-sm text-red-200">{entriesError}</p>}
    <section className="grid gap-4 sm:grid-cols-3">
      <SummaryCard icon={<Flame className="h-5 w-5 text-amber-300" />} title="Today's calories" value={entriesLoading ? "..." : `${Math.round(calories)} kcal`} detail={todays.length ? "From today's saved meals" : "Log a meal to begin"} />
      <SummaryCard icon={<Utensils className="h-5 w-5 text-cyan-300" />} title="Meals logged" value={entriesLoading ? "..." : String(todays.length)} detail="Saved to your Health Drift account" />
      <SummaryCard icon={<PieChart className="h-5 w-5 text-violet-300" />} title="Today's protein" value={entriesLoading ? "..." : `${protein.toFixed(1)} g`} detail="Based on logged nutrition" />
    </section>
  </div></div>;
}

function SummaryCard({ icon, title, value, detail }: { icon: ReactNode; title: string; value: string; detail: string }) {
  return <Card className="glass border-white/10 bg-white/[0.03]"><CardHeader className="pb-3">{icon}<CardTitle className="text-sm">{title}</CardTitle></CardHeader><CardContent><p className="font-display text-3xl font-bold">{value}</p><p className="mt-1 text-xs text-muted-foreground">{detail}</p></CardContent></Card>;
}
import type { ReactNode } from "react";
