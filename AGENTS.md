# bus-driver-app - Agent Rules

## Locked Stack (Do NOT switch frameworks)
- React Native with Expo (JavaScript).
- Talks strictly to `bus-api` using `EXPO_PUBLIC_API_URL` and `EXPO_PUBLIC_SOCKET_URL`.
- Follow the exact endpoint paths, JSON shapes, and Socket.IO event names in `bus-api/API_CONTRACT.md`.
- Do NOT switch to Flutter unless explicitly asked.

## GPS & Safety Rules
- Background location (`expo-task-manager` / foreground service notification) requires an Expo development build, NOT Expo Go on Android.
- Do NOT overwrite existing background location permissions or `app.json`/`app.config.*` settings unless explicitly asked.
- Send GPS coordinates using `{ tripId, lng, lat, speedKmh, headingDeg, recordedAt }` matching `API_CONTRACT.md`.
- Never hardcode tokens, URLs, or secrets.

## Workflow Discipline
- Make small, single-feature edits and keep UI clear and high-contrast with large Start/End Trip buttons.
- After each change, briefly explain what changed and how to test it on a real Android phone.
