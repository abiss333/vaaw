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

## Встроенный туннель (эксперимент)

В приложении есть **встроенный туннель sing-box** (v1.11.0, собирается в CI из исходников).
Это не VPN-профиль: расширения iOS (`NEPacketTunnelProvider`) требуют платного
entitlement — бесплатная личная подпись их не выдаёт, и iOS отказывается запускать
расширение. Поэтому туннель работает **внутри процесса приложения**:

- sing-box поднимает только `mixed` inbound на `127.0.0.1:<порт>` (без TUN);
- весь трафик api-v2.soundcloud.com, bootstrap `client_id`, лайки/поиск/стримы и
  **загрузка аудио** (через `AVAssetResourceLoaderDelegate` + собственный HTTP/1.1-клиент
  с `CONNECT` + TLS через туннель, swift-nio) идут внутри туннеля;
- обложки Now Playing тоже тянутся через туннель; бесплатные `AsyncImage`-превью
  в списках — нет (закрываются заглушкой ноты, если CDN недоступен);
- другие приложения и сам iOS через туннель **не** ходят — только WaveCloud.

Настройка: «Ещё → Настройки → ВСТРОЕННЫЙ ТУННЕЛЬ»:

1. Вставь ссылку узла (`vless://`, `ss://`, `trojan://` или `vmess://`) или URL подписки
   (Base64/plain со списком ссылок — выберешь узел из списка);
2. Импортируй — узел сохранится в Keychain (только выбранный, не вся подписка);
3. Включи «Туннель включён» — статус и last-150 строк лога sing-box видны там же.

Важные ограничения:

- **Вход через WebView на заблокированной сети не заработает** (WKWebView ходит мимо
  встроенного туннеля). Войди по токену: на экране входа → «У меня есть токен» →
  вставь `oauth_token` из cookies soundcloud.com (браузер → DevTools →
  Application → Cookies). Либо включи встроенный туннель **после** входа на незаблокированной сети.
- Протоколы, которые не понимает парсер (hysteria2/tuic/snell и т.п.), не поддерживаются:
  импортируй VLESS/SS/Trojan/VMess из той же подписки.
- `client_id` и токен ходят через туннель только когда он включён; выключение возвращает
  системную сеть/VPN.
- sing-box и весь трафик туннеля находятся строго на устройстве; ничего никуда не отправляется,
  кроме как на выбранный тобой сервер.

## Чего нет

- Нет системного VPN-режима. Полноценный туннель iOS требует платного Apple Developer
  ($99/год) и `NetworkExtension` — бесплатная подпись на 7 дней его не выдаёт.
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

`.github/workflows/ios-build.yml` на каждый пуш в `ios/**`:

1. собирает `Libbox.xcframework` из pinned sing-box v1.11.0 (`ios/scripts/build-libbox.sh`,
   Go + gomobile) с кэшем по версии скриптов;
2. `xcodegen generate → xcodebuild (CODE_SIGNING_ALLOWED=NO) → zip → artifact`.

Подписи в CI нет намеренно: `.ipa` из артефакта подписывает твоё ПК-приложение.
Локально на macOS: `ios/scripts/build-libbox.sh` один раз, дальше как обычно.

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

## Безопасность и условия

- «Выйти» удаляет токен из Keychain и данные soundcloud.com из окна входа (`WKWebView`).
- Параметр `allowInsecure=1` / `insecure=1` в ссылке узла отключает проверку сертификата
  сервера прокси. Используйте его только со своим сервером.
- Libbox (sing-box) под GPL-3.0 встроен в процесс: публичная раздача `.ipa` требует
  соблюдения GPL (см. `legal/THIRD_PARTY_NOTICES.md`). Для личной установки ограничений нет.
- Исходники sing-box скачиваются по закреплённому тегу без проверки контрольной суммы.
- Приложение использует закрытый интерфейс SoundCloud и может перестать работать в любой момент.

## Структура

```
ios/
  project.yml              — XcodeGen-спецификация (генерирует .xcodeproj)
  scripts/build-libbox.sh  — сборка Libbox.xcframework (iOS) из pinned sing-box
  WaveCloud/
    WaveCloudApp.swift     — точка входа, переключение loading/login/main
    Models.swift           — модели api-v2 (tolerant Decoding)
    KeychainStore.swift    — oauth_token и URI узла в Keychain
    SoundCloudClient.swift — client_id bootstrap + все запросы (через туннель при его работе)
    WaveEngine.swift       — порт «Моей волны» (скоринг, фильтры, квоты)
    WaveMemoryStore.swift  — память волны (персистентная)
    PlayerEngine.swift     — AVPlayer + Control Center / экран блокировки
    AppStore.swift         — оркестрация: лайки, история, волна, очередь
    Tunnel/
      ProxyProfile.swift       — парсер vless/ss/trojan/vmess + подписок, генератор конфига sing-box
      SingBoxTunnel.swift      — жизненный цикл libbox (mixed inbound), платформа, логи
      ProxyResourceLoader.swift — AVAssetResourceLoaderDelegate: аудио/HLS через туннель
    Network/
      ProxyHTTPClient.swift    — HTTP/1.1 через CONNECT+TLS (swift-nio) для запросов к SoundCloud/CDN
    Views/                 — WaveView / SearchView / NowPlayingView / SettingsView / LoginView
```
