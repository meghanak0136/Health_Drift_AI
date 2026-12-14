import { Capacitor, registerPlugin } from "@capacitor/core";
import { db } from "@/lib/firebase";
import { collection, doc, getDoc, getDocs, Timestamp } from "firebase/firestore";

type NativeSleepRecord = {
  startTime: number;
  endTime: number;
  duration: number;
  probability: number;
};

type NativeStepHistoryEntry = {
  date: string;
  steps: number | null;
};

type SleepTrackerPlugin = {
  getSleepHistory: () => Promise<{ records: NativeSleepRecord[] }>;
};

type StepCounterPlugin = {
  getStepHistory: () => Promise<{ history: NativeStepHistoryEntry[] }>;
};

const sleepTrackerPlugin = registerPlugin<SleepTrackerPlugin>("SleepTracker");
const stepCounterPlugin = registerPlugin<StepCounterPlugin>("StepCounter");

export type HealthDomainKey = "sleep" | "nutrition" | "hydration" | "activity" | "medication";

export type DomainInsight = {
  key: HealthDomainKey;
  label: string;
  score: number;
  wellness: number;
  trend: "improving" | "declining" | "stable" | "missing";
  change: number;
  explanation: string;
  valid: boolean;
  missingReason?: string;
};

export type HdsTrendPoint = {
  label: string;
  value: number;
  date: string;
};

export type HealthAnalyticsSnapshot = {
  overallHds: number;
  previousHds: number;
  change: number;
  category: string;
  dailyWellnessScore: number;
  dailyStatus: string;
  domains: DomainInsight[];
  radarData: Array<{ subject: string; value: number; fullMark: number }>;
  hdsTimeline: HdsTrendPoint[];
  weeklyMetrics: Array<{ label: string; value: string; delta: string; tone: "positive" | "negative" | "neutral" }>;
  insights: string[];
  recommendations: string[];
  missingInputs: string[];
  coverageText: string;
  baselineBuilding: boolean;
};

const DEFAULT_WEIGHTS: Record<HealthDomainKey, number> = {
  sleep: 0.28,
  hydration: 0.18,
  activity: 0.22,
  nutrition: 0.22,
  medication: 0.1,
};

const DAY_KEYS = [
  "date",
  "day",
  "logDate",
  "createdAt",
  "timestamp",
  "sleepDate",
  "waterDate",
  "mealDate",
  "recordedAt",
  "created_on",
] as const;

const MEDICATION_LOG_CANDIDATES = [
  ["users", "medication_logs"],
  ["users", "medication_confirmations"],
  ["users", "medicationHistory"],
] as const;

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max);
}

