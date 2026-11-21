# Platform analysis: PWA first, and when native becomes necessary

> Status: **analysis, input to a phase 3 ADR** · 2026-11-17
> Decision already made: **D6, PWA first** ([00-foundations.md §6](../00-foundations.md)). This document does not reopen it. It sets out what D6 commits us to, where a PWA falls short, and the testable conditions under which we add a native wrapper.
> Sources are listed in §8, with dates. Anything marked **(unverified)** comes from memory or secondary sources and has to be tested on a device before the ADR relies on it.

---

## 0. Summary

1. **A home-screen-installed PWA covers almost everything Krausenbrew needs**: recipe design, ingredients, fermentation charts, daily fermentation reminders, offline brew day, wake lock, camera and share. On iOS this holds only for the **installed** app. In a Safari tab there is no push, no reliable wake lock, and storage is deleted after 7 days without use. **Installing to the home screen is a requirement, not a nice-to-have.**
2. **The one real gap is a brew-day alarm that fires while the phone is locked or the app is in the background.** iOS web apps can't schedule a local notification, and JavaScript timers stop when the app is suspended. The only web path is a **Web Push sent from our server at `endsAt`**. It needs network at the moment it fires, it's best-effort, and it gives no delivery guarantee.
3. **Recommendation:** treat the brew day as a **screen-on, foreground session** (wake lock, audible in-app alarm, a big countdown), with **server-scheduled Web Push as a safety net** for when the screen goes off anyway. Instrument both from the first brew. If the pilot misses alarms (triggers in §5.3), wrap the same app in **Capacitor**, whose on-device local notifications work offline and fire on time.
4. **RAPT Pill doesn't need Bluetooth.** It reports over WiFi to RAPT Cloud, which can forward each reading to a URL we host (a "Data Stream", formerly called a webhook). A RAPT API also exists. BLE only matters if someone wants the Pill to work without RAPT Cloud. **BLE isn't a native trigger for the planned integration.**
5. **Keep the native door open** with four cheap rules (§5.2): the calc engine stays pure TS, the brew-day and fermentation surfaces are client-rendered and talk to Supabase or our API directly (no server actions), notifications go through one interface, and auth uses an **email OTP code** rather than a magic link. A magic link opens in Safari, not in the installed iOS app, which is a real D3 problem on iOS.

---

## 1. Requirements inventory

What the product needs from the platform, from [foundations §1, §5](../00-foundations.md) and D6/D7. "Hard" means the surface fails without it.

### 1.1 Brew day (the separate brew-day surface)

| # | Need | Detail | Hard? |
|---|---|---|---|
| B1 | **Wall-clock timers** | Mash rests (45–90 min), boil (60–90 min), hop additions inside the boil, whirlpool or hop stand, chill. Inherited from liesi: `endsAt` timestamps, never interval counters. The state has to survive a reload, a killed app or a locked phone, so it is persisted (IndexedDB + server). | Yes |
| B2 | **Alarm when a step or addition is due** | It has to be noticed with wet hands, from across a garage. A late hop addition is a wrong beer. Tolerance: **≤ 30 s late** for a hop addition, ≤ 1–2 min for a mash step (working assumption, confirm with the user). | Yes |
| B3 | **Screen wake lock** | The screen stays on while the brew-day surface is open. Re-acquire on `visibilitychange` (liesi). | Yes |
| B4 | **Large tap targets, dark ground** | Pure UI, no platform dependency. | Yes |
| B5 | **Offline in a garage with poor WiFi** | Load the brew session and run it with no network. Writes (step done, readings, notes) queue and sync later. | Yes |
| B6 | **Audible / haptic cue** | Sound loud enough to hear across a garage. The iOS silent switch and the lack of a Vibration API on iOS both matter here. | Yes |
| B7 | Keep the countdown visible when locked | Nice-to-have (iOS Live Activities, an Android ongoing notification). Native only. | No |

