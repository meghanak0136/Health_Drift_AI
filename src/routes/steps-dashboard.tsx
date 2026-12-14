import * as React from "react";
import { Capacitor, registerPlugin } from "@capacitor/core";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import {
  BarChart3,
  ChevronLeft,
  CircleCheck,
  History as HistoryIcon,
  Play,
  Settings2,
  Square,
  Target,
  Trophy,
  Footprints,
} from "lucide-react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { AuthGate } from "@/components/auth/AuthGate";
import { ProfileCheck } from "@/components/auth/ProfileCheck";
import { AuroraBackground } from "@/components/fx/AuroraBackground";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export const Route = createFileRoute("/steps-dashboard")({
  component: StepsDashboardPage,
});

function StepsDashboardPage() {
  return (
    <AuthGate>
      <ProfileCheck>
        <StepsDashboard />
      </ProfileCheck>
    </AuthGate>
  );
}

type SensorAvailability = {
  stepCounter: boolean;
  stepDetector: boolean;
  available: boolean;
  preferredSensor?: "counter" | "detector" | null;
};

type PermissionStatus = {
  activityRecognitionGranted: boolean;
  notificationsGranted: boolean;
};

type TrackingStatus = {
  tracking: boolean;
  todaySteps: number;
  sensorMode?: "COUNTER" | "DETECTOR" | null;
  permissionGranted: boolean;
  sensorAvailable: boolean;
};

type StepUpdate = {
  todaySteps: number;
  tracking: boolean;
};

type StepHistoryEntry = {
  date: string;
  steps: number | null;
};

type StepUpdateListener = {
  remove: () => Promise<void>;
};

interface StepCounterPlugin {
  checkSensorAvailability(): Promise<SensorAvailability>;
  requestStepPermissions(): Promise<PermissionStatus>;
  startTracking(): Promise<TrackingStatus>;
  stopTracking(): Promise<TrackingStatus>;
  getTodaySteps(): Promise<{ todaySteps: number }>;
  getTrackingStatus(): Promise<TrackingStatus>;
  getStepHistory(): Promise<{ history: StepHistoryEntry[] }>;
  addListener(
    eventName: "stepUpdate",
    listenerFunc: (event: StepUpdate) => void,
  ): Promise<StepUpdateListener>;
}

const stepCounterPlugin = registerPlugin<StepCounterPlugin>("StepCounter");
const SETTINGS_KEY = "health-drift-step-settings";
const DEFAULT_GOAL = 10000;
const DEFAULT_STRIDE_METERS = 0.7;
const MILESTONES = [2500, 5000, 7500, 10000];

type Tab = "home" | "stats" | "history";

