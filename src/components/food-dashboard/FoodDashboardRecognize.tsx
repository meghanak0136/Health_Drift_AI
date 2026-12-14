import * as React from "react";
import { Camera, Check, ImagePlus, RotateCcw, Sparkles, X } from "lucide-react";
import { AuroraBackground } from "@/components/fx/AuroraBackground";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { useFoodDashboard } from "./FoodDashboardContext";

const MAX_IMAGE_SIZE = 10 * 1024 * 1024;
const mealTypes = ["Breakfast", "Lunch", "Dinner", "Evening Snack"];

export function FoodDashboardRecognize() {
  const galleryInputRef = React.useRef<HTMLInputElement | null>(null);
  const cameraInputRef = React.useRef<HTMLInputElement | null>(null);
  const { selectedImage, recognition, isRecognizing, recognitionError, saveError, recognize, clearRecognition, saveRecognition } =
    useFoodDashboard();
  const [imageName, setImageName] = React.useState<string | null>(null);
  const [mimeType, setMimeType] = React.useState("image/jpeg");
  const [imageError, setImageError] = React.useState<string | null>(null);
  const [mealType, setMealType] = React.useState("Breakfast");
  const [notes, setNotes] = React.useState("");
  const [isSaving, setIsSaving] = React.useState(false);

  const handleImageSelected = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setImageError(null);
    if (!file.type.startsWith("image/")) {
      setImageError("Please choose an image file.");
      return;
    }
    if (file.size > MAX_IMAGE_SIZE) {
      setImageError("Image must be 10 MB or smaller.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== "string") {
        setImageError("Could not read this image. Please choose another file.");
        return;
      }
      clearRecognition();
      setImageName(file.name);
      setMimeType(file.type || "image/jpeg");
      void recognize(reader.result, file.type || "image/jpeg");
    };
    reader.onerror = () => setImageError("Could not read this image. Please choose another file.");
    reader.readAsDataURL(file);
  };

  const handleSave = async () => {
    setIsSaving(true);
    try {
      await saveRecognition(mealType, notes);
      setImageName(null);
      setNotes("");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="relative min-h-full overflow-hidden px-4 py-6 sm:px-6 sm:py-8">
      <AuroraBackground />
      <div className="relative z-10 mx-auto max-w-3xl">
        <Card className="glass-strong border-primary/20 bg-white/[0.03]">
          <CardHeader>
            <div className="mb-2 grid h-12 w-12 place-items-center rounded-2xl bg-gradient-to-tr from-primary to-violet-500 text-primary-foreground shadow-lg">
              <Camera aria-hidden="true" className="h-6 w-6" />
            </div>
            <CardTitle className="font-display text-2xl">{recognition ? "Review recognition" : "Recognize your food"}</CardTitle>
            <p className="text-sm text-muted-foreground">Capture or upload a meal to discover its estimated nutrition.</p>
          </CardHeader>
          <CardContent>
            {selectedImage ? (
              <div className="overflow-hidden rounded-2xl border border-primary/30 bg-black/20">
                <div className="relative aspect-video max-h-[28rem] bg-black">
                  <img src={selectedImage} alt={`Selected food image: ${imageName ?? "food"}`} className="h-full w-full object-contain" />
                  <button type="button" onClick={() => { clearRecognition(); setImageName(null); }} aria-label="Remove selected image"
                    className="absolute right-3 top-3 grid h-9 w-9 place-items-center rounded-full bg-black/70 text-white hover:bg-black">
                    <X aria-hidden="true" className="h-5 w-5" />
                  </button>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3 p-4">
                  <p className="min-w-0 truncate text-xs text-muted-foreground">{imageName}</p>
                  <Button type="button" variant="outline" size="sm" onClick={() => galleryInputRef.current?.click()}>
                    <RotateCcw aria-hidden="true" /> Choose another
                  </Button>
                </div>
              </div>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                <button type="button" onClick={() => galleryInputRef.current?.click()} className="group flex min-h-52 flex-col items-center justify-center rounded-2xl border border-dashed border-primary/30 bg-primary/[0.04] p-6 text-center hover:bg-primary/[0.08]">
                  <ImagePlus aria-hidden="true" className="mb-4 h-10 w-10 text-primary" /><span className="font-semibold">Choose from gallery</span>
                  <span className="mt-2 text-xs text-muted-foreground">JPG, PNG, WEBP up to 10 MB</span>
                </button>
                <button type="button" onClick={() => cameraInputRef.current?.click()} className="group flex min-h-52 flex-col items-center justify-center rounded-2xl border border-dashed border-violet-400/30 bg-violet-400/[0.04] p-6 text-center hover:bg-violet-400/[0.08]">
                  <Camera aria-hidden="true" className="mb-4 h-10 w-10 text-violet-300" /><span className="font-semibold">Use camera</span>
                  <span className="mt-2 text-xs text-muted-foreground">Capture a meal with your device</span>
                </button>
              </div>
            )}
            <input ref={galleryInputRef} className="sr-only" type="file" accept="image/*" onChange={handleImageSelected} />
            <input ref={cameraInputRef} className="sr-only" type="file" accept="image/*" capture="environment" onChange={handleImageSelected} />
            {(imageError || recognitionError) && <p role="alert" className="mt-3 rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-xs text-red-200">{imageError ?? recognitionError}</p>}
            {isRecognizing && <p className="mt-4 rounded-xl border border-primary/20 bg-primary/5 p-4 text-sm text-primary">Analyzing your food image securely...</p>}
            {recognition && !isRecognizing && (
              <div className="mt-5 space-y-4">
                <div className="rounded-2xl border border-primary/20 bg-primary/5 p-4">
                  <div className="flex items-start justify-between gap-3"><div><h2 className="font-display text-xl font-bold">{recognition.dishName}</h2><p className="text-xs text-muted-foreground">{recognition.regionalCuisine} · {recognition.referencePortion}</p></div><span className="rounded-full bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">{Math.round(recognition.confidence * 100)}% confidence</span></div>
                  <p className="mt-3 text-sm text-muted-foreground">{recognition.description}</p>
                </div>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  {[
                    ["Calories", `${recognition.nutrition.calories} kcal`], ["Protein", `${recognition.nutrition.protein} g`],
                    ["Carbs", `${recognition.nutrition.carbs} g`], ["Fat", `${recognition.nutrition.fat} g`],
                    ["Fiber", `${recognition.nutrition.fiber} g`], ["Sugar", `${recognition.nutrition.sugar} g`], ["Sodium", `${recognition.nutrition.sodium} mg`],
                  ].map(([label, value]) => <div key={label} className="rounded-xl border border-white/10 bg-white/[0.03] p-3"><p className="text-[11px] text-muted-foreground">{label}</p><p className="mt-1 font-semibold">{value}</p></div>)}
                </div>
                {recognition.detectedComponents.length > 0 && <p className="text-xs text-muted-foreground">Detected: {recognition.detectedComponents.join(", ")}</p>}
                <div className="rounded-2xl border border-violet-400/20 bg-violet-400/5 p-4"><p className="text-xs font-semibold text-violet-200">Health insight</p><p className="mt-2 text-sm text-muted-foreground">{recognition.healthInsights}</p></div>
                <div className="space-y-3 rounded-2xl border border-white/10 p-4">
                  <p className="text-sm font-semibold">Choose meal type</p>
                  <div className="grid grid-cols-2 gap-2">{mealTypes.map((option) => <button key={option} type="button" onClick={() => setMealType(option)} className={`rounded-xl border p-3 text-sm ${mealType === option ? "border-primary bg-primary/10 text-primary" : "border-white/10 text-muted-foreground"}`}><Check className={`mr-1 inline h-4 w-4 ${mealType === option ? "visible" : "invisible"}`} />{option}</button>)}</div>
                  <textarea rows={2} value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="Optional notes..." className="w-full rounded-xl border border-white/10 bg-black/10 p-3 text-sm outline-none focus:border-primary" />
                  {saveError && <p role="alert" className="text-xs text-red-200">{saveError}</p>}
                  <Button className="w-full" onClick={() => void handleSave()} disabled={isSaving}><Check />{isSaving ? "Saving meal..." : "Save and Continue"}</Button>
                </div>
              </div>
            )}
            {!recognition && !isRecognizing && <div className="mt-5 flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.03] p-3 text-xs text-muted-foreground"><Sparkles className="h-4 w-4 shrink-0 text-primary" />Nutrition values are estimates and should not be treated as medical advice.</div>}
            {selectedImage && !recognition && !isRecognizing && <Button className="mt-5 w-full" onClick={() => void recognize(selectedImage, mimeType)}>Analyze image</Button>}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
