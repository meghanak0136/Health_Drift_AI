import * as React from "react";
import { FoodDashboardFoodLog } from "./FoodDashboardFoodLog";
import { FoodDashboardHeader } from "./FoodDashboardHeader";
import { FoodDashboardHome } from "./FoodDashboardHome";
import { FoodDashboardNav } from "./FoodDashboardNav";
import { FoodDashboardNutrition } from "./FoodDashboardNutrition";
import { FoodDashboardRecognize } from "./FoodDashboardRecognize";
import type { FoodDashboardTab } from "./food-dashboard-types";
import { FoodDashboardProvider } from "./FoodDashboardContext";

export function FoodDashboard() {
  const [activeTab, setActiveTab] = React.useState<FoodDashboardTab>("home");

  return <FoodDashboardProvider>
    <FoodDashboardContent activeTab={activeTab} setActiveTab={setActiveTab} />
  </FoodDashboardProvider>;
}

function FoodDashboardContent({ activeTab, setActiveTab }: { activeTab: FoodDashboardTab; setActiveTab: (tab: FoodDashboardTab) => void }) {
  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <FoodDashboardHeader />
      <main className="min-h-0 flex-1">
        {activeTab === "home" && <FoodDashboardHome onNavigate={setActiveTab} />}
        {activeTab === "recognize" && <FoodDashboardRecognize />}
        {activeTab === "food-log" && (
          <FoodDashboardFoodLog onRecognize={() => setActiveTab("recognize")} />
        )}
        {activeTab === "nutrition" && <FoodDashboardNutrition />}
      </main>
      <FoodDashboardNav activeTab={activeTab} onChange={setActiveTab} />
    </div>
  );
}