function StepsDashboard() {
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = React.useState<Tab>("home");
  const [todaySteps, setTodaySteps] = React.useState<number | null>(null);
  const [tracking, setTracking] = React.useState(false);
  const [sensorAvailability, setSensorAvailability] =
    React.useState<SensorAvailability | null>(null);
  const [history, setHistory] = React.useState<StepHistoryEntry[]>([]);
  const [goal, setGoal] = React.useState(DEFAULT_GOAL);
  const [strideLength, setStrideLength] = React.useState(DEFAULT_STRIDE_METERS);
  const [settingsLoaded, setSettingsLoaded] = React.useState(false);
  const [loading, setLoading] = React.useState(true);
  const [actionPending, setActionPending] = React.useState(false);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);

  const canUseNativeStepTracker =
    Capacitor.isNativePlatform() && Capacitor.isPluginAvailable("StepCounter");

  const updateHistoryToday = React.useCallback((steps: number) => {
    const today = formatDate(new Date());
    setHistory((current) => {
      const existing = current.find((entry) => entry.date === today);
      if (existing?.steps === steps) return current;
      if (existing) {
        return current.map((entry) => (entry.date === today ? { ...entry, steps } : entry));
      }
      return [{ date: today, steps }, ...current].slice(0, 7);
    });
  }, []);

  React.useEffect(() => {
    if (typeof window === "undefined") {
      setSettingsLoaded(true);
      return;
    }

    try {
      const saved = window.localStorage.getItem(SETTINGS_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as {
          goal?: number;
          strideLength?: number;
        };
        if (typeof parsed.goal === "number" && parsed.goal > 0) setGoal(parsed.goal);
        if (typeof parsed.strideLength === "number" && parsed.strideLength > 0) {
          setStrideLength(parsed.strideLength);
        }
      }
    } catch (error) {
      console.error("Unable to load step settings", error);
    } finally {
      setSettingsLoaded(true);
    }
  }, []);

  React.useEffect(() => {
    if (!settingsLoaded || typeof window === "undefined") return;
    try {
      window.localStorage.setItem(
        SETTINGS_KEY,
        JSON.stringify({ goal, strideLength }),
      );
    } catch (error) {
      console.error("Unable to save step settings", error);
    }
  }, [goal, settingsLoaded, strideLength]);

  React.useEffect(() => {
    let disposed = false;
    let listener: StepUpdateListener | null = null;
    let eventSequence = 0;
    let latestEventSteps: number | null = null;

    async function initializeStepTracker() {
      if (!canUseNativeStepTracker) {
        setErrorMessage(
          Capacitor.isNativePlatform()
            ? "Native step tracking is unavailable in this app build."
            : "Step tracking is available in the Android app only.",
        );
        setLoading(false);
        return;
      }

      try {
        const availability = await stepCounterPlugin.checkSensorAvailability();
        if (disposed) return;
        setSensorAvailability(availability);

        if (!availability.available) {
          setErrorMessage("This device does not have a supported step sensor.");
          setLoading(false);
          return;
        }

        const sequenceBeforeListener = eventSequence;
        listener = await stepCounterPlugin.addListener("stepUpdate", (event) => {
          if (disposed) return;
          eventSequence += 1;
          latestEventSteps = event.todaySteps;
          setTodaySteps(event.todaySteps);
          setTracking(event.tracking);
          updateHistoryToday(event.todaySteps);
        });

        if (disposed) {
          await listener.remove();
          listener = null;
          return;
        }

        const sequenceAfterListener = eventSequence;
        const [status, currentSteps, nativeHistory] = await Promise.all([
          stepCounterPlugin.getTrackingStatus(),
          stepCounterPlugin.getTodaySteps(),
          stepCounterPlugin.getStepHistory(),
        ]);
        if (disposed) return;
        setHistory(nativeHistory.history);
        if (
          eventSequence === sequenceBeforeListener &&
          eventSequence === sequenceAfterListener
        ) {
          setTracking(status.tracking);
          setTodaySteps(currentSteps.todaySteps);
          updateHistoryToday(currentSteps.todaySteps);
        } else if (latestEventSteps !== null) {
          updateHistoryToday(latestEventSteps);
        }
      } catch (error) {
        if (disposed) return;
        console.error("Unable to initialize native step tracking", error);
        setErrorMessage("Unable to connect to native step tracking.");
      } finally {
        if (!disposed) setLoading(false);
      }
    }

    void initializeStepTracker();

    return () => {
      disposed = true;
      if (listener) void listener.remove();
    };
  }, [canUseNativeStepTracker, updateHistoryToday]);

  const startTracking = React.useCallback(async () => {
    if (
      !canUseNativeStepTracker ||
      !sensorAvailability?.available ||
      actionPending ||
      tracking
    ) {
      return;
    }

    setActionPending(true);
    setErrorMessage(null);
    try {
      const permission = await stepCounterPlugin.requestStepPermissions();
      if (!permission.activityRecognitionGranted) {
        throw new Error("Activity recognition permission was denied.");
      }

      const status = await stepCounterPlugin.startTracking();
      setTracking(status.tracking);
      setTodaySteps(status.todaySteps);
      updateHistoryToday(status.todaySteps);
    } catch (error) {
      console.error("Unable to start native step tracking", error);
      setErrorMessage(error instanceof Error ? error.message : "Unable to start step tracking.");
    } finally {
      setActionPending(false);
    }
  }, [
    actionPending,
    canUseNativeStepTracker,
    sensorAvailability?.available,
    tracking,
    updateHistoryToday,
  ]);

  const stopTracking = React.useCallback(async () => {
    if (!canUseNativeStepTracker || actionPending || !tracking) return;

    setActionPending(true);
    setErrorMessage(null);
    try {
      const status = await stepCounterPlugin.stopTracking();
      setTracking(status.tracking);
      setTodaySteps(status.todaySteps);
      updateHistoryToday(status.todaySteps);
    } catch (error) {
      console.error("Unable to stop native step tracking", error);
      setErrorMessage(error instanceof Error ? error.message : "Unable to stop step tracking.");
    } finally {
      setActionPending(false);
    }
  }, [actionPending, canUseNativeStepTracker, tracking, updateHistoryToday]);

  const progress = todaySteps === null ? null : Math.min(todaySteps / Math.max(goal, 1), 1);
  const distanceKm = todaySteps === null ? null : (todaySteps * strideLength) / 1000;
  const calories = todaySteps === null ? null : todaySteps * 0.04;
  const chartData = [...history].reverse();

  return (
    <div className="relative min-h-screen bg-background text-foreground antialiased p-4 sm:p-8 pb-32">
      <AuroraBackground />
      <div className="relative z-10 max-w-7xl mx-auto space-y-8">
        <div className="flex items-center justify-between gap-4 flex-wrap">
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => navigate({ to: "/dashboard" })}
              className="p-3 rounded-full hover:bg-white/10 transition-colors"
              aria-label="Back to dashboard"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
            <div>
              <h1 className="font-display text-4xl sm:text-5xl mb-2 text-aurora">
                🚶 Steps Dashboard
              </h1>
              <p className="text-muted-foreground">
                Track your daily steps, activity progress, and walking goals.
              </p>
            </div>
          </div>
        </div>

        <Card className="border-white/10 bg-white/5 backdrop-blur-xl">
          <CardContent className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="font-semibold">
                {loading
                  ? "Connecting to step tracking..."
                  : tracking
                    ? "Step tracking is active"
                    : "Step tracking is stopped"}
              </p>
              <p className="text-sm text-muted-foreground">
                {sensorAvailability?.preferredSensor
                  ? `Using the ${sensorAvailability.preferredSensor} sensor.`
                  : "Native step tracking status"}
              </p>
            </div>
            <div className="flex items-center gap-3">
              {errorMessage && (
                <p role="alert" className="text-sm text-destructive">
                  {errorMessage}
                </p>
              )}
              <Button
                type="button"
                variant={tracking ? "outline" : "default"}
                disabled={
                  loading ||
                  actionPending ||
                  !canUseNativeStepTracker ||
                  !sensorAvailability?.available
                }
                onClick={() => void (tracking ? stopTracking() : startTracking())}
              >
                {actionPending ? (
                  "Updating..."
                ) : tracking ? (
                  <>
                    <Square className="h-4 w-4" /> Stop
                  </>
                ) : (
                  <>
                    <Play className="h-4 w-4" /> Start
                  </>
                )}
              </Button>
            </div>
          </CardContent>
        </Card>

        <div className="flex flex-wrap gap-2 rounded-2xl border border-white/10 bg-black/20 p-2">
          <TabButton active={activeTab === "home"} onClick={() => setActiveTab("home")}>
            <Footprints className="h-4 w-4" /> Home
          </TabButton>
          <TabButton active={activeTab === "stats"} onClick={() => setActiveTab("stats")}>
            <BarChart3 className="h-4 w-4" /> Stats
          </TabButton>
          <TabButton active={activeTab === "history"} onClick={() => setActiveTab("history")}>
            <HistoryIcon className="h-4 w-4" /> History
          </TabButton>
        </div>

        {activeTab === "home" && (
          <HomeTab
            calories={calories}
            distanceKm={distanceKm}
            goal={goal}
            goalProgress={progress}
            setGoal={setGoal}
            setStrideLength={setStrideLength}
            steps={todaySteps}
            strideLength={strideLength}
          />
        )}
        {activeTab === "stats" && (
          <StatsTab chartData={chartData} goal={goal} steps={todaySteps} />
        )}
        {activeTab === "history" && <HistoryTab entries={history} goal={goal} />}
      </div>
    </div>
  );
}

