import { useNavigate } from "@tanstack/react-router";
import { ArrowLeft, Sparkles } from "lucide-react";

export function FoodDashboardHeader() {
  const navigate = useNavigate();

  return (
    <header className="border-b border-white/10 bg-background/80 px-4 py-4 backdrop-blur-xl sm:px-6">
      <div className="mx-auto flex max-w-5xl items-center gap-3">
        <button
          type="button"
          onClick={() => navigate({ to: "/dashboard" })}
          className="rounded-full p-3 transition-colors hover:bg-white/10"
          aria-label="Back to Dashboard"
        >
          <ArrowLeft aria-hidden="true" className="h-5 w-5" />
        </button>
        <div className="grid h-10 w-10 place-items-center rounded-xl bg-pulse shadow-lg">
          <Sparkles aria-hidden="true" className="h-5 w-5 text-primary-foreground" />
        </div>
        <div>
          <p className="font-display text-sm font-bold tracking-wide text-foreground">
            Health Drift AI
          </p>
          <p className="text-xs text-muted-foreground">Metabolic Nutrition &amp; Food Intelligence</p>
        </div>
      </div>
    </header>
  );
}
