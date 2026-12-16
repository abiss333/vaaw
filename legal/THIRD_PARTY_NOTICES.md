# Сторонние компоненты

WaveCloud использует открытые компоненты. Их тексты лицензий лежат в их пакетах
(`node_modules/<имя>/LICENSE`) и в репозиториях по ссылкам.

| Компонент | Версия | Лицензия | Ссылка |
|---|---|---|---|
| Electron (включает Chromium и Node.js) | 33.x | MIT и лицензии Chromium | https://www.electronjs.org · файл `LICENSES.chromium.html` в составе сборки |
| React, React DOM, Scheduler | 18.3.x | MIT | https://reactjs.org |
| hls.js | 1.7.x | Apache-2.0 | https://github.com/video-dev/hls.js |
| lucide-react (иконки) | 0.468.x | ISC | https://lucide.dev |
| https-proxy-agent, agent-base | 7.x | MIT | https://github.com/TooTallNate/proxy-agents |
| socks-proxy-agent | 8.x | MIT | https://github.com/TooTallNate/proxy-agents |
| socks, ip-address, smart-buffer | — | MIT | https://github.com/JoshGlazebrook/node-socks |
| debug, ms, loose-envify, js-tokens | — | MIT | npm |
| Tailwind CSS (на этапе сборки) | 4.x | MIT | https://tailwindcss.com |

## sing-box (GPL-3.0-or-later)
Если вы кладёте `sing-box.exe` в сборку (`resources/bin`), он идёт как отдельная
программа под лицензией **GPL-3.0-or-later** с дополнительными условиями автора:
https://github.com/SagerNet/sing-box/blob/dev-next/LICENSE
Исходный код: https://github.com/SagerNet/sing-box
WaveCloud запускает его как отдельный процесс и не линкуется с ним.
При распространении сборки вместе с `sing-box.exe` приложите текст GPL-3.0
и ссылку на исходный код (эти два пункта выполнены этим файлом и папкой `legal`).

## iOS-версия
| Компонент | Лицензия | Ссылка |
|---|---|---|
| swift-nio, swift-nio-ssl | Apache-2.0 | https://github.com/apple/swift-nio |
| Libbox (sing-box, v1.11.0, собирается в CI из исходников) | GPL-3.0-or-later | https://github.com/SagerNet/sing-box |

**Важно про GPL.** В iOS-приложение Libbox встроен внутрь процесса. Для личной установки
на свой iPhone распространения нет и обязательств нет. Если вы публично раздаёте `.ipa`,
приложение в целом должно распространяться на условиях, совместимых с GPL-3.0, и к нему
нужно приложить исходный код. Эту сборку распространяют отдельно от MIT-лицензии
остальных частей проекта.

## Шрифты и значки
Шрифты не поставляются: используется системный Segoe UI. Иконка приложения
`resources/icon.*` принадлежит автору проекта.