function TabButton({
  active,
  children,
  onClick,
}: {
  active: boolean;
  children: React.ReactNode;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex items-center gap-2 rounded-xl px-4 py-2 text-sm transition-colors ${
        active
          ? "bg-cyan-400/15 text-cyan-200 shadow-[0_0_24px_rgba(34,211,238,0.12)]"
          : "text-muted-foreground hover:bg-white/5 hover:text-foreground"
      }`}
    >
      {children}
    </button>
  );
}

function HomeTab({
  calories,
  distanceKm,
  goal,
  goalProgress,
  setGoal,
  setStrideLength,
  steps,
  strideLength,
}: {
  calories: number | null;
  distanceKm: number | null;
  goal: number;
  goalProgress: number | null;
  setGoal: (value: number) => void;
  setStrideLength: (value: number) => void;
  steps: number | null;
  strideLength: number;
}) {
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1.25fr_1fr]">
        <Card className="border-cyan-300/20 bg-white/5 backdrop-blur-xl">
          <CardContent className="flex flex-col items-center gap-6 p-8 sm:flex-row">
            <div
              className="relative h-56 w-56 shrink-0 rounded-full p-4 shadow-[0_0_50px_rgba(34,211,238,0.12)]"
              style={{
                background: `conic-gradient(#22d3ee ${
                  (goalProgress ?? 0) * 360
                }deg, rgba(255,255,255,0.08) 0deg)`,
              }}
            >
              <div className="flex h-full w-full flex-col items-center justify-center rounded-full bg-[#0b1220]">
                <Footprints className="mb-2 h-8 w-8 text-cyan-300" />
                <span className="text-5xl font-semibold text-cyan-100">
                  {steps === null ? "—" : steps.toLocaleString()}
                </span>
                <span className="text-sm text-muted-foreground">
                  {steps === null ? "Loading native data..." : "steps today"}
                </span>
              </div>
            </div>
            <div className="space-y-3">
              <p className="text-sm uppercase tracking-[0.2em] text-cyan-200/70">
                Today&apos;s activity
              </p>
              <h2 className="text-3xl font-semibold">
                {goalProgress === null ? "Waiting for native data" : `${Math.round(goalProgress * 100)}% of goal`}
              </h2>
              <p className="text-muted-foreground">
                {steps === null
                  ? "Your step count and derived activity metrics will appear after native tracking initializes."
                  : `${Math.max(goal - steps, 0).toLocaleString()} steps remaining to reach your daily goal of ${goal.toLocaleString()}.`}
              </p>
            </div>
          </CardContent>
        </Card>

        <div className="grid grid-cols-2 gap-4">
          <MetricCard
            icon={<Footprints />}
            label="Distance"
            value={distanceKm === null ? "Unavailable" : `${distanceKm.toFixed(2)} km`}
          />
          <MetricCard
            icon={<Target />}
            label="Goal"
            value={`${goal.toLocaleString()} steps`}
          />
          <MetricCard
            icon={<Trophy />}
            label="Calories"
            value={calories === null ? "Unavailable" : `${calories.toFixed(0)} kcal`}
          />
          <MetricCard
            icon={<CircleCheck />}
            label="Milestones"
            value={
              steps === null
                ? "Unavailable"
                : `${MILESTONES.filter((milestone) => steps >= milestone).length}/${MILESTONES.length}`
            }
          />
        </div>
      </div>

      <Card className="border-white/10 bg-white/5 backdrop-blur-xl">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-xl">
            <Settings2 className="h-5 w-5 text-cyan-300" /> Goal settings
          </CardTitle>
          <CardDescription>
            These settings are stored locally on this device and apply to the dashboard calculations.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <label className="space-y-2 text-sm text-muted-foreground">
            Daily step goal
            <input
              type="number"
              min="1"
              step="1"
              value={goal}
              onChange={(event) => setGoal(Math.max(1, Number(event.target.value) || 1))}
              className="w-full rounded-xl border border-white/10 bg-black/20 px-3 py-2 text-foreground outline-none focus:border-cyan-300/50"
            />
          </label>
          <label className="space-y-2 text-sm text-muted-foreground">
            Stride length (meters)
            <input
              type="number"
              min="0.1"
              step="0.01"
              value={strideLength}
              onChange={(event) =>
                setStrideLength(Math.max(0.1, Number(event.target.value) || 0.1))
              }
              className="w-full rounded-xl border border-white/10 bg-black/20 px-3 py-2 text-foreground outline-none focus:border-cyan-300/50"
            />
          </label>
        </CardContent>
      </Card>

      <Card className="border-white/10 bg-white/5 backdrop-blur-xl">
        <CardHeader>
          <CardTitle className="text-xl">Milestones</CardTitle>
          <CardDescription>Native notifications are sent once when each milestone is reached.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {MILESTONES.map((milestone) => {
            const reached = steps >= milestone;
            return (
              <div
                key={milestone}
                className={`rounded-2xl border p-4 ${
                  reached
                    ? "border-teal-300/30 bg-teal-300/10"
                    : "border-white/10 bg-black/10"
                }`}
              >
                <p className="text-sm text-muted-foreground">{milestone.toLocaleString()} steps</p>
                <p className="mt-2 font-semibold">{reached ? "Reached" : "In progress"}</p>
              </div>
            );
          })}
        </CardContent>
      </Card>
    </div>
  );
}

function MetricCard({
  icon,
  label,
  value,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
}) {
  return (
    <Card className="border-white/10 bg-white/5 backdrop-blur-xl">
      <CardContent className="space-y-3 p-4">
        <div className="text-teal-300 [&>svg]:h-5 [&>svg]:w-5">{icon}</div>
        <p className="text-xs uppercase tracking-[0.15em] text-muted-foreground">{label}</p>
        <p className="text-lg font-semibold">{value}</p>
      </CardContent>
    </Card>
  );
}

function StatsTab({
  chartData,
  goal,
  steps,
}: {
  chartData: StepHistoryEntry[];
  goal: number;
  steps: number | null;
}) {
  const recordedEntries = chartData.filter((entry) => entry.steps !== null);
  const average =
    recordedEntries.length > 0
      ? recordedEntries.reduce((total, entry) => total + (entry.steps ?? 0), 0) /
        recordedEntries.length
      : null;

  return (
    <div className="space-y-6">
      <Card className="border-white/10 bg-white/5 backdrop-blur-xl">
        <CardHeader>
          <CardTitle className="text-2xl">Weekly Statistics</CardTitle>
          <CardDescription>
            Only days recorded by native tracking are plotted; missing days are not treated as zero.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {recordedEntries.length === 0 ? (
            <EmptyState message="Weekly statistics will appear after native tracking records step data." />
          ) : (
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={chartData} margin={{ left: 8, right: 12, top: 12, bottom: 8 }}>
                  <CartesianGrid stroke="rgba(255,255,255,0.08)" vertical={false} />
                  <XAxis
                    dataKey="date"
                    tickFormatter={shortDate}
                    tick={{ fill: "rgba(148,163,184,0.9)", fontSize: 12 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fill: "rgba(148,163,184,0.9)", fontSize: 12 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    contentStyle={{
                      background: "#0b1220",
                      border: "1px solid rgba(255,255,255,0.12)",
                      borderRadius: 12,
                    }}
                    labelFormatter={(value) => formatDateLabel(String(value))}
                  />
                  <Line
                    type="monotone"
                    dataKey="steps"
                    name="Steps"
                    stroke="#22d3ee"
                    strokeWidth={3}
                    dot={{ fill: "#22d3ee", r: 4 }}
                    connectNulls={false}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </CardContent>
      </Card>

      <div className="grid gap-4 sm:grid-cols-3">
        <MetricCard
          icon={<Footprints />}
          label="Today"
          value={steps === null ? "Unavailable" : `${steps.toLocaleString()} steps`}
        />
        <MetricCard
          icon={<BarChart3 />}
          label="Recorded average"
          value={average === null ? "Unavailable" : `${Math.round(average).toLocaleString()} steps`}
        />
        <MetricCard icon={<Target />} label="Daily goal" value={`${goal.toLocaleString()} steps`} />
      </div>
    </div>
  );
}

function HistoryTab({ entries, goal }: { entries: StepHistoryEntry[]; goal: number }) {
  const orderedEntries = [...entries].sort((a, b) => b.date.localeCompare(a.date));

  return (
    <Card className="border-white/10 bg-white/5 backdrop-blur-xl">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-2xl">
          <HistoryIcon className="h-6 w-6 text-cyan-300" /> Activity History
        </CardTitle>
        <CardDescription>
          Seven-day history captured by the native step tracker. Unrecorded days remain unavailable.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {orderedEntries.length === 0 ? (
          <EmptyState message="No native step history has been recorded yet." />
        ) : (
          orderedEntries.map((entry) => {
            const hasData = entry.steps !== null;
            const reached = hasData && entry.steps >= goal;
            return (
              <div
                key={entry.date}
                className="flex items-center justify-between rounded-2xl border border-white/10 bg-black/10 p-4"
              >
                <div>
                  <p className="font-medium">{formatDateLabel(entry.date)}</p>
                  <p className="text-sm text-muted-foreground">
                    {hasData ? `${entry.steps.toLocaleString()} steps` : "No recorded data"}
                  </p>
                </div>
                {reached ? (
                  <Trophy className="h-5 w-5 text-amber-300" />
                ) : (
                  <Footprints className="h-5 w-5 text-cyan-300/70" />
                )}
              </div>
            );
          })
        )}
      </CardContent>
    </Card>
  );
}

function EmptyState({ message }: { message: string }) {
  return <p className="rounded-2xl border border-white/10 bg-black/10 p-5 text-sm text-muted-foreground">{message}</p>;
}

function formatDate(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(
    date.getDate(),
  ).padStart(2, "0")}`;
}

function shortDate(value: string) {
  return value.slice(5);
}

function formatDateLabel(value: string) {
  const date = new Date(`${value}T00:00:00`);
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}
