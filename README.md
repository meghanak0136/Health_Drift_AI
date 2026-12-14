# Health Drift AI

![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)
![Firebase](https://img.shields.io/badge/Firebase-12-FFCA28?logo=firebase&logoColor=black)
![Capacitor](https://img.shields.io/badge/Capacitor-8-119EFF?logo=capacitor&logoColor=white)
![Platform](https://img.shields.io/badge/Platform-Web%20%7C%20Android-3C873A)

Health Drift AI is a wellness-tracking application that brings together activity, sleep, nutrition, hydration, and medication workflows in one account-based dashboard. It combines a React web application with an Android app packaged using Capacitor, Firebase Authentication and Firestore, Android-native tracking/reminder plugins, and server-side AI integrations for food-image recognition and a wellness assistant.

The scores and generated responses are informational wellness features. They are not medical diagnoses, clinical assessments, or validated predictions of future health outcomes.

## Table of contents

- [Overview](#overview)
- [Objectives](#objectives)
- [Features](#features)
- [Technology stack](#technology-stack)
- [System architecture](#system-architecture)
- [Health data collection and processing](#health-data-collection-and-processing)
- [Health Drift Score and daily wellness value](#health-drift-score-and-daily-wellness-value)
- [Machine learning and explainability status](#machine-learning-and-explainability-status)
- [Authentication and Firebase data flow](#authentication-and-firebase-data-flow)
- [Android and Capacitor architecture](#android-and-capacitor-architecture)
- [Project structure](#project-structure)
- [Installation and local development](#installation-and-local-development)
- [Android build](#android-build)
- [Environment configuration](#environment-configuration)
- [Privacy and security](#privacy-and-security)
- [Testing and verification](#testing-and-verification)
- [Future enhancements](#future-enhancements)
- [Acknowledgements](#acknowledgements)
- [License](#license)

## Overview

Health habits are often recorded in separate places, making it difficult to review recent patterns together. This project provides a single interface for logging everyday wellness information, viewing available device-derived activity and sleep history, and reviewing changes relative to a user's own recent records.

### Objectives

- Provide a single dashboard for supported wellness tracking workflows.
- Make available records and missing data visible rather than silently treating missing values as measured values.
- Offer an account-based experience with user-scoped Firebase data access.
- Support Android-specific step tracking, sleep tracking, and reminders through native Capacitor plugins.
- Keep server-side AI provider credentials out of browser-facing configuration.

## Features

| Area | Current implementation |
| --- | --- |
| Steps | Android step-sensor integration with a native tracking service and local daily history. The web dashboard can read the native history through Capacitor. |
| Sleep | Android sleep tracking with local history. Sleep duration is estimated using a heuristic involving bedtime proximity, phone inactivity, and movement; it is not clinical sleep staging. |
| Food | Meal logging and food-image recognition through a server endpoint that calls Groq. Image recognition and nutrition values are estimates and may be incorrect. |
| Water | Water-intake logging, progress toward the user's configured goal, and Android reminders scheduled with WorkManager. Reminder actions can create water logs. |
| Medication reminders | Medication schedules are stored in Firestore and synchronized with native Android alarms and notifications. Reminder actions support taking or snoozing a reminder. |
| Activities | Interactive routes include Nutrition Sudoku, Hypertension Maze, Sit Challenge, and Stroop Test. These are app activities, not clinically validated assessments. |
| Health Score | A deterministic, baseline-based Health Drift Score (HDS) is calculated from available wellness domains. It is not produced by a trained machine-learning model. |
| Daily Prediction | The dashboard's daily wellness value is derived from the current HDS (`100 - HDS`). Despite the UI label, it is not a forecast of future health or disease risk. |
| Weekly report | Dashboard metrics compare recent sleep, water, steps, and nutrition records with available baselines. The dashboard also displays a 14-day chart derived from daily records. |
| AI Assistant | An authenticated wellness assistant sends a user-scoped health context and prompt to a server endpoint backed by Gemini. Responses can be incomplete or inaccurate and are not medical advice. |
| SOS | An SOS workflow or emergency action is not implemented. Profile emergency-contact information, where present, is not an SOS service. |

## Technology stack

| Layer | Technologies |
| --- | --- |
| Web client | React 19, TypeScript, TanStack Start and Router, Vite |
| Styling and UI | Tailwind CSS 4, shared UI components, Lucide icons, Framer Motion |
| Data visualization | Recharts |
| Authentication and database | Firebase Authentication and Cloud Firestore |
| Server runtime and deployment tooling | TanStack Start server entry, Cloudflare Vite plugin, Wrangler |
| AI services | Groq-backed food recognition and Gemini-backed wellness assistant |
| Android | Capacitor 8, Android WebView, Java/Kotlin native plugins |
| Build and quality scripts | npm, ESLint, Prettier, Gradle |

## System architecture

```mermaid
flowchart LR
    Person[User]

    subgraph Client["Health Drift AI client"]
        Web["React and TanStack application"]
        FirebaseSDK["Firebase web SDK"]
        Bridge["Capacitor bridge"]
    end

    subgraph Android["Android device"]
        WebView["Capacitor WebView"]
        Plugins["Native plugins"]
        Sensors["Step sensors and sleep monitoring"]
        Schedulers["AlarmManager and WorkManager"]
        Notifications["Android notifications"]
        LocalData["Local step and sleep history"]
    end

    subgraph Cloud["Cloud services"]
        FirebaseAuth["Firebase Authentication"]
        Firestore["Cloud Firestore"]
        Worker["Server endpoints and Firebase ID-token verifier"]
        Groq["Groq food recognition"]
        Gemini["Gemini wellness assistant"]
    end

    Person --> Web
    WebView --> Web
    Web --> FirebaseSDK
    FirebaseSDK --> FirebaseAuth
    FirebaseSDK --> Firestore
    Web -->|"Authenticated API request"| Worker
    Worker --> Groq
    Worker --> Gemini
    Web --> Bridge
    Bridge --> Plugins
    Plugins --> Sensors
    Sensors --> LocalData
    Plugins --> Schedulers
    Schedulers --> Notifications
    LocalData --> Plugins
    Plugins --> Bridge
    Bridge --> Web
```

The browser-facing Firebase configuration identifies the Firebase client project; it is not a substitute for server credentials. Provider API keys are read by server code and must be configured as server-side environment secrets.

## Health data collection and processing

```mermaid
flowchart TD
    UserActions["User-entered food and water logs, profile goals, and medication schedules"]
    NativeSteps["Android step sensor and native history"]
    NativeSleep["Android sleep heuristic and native history"]
    Firestore["User-scoped Firestore records"]
    Local["Android SharedPreferences history"]
    Loader["Health analytics loader"]
    Windows["Recent records, baseline windows, and coverage checks"]
    Domains["Available domain drift scores"]
    HDS["Weighted Health Drift Score"]
    Dashboard["Dashboard insights, weekly metrics, and 14-day chart"]

    UserActions --> Firestore
    NativeSteps --> Local
    NativeSleep --> Local
    Firestore --> Loader
    Local --> Loader
    Loader --> Windows
    Windows --> Domains
    Domains --> HDS
    HDS --> Dashboard
```

The analytics loader reads the signed-in user's profile, food and water logs, and native step and sleep history when available. It checks the records it can use to establish domain baselines. Missing records are surfaced as missing inputs; they are not treated as evidence of good health. Medication confirmation data is currently unavailable to the HDS calculation, so medication adherence is marked unconfirmed and excluded from the aggregate.

## Health Drift Score and daily wellness value

The implementation in [`src/lib/health-analytics.ts`](./src/lib/health-analytics.ts) is deterministic rule-based analytics:

1. It considers records across a recent 30-day window, using a 28-day baseline window and a 7-day recent window where the relevant records are available.
2. Sleep, hydration, activity, and nutrition have separate domain calculations. Activity baseline scoring requires a full 28 days of step-history coverage.
3. Sleep, hydration, and activity drift increases when the recent value is below its baseline; values at or above baseline produce no downward-drift score for those domains. Nutrition drift is based on the magnitude of deviation from its baseline.
4. Domain values are bounded to the 0-100 range. The aggregate uses these configured weights and renormalizes them across valid domains:

   | Domain | Weight |
   | --- | ---: |
   | Sleep | 0.28 |
   | Hydration | 0.18 |
   | Activity | 0.22 |
   | Nutrition | 0.22 |
   | Medication | 0.10 |

5. Only valid domains contribute to the current aggregate. Medication is presently always marked unconfirmed in this calculation, so its weight is omitted and the remaining valid weights are normalized.
6. The daily wellness value is calculated as `100 - HDS`. The dashboard also presents recent metrics, missing-input information, rule-generated explanations, and recommendations.

The HDS category labels are code-defined score bands, not clinical thresholds. The 14-day chart is derived from available daily records; it is not a set of stored model predictions. The displayed `previousHds` value is currently calculated as the current score minus a fixed 8-point offset (bounded at zero), rather than loaded from a historical HDS snapshot. It should not be interpreted as a measured historical comparison.

## Machine learning and explainability status

The current application does **not** implement Isolation Forest, a trained time-series model, SHAP, or another machine-learning risk-prediction pipeline. The "Daily Prediction" UI value is a transformation of the current rule-based HDS, not a future-risk prediction.

Current transparency comes from the analytics implementation itself: it exposes domain scores, baseline comparisons, rule-generated text, and missing-data indicators. This is not a formal model-explainability method. Any future predictive model would require separate data governance, evaluation, and appropriate validation before its outputs could be described as health-risk predictions.

## Authentication and Firebase data flow

```mermaid
sequenceDiagram
    actor User
    participant App as React client
    participant Auth as Firebase Authentication
    participant DB as Cloud Firestore
    participant API as Server endpoint
    participant AI as AI provider

    User->>App: Sign in with email and password
    App->>Auth: Authenticate
    Auth-->>App: Authenticated user and ID token
    App->>DB: Read/write records scoped to the user's UID
    DB-->>App: Authorized profile and wellness records
    App->>App: Build the selected assistant context
    App->>API: Send prompt/context with Firebase ID token
    API->>API: Verify token signature, issuer, audience, and expiry
    API->>AI: Send request to the configured provider
    AI-->>API: Generated response
    API-->>App: Return response
```

- Authentication uses Firebase email/password sign-in, with email verification in the account flow.
- Authenticated routes use an auth gate. Profile-dependent pages also check for the signed-in user's profile document.
- Firestore access is governed by [`firestore.rules`](./firestore.rules), which scopes protected records to the authenticated user.
- The server exposes `POST /api/recognize-food` and `POST /api/health-assistant`. It verifies Firebase ID tokens and applies request validation and per-user rate limiting before calling the relevant AI provider.
- Food recognition sends the submitted food image to the server for Groq processing. The assistant sends its prompt and selected user health context to the server for Gemini processing.
- Firebase web configuration (`VITE_FIREBASE_*`) is browser-visible client configuration. It must not be treated as a private credential; enforce access through Firebase Security Rules and appropriate project/API restrictions.

## Android and Capacitor architecture

```mermaid
flowchart LR
    UI["React app in Android WebView"]
    Cap["Capacitor bridge"]
    Main["MainActivity plugin registration"]

    Step["StepCounter plugin"]
    Sleep["SleepTracker plugin"]
    Med["MedicationReminders plugin"]
    Water["WaterReminder plugin"]

    StepSensor["Android step sensors and service"]
    SleepEngine["Sleep monitoring and heuristic"]
    MedAlarms["Medication alarms and notification actions"]
    WaterWork["WorkManager reminders and notification actions"]
    Local["SharedPreferences history"]
    Firestore["Firestore medication schedules and logs"]

    UI <--> Cap
    Cap <--> Main
    Main --> Step
    Main --> Sleep
    Main --> Med
    Main --> Water
    Step --> StepSensor
    StepSensor --> Local
    Sleep --> SleepEngine
    SleepEngine --> Local
    Med <--> MedAlarms
    Med <--> Firestore
    Water <--> WaterWork
    Water --> Firestore
```

The Android build packages the web client in a Capacitor WebView and registers four native plugins in `MainActivity`: `StepCounter`, `SleepTracker`, `MedicationReminders`, and `WaterReminder`.

- **Steps:** Android step sensors and a foreground tracking service provide step data; daily history is persisted locally.
- **Sleep:** Native monitoring estimates sleep using a heuristic based on bedtime proximity, inactivity, and movement. Sleep records are stored locally; this is not clinical sleep staging.
- **Medication reminders:** Firestore-backed schedules are synchronized with Android alarms and notifications. Android may require notification and exact-alarm permissions.
- **Water reminders:** WorkManager schedules reminders and notifications. WorkManager execution can be delayed by Android, battery, or system scheduling behavior.

The native plugins described here are Android implementations. This README does not claim equivalent native functionality on iOS or integration with Health Connect, Apple Health, or third-party wearables.

## Project structure

```text
.
├── android/
│   └── app/src/main/java/com/healthdrift/ai/
│       ├── medication/
│       ├── sleep/
│       ├── steps/
│       └── water/
├── backend/
│   └── test_prediction.py
├── src/
│   ├── assets/
│   ├── components/
│   │   ├── auth/
│   │   ├── food-dashboard/
│   │   ├── fx/
│   │   ├── hero/
│   │   ├── nav/
│   │   ├── profile/
│   │   ├── sections/
│   │   └── ui/
│   ├── hooks/
│   ├── lib/
│   ├── routes/
│   ├── router.tsx
│   ├── server.ts
│   ├── start.ts
│   └── styles.css
├── .env.example
├── capacitor.config.ts
├── firebase.json
├── firestore.rules
├── package.json
├── vite.config.ts
└── wrangler.jsonc
```

The `src/routes/` directory contains the landing page, dashboard, profile and tracking pages, AI assistant, and interactive activity routes. `backend/test_prediction.py` is a client for a separately running local prediction API; this repository does not include that API's model implementation.

## Installation and local development

### Prerequisites

- Node.js and npm.
- A Firebase project with Authentication and Cloud Firestore configured.
- Provider credentials for the server-side AI features you intend to use.
- Android Studio and the Android SDK for Android builds.

### Start the web application

```sh
npm install --legacy-peer-deps
```

Create a local environment file from the safe template, then replace the placeholders as described in [Environment configuration](#environment-configuration):

```powershell
Copy-Item .env.example .env
```

Start the development server:

```sh
npm run dev
```

The configured Vite development server listens on port `3000`. To build the web application:

```sh
npm run build
```

Configure Firebase Authentication and Firestore for your own project before using account-based features. Review the Firestore rules and provider requirements before deploying.

## Android build

From the project root, build the Android-targeted web assets, synchronize Capacitor, and assemble a debug APK:

```powershell
npm run build:android
npx cap sync android
Set-Location android
.\gradlew.bat assembleDebug
```

On macOS or Linux, use `./gradlew assembleDebug` from the `android/` directory.

The debug APK is written to:

```text
android/app/build/outputs/apk/debug/app-debug.apk
```

Android permissions, device sensor availability, notification permissions, and exact-alarm settings can affect native feature behavior. The debug build is for development and testing, not a production release.

## Environment configuration

The root [`.env.example`](./.env.example) contains variable names with safe placeholders. Copy it to `.env` for local work and replace placeholders with values from your own Firebase and AI provider projects.

| Variable | Purpose | Classification |
| --- | --- | --- |
| `VITE_FIREBASE_API_KEY` | Firebase web application configuration | Public client configuration; not a private secret |
| `VITE_FIREBASE_AUTH_DOMAIN` | Firebase web application configuration | Public client configuration |
| `VITE_FIREBASE_PROJECT_ID` | Firebase web application configuration | Public client configuration |
| `VITE_FIREBASE_STORAGE_BUCKET` | Firebase web application configuration | Public client configuration |
| `VITE_FIREBASE_MESSAGING_SENDER_ID` | Firebase web application configuration | Public client configuration |
| `VITE_FIREBASE_APP_ID` | Firebase web application configuration | Public client configuration |
| `VITE_FIREBASE_MEASUREMENT_ID` | Firebase web application configuration | Public client configuration |
| `FIREBASE_PROJECT_ID` | Server-side Firebase ID-token verification configuration | Project identifier; not a service-account credential |
| `GROQ_API_KEY` | Server-side food-image recognition | Secret; never expose through a `VITE_` variable |
| `GEMINI_API_KEY` | Server-side wellness assistant | Secret; never expose through a `VITE_` variable |
| `GEMINI_MODEL` | Server-side assistant model selection | Configuration value |

Do not commit `.env`, provider credentials, service-account keys, or other private credentials. For deployment, configure server-side secrets using the hosting platform's secret-management mechanism. Never place provider keys in client-side variables or source code.

## Privacy and security

- Health, medication, and profile information is sensitive personal data. Use a dedicated Firebase project and review [`firestore.rules`](./firestore.rules) before deployment.
- The Firebase web API key and related `VITE_FIREBASE_*` values are client configuration, not authorization controls. Protect data with Security Rules and appropriate Firebase/API restrictions.
- Keep Groq and Gemini keys server-side. The API endpoints authenticate requests with Firebase ID tokens and apply request checks, but deployment configuration and operational monitoring remain the deployer's responsibility.
- Food images are sent to the server-side food-recognition provider. Assistant prompts can include selected health context and are sent to the configured language-model provider. Review each provider's terms, retention, and data-processing policies before using real personal data.
- Step and sleep histories are stored locally by the Android plugins using app-local preferences. Do not assume those records are encrypted or synchronized to a cloud backup unless separately verified.
- The app does not claim HIPAA compliance, clinical validation, or suitability for emergency use. It is not a substitute for professional medical advice or emergency services.
- Use synthetic or non-sensitive data when evaluating integrations unless you have an appropriate consent, privacy, and data-handling process.

## Testing and verification

- `package.json` defines `npm run build` and `npm run build:android`; it does not define an `npm test` script.
- `backend/test_prediction.py` exercises a separately running local prediction API; it is not an automated test suite for the application and the corresponding prediction service is not included here.
- In the most recent recorded project validation, `npm run build:android`, `npx cap sync android`, and `.\gradlew.bat assembleDebug` completed successfully and produced a debug APK. Those commands were not rerun as part of this README-only change.
- A successful build verifies compilation and packaging, not the accuracy or clinical validity of health metrics, AI responses, or native sensor estimates.

## Future enhancements

Potential future work, not represented as current functionality:

- Add focused automated tests for analytics, authentication boundaries, server endpoints, and native plugin behavior.
- Persist real historical HDS snapshots and calculate comparisons from measured history rather than a fixed display offset.
- Evaluate health metrics with qualified domain experts and clearly communicate uncertainty and data coverage.
- If predictive modeling is introduced, implement and validate the model pipeline separately, document its training data and limitations, and add appropriate explainability and monitoring.
- Add a user-reviewed SOS workflow only with explicit permissions, safe failure behavior, and clear emergency-service limitations.
- Consider supported integrations with platform health data services and equivalent native functionality on additional platforms.

## Acknowledgements

Health Drift AI is built with open-source projects and cloud services including React, TanStack, Vite, Tailwind CSS, Capacitor, Firebase, Cloudflare tooling, Groq, and Gemini. Their inclusion does not imply endorsement or sponsorship.

## License

No `LICENSE` file is currently included in this repository. Until a license is added, no permission to reuse, modify, or distribute this project should be inferred.
