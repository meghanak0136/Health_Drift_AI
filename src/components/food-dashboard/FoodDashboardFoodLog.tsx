import { CalendarDays, Camera, Utensils } from "lucide-react";
import { AuroraBackground } from "@/components/fx/AuroraBackground";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { useFoodDashboard } from "./FoodDashboardContext";

export function FoodDashboardFoodLog({ onRecognize }: { onRecognize: () => void }) {
  const { entries, entriesLoading, entriesError } = useFoodDashboard();
  return <div className="relative min-h-full overflow-hidden px-4 py-6 sm:px-6 sm:py-8"><AuroraBackground /><div className="relative z-10 mx-auto max-w-4xl space-y-6"><div><p className="text-xs font-semibold uppercase tracking-[0.24em] text-primary">Logs &amp; history</p><h1 className="mt-2 font-display text-3xl font-bold">Food Log</h1><p className="mt-2 text-sm text-muted-foreground">Your saved meals from Firestore.</p></div>
    {entriesError && <p role="alert" className="rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-sm text-red-200">{entriesError}</p>}
    {entriesLoading ? <Card className="glass-strong border-white/10 bg-white/[0.03]"><CardContent className="p-8 text-center text-sm text-muted-foreground">Loading your food history...</CardContent></Card> : entries.length === 0 ? <Card className="glass-strong border-white/10 bg-white/[0.03]"><CardContent className="grid min-h-72 place-items-center p-8 text-center"><div><div className="mx-auto grid h-16 w-16 place-items-center rounded-2xl bg-primary/10 text-primary"><Utensils className="h-8 w-8" /></div><h2 className="mt-5 font-display text-xl font-semibold">No meals logged yet</h2><p className="mx-auto mt-2 max-w-sm text-sm text-muted-foreground">Recognize your first meal to start building nutrition history.</p><Button className="mt-5" onClick={onRecognize}><Camera />Recognize food</Button></div></CardContent></Card> : <div className="space-y-3">{entries.map((entry) => <Card key={entry.id} className="glass border-white/10 bg-white/[0.03]"><CardContent className="flex flex-wrap items-center justify-between gap-4 p-4"><div><p className="font-semibold">{entry.foodName}</p><p className="mt-1 text-xs text-muted-foreground">{entry.mealType} · {entry.date} · {entry.servingSize}</p></div><div className="text-right text-sm"><p className="font-semibold">{Math.round(entry.calories)} kcal</p><p className="text-xs text-muted-foreground">P {entry.protein}g · C {entry.carbs}g · F {entry.fat}g</p></div></CardContent></Card>)}</div>}
    <div className="flex items-center gap-2 text-xs text-muted-foreground"><CalendarDays className="h-4 w-4 text-primary" />Historical entries are preserved in your Health Drift AI account.</div>
  </div></div>;
}