### 1.2 Fermentation tracking (weeks)

| # | Need | Detail | Hard? |
|---|---|---|---|
| F1 | **Reminders** | "Dry hop on day 4", "start cold crash", "take a gravity reading", "bottle-conditioning done". Granularity is hours or days, so minutes of latency are fine. | Yes |
| F2 | **Charts** | Gravity and temperature over time, from manual readings now and RAPT later. Pure web. | Yes |
| F3 | **Readings history** | Already in the D7 data model (gravity, temp, time, source). | Yes |
| F4 | Badge | "1 batch needs attention" on the icon. Nice-to-have. | No |

### 1.3 Later

| # | Need | Detail |
|---|---|---|
| L1 | **RAPT Pill** (D7, after the pilot) | Ingest readings into F3. See §1.4. |
| L2 | **Camera** | Photo of a label, the krausen, the final pour; attach to notes. |
| L3 | **Share** | Share a recipe link, or a brew-day summary image. |
| L4 | Import files | BeerXML/BeerJSON from Grainfather export. Plain file input. |

### 1.4 Does RAPT need Bluetooth? No.

From RAPT's own documentation (fetched 2026-11-17, §8 [R1–R3]):

- The Pill sends telemetry **over WiFi by default** (default interval 60 min) to RAPT Cloud. Bluetooth mode exists, but its purpose is **bonding the Pill to another RAPT device** (fermentation chamber, temperature controller, glycol chiller) so that device can use it as its temperature sensor. It isn't a phone-facing data path. [R2]
- **Data Streams** (formerly webhooks): each RAPT user gets one stream per device. It can forward to Brewfather, Grainfather and others, or to a **Custom** URL, at most every 15 minutes. [R1] That fits us: RAPT pushes readings to our endpoint, and we store no RAPT credentials.
- A **RAPT REST API** exists at `api.rapt.io` (Swagger UI), with bearer tokens obtained using a user-generated "API secret". A search excerpt says it **requires a RAPT subscription**. **(Unverified:** subscription requirement, token endpoint, telemetry endpoint paths.) [R3]

**Consequence:** the RAPT integration is server-side (a Vercel route handler or a Supabase function receiving the Data Stream, plus optional API backfill). It runs the same whether the client is a PWA or native. Web Bluetooth would only matter for reading a Pill's BLE broadcasts directly with no RAPT Cloud. That isn't planned, and on iOS it's impossible from the web anyway.

---

## 2. Capability matrix

Legend: ✅ works · ⚠️ works with limits · ❌ not available · **(unverified)** needs a device test before the ADR relies on it.
"iOS PWA" = added to the Home Screen and opened from the icon (standalone). An iOS Safari **tab** is worse on every row marked †.

