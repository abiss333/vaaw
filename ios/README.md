# WaveCloud iOS (личная сборка)

Нативное SwiftUI-приложение: реальная авторизация SoundCloud, «Моя волна»
с тем же алгоритмом подбора, плеер, поиск, лайки и дизлайки.

Сделано для **личного тестирования на своём iPhone**. Подписи и аккаунта Apple
в репозитории нет — приложение собирается как **неподписанный `.ipa`**,
а подписывает его твой ПК при установке.

## Что внутри

- Вход через официальный `soundcloud.com` в `WKWebView` — пароль видит только SoundCloud,
  приложение забирает из cookies `oauth_token` и хранит его в Keychain.
- Порт веб-клиента SoundCloud (`api-v2.soundcloud.com`): лайки, история, поиск,
  связанные треки, artist-станции, разрешение потока (progressive/HLS, без зашифрованных версий).
- Порт волнового движка из десктопной версии:
  skip-штрафы (−12/−25/−36), дизлайк-«родственники» (−15/−8), разнообразие жанров,
  ~10% слотов исследования, мягкая история (−12) и свежая история (<7 дней) жёстким фильтром,
  сид-ы с приоритетом свежих лайков.
- Память волны переживает перезапуск (скипы, сыгранные, дизлайки) —
  `UserDefaults` (`wavecloud_wave_memory_v1`).
- Фоновое воспроизведение (`UIBackgroundModes: audio`), управление с экрана блокировки
  и из Центра управления (play/pause/next/prev/перемотка, обложка и прогресс).
- Сброс памяти волны и отключение аккаунта — в «Ещё → Настройки».

## Чего нет (намеренно)

- Нет встроенного обхода РФ/РБ-блокировок. Приложение само не туннелирует трафик:
  в РФ/РБ включи **системный VPN** (sing-box, WireGuard и т.п.) — через него пойдут
  и API, и музыка, и вход. Встраивать свой туннель в бесплатно-подписанную сборку
  смысла нет: сетевые расширения iOS вешаются на платные entitlement.
- Нет сообщений, уведомлений, плейлистов, текстов песен, эквалайзера, профиля —
  только волна, поиск и настройки.
- Нет демо-режима: нужен живой аккаунт SoundCloud.

## Как установить на iPhone (бесплатный Apple ID)

Нужен Windows-ПК (как у тебя) или macOS. Подойдёт любой из вариантов:

### Вариант A — Sideloadly (проще всего)

1. Установи Sideloadly (sideloadly.io) на ПК.
2. Скачай артефакт сборки `WaveCloud-iOS-unsigned.ipa`
   (Actions → «iOS unsigned build» → Artifacts, или собери локально: `xcodegen && xcodebuild ...` на маке).
3. Подключи iPhone по кабелю, открой Sideloadly, перетащи `.ipa`, войди со своим **бесплатным Apple ID**.
4. На iPhone: Настройки → Основные → VPN и управление устройством → доверяй профилю разработчика.

### Вариант B — AltStore / SideStore

1. Установи AltStore на ПК + приложение AltStore на iPhone.
2. В AltStore «My Apps → +» выбери `WaveCloud-iOS-unsigned.ipa`.

### Важно про бесплатный Apple ID

- Срок жизни подписи — **7 дней** (лимит Apple). Раз в неделю переустанови `.ipa` через Sideloadly/AltStore — данные и память волны сохранятся.
- Бесплатный Apple ID не даёт push/App Store — это нормально, для личного теста не нужно.
- Платный аккаунт Apple Developer ($99/год) даёт TestFlight и подпись на год — не требуется для личного использования.

## Сборка в CI

`.github/workflows/ios-build.yml` на каждый пуш в `ios/**` прогоняет
`xcodegen generate → xcodebuild (CODE_SIGNING_ALLOWED=NO) → zip → artifact`.
Подписи в CI нет намеренно: `.ipa` из артефакта подписывает твоё ПК-приложение.

## Локальная сборка (macOS + Xcode)

```sh
brew install xcodegen
cd ios
xcodegen generate
open WaveCloud.xcodeproj
```

Дальше: выбери свой iPhone, подпиши личным team (Xcode → Settings → Accounts →
«+» добавь Apple ID → Signing & Capabilities → Team = Personal Team), запусти (⌘R).
Xcode подпишет сам — Sideloadly не понадобится, но переподписывать придётся при каждой сборке.

## Структура

```
ios/
  project.yml              — XcodeGen-спецификация (генерирует .xcodeproj)
  WaveCloud/
    WaveCloudApp.swift     — точка входа, переключение loading/login/main
    Models.swift           — модели api-v2 (tolerant Decoding)
    KeychainStore.swift    — oauth_token в Keychain
    SoundCloudClient.swift — client_id bootstrap + все запросы
    WaveEngine.swift       — порт «Моей волны» (скоринг, фильтры, квоты)
    WaveMemoryStore.swift  — память волны (персистентная)
    PlayerEngine.swift     — AVPlayer + Control Center / экран блокировки
    AppStore.swift         — оркестрация: лайки, история, волна, очередь
    Views/                 — WaveView / SearchView / NowPlayingView / SettingsView / LoginView
```
