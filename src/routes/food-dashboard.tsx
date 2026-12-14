import * as React from "react";
import { createFileRoute } from "@tanstack/react-router";
import { AuthGate } from "@/components/auth/AuthGate";
import { ProfileCheck } from "@/components/auth/ProfileCheck";
import { FoodDashboard } from "@/components/food-dashboard/FoodDashboard";

export const Route = createFileRoute("/food-dashboard")({
  component: FoodDashboardPage,
});

function FoodDashboardPage() {
  return (
    <AuthGate>
      <ProfileCheck>
        <FoodDashboard />
      </ProfileCheck>
    </AuthGate>
  );
}
