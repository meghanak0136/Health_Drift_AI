import { CalendarDays, Camera, Home, PieChart } from "lucide-react";
import type { FoodDashboardTab, FoodDashboardTabDefinition } from "./food-dashboard-types";

const tabs: FoodDashboardTabDefinition[] = [
  { id: "home", label: "Home" },
  { id: "recognize", label: "Recognize" },
  { id: "food-log", label: "Food Log" },
  { id: "nutrition", label: "Nutrition" },
];

const icons = {
  home: Home,
  recognize: Camera,
  "food-log": CalendarDays,
  nutrition: PieChart,
};

export function FoodDashboardNav({
  activeTab,
  onChange,
}: {
  activeTab: FoodDashboardTab;
  onChange: (tab: FoodDashboardTab) => void;
}) {
  return (
    <nav
      aria-label="Food dashboard navigation"
      className="border-t border-white/10 bg-background/90 px-2 py-2 backdrop-blur-xl"
    >
      <div className="mx-auto grid max-w-5xl grid-cols-4 gap-1">
        {tabs.map((tab) => {
          const Icon = icons[tab.id];
          const selected = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              aria-current={selected ? "page" : undefined}
              onClick={() => onChange(tab.id)}
              className={`flex min-h-14 flex-col items-center justify-center gap-1 rounded-xl text-[11px] font-semibold transition-colors ${
                selected
                  ? "bg-primary/10 text-primary"
                  : "text-muted-foreground hover:bg-white/5 hover:text-foreground"
              }`}
            >
              <Icon aria-hidden="true" className="h-5 w-5" />
              {tab.label}
            </button>
          );
        })}
      </div>
    </nav>
  );
}
