# Карта функций WaveCloud под официальный API SoundCloud

Источник: OpenAPI-спецификация https://developers.soundcloud.com/docs/api/explorer/api.json
(получена 2026-12-07), базовый URL `https://api.soundcloud.com`, авторизация `https://secure.soundcloud.com`.
Условия: https://developers.soundcloud.com/docs/api/terms-of-use

Легенда: ✅ есть в публичном API, 🟡 частично или с заменой, ❌ в публичном API нет (убрать или сделать локально).

| Функция приложения | Сейчас (приватный api-v2) | Официальный эквивалент | Статус |
|---|---|---|---|
| Профиль, «Я» | `getMe` | `GET /me` | ✅ |
| Лайки треков | `getTrackLikes` | `GET /me/likes/tracks` | ✅ |
| Лайк / снятие лайка | `likeTrack`, `unlikeTrack` | `POST/DELETE /likes/tracks/{urn}` | ✅ |
| Репосты | `repostTrack`, `unrepostTrack` | `POST /reposts/tracks/{urn}`; `DELETE` помечен deprecated | 🟡 |
| Подписки / отписки | `followUser`, `unfollowUser` | `PUT/DELETE /me/followings/{urn}` | ✅ |
| Лента подписок | `getStreamFeed` | `GET /me/feed`, `/me/feed/tracks` | ✅ |
| Мои плейлисты | `getMyPlaylists` | `GET /me/playlists` | ✅ |
| Лайкнутые плейлисты | через api-v2 | `GET /me/likes/playlists` | ✅ |
| Детали плейлиста | `getPlaylistDetails` | `GET /playlists/{urn}`, `/playlists/{urn}/tracks` | ✅ |
| Создать плейлист | `createPlaylist` | `POST /playlists` | ✅ |
| Добавить / убрать трек в плейлисте | `add/removeTrackToPlaylist` | `PUT /playlists/{urn}` (список треков) | ✅ |
| Поиск треков / плейлистов / людей | `searchAll` | `GET /tracks?q=`, `/playlists?q=`, `/users?q=` | ✅ |
| Подсказки поиска | `getSearchSuggestions` | нет | ❌ |
| Профиль артиста, его треки, лайки, репосты | `getUser*` | `/users/{urn}`, `/tracks`, `/likes/tracks`, `/reposts/tracks` | ✅ |
| Подписчики | `getUserFollowers` | `GET /users/{urn}/followers` | ✅ |
| Комментарии (чтение, отправка) | `getTrackComments`, `postTrackComment` | `GET/POST /tracks/{urn}/comments` | ✅ |
| Воспроизведение | `resolveTrackStream` | `GET /tracks/{urn}/streams` | 🟡 только официальные потоки, без зеркал и подмен |
| Недоступные в регионе треки | гео-обход, зеркала | нет, и это запрещено условиями | ❌ убрать |
| 30-секундные отрывки (snipped) | `snipped` | `GET /tracks/{urn}/preview` | 🟡 |
| Волна трека (waveform) | `getWaveform` | поле `waveform_url` в объекте трека, проверить доступность | 🟡 |
| «Моя волна» | `getMyWave` (алгоритм локальный, `src/shared/wave.ts`) | пул кандидатов: `GET /tracks/{urn}/related`, `/users/{urn}/likes/tracks`, `/users/{urn}/related`, `/users/{urn}/tracks`, `GET /tracks?q=` | ✅ остаётся, меняется только источник данных |
| Рекомендации | `getRecommendations` | `GET /tracks/{urn}/related` | 🟡 |
| История прослушивания (чтение) | `getPlayHistory` | `GET /me/recently-played/tracks` (последние 25) | 🟡 |
| История прослушивания (запись) | `recordPlayHistory` | нет | ❌ только локально |
| Уведомления | `getNotifications` | нет | ❌ убрать |
| Личные сообщения | `get/sendMessage`, диалоги | нет | ❌ убрать |
| Загрузка аватара и баннера | `uploadProfileImage` | нет | ❌ убрать |
| Тексты песен | `getTrackLyrics` | нет; только сторонняя база | ❌ вынести или убрать |
| Вход | окно логина, импорт `oauth_token`, Chrome-мост | Authorization Code + PKCE, «Connect with SoundCloud» | 🟡 переписать |
| Выход | `auth:logout` | `POST /sign-out`, `POST /disconnect` | ✅ |
| Discord Rich Presence | `discordPresence` | не связано с API; в списке недоступных примеров есть боты Discord, уточнить | 🟡 |

## Что обязательно убрать из релизной ветки
- Подмена User-Agent и client hints, флаг `AutomationControlled`, синхронизация cookie DataDome.
- Получение `client_id` из JS-бандлов сайта.
- Гео-обход, `soundcloud-mirror`, `mediaRelay` для обхода ограничений.
- Импорт `oauth_token`, Chrome-расширение и Native Messaging, `keepSessionAlive`.
- Любые кэш и офлайн сверх сессии.

## Что добавить
- OAuth 2.1 с PKCE через системный браузер или webview. Нужен сервер обмена токена, потому что `client_secret` нельзя встраивать в exe.
- Обновление токена (access ~1 час, refresh одноразовый).
- Атрибуция в плеере: автор, логотип SoundCloud, ссылка на `permalink_url`.
- Удаление данных пользователя в течение 7 дней после отключения.
- Лимиты: учитывать ограничения на токены (client credentials: 50 токенов за 12 часов на приложение).

## Что остаётся без изменений
Интерфейс плеера, эквалайзер, очередь, мини-плеер, оформление, горячие клавиши, настройки сети (VLESS и прокси).
