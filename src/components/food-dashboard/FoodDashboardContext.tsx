import * as React from "react";
import { collection, doc, getDocs, serverTimestamp, setDoc, type Timestamp } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useAuth } from "@/lib/auth-context";

export type RecognitionNutrition = {
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
  sugar: number;
  sodium: number;
  isEstimate: boolean;
};

export type FoodRecognition = {
  success: boolean;
  isFood: boolean;
  dishName: string;
  hindiName?: string;
  regionalCuisine: string;
  mealCategory: "Breakfast" | "Lunch" | "Dinner" | "Snacks";
  confidence: number;
  referencePortion: string;
  description: string;
  healthInsights: string;
  detectedComponents: string[];
  detectedItems?: Array<{ name: string; description: string; approxCalories?: number }>;
  nutrition: RecognitionNutrition;
};

export type FoodEntry = {
  id: string;
  uid: string;
  foodName: string;
  servingSize: string;
  servingQty: number;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
  sugar: number;
  sodium: number;
  mealType: string;
  date: string;
  timestamp: Date;
  confidence: number;
  regionalCuisine?: string;
  detectedComponents?: string[];
  notes?: string;
};

type FoodDashboardContextValue = {
  entries: FoodEntry[];
  entriesLoading: boolean;
  entriesError: string | null;
  selectedImage: string | null;
  recognition: FoodRecognition | null;
  isRecognizing: boolean;
  recognitionError: string | null;
  saveError: string | null;
  recognize: (image: string, mimeType: string) => Promise<void>;
  clearRecognition: () => void;
  saveRecognition: (mealType: string, notes: string) => Promise<void>;
  refreshEntries: () => Promise<void>;
};

const FoodDashboardContext = React.createContext<FoodDashboardContextValue | null>(null);

const API_BASE_URL =
  import.meta.env.MODE === "android"
    ? "https://tanstack-start-app.health-drift-ai.workers.dev"
    : "";

function toDate(value: unknown): Date {
  if (value && typeof value === "object" && "toDate" in value && typeof value.toDate === "function") {
    return (value as Timestamp).toDate();
  }
  if (value instanceof Date) return value;
  if (typeof value === "string" || typeof value === "number") return new Date(value);
  return new Date(0);
}