| Capability | iOS / iPadOS PWA (installed) | Android Chrome PWA | Native (Capacitor or Expo) |
|---|---|---|---|
| **Screen Wake Lock API** | ✅ since **iOS 18.4** for installed apps. It existed from 16.4 but didn't work in standalone mode before 18.4 [S3, WebKit bug 254545]. Released on visibility change, so re-acquire. Behaviour in Low Power Mode **(unverified)**. | ✅ since Chrome 84 (2020) **(MDN/caniuse, not re-fetched)** | ✅ `@capacitor-community/keep-awake`, `expo-keep-awake` |
| **Web Push / notifications** † | ⚠️ since **iOS 16.4** (2023), **installed apps only**. Permission has to be requested from a user gesture [S1]. Declarative Web Push since **iOS 18.4** (2025-03): the payload carries the notification itself, so no service worker code has to run [S2, S3]. Every push must show a visible notification (no silent push). Best-effort delivery through APNs, and a network connection is needed at delivery time. No "time-sensitive" interruption level for web push, so Focus modes may hold it **(unverified)**. | ✅ Mature, through FCM. Doze can delay normal-priority messages; high-priority messages are delivered promptly **(unverified for web push specifically)**. | ✅ APNs/FCM remote push, **plus local notifications** (below) |
| **Scheduled local notification (fires at time T with no network, app suspended)** | ❌ No API. Notification Triggers (`TimestampTrigger`) was a Chrome-only origin trial that never shipped, and Safari never implemented it [S7]. | ❌ Same: Notification Triggers never launched [S7]. | ✅ `UNUserNotificationCenter` (iOS) and AlarmManager (Android) through `@capacitor/local-notifications` or `expo-notifications`. Works offline and fires while locked. Android 14+ restricts *exact* alarms (`SCHEDULE_EXACT_ALARM`) **(unverified for current Play policy)**. |
| **Timers while suspended** | ❌ JS stops when the app is backgrounded or the phone is locked. Wall-clock `endsAt` makes the timer *correct on resume*, but nothing fires while suspended. | ❌ Same in practice: background tabs are throttled, then frozen. | ⚠️ App code doesn't run either. The OS fires the *scheduled notification*. That is the native answer. |
| **Service Worker offline caching** | ✅ since iOS 11.3, Cache Storage + IndexedDB [S3]. | ✅ | ✅ (the bundled app is offline by construction; data still needs a local store) |
| **Storage eviction** † | ⚠️ Quota since iOS 17: origin up to ~60% of disk, eviction under pressure is LRU by origin; `navigator.storage.persist()` is granted heuristically, and being a Home Screen app counts in its favour [S4]. **The 7-day no-interaction deletion applies to Safari tabs; Home Screen apps have their own day counter that resets with use** [S5]. **Installed apps don't share storage (or the login session) with Safari** [S3]. | ✅ `persist()` is granted to installed PWAs; eviction is rare **(unverified)** | ✅ App sandbox, not evicted |
| **Background Sync / Periodic Sync / Background Fetch** | ❌ [S3] | ✅ Background Sync, ⚠️ Periodic Sync needs install + engagement **(MDN, not re-fetched)** | ⚠️ OS background tasks exist but are opportunistic (iOS BGTaskScheduler). Not needed for us. |
| **Web Bluetooth** | ❌ Not supported on any iOS browser [S3] | ✅ (Chrome Android) | ✅ `@capacitor-community/bluetooth-le`, `react-native-ble-plx` |
| **Badging API** | ✅ since 16.4, installed only [S3]; settable from Declarative Web Push (`app_badge`) [S2] | ⚠️ Android shows a notification dot, not a count **(unverified)** | ✅ |
| **Audio alarm in the foreground** | ⚠️ Needs a user gesture to unlock audio. The ring/silent switch mutes Web Audio unless `navigator.audioSession.type = "playback"` (Safari 16.4+) **(unverified)**. No Vibration API. | ✅ Audio + `navigator.vibrate` | ✅ |
| **Lock-screen live countdown** | ❌ | ❌ (an ongoing notification needs native) | ✅ iOS Live Activities (ActivityKit; needs a native Swift extension even under Capacitor/Expo), Android foreground-service notification |
| **Camera / file capture** | ✅ `<input type="file" capture>`; `getUserMedia` in standalone **(MDN, not re-fetched)** | ✅ | ✅ |
| **Web Share** | ✅ | ✅ | ✅ native share sheet |
| **Install UX** | ⚠️ No install prompt API. Manual: Share → Add to Home Screen. **Since iOS 26, every site added to the Home Screen opens as a web app by default**, manifest or not [S3]. Users have to be taught this once. | ✅ `beforeinstallprompt`, a one-tap install banner | ✅ App Store / Play (with review, fees and accounts, §4.3) |
| **Platform risk** | ⚠️ In the **iOS 17.4 betas (Feb 2024) Apple removed Home Screen web apps in the EU** under the DMA, then reversed it before release **(from memory, not re-fetched)**. We're in Finland, so this is the main existential risk to an iOS PWA. | Low | Low (App Review risk instead) |

