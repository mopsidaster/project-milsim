# MILSIM*

![HTML5](https://img.shields.io/badge/HTML5-E34F26?style=for-the-badge&logo=html5&logoColor=white)
![CSS3](https://img.shields.io/badge/CSS3-1572B6?style=for-the-badge&logo=css3&logoColor=white)
![JavaScript](https://img.shields.io/badge/JavaScript-F7DF1E?style=for-the-badge&logo=javascript&logoColor=black)

**MILSIM** — компьютерная игра в жанре RTT (Real-Time Tactics) и военного симулятора.

## О проекте
Проект представляет собой пошаговую тактическую игру с видом сверху, сфокусированную на управлении отрядом, тактическом планировании и использовании местности.

## Технологии
Игра разрабатывается на чистом **HTML5, CSS3 и JavaScript** без использования сторонних фреймворков, с рендерингом через `<canvas>`.

## Структура проекта
Клиент подключается обычными `<script>`-тегами из `client/index.html`, без сборщика. Сначала загружается базовый файл с классом или объектом, затем файлы-расширения, поэтому порядок подключения важен.

- `client/js/core/`, `client/js/map/`, `client/js/entities/` — конфигурация, ассеты, карта и игровые сущности.
- `client/js/scenes/game.js` — конструктор, игровой цикл и `destroy`; остальные методы разнесены по `client/js/scenes/game/` (действия, ИИ, бой, видимость, ввод, RTT, отрисовка).
- `client/js/scenes/editor.js` + `client/js/scenes/editor/` — редактор карт: ядро и инструменты, ввод, отрисовка.
- `client/js/ui/ui.js` — состояние и общие помощники; `client/js/ui/init.js` — инициализация и меню; остальные файлы `client/js/ui/` — профиль, друзья, чат, личные сообщения, сообщество, настройка карты, редактор, распределение, игровой экран и модальные окна.
- `server/server.js` — точка входа Express; `server/db.js` — SQLite и схема, `server/auth.js` — JWT и загрузка аватаров, `server/realtime.js` — WebSocket, чат и присутствие, `server/routes/` — REST-маршруты.

Методы сцен и `UI` разбиты по файлам через `Object.assign(Game.prototype, ...)`, `Object.assign(Editor.prototype, ...)` и `Object.assign(UI, ...)`. Новый файл нужно подключить в `client/index.html` после базового.

## Запуск
Для локального запуска игры достаточно открыть файл `index.html` в браузере или запустить локальный сервер (например, `python -m http.server`).

## Управление
- **ЛКМ** — выбор юнита / действие.
- **ПКМ** — отмена выбора / контекстное меню.
- **WASD / Стрелки** — перемещение камеры.
- **Колесо мыши** — зум.
- **Shift + ЛКМ** — панорамирование.

## Статус
В активной разработке.