export function FoodDashboardProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const [entries, setEntries] = React.useState<FoodEntry[]>([]);
  const [entriesLoading, setEntriesLoading] = React.useState(true);
  const [entriesError, setEntriesError] = React.useState<string | null>(null);
  const [selectedImage, setSelectedImage] = React.useState<string | null>(null);
  const [recognition, setRecognition] = React.useState<FoodRecognition | null>(null);
  const [isRecognizing, setIsRecognizing] = React.useState(false);
  const [recognitionError, setRecognitionError] = React.useState<string | null>(null);
  const [saveError, setSaveError] = React.useState<string | null>(null);

  const refreshEntries = React.useCallback(async () => {
    if (!user) return;
    setEntriesLoading(true);
    setEntriesError(null);
    try {
      const snapshot = await getDocs(collection(db, "food_logs", user.uid, "entries"));
      const next = snapshot.docs.map((item) => {
        const data = item.data();
        return {
          id: item.id,
          uid: String(data.uid ?? user.uid),
          foodName: String(data.foodName ?? "Food entry"),
          servingSize: String(data.servingSize ?? "1 serving"),
          servingQty: Number(data.servingQty ?? 1),
          calories: Number(data.calories ?? 0),
          protein: Number(data.protein ?? 0),
          carbs: Number(data.carbs ?? 0),
          fat: Number(data.fat ?? 0),
          fiber: Number(data.fiber ?? 0),
          sugar: Number(data.sugar ?? 0),
          sodium: Number(data.sodium ?? 0),
          mealType: String(data.mealType ?? "Other"),
          date: String(data.date ?? ""),
          timestamp: toDate(data.timestamp ?? data.date),
          confidence: Number(data.confidence ?? 0),
          regionalCuisine: typeof data.regionalCuisine === "string" ? data.regionalCuisine : undefined,
          detectedComponents: Array.isArray(data.detectedComponents) ? data.detectedComponents.map(String) : undefined,
          notes: typeof data.notes === "string" ? data.notes : undefined,
        };
      });
      next.sort((a, b) => b.timestamp.getTime() - a.timestamp.getTime());
      setEntries(next);
    } catch (error) {
      console.error("Unable to load food entries:", error);
      setEntriesError("Food history could not be loaded. Please try again.");
    } finally {
      setEntriesLoading(false);
    }
  }, [user]);

  React.useEffect(() => {
    void refreshEntries();
  }, [refreshEntries]);

  const recognize = React.useCallback(async (image: string, mimeType: string) => {
    if (!user) return;
    setSelectedImage(image);
    setIsRecognizing(true);
    setRecognitionError(null);
    setRecognition(null);
    try {
      const token = await user.getIdToken();
      const response = await fetch(`${API_BASE_URL}/api/recognize-food`, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
        body: JSON.stringify({ imageBase64: image, mimeType }),
      });
      const data = (await response.json()) as FoodRecognition & { error?: string };
      if (!response.ok || !data.success) throw new Error(data.error ?? "Recognition failed.");
      setRecognition(data);
    } catch (error) {
      console.error("Food recognition request failed:", error);
      setRecognitionError(error instanceof Error ? error.message : "Recognition failed. Please try again.");
    } finally {
      setIsRecognizing(false);
    }
  }, [user]);

  const clearRecognition = React.useCallback(() => {
    setSelectedImage(null);
    setRecognition(null);
    setRecognitionError(null);
    setSaveError(null);
  }, []);

  const saveRecognition = React.useCallback(async (mealType: string, notes: string) => {
    if (!user || !recognition) return;
    setSaveError(null);
    try {
      const entryRef = doc(collection(db, "food_logs", user.uid, "entries"));
      const now = new Date();
      await setDoc(entryRef, {
        uid: user.uid,
        foodName: recognition.dishName,
        servingSize: recognition.referencePortion || "1 serving",
        servingQty: 1,
        calories: recognition.nutrition.calories,
        protein: recognition.nutrition.protein,
        carbs: recognition.nutrition.carbs,
        fat: recognition.nutrition.fat,
        fiber: recognition.nutrition.fiber,
        sugar: recognition.nutrition.sugar,
        sodium: recognition.nutrition.sodium,
        mealType,
        date: now.toISOString().slice(0, 10),
        timestamp: serverTimestamp(),
        confidence: recognition.confidence,
        regionalCuisine: recognition.regionalCuisine,
        detectedComponents: recognition.detectedComponents,
        detectedItems: recognition.detectedItems ?? [],
        notes: notes.trim(),
      });
      await refreshEntries();
      clearRecognition();
    } catch (error) {
      console.error("Unable to save food entry:", error);
      setSaveError("The meal could not be saved. Please try again.");
      throw error;
    }
  }, [clearRecognition, recognition, refreshEntries, user]);

  const value = React.useMemo(() => ({
    entries, entriesLoading, entriesError, selectedImage, recognition, isRecognizing,
    recognitionError, saveError, recognize, clearRecognition, saveRecognition, refreshEntries,
  }), [clearRecognition, entries, entriesError, entriesLoading, isRecognizing, recognition,
    recognitionError, refreshEntries, recognize, saveError, saveRecognition, selectedImage]);

  return <FoodDashboardContext.Provider value={value}>{children}</FoodDashboardContext.Provider>;
}

export function useFoodDashboard() {
  const context = React.useContext(FoodDashboardContext);
  if (!context) throw new Error("useFoodDashboard must be used within FoodDashboardProvider");
  return context;
}
