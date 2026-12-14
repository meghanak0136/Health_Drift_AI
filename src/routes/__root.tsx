import * as React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useNavigate,
  useRouter,
  useRouterState,
  HeadContent,
  Scripts,
} from "@tanstack/react-router";
import { Capacitor, registerPlugin } from "@capacitor/core";
import { App } from "@capacitor/app";

import appCss from "../styles.css?url";
import {
  getHistoryEntryKey,
  saveDashboardScrollPosition,
} from "@/lib/dashboard-scroll-restoration";
import { logScrollDiagnostic } from "@/lib/scroll-diagnostics";
import { Toaster } from "@/components/ui/sonner";

interface WaterReminderNavigationPlugin {
  hasPendingWaterReminderAction(): Promise<{ pending: boolean }>;
}

interface MedicationReminderNavigationPlugin {
  hasPendingActions(): Promise<{ pending: boolean }>;
}

const waterReminderNavigationPlugin =
  registerPlugin<WaterReminderNavigationPlugin>("WaterReminder");
const medicationReminderNavigationPlugin =
  registerPlugin<MedicationReminderNavigationPlugin>("MedicationReminders");

function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">Page not found</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          The page you're looking for doesn't exist or has been moved.
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Go home
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: { error: Error; reset: () => void }) {
  console.error(error);
  const router = useRouter();

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          This page didn't load
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Something went wrong on our end. You can try refreshing or head back home.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Try again
          </button>
          <a
            href="/"
            className="inline-flex items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent"
          >
            Go home
          </a>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "HealthDrift AI" },
      {
        name: "description",
        content:
          "Comprehensive metabolic drift and health intelligence monitoring platform with real-time biometric tracking, sleep, hydration, and nutrition analytics.",
      },
      { name: "author", content: "HealthDrift AI" },
      { property: "og:title", content: "HealthDrift AI" },
      {
        property: "og:description",
        content:
          "Comprehensive metabolic drift and health intelligence monitoring platform with real-time biometric tracking, sleep, hydration, and nutrition analytics.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:site", content: "@HealthDriftAI" },
    ],
    links: [
      { rel: "stylesheet", href: appCss },
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@300;400;500;600;700&family=Inter:wght@300;400;500;600&family=JetBrains+Mono:wght@400;500&display=swap",
      },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  const navigate = useNavigate();
  const router = useRouter();
  const pathname = useRouterState({ select: (state) => state.location.pathname });

  React.useEffect(
    () =>
      router.subscribe("onBeforeLoad", ({ fromLocation, toLocation }) => {
        if (fromLocation?.pathname !== "/dashboard" || toLocation.pathname === "/dashboard") {
          return;
        }

        const historyKey = getHistoryEntryKey(fromLocation.state);
        if (historyKey) {
          const savedScrollY = window.scrollY;
          saveDashboardScrollPosition(historyKey, savedScrollY);
          logScrollDiagnostic("dashboard-scroll-saved", {
            fromPath: fromLocation.pathname,
            toPath: toLocation.pathname,
            historyKey,
            savedScrollY,
          });
        }
      }),
    [router],
  );

  React.useEffect(() => {
    if (!import.meta.env.DEV) return;

    const unsubscribe = [
      router.subscribe("onBeforeLoad", ({ fromLocation, toLocation }) => {
        logScrollDiagnostic("router-onBeforeLoad", {
          fromPath: fromLocation?.pathname,
          toPath: toLocation.pathname,
        });
      }),
      router.subscribe("onBeforeNavigate", ({ fromLocation, toLocation }) => {
        logScrollDiagnostic("router-onBeforeNavigate", {
          fromPath: fromLocation?.pathname,
          toPath: toLocation.pathname,
        });
      }),
      router.subscribe("onResolved", ({ fromLocation, toLocation }) => {
        logScrollDiagnostic("router-onResolved", {
          fromPath: fromLocation?.pathname,
          toPath: toLocation.pathname,
        });
      }),
      router.subscribe("onRendered", ({ fromLocation, toLocation }) => {
        logScrollDiagnostic("router-onRendered", {
          fromPath: fromLocation?.pathname,
          toPath: toLocation.pathname,
        });
      }),
    ];

    return () => unsubscribe.forEach((removeListener) => removeListener());
  }, [router]);

  React.useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;

    let active = true;
    let removeListener: (() => void) | undefined;

    void App.addListener("backButton", () => {
      if (router.history.canGoBack()) {
        router.history.back();
      } else {
        void App.exitApp().catch((error: unknown) => {
          console.error("Unable to exit the app from Android back navigation", error);
        });
      }
    })
      .then((listener) => {
        if (active) {
          removeListener = () => {
            void listener.remove().catch((error: unknown) => {
              console.error("Unable to remove Android back button listener", error);
            });
          };
        } else {
          void listener.remove().catch((error: unknown) => {
            console.error("Unable to remove Android back button listener", error);
          });
        }
      })
      .catch((error: unknown) => {
        console.error("Unable to register Android back button listener", error);
      });

    return () => {
      active = false;
      removeListener?.();
    };
  }, [router]);

  React.useEffect(() => {
    if (!Capacitor.isNativePlatform() || !Capacitor.isPluginAvailable("WaterReminder")) {
      return;
    }

    let active = true;
    const checkPendingAction = async () => {
      try {
        const { pending } = await waterReminderNavigationPlugin.hasPendingWaterReminderAction();
        if (active && pending && pathname !== "/water-dashboard" && pathname !== "/profile") {
          await navigate({ to: "/water-dashboard" });
        }
      } catch (error) {
        console.error("Unable to check for pending water reminder actions", error);
      }
    };

    void checkPendingAction();
    const interval = window.setInterval(() => {
      void checkPendingAction();
    }, 3_000);

    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, [navigate, pathname]);

  React.useEffect(() => {
    if (
      !Capacitor.isNativePlatform() ||
      !Capacitor.isPluginAvailable("MedicationReminders") ||
      pathname === "/medication-dashboard" ||
      pathname === "/profile"
    ) {
      return;
    }

    let active = true;
    const checkPendingAction = async () => {
      try {
        const { pending } = await medicationReminderNavigationPlugin.hasPendingActions();
        if (active && pending) await navigate({ to: "/medication-dashboard" });
      } catch (error) {
        console.error("Unable to check for pending medication reminder actions", error);
      }
    };

    void checkPendingAction();
    const interval = window.setInterval(() => void checkPendingAction(), 3_000);
    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, [navigate, pathname]);

  return (
    <QueryClientProvider client={queryClient}>
      <Outlet />
      <Toaster />
    </QueryClientProvider>
  );
}