**What the matrix means for us.** Every row the pilot needs is ✅ or ⚠️ on an installed PWA, with one exception: **a scheduled local notification**. That row alone decides when we'd need native.

---

## 3. The brew-day alarm problem

**Scenario:** a 60-minute boil, hops at 60 / 15 / 5 / 0 min. The brewer sets the phone on the bench, the screen goes off (or they pocket it), and the 15-minute addition comes due. What makes noise?

### 3.1 Options

| Option | How it works | Fires while locked? | Offline? | Accuracy | Cost to build | Verdict |
|---|---|---|---|---|---|---|
| **A. Keep the screen awake + in-app alarm** | Wake lock while the brew-day surface is open; the app is foreground, so JS runs; play a loud sound, flash the screen, show a full-screen "ADD 25 g CITRA NOW". | ✅ if the screen never locks. ❌ if the user locks it, switches app, or the wake lock is lost. | ✅ | Exact (wall clock) | Low (inherited from liesi) | **Primary path.** Most brewers keep the brew app on screen. Battery cost: 4–6 h of screen-on, so tell users to keep the phone plugged in, and use the dark UI. |
| **B. Server-scheduled Web Push at `endsAt`** | When a timer starts, the client writes `{session, step, fire_at}` to the server. A scheduler sends a Web Push at `fire_at`. Use Declarative Web Push on iOS 18.4+ so delivery doesn't depend on service worker code. | ✅ (installed PWA, permission granted) | ❌ The phone needs network at `fire_at`. Our server must also be up. | Seconds normally, best-effort, **no guarantee** (APNs/FCM). Focus/DND can suppress it. | Medium: push subscription storage, a scheduler, cancel/reschedule when the user pauses or edits a timer. | **Safety net.** It covers "I locked the phone" when the garage has signal. |
| **C. Local notification fallback (web)** | Schedule on the device at time T. | — | — | — | — | **Not available on the web.** Notification Triggers never shipped, and Safari never had it [S7]. There's nothing to build. |
| **D. Native wrapper local notification** | Capacitor `LocalNotifications.schedule({at: endsAt})` from the same web code. | ✅ | ✅ | OS-exact (Android exact alarms need permission) | Medium-high: store accounts, review, a build pipeline (§4). | **The fix if A+B fail in the pilot.** It's the only option that is offline *and* fires while locked. |
| E. Silent audio loop to keep the app alive | Play inaudible audio to avoid suspension. | ⚠️ sometimes | ✅ | — | Low | **Rejected.** A fragile hack that drains battery, and App Review rejects it under native too. |

### 3.2 Recommendation: A + B now, D behind a trigger

1. **A is the contract of the brew-day surface.** The surface is designed to stay on screen: wake lock, a giant countdown, a "next up" card, and a **pre-roll warning** at T−60 s so a missed cue is a warning, not a failure. On resume (`visibilitychange` → visible), recompute from `endsAt` and show **overdue** steps loudly ("15-min hops are 2 min overdue"), because the brewer then has to decide what to do.
2. **B is always on during a brew session** (once the user grants notification permission, asked at the start of the first brew day, inside a user gesture). One push per due step, sent at `fire_at − ~5 s`, and cancelled or rescheduled whenever the timer changes.
3. **Instrument from day one** so the pilot gives a yes/no answer for D:
   - Server: `push_sent_at` per scheduled alarm.
   - Client: on each alarm, log `{fired_in_app_at | push_clicked_at | noticed_late_by}`, and whether the screen was visible at `endsAt`.
   - Note: Declarative Web Push runs no client code on arrival, so it can't acknowledge receipt. For the pilot, use **imperative** service-worker push, which can record receipt in IndexedDB and sync later. Switch to declarative if reliability is better. **(Device test needed:** which mode delivers more reliably on iOS 26.)
   - After each brew, ask one question in-app: "Did you miss or nearly miss any addition?"