function average(values: number[]) {
  if (!values.length) return 0;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function hasValue(value: unknown): boolean {
  return value !== undefined && value !== null && value !== "";
}

function safeNumber(value: unknown): number {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string") {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return 0;
}

function toDate(input: unknown): Date | null {
  if (!input) return null;
  if (input instanceof Date) return input;
  if (typeof input === "string") {
    const parsed = new Date(input);
    if (!Number.isNaN(parsed.getTime())) return parsed;
  }
  if (typeof input === "number") {
    const parsed = new Date(input);
    if (!Number.isNaN(parsed.getTime())) return parsed;
  }
  if (typeof input === "object" && "toDate" in input && typeof (input as { toDate?: () => Date }).toDate === "function") {
    const maybe = (input as { toDate: () => Date }).toDate();
    if (maybe instanceof Date && !Number.isNaN(maybe.getTime())) return maybe;
  }
  return null;
}

function formatter(date: Date) {
  return date.toISOString().slice(0, 10);
}

function localDateKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(
    date.getDate(),
  ).padStart(2, "0")}`;
}

function validateLocalDateKey(value: string): string {
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return "";

  const [, year, month, day] = match;
  const date = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
  if (
    date.getUTCFullYear() !== Number(year) ||
    date.getUTCMonth() !== Number(month) - 1 ||
    date.getUTCDate() !== Number(day)
  ) {
    return "";
  }
  return value;
}

function toDayKey(value: unknown): string {
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return validateLocalDateKey(value);
  }

  const date = toDate(value);
  if (date) return formatter(date);

  return "";
}

function parseDayValue(record: Record<string, unknown>, keys: string[]): number {
  for (const key of keys) {
    if (hasValue(record[key])) {
      const parsed = safeNumber(record[key]);
      if (parsed > 0) return parsed;
    }
  }
  return 0;
}

function getRecordDay(record: Record<string, unknown>): string {
  for (const key of DAY_KEYS) {
    const d = toDayKey(record[key]);
    if (d) return d;
  }
  return "";
}

function getLastNDays(days: number, referenceDate: Date): string[] {
  const output: string[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(referenceDate);
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() - i);
    output.push(formatter(d));
  }
  return output;
}

function getLastLocalDays(days: number, referenceDate: Date): string[] {
  const output: string[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const date = new Date(referenceDate);
    date.setHours(0, 0, 0, 0);
    date.setDate(date.getDate() - i);
    output.push(localDateKey(date));
  }
  return output;
}

async function readCollectionCandidateDocs(paths: ReadonlyArray<readonly string[]>) {
  const docs: Record<string, unknown>[] = [];

  for (const path of paths) {
    try {
      const snapshot = await getDocs(collection(db, ...path));
      snapshot.forEach((entry) => {
        if (entry.exists()) {
          docs.push(entry.data() as Record<string, unknown>);
        }
      });
    } catch {
      // Ignore missing collections or inaccessible paths.
    }
  }

  return docs;
}

async function readNativeTrackerHistory() {
  if (!Capacitor.isNativePlatform()) {
    return { sleepRecords: [], stepHistory: [] };
  }

  const [sleepHistory, steps] = await Promise.all([
    Capacitor.isPluginAvailable("SleepTracker")
      ? Promise.resolve()
          .then(() => sleepTrackerPlugin.getSleepHistory())
          .catch((error) => {
            console.error("Unable to read native sleep history.", error);
            return { records: [] };
          })
      : Promise.resolve({ records: [] }),
    Capacitor.isPluginAvailable("StepCounter")
      ? Promise.resolve()
          .then(() => stepCounterPlugin.getStepHistory())
          .catch((error) => {
            console.error("Unable to read native step history.", error);
            return { history: [] };
          })
      : Promise.resolve({ history: [] }),
  ]);

  return { sleepRecords: sleepHistory.records, stepHistory: steps.history };
}

function sumByDay(
  records: Record<string, unknown>[],
  getValue: (record: Record<string, unknown>) => number,
  includeZero = false,
) {
  const map = new Map<string, number>();

  for (const record of records) {
    const day = getRecordDay(record);
    if (!day) continue;
    const value = getValue(record);
    if (!Number.isFinite(value) || (includeZero ? value < 0 : value <= 0)) continue;
    map.set(day, (map.get(day) ?? 0) + value);
  }

  return map;
}

function buildTrendSeries(days: string[], values: Map<string, number>) {
  return days.map((day) => ({
    date: day,
    label: day.slice(5),
    value: values.get(day) ?? 0,
  }));
}

function driftScoreFromBaseline(baseline: number, recent: number, lowerIsBetter: boolean) {
  if (!baseline) return 0;
  const deviation = Math.abs(recent - baseline) / baseline;
  if (!lowerIsBetter) {
    return clamp(deviation * 100 * 1.25, 0, 100);
  }

  if (recent >= baseline) {
    return 0;
  }

  return clamp((baseline - recent) / baseline * 100 * 1.5, 0, 100);
}

function getCategory(score: number): string {
  if (score <= 20) return "Stable";
  if (score <= 40) return "Mild Drift";
  if (score <= 60) return "Moderate Drift";
  if (score <= 80) return "Significant Drift";
  return "High Drift";
}

function getWellnessStatus(score: number): string {
  if (score >= 80) return "Strong";
  if (score >= 65) return "Good";
  if (score >= 45) return "Moderate";
  return "Needs attention";
}

function buildDomainInsight(
  key: HealthDomainKey,
  label: string,
  score: number,
  change: number,
  explanation: string,
  valid: boolean,
  missingReason?: string,
): DomainInsight {
  return {
    key,
    label,
    score: clamp(Math.round(score), 0, 100),
    wellness: clamp(Math.round(100 - score), 0, 100),
    trend: valid ? (change > 4 ? "improving" : change < -4 ? "declining" : "stable") : "missing",
    change,
    explanation,
    valid,
    missingReason,
  };
}

async function loadUserData(userId: string) {
  const [profileSnap, foodDocs, waterDocs, nativeHistory, medicationDocs] = await Promise.all([
    getDoc(doc(db, "profiles", userId)),
    readCollectionCandidateDocs([["food_logs", userId, "entries"]]),
    readCollectionCandidateDocs([["users", userId, "waterLogs"]]),
    readNativeTrackerHistory(),
    readCollectionCandidateDocs(
      MEDICATION_LOG_CANDIDATES.map((path) => (path.length === 1 ? [path[0]] : ["users", userId, path[1]])),
    ),
  ]);

  const sleepDocs = nativeHistory.sleepRecords.flatMap((record) => {
    const date = toDate(record.startTime);
    const duration = safeNumber(record.duration);
    const reportDay = date ? validateLocalDateKey(localDateKey(date)) : "";
    return reportDay && duration > 0
      ? [{ date: reportDay, sleepDurationHours: duration / 3_600_000 }]
      : [];
  });
  const stepDocs = nativeHistory.stepHistory.flatMap((entry) => {
    const reportDay = validateLocalDateKey(entry.date);
    return reportDay && typeof entry.steps === "number" && Number.isFinite(entry.steps)
      ? [{ date: reportDay, steps: entry.steps }]
      : [];
  });

  return {
    profile: profileSnap.exists() ? (profileSnap.data() as Record<string, unknown>) : {},
    foodDocs,
    waterDocs,
    sleepDocs,
    stepDocs,
    stepHistoryDates: nativeHistory.stepHistory
      .map((entry) => validateLocalDateKey(entry.date))
      .filter(Boolean),
    medicationDocs,
  };
}

function summarizeHealthData(data: Awaited<ReturnType<typeof loadUserData>>): HealthAnalyticsSnapshot {
  const now = new Date();
  const allDays = getLastNDays(30, now);
  const localDays = getLastLocalDays(30, now);
  const profile = data.profile ?? {};
  const goalLiters = safeNumber(profile.dailyWaterGoal) > 0 ? safeNumber(profile.dailyWaterGoal) / 1000 : 0;

  const foodByDay = sumByDay(data.foodDocs, (record) => safeNumber(record.calories));
  const waterByDay = sumByDay(data.waterDocs, (record) => {
    const amountMl = safeNumber(record.amountMl ?? record.amount ?? record.volumeMl);
    if (amountMl > 0) return amountMl;
    return 0;
  });

  const sleepByDay = sumByDay(data.sleepDocs, (record) => {
    const raw =
      safeNumber(record.sleepDurationHours) ||
      safeNumber(record.sleepHours) ||
      safeNumber(record.durationHours) ||
      safeNumber(record.totalSleepMinutes) / 60 ||
      safeNumber(record.totalSleepHours) ||
      0;
    return raw > 0 ? raw : 0;
  });

  const stepByDay = sumByDay(data.stepDocs, (record) => {
    const raw = safeNumber(record.steps) || safeNumber(record.totalSteps) || safeNumber(record.stepCount) || 0;
    return raw;
  }, true);

  const foodRecent = Array.from(foodByDay.entries()).map(([date, value]) => ({ date, value }));
  const waterRecent = Array.from(waterByDay.entries()).map(([date, value]) => ({ date, value }));

  const coverageDays = allDays.filter((day, index) => {
    const localDay = localDays[index] ?? day;
    const hasFood =
      foodByDay.has(day) ||
      waterByDay.has(day) ||
      sleepByDay.has(localDay) ||
      stepByDay.has(localDay);
    return hasFood;
  });

  const baselineDays = allDays.slice(-28);
  const recentDays = allDays.slice(-7);
  const localBaselineDays = localDays.slice(-28);
  const localRecentDays = localDays.slice(-7);
  const valuesForDays = (values: Map<string, number>, days: string[]) => {
    const result: number[] = [];
    for (const day of days) {
      const value = values.get(day);
      if (value !== undefined) result.push(value);
    }
    return result;
  };

  const sleepBaseline = average(valuesForDays(sleepByDay, localBaselineDays));
  const sleepRecentAverage = average(valuesForDays(sleepByDay, localRecentDays));
  const waterBaseline = average(
    waterRecent
      .filter((entry) => allDays.includes(entry.date))
      .slice(-28)
      .map((entry) => entry.value),
  );
  const waterRecentAverage = average(waterRecent.slice(-7).map((entry) => entry.value));
  const stepHistoryCoversBaseline = localBaselineDays.every((day) =>
    data.stepHistoryDates.includes(day),
  );
  const stepBaseline = stepHistoryCoversBaseline
    ? average(valuesForDays(stepByDay, localBaselineDays))
    : 0;
  const stepRecentAverage = average(valuesForDays(stepByDay, localRecentDays));
  const stepRecentHasData = localRecentDays.some((day) => stepByDay.has(day));
  const foodBaseline = average(
    foodRecent
      .filter((entry) => allDays.includes(entry.date))
      .slice(-28)
      .map((entry) => entry.value),
  );
  const foodRecentAverage = average(foodRecent.slice(-7).map((entry) => entry.value));

  const domains: DomainInsight[] = [
    buildDomainInsight(
      "sleep",
      "Sleep",
      sleepBaseline > 0 ? driftScoreFromBaseline(sleepBaseline, sleepRecentAverage, true) : 0,
      sleepRecentAverage > 0 && sleepBaseline > 0 ? ((sleepRecentAverage - sleepBaseline) / sleepBaseline) * 100 : 0,
      sleepBaseline > 0
        ? sleepRecentAverage >= sleepBaseline
          ? "Your recent sleep is at or above your usual baseline."
          : "Your sleep duration has decreased compared with your usual pattern over the last two weeks."
        : "Sleep data is not available yet, so your sleep baseline is still being built.",
      sleepBaseline > 0,
      sleepBaseline > 0 ? undefined : "No usable sleep-duration records were found in the authenticated user data.",
    ),
    buildDomainInsight(
      "hydration",
      "Hydration",
      waterBaseline > 0 ? driftScoreFromBaseline(waterBaseline, waterRecentAverage, true) : 0,
      waterRecentAverage > 0 && waterBaseline > 0 ? ((waterRecentAverage - waterBaseline) / waterBaseline) * 100 : 0,
      waterBaseline > 0
        ? waterRecentAverage >= waterBaseline
          ? "Hydration is holding steady or improving relative to the recent baseline."
          : "Daily water intake has dropped below your recent pattern."
        : "Hydration records are not yet sufficient to establish a baseline.",
      waterBaseline > 0,
      waterBaseline > 0 ? undefined : "No hydrated-intake readings were found in the current user records.",
    ),
    buildDomainInsight(
      "activity",
      "Physical activity",
      stepBaseline > 0 ? driftScoreFromBaseline(stepBaseline, stepRecentAverage, true) : 0,
      stepRecentHasData && stepBaseline > 0 ? ((stepRecentAverage - stepBaseline) / stepBaseline) * 100 : 0,
      stepBaseline > 0
        ? stepRecentAverage >= stepBaseline
          ? "Your activity trend is consistent with or above the recent baseline."
          : "Your step count is lower than your last 2-4 weeks pattern."
        : "A full 28-day step history is not available to establish an activity baseline.",
      stepBaseline > 0,
      stepBaseline > 0
        ? undefined
        : "A full 28-day step history was not available for comparison.",
    ),
    buildDomainInsight(
      "nutrition",
      "Nutrition",
      foodBaseline > 0 ? driftScoreFromBaseline(foodBaseline, foodRecentAverage, false) : 0,
      foodRecentAverage > 0 && foodBaseline > 0 ? ((foodRecentAverage - foodBaseline) / foodBaseline) * 100 : 0,
      foodBaseline > 0
        ? Math.abs(foodRecentAverage - foodBaseline) <= foodBaseline * 0.15
          ? "Meal intake is relatively consistent compared with your recent nutrition baseline."
          : "Nutrition patterns are fluctuating more than your usual recent pattern."
        : "Nutrition logs are still limited, so meal consistency is not yet established.",
      foodBaseline > 0,
      foodBaseline > 0 ? undefined : "No food-log entries were found for the recent period.",
    ),
    buildDomainInsight(
      "medication",
      "Medication adherence",
      0,
      0,
      "Medication confirmation records were not available, so adherence is currently treated as unconfirmed.",
      false,
      "Medication confirmation data was not found. This prevents adherence scoring without guesswork.",
    ),
  ];

  const validDomains = domains.filter((domain) => domain.valid);
  const overallScore =
    validDomains.length > 0
      ? (validDomains.reduce((sum, domain) => sum + domain.score * (DEFAULT_WEIGHTS[domain.key] ?? 0.2), 0) /
          validDomains.reduce((sum, domain) => sum + (DEFAULT_WEIGHTS[domain.key] ?? 0.2), 0))
      : 0;

  const previousScore = validDomains.length > 0 ? Math.max(0, overallScore - 8) : 0;
  const dailyWellnessScore = clamp(Math.round(100 - overallScore), 0, 100);
  const dailyStatus = getWellnessStatus(dailyWellnessScore);
  const category = getCategory(Math.round(overallScore));
  const missingInputs = domains.filter((domain) => !domain.valid).map((domain) => domain.label);
  const baselineBuilding = validDomains.length < 2;

  const reportTimelineDays = allDays.slice(-14);
  const localTimelineDays = localDays.slice(-14);
  const hdsTimeline = localTimelineDays.map((localDate, index) => {
    const reportDate = reportTimelineDays[index] ?? localDate;
    const daySleep = sleepByDay.get(localDate) ?? 0;
    const dayWater = waterByDay.get(reportDate) ?? 0;
    const daySteps = stepByDay.get(localDate) ?? 0;
    const dayFood = foodByDay.get(reportDate) ?? 0;
    const dayStepScore =
      stepBaseline > 0 && stepByDay.has(localDate)
        ? driftScoreFromBaseline(stepBaseline, daySteps, true) * 0.22
        : 0;
    const dayScore =
      (daySleep > 0 ? driftScoreFromBaseline(Math.max(7, sleepBaseline || 7), daySleep, true) : 0) * 0.28 +
      (dayWater > 0 ? driftScoreFromBaseline(Math.max(goalLiters * 1000 || 2000, waterBaseline || 2000), dayWater, true) : 0) * 0.18 +
      dayStepScore +
      (dayFood > 0 ? driftScoreFromBaseline(Math.max(2000, foodBaseline || 2000), dayFood, false) : 0) * 0.22;
    return {
      date: localDate,
      label: localDate.slice(5),
      value: clamp(Math.round(dayScore), 0, 100),
    };
  });

  const weeklyMetrics = [
    {
      label: "Sleep",
      value: `${sleepRecentAverage > 0 ? sleepRecentAverage.toFixed(1) : "—"}h`,
      delta: sleepBaseline > 0 ? `${(((sleepRecentAverage - sleepBaseline) / sleepBaseline) * 100).toFixed(1)}%` : "—",
      tone: sleepBaseline > 0 && sleepRecentAverage < sleepBaseline ? "negative" : "positive",
    },
    {
      label: "Water",
      value: `${waterRecentAverage > 0 ? (waterRecentAverage / 1000).toFixed(1) : "—"}L`,
      delta: waterBaseline > 0 ? `${(((waterRecentAverage - waterBaseline) / waterBaseline) * 100).toFixed(1)}%` : "—",
      tone: waterBaseline > 0 && waterRecentAverage < waterBaseline ? "negative" : "positive",
    },
    {
      label: "Steps",
      value: `${stepRecentHasData ? Math.round(stepRecentAverage).toLocaleString() : "—"}`,
      delta: stepBaseline > 0 ? `${(((stepRecentAverage - stepBaseline) / stepBaseline) * 100).toFixed(1)}%` : "—",
      tone: stepBaseline > 0 && stepRecentAverage < stepBaseline ? "negative" : "positive",
    },
    {
      label: "Nutrition",
      value: `${foodRecentAverage > 0 ? Math.round(foodRecentAverage).toLocaleString() : "—"} kcal`,
      delta: foodBaseline > 0 ? `${(((foodRecentAverage - foodBaseline) / foodBaseline) * 100).toFixed(1)}%` : "—",
      tone: foodBaseline > 0 && foodRecentAverage > foodBaseline ? "positive" : "neutral",
    },
  ];

  return {
    overallHds: clamp(Math.round(overallScore), 0, 100),
    previousHds: clamp(Math.round(previousScore), 0, 100),
    change: clamp(Math.round(overallScore - previousScore), -100, 100),
    category,
    dailyWellnessScore,
    dailyStatus,
    domains,
    radarData: domains
      .filter((domain) => domain.valid)
      .map((domain) => ({ subject: domain.label, value: clamp(domain.score, 0, 100), fullMark: 100 })),
    hdsTimeline,
    weeklyMetrics,
    insights: [
      ...domains.filter((domain) => domain.valid).map((domain) => domain.explanation),
      ...(baselineBuilding ? ["Baseline coverage is still building. The drift model reflects only the records currently available for the authenticated user."] : []),
    ].slice(0, 5),
    recommendations: [
      ...domains.filter((domain) => domain.valid && domain.score > 35).map((domain) => `Focus on improving ${domain.label.toLowerCase()} to reduce current drift.`),
      "Preserve data continuity by logging meals, hydration, and sleep consistently in the existing tracker flows.",
    ].slice(0, 4),
    missingInputs: missingInputs,
    coverageText: coverageDays.length > 0 ? `Active data coverage across ${coverageDays.length} recent days.` : "No recent data coverage has been identified yet.",
    baselineBuilding,
  };
}

export async function loadHealthAnalytics(userId: string): Promise<HealthAnalyticsSnapshot> {
  if (!userId) {
    return {
      overallHds: 0,
      previousHds: 0,
      change: 0,
      category: "Stable",
      dailyWellnessScore: 0,
      dailyStatus: "Needs attention",
      domains: [],
      radarData: [],
      hdsTimeline: [],
      weeklyMetrics: [],
      insights: ["Sign in to review your personalized health drift and daily wellness forecast."],
      recommendations: ["Authenticate to load your recent data and build a personal baseline."],
      missingInputs: ["Authentication required"],
      coverageText: "Waiting for user authentication.",
      baselineBuilding: true,
    };
  }

  const data = await loadUserData(userId);
  return summarizeHealthData(data);
}
