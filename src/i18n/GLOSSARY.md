# Глоссарий локализации Driftune

Единые термины для всех языков. Где у SoundCloud есть официальный локализованный термин
(виден в его собственном интерфейсе и справке) — берём его, а не дословный перевод.
При сомнении — смотрите интерфейс SoundCloud на целевом языке и отмечайте в списке
«строки, в которых не уверены» (в каждом языке отдельным разделом в PR).

## Основные термины

| Русский (исходный) | English | Deutsch | Українська | Français | Español | Português (BR) | Polski | Türkçe | Комментарий |
|---|---|---|---|---|---|---|---|---|---|
| Моя волна | My Wave | Mein Wave | Моя хвиля | Mon Flux | Mi Marea | Minha Onda | Moja Fala | Dalgam | Фирменная функция приложения, не «Flux» и не «SoundCloud Radio» |
| Лента / Лента подписок | Feed / Following feed | Feed | Стрічка | Fil / Fil d'abonnements | Novedades / Feed | Feed | Aktualności / Feed | Akış | В SoundCloud это «Feed»; «Following» — отдельная сущность |
| Мои лайки | Liked tracks / Likes | Markiert / Deine Likes | Уподобані | Vos likes | Tus me gusta | Suas curtidas | Twoje polubienia | Beğendiklerin | В SoundCloud — «Likes»; у кнопки — «Like» |
| Репост | Repost | Repost | Репост | Repost | Repost | Repost | Udostępnienie (repost) | Repost | Официальный термин SoundCloud во всех языках |
| Очередь | Queue | Warteschlange | Черга | File d'attente | Cola | Fila | Kolejka | Kuyruk | «Now playing / Queue» |
| Плейлист | Playlist | Playlist | Плейлист | Playlist | Playlist | Playlist | Playlist | Çalma listesi | |
| Подписки (лента) | Following | Folge ich? — см. комментарий | Підписки | Abonnements | Siguiendo | Seguindo | Obserwowani | Takip edilenler | Раздел с треками от подписок |
| Подписаться | Follow | Folgen | Підписатися | Suivre | Seguir | Seguir | Obserwuj | Takip et | Глагол действия |
| Подписчик | Follower | Follower | Підписник | Abonné | Seguidor | Seguidor | Obserwujący | Takipçi | |
| История | History | Verlauf | Історія | Historique | Historial | Histórico | Historia | Geçmiş | Недавние треки |
| Уведомления | Notifications | Mitteilungen | Сповіщення | Notifications | Actividad / Avisos | Atividade | Powiadomienia | Bildirimler | SoundCloud: «Notifications» |
| Сообщения | Messages | Nachrichten | Повідомлення | Messages | Mensajes | Mensagens | Wiadomości | Mesajlar | SoundCloud Messages — отдельная вкладка |
| Воспроизведение | Playback / Play | Wiedergabe | Відтворення | Lecture | Reproducción | Reprodução | Odtwarzanie | Oynatma | |
| Настройки | Settings | Einstellungen | Налаштування | Paramètres | Configuración | Configurações | Ustawienia | Ayarlar | |
| Внешний вид | Appearance | Darstellung | Зовнішній вигляд | Apparence | Apariencia | Aparência | Wygląd | Görünüm | Раздел настроек |
| Сеть и прокси | Network & proxy | Netzwerk & Proxy | Мережа й проксі | Réseau et proxy | Red y proxy | Rede e proxy | Sieć i proxy | Ağ ve proxy | |
| О приложении | About | Über | Про програму | À propos | Acerca de | Sobre | O aplikacji | Hakkında | Раздел настроек |
| Войти | Sign in | Anmelden | Увійти | Se connecter | Iniciar sesión | Entrar | Zaloguj | Giriş yap | |
| Выйти | Sign out | Abmelden | Вийти | Se déconnecter | Cerrar sesión | Sair | Wyloguj | Çıkış yap | |
| Демо-режим | Demo mode | Demomodus | Демо-режим | Mode démo | Modo demo | Modo demo | Tryb demo | Demo modu | Без входа в аккаунт |
| Мини-плеер | Mini player | Mini-Player | Міні-плеєр | Mini-lecteur | Minirreproductor | Mini player | Mini odtwarzacz | Mini oynatıcı | |
| Кастомизация | Customization | Anpassung | Кастомізація | Personnalisation | Personalización | Personalização | Personalizacja | Özelleştirme | Настройки оформления |
| Диагностика | Diagnostics | Diagnose | Діагностика | Diagnostic | Diagnóstico | Diagnóstico | Diagnostyka | Tanılama | Сеть/проблема с подключением |
| Обновления | Updates | Updates | Оновлення | Mises à jour | Actualizaciones | Atualizações | Aktualizacje | Güncellemeler | |
| Очередь следующих треков | Up next | Danach | Далі | À suivre | A continuación | A seguir | Dalej | Sırada | |
| Любимое / закладки | — | — | — | — | — | — | — | — | В приложении не используем «Избранное»: только «Лайки» |

## Правила

1. **Длина — это тоже корректность.** Вёрстка проверяется под английский и немецкий
   (и псевдоязык xx в dev-сборке): длинные подписи переносятся или обрезаются с «…» и title.
2. **Регистр.** В кнопках — как в языке-источнике по правилам того языка
   (английский: sentence case; немецкий: все существительные с большой).
3. **Параметры {name} не переводятся и не дублируются.** Формы множественного числа —
   через объект по правилам Intl.PluralRules своего языка.
4. **Жанры и настроения «Моей волны»** локализуются (см. WaveInterestsPicker), внутренние
   идентификаторы остаются прежними.
5. Не переводить: транслитерацию поиска (src/shared/translit.ts), тело отчёта
   «Сообщить о проблеме» (оно нейтральное), названия жанров SoundCloud приходят с сервера.

## Куда смотреть при сомнении

- Интерфейс SoundCloud на целевом языке (там же берётся терминология Follow/Like/Repost/Playlist).
- Если термина нет — отмечайте строку в разделе «не уверен» PR этого языка.