4. **Scheduler choice is for the ADR**, not this doc. Candidates: Supabase `pg_cron` polling a `scheduled_alarms` table every ~10–15 s plus `pg_net`/a function to send pushes; a delayed-message queue (e.g. Upstash QStash); or Vercel Cron, whose per-minute granularity (and plan limits) is **too coarse for hop additions** unless paired with a queue **(verify current Vercel Cron limits)**. Whatever wins needs ≤ 10 s scheduling jitter.
5. **Fermentation reminders (F1) use B only.** Hours of slack make Web Push entirely adequate there.

---

## 4. Wrapper path: Capacitor vs Expo / React Native

Only relevant if a §6 trigger fires. The aim is to know the cost now so the PWA architecture doesn't make it higher.

### 4.1 Comparison

| | **Capacitor (wrap the same Next.js PWA)** | **Expo / React Native (rewrite UI)** |
|---|---|---|
| What ships | The web app in a native WebView (WKWebView / Android WebView), plus native plugins called from JS | Native views rendered from React Native components |
| UI code reuse | ~100% of client UI | ~0% of DOM/CSS UI. Logic hooks and state can be shared with care. |
| Calc engine reuse | 100% (`packages/brew-calc` is pure TS) | 100%, same package. This is exactly why the engine is pure TS. |
| Supabase / data layer reuse | 100% (`supabase-js` works in both) | ~100% (`supabase-js` works in RN; session storage via secure store) |
| Next.js fit | ⚠️ Two modes: **(a) bundled**, which needs a static export (`output: 'export'`), so no server components fetching at request time, no server actions, and no middleware in the bundled part; **(b) remote URL** (`server.url` pointing at the Vercel deploy), which keeps Next as-is but means no offline first load, and Apple can reject "a repackaged website" (Guideline 4.2) unless native features add real value **(guideline paraphrased from memory)**. A hybrid works: bundle the brew-day and fermentation surfaces, link to the web for the rest. | Not applicable: Expo Router or React Navigation. Next stays the web app, and the native app is a second client. |
| Native features we'd want | Local notifications, keep-awake, push, BLE, haptics, share: all official or community plugins. Live Activities need a small Swift extension. | `expo-notifications`, `expo-keep-awake`, `expo-haptics`, BLE via `react-native-ble-plx` (needs a dev build). Live Activities need a native module. |
| Effort to first TestFlight build (rough, agent-assisted) **(estimate)** | **1–2 weeks**: plugins, static-export carve-out of the brew-day surface, icons and splash, store setup, notification plumbing. | **3–5 weeks** for a **brew-day + fermentation companion only**; months for full parity with the web app. |
| Ongoing cost | One UI codebase, two shells. WebView quirks. | Two UI codebases forever. |
| Cloud-first fit (D9) | ⚠️ iOS builds need Xcode on macOS: the user's Mac (Remote Control) or a CI service (Ionic Appflow, Codemagic, GitHub macOS runners). | ✅ **EAS Build** builds iOS and Android in Expo's cloud, which fits phone-driven work better. |
| UX ceiling | Web-level. Fine for this product. | Native feel, better gestures, and Live Activities are easier. |

**An Expo variant worth naming:** because the brew-day surface is already a **separate product** that shares no components with the recipe page (an inherited invariant), a **native brew-day companion** (Expo: brew day + fermentation + notifications) beside the web app for recipe design is a coherent shape. It costs more than Capacitor but keeps each surface on its best platform. Consider it only if the pilot shows the brew-day surface itself (not just alarms) needs native UX.

### 4.2 Recommendation

**Capacitor first**, carving out the brew-day and fermentation surfaces as statically exportable client routes. It fixes the only hard gap (local notifications) for ~1–2 weeks of work and no UI rewrite. Revisit Expo only if the wrapper UX itself fails in the pilot.

### 4.3 App Store and Play requirements (either wrapper)

- **Apple Developer Program**, 99 USD/yr. **Google Play** developer account, 25 USD one-time. New *personal* Play accounts must run a closed test with a minimum number of testers (12) for 14 days before production **(policy from memory, verify)**.
- **Sign in with Apple**: required when an iOS app offers third-party social login (Guideline 4.8). **Already planned (D3)**, so no extra work beyond enabling it in the native build.
- **In-app account deletion** is required for apps with account creation (Guideline 5.1.1(v)) **(from memory)**. Build the deletion flow in the web app from the start; it's good practice anyway.
- Privacy nutrition labels / Play Data safety form. Push entitlement (APNs key) and FCM project.
- **For the pilot, no store listing is needed:** TestFlight (iOS) and internal testing (Play) reach the user and a couple of friends.

---

## 5. Recommendation: a PWA-first architecture that keeps the native door open

### 5.1 What "PWA first" commits us to

1. **Installed-only on iOS.** The pilot onboarding is "add to Home Screen, open from the icon, allow notifications". The app detects `display-mode: standalone` and shows an install coach screen in a Safari tab, and doesn't start a brew day there. *(Reason: no push, a 7-day storage clock and an unreliable wake lock in a Safari tab.)*
2. **Minimum iOS 18.4** for the brew-day surface (wake lock in standalone, Declarative Web Push). iOS 26 for the simpler install. Check the pilot users' devices.
3. **Offline-first brew session**: a service worker precaches the app shell and the brew-day route. The active session (recipe snapshot, steps, `endsAt` values, pending writes) lives in IndexedDB. Call `navigator.storage.persist()` after install. Writes go to an outbox replayed on reconnect (no Background Sync on iOS, so replay on `online`, on `visibilitychange` and on app start).
4. **Push infrastructure**: VAPID keys, a `push_subscriptions` table (per device, RLS-protected), a scheduled-alarms table, and a sender. Fermentation reminders use the same pipe.
5. **A brew-day alarm contract** of foreground first with push as the safety net (§3.2), with telemetry.

### 5.2 Rules that keep the native door open (cheap now, expensive to retrofit)

| Rule | Why |
|---|---|
| **N1.** The calc engine stays a pure TS package with no DOM or Node APIs (already invariant 1 / foundations §4.3). | Reused unchanged by Capacitor, Expo and the server. |
| **N2.** The **brew-day and fermentation surfaces are client-rendered routes** that read and write through `supabase-js` and our HTTP API, **not** server actions or request-time server components. | They can then be statically exported into a Capacitor bundle, or reimplemented against the same API in Expo. Recipe pages can use full Next.js features freely. |
| **N3.** **One notification interface**, e.g. `notify.schedule({id, at, title, body})` / `notify.cancel(id)`, implemented by `WebPushScheduler` (server) now and `LocalNotificationScheduler` (Capacitor) later. The same for `keepAwake` and `share`. | A wrapper swaps the implementations, not the call sites. |
| **N4.** **Timers are data**: `endsAt` and step definitions live in the session record, and alarms are derived from them. | Any scheduler (server push, OS local notification, Live Activity) can be driven from the same data. |
| **N5.** **Auth works inside an installed PWA and a WebView.** Prefer **email OTP (6-digit code)** over the magic link for D3's fallback, because on iOS a link from Mail opens Safari, whose storage and session are separate from the installed app [S3]. Google OAuth redirect inside an iOS standalone app needs a device test **(unverified)**. | This would hit the pilot on day one. In Capacitor, OAuth goes through the system browser plus a deep link anyway. |
| **N6.** **Integrations are server-side** (RAPT Data Stream → our endpoint). | Unaffected by the client platform. |
| **N7.** Account deletion and data export exist in the web app. | Store requirement later; trust requirement now. |

### 5.3 Native triggers: when we add the Capacitor wrapper

Each trigger is **testable** from pilot telemetry or a scripted device test. **Any one** of T1–T4 firing means: start the Capacitor wrapper (§4.2). T5–T7 are reasons to *consider* it.

| # | Trigger | How we measure it |
|---|---|---|
| **T1** | **Missed or late alarms.** On iOS, over the first **≥ 5 pilot brew sessions**, **any** hop addition is noticed **> 60 s late** with neither the in-app alarm nor the push getting the brewer's attention, or push delivery p95 latency is **> 30 s**. | Alarm telemetry (§3.2 step 3) plus the post-brew question. |
| **T2** | **Offline alarm need.** Any pilot user's brew location has no usable network for push (WiFi or cellular) during the boil. | Scripted test: lock the phone in airplane mode plus garage WiFi and check whether the push arrives; ask pilot users about their brew spot. |
| **T3** | **iOS platform regression.** Apple removes or degrades Home Screen web apps, Web Push or standalone wake lock in the EU or globally (as in the iOS 17.4 beta). | Watch WebKit release notes and firt.dev each iOS release; run a smoke test on each iOS major. |
| **T4** | **Install or storage failure.** A pilot user can't keep the installed app working: they don't install after coaching, or lose an active brew session or readings to eviction or a lost session. | Onboarding funnel (installed? push granted?); data-loss reports. |
| T5 | A product requirement for a **lock-screen live countdown** (Live Activities) or **exact alarms** that bypass Focus. | Pilot feedback. |
| T6 | A need for **direct BLE** (e.g. Pill without RAPT Cloud, other BLE hydrometers like Tilt), with iOS users in scope. | Integration roadmap. |
| T7 | Growth beyond the pilot where **App Store discoverability** matters (D2 changes). | Roadmap/phase 5. |

**Non-triggers** (to avoid drifting into native for the wrong reasons): charts, camera, share, file import, RAPT Pill via cloud, fermentation reminders, Sign in with Apple. All of these work as a PWA.

---

## 6. Device test plan (before the ADR is accepted)

Each item turns an **(unverified)** in this document into a fact. Run them on the pilot users' actual phones (at least one iPhone on the latest iOS and one Android).

| # | Test | Pass |
|---|---|---|
| P1 | Wake lock in an installed iOS PWA for 90 min, including after an app switch and back | Screen stays on, and is re-acquired after the switch |
| P2 | Web Push at a scheduled time with the phone **locked**, on WiFi and on cellular; 20 samples | p95 ≤ 30 s, 0 lost |
| P3 | Same as P2 with Focus/DND on, and in Low Power Mode | Record the behaviour (it informs T1/T5) |
| P4 | Imperative vs Declarative Web Push on iOS 26 | Pick the more reliable one |
| P5 | Foreground audio alarm with the silent switch on, with `navigator.audioSession.type = "playback"` | Audible |
| P6 | Offline brew session: airplane mode for 2 h, timers, mark steps done, reconnect | Correct state, outbox synced, no data loss |
| P7 | Supabase email OTP and Google OAuth from inside the installed iOS app | Signed in *inside* the app, not in Safari |
| P8 | `navigator.storage.persist()` result in an installed iOS PWA | Record it |
| P9 | RAPT Custom Data Stream to a test endpoint; payload shape; whether a RAPT subscription is required for streams and/or the API | Payload documented in `docs/` |

---

## 7. Open questions for the user

1. **Alarm tolerance:** is "≤ 30 s late" right for hop additions, and ~1–2 min for mash steps? Does the brew-day surface need to work with the phone in a pocket, or is "phone on the bench, screen on, plugged in" an acceptable assumption to design around?
2. **Brew location network:** does your garage (and your friends' brew spots) have WiFi or cellular that reaches the brewing spot? This decides T2 before the pilot even starts.
3. **Pilot devices:** which phones and iOS/Android versions do you and the friends use? iOS ≥ 18.4 is needed for the brew-day surface.
4. **Magic link → OTP:** OK to switch D3's fallback from an email *link* to an email *code* because of the iOS Safari/standalone session split?
5. **RAPT subscription:** do you (will you) have a RAPT subscription? If the API needs one, should the integration rely only on Data Streams?
6. **Live Activities:** is a lock-screen countdown something you'd want (that alone would be a native reason), or a nice-to-have?
7. **Scheduler:** OK to run a server-side job every ~10–15 s for brew-day alarms (Supabase `pg_cron` or a queue)? This is an architecture/cost decision for the ADR.
8. **If native happens:** Capacitor (fast, same UI, needs a Mac or CI for iOS builds) vs an Expo brew-day companion (slower, better native UX, cloud builds). This document recommends Capacitor, but the choice has portfolio implications.

---

## 8. Sources

Accessed 2026-11-17 unless noted. Items marked "not re-fetched" were cited from memory or from search excerpts and must be checked before the ADR.

| Id | Source | Date | Used for |
|---|---|---|---|
| S1 | WebKit blog, "Web Push for Web Apps on iOS and iPadOS", https://webkit.org/blog/13878/ | 2023-02-16 | iOS 16.4 push, Home Screen only, user-gesture permission *(via search excerpts)* |
| S2 | WebKit blog, "Meet Declarative Web Push", https://webkit.org/blog/16535/meet-declarative-web-push/ | 2025-03-25 | Declarative Web Push on iOS 18.4, `app_badge` *(via search excerpts and secondary coverage)* |
| S3 | Maximiliano Firtman, "iOS PWA Compatibility", https://firt.dev/notes/pwa-ios/ | last updated 2026-10-13 (fetched) | Per-version capability table: wake lock 18.4 standalone, push, badging, no Background Sync/Fetch, no Web Bluetooth, storage not shared with Safari, iOS 26 "open as web app" default |
| S4 | WebKit blog, "Updates to Storage Policy", https://webkit.org/blog/14403/updates-to-storage-policy/ | 2023-08-10 (fetched) | Quotas, LRU eviction, `persist()` heuristics |
| S5 | WebKit blog, "Full Third-Party Cookie Blocking and More", https://webkit.org/blog/10218/ | 2020-03-24 (fetched) | 7-day script-writable storage cap; Home Screen apps have their own counter |
| S6 | WebKit Bugzilla 254545, "Wake Lock API does not work when web page is added to home screen" | 2023 | Wake lock standalone bug before 18.4 *(via search excerpt)* |
| S7 | Chrome for Developers, "Notification Triggers API", https://developer.chrome.com/docs/web-platform/notification-triggers | page undated | Origin trial only, full launch not started; no Safari support *(cached copies disagree on status; treat as "not shipped")* |
| R1 | RAPT docs, Pill "Data Streams (formerly Webhooks)", https://docs.rapt.io/equipment/rapt-pill-hydrometer-or-user-guide/data-streams-formerly-webhooks | undated (fetched) | One stream per device, ≤ every 15 min, Custom target |
| R2 | RAPT docs, Pill "Bluetooth operation", https://docs.rapt.io/equipment/rapt-pill-hydrometer-or-user-guide/bluetooth-operation | undated (fetched) | WiFi is the default (60 min); BLE is for bonding to RAPT devices (5 min) |
| R3 | RAPT docs, "External Device" / API pages, https://docs.rapt.io/equipment/external-device | undated | `api.rapt.io` Swagger, bearer token from an API secret, subscription required *(via search excerpts, unverified)* |
| M1 | MDN / caniuse: Screen Wake Lock, Web Bluetooth, Background Sync, Vibration, Audio Session | not re-fetched | Android Chrome rows |
| A1 | Apple App Review Guidelines 4.2, 4.8, 5.1.1(v) | not re-fetched | Wrapper rejection risk, Sign in with Apple, account deletion |
| E1 | iOS 17.4 beta EU Home Screen web app removal and reversal (Apple developer news, Feb–Mar 2024) | not re-fetched | Platform risk T3 |
