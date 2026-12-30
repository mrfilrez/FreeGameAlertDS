# 🎮 FreeGameAlertDS

Полностью настраиваемый Discord-бот на **TypeScript (Node.js 22, discord.js v14)** для мониторинга:
- **100% скидок (навсегда / Free-to-Keep)** в **Steam**, **Epic Games Store**, **GOG**, **Itch.io**, **Ubisoft Connect**
- **Раздач ключей Steam** со сторонних площадок: **Fanatical**, **Lenovo Legion Gaming**, **Alienware Arena**, **Humble Bundle**, **IndieGala** и др.
- **Бесплатных выходных (Free Weekends)** в Steam
- **Бесплатных DLC, лута и бета-тестов** (по желанию — включаются/выключаются фильтрами)

---

## ✨ Возможности

- **Мульти-источниковый агрегатор (8 провайдеров):**
  1. `epic` — официальный API Epic Games Store (`freeGamesPromotions`)
  2. `steam_store` — прямой сканер 100% скидок в Steam
  3. `steam_free_weekend` — детектор бесплатных выходных Steam (с верификацией по HTML страницы игры!)
  4. `gamerpower` — API GamerPower (с кэшируемым определением настоящего источника по `Location` редиректа: Fanatical, Lenovo, Alienware, Humble и т.д.)
  5. `cheapshark` — сканер 100% скидок CheapShark (Steam, Fanatical, Epic, GOG, IndieGala)
  6. `bluesky_fgf` — публичный ATProto-поток `@freegamefindings.bsky.social` (замена закрытому RSS Reddit r/FreeGameFindings)
  7. `ggdeals_rss` — RSS-лента бесплатных раздач GG.deals (ключ-дропы Lenovo, Fanatical, Humble и бесплатные выходные)
  8. `itad` — опциональная интеграция с IsThereAnyDeal API v2 (при указании `ITAD_API_KEY`)

- **Автоматическая проверка `+1` к значку коллекционера Steam:**
  Для каждой игры для Steam бот запрашивает `store.steampowered.com/api/appdetails` и страницу магазина (с обходом age-gate cookie) и определяет:
  - **✅ Да (+1)** — активация розничного **ключа Steam** (Fanatical, Lenovo, Alienware, Humble и др.) для основной платной игры без ограничений профиля.
  - **❌ Нет (+0)** с указанием причины:
    - прямая 100% раздача в Steam (`No Cost`) — обычно не даёт `+1` и карточки;
    - бесплатные выходные (временная лицензия);
    - `Profile Features Limited` (ограниченные функции профиля);
    - `Steam is learning about this game` (Steam ещё изучает игру);
    - DLC, внутриигровой лут, бета или Free-to-Play игра.
  - Также извлекаются: **старая цена в нужном регионе (UA/US/EU/RU/KZ/GB)**, **мини-описание**, **превью-баннер**, **отзывы Steam**, **наличие и выпадение карточек**, **количество достижений** и **точный таймер окончания** (в формате Discord `<t:UNIX:R>` + локальная дата).

- **5 пресетов отображения эмбедов + полная кастомизация:**
  - `detailed` — подробный (все поля, баннер, описание, `+1`, таймер, оценки)
  - `compact` — компактный (миниатюра и основные поля)
  - `card` — карточка (большой баннер, цена, `+1`, таймер)
  - `minimal` — минималистичный (одна чистая строка)
  - `gamer` — расширенная аналитика Steam (жанры, отзывы, карточки, достижения)
  - Режимы изображений: `preset`, `banner`, `thumbnail`, `both`, `none`
  - Режимы цвета: по источнику (`source`), по типу раздачи (`type`), свой HEX (`custom`)
  - 12 переключаемых полей (описание, старая цена, источник, платформа, `+1`, таймер, отзывы, карточки/ачивки, инструкция, кнопки, SteamDB, подвал)
  - Индивидуальные настройки для каждого Discord-сервера (хранятся в **SQLite**)

- **Надёжность и защита от дублей:**
  - Дедупликация раздач между источниками с умным объединением (прямая ссылка + лучшая картинка + точный дедлайн + старая цена).
  - Таблица `sent_notifications` в SQLite гарантирует отсутствие повторной отправки при перезапусках.
  - Не требуются привилегированные Discord Intents (достаточно `Guilds`).

---

## 🛠️ Команды бота

| Команда | Описание | Доступ |
| --- | --- | --- |
| `/setup` | Быстрая настройка канала, стиля, канала бесплатных выходных, роли, языка и региона | Manage Server |
| `/settings` | Интерактивная панель настроек (вкладки: Обзор, Каналы и роли, Стиль, Поля, Фильтры, Доп.) | Manage Server |
| `/style` | Быстрая смена пресета, режима картинок, цвета, HEX, подвала и длины описания | Manage Server |
| `/filters` | Фильтрация типов раздач, `only_plus_one`, мин. цены USD и стоп-слов | Manage Server |
| `/preview [style]` | Предпросмотр эмбедов на примерах (можно сравнить все 5 стилей) | Все |
| `/deals [platform] [type]` | Список актуальных раздач с пагинацией | Все |
| `/check` | Принудительная проверка всех источников прямо сейчас | Manage Server |
| `/status` | Аптайм, интервал, состояние каждого провайдера и статистика БД | Все |

---

## 🚀 Установка и запуск

### 1. Создайте Discord-приложение и бота
1. Откройте [Discord Developer Portal](https://discord.com/developers/applications) → **New Application**.
2. В разделе **Bot** создайте бота, скопируйте **Token**.
3. В разделе **General Information** скопируйте **Application ID (Client ID)**.
4. В **OAuth2 → URL Generator** выберите scopes `bot`, `applications.commands` и права:
   - `View Channels`, `Send Messages`, `Embed Links`, `Add Reactions`, `Create Public Threads`, `Send Messages in Threads`.
5. Пригласите бота на ваш сервер. Привилегированные Intents включать **не нужно**.

### 2. Локальный запуск (Node.js 22+)
```bash
npm install
cp .env.example .env
# Заполните DISCORD_TOKEN и DISCORD_CLIENT_ID (и опционально DISCORD_GUILD_ID для мгновенной регистрации команд)

# Зарегистрировать слеш-команды
npm run deploy

# Сборка и запуск
npm run build
npm start
```

Для разработки с автоперезагрузкой:
```bash
npm run dev
```

### 3. Запуск через Docker
```bash
cp .env.example .env
# Заполните DISCORD_TOKEN и DISCORD_CLIENT_ID

docker compose up -d --build
# Регистрация команд (однократно)
docker compose exec freegamealertds node dist/deploy-commands.js
```

### 4. Сухой прогон (проверка источников без токена Discord)
```bash
npm run smoke
```

---

## ⚙️ Переменные окружения (`.env`)

| Переменная | По умолчанию | Описание |
| --- | --- | --- |
| `DISCORD_TOKEN` | — | Токен Discord-бота (обязательно) |
| `DISCORD_CLIENT_ID` | — | Client ID приложения (обязательно) |
| `DISCORD_GUILD_ID` | пусто | ID сервера для мгновенной регистрации команд |
| `POLL_INTERVAL_MINUTES` | `10` | Интервал опроса источников (мин.) |
| `MAX_POSTS_PER_CYCLE` | `10` | Максимум постов за один цикл на сервер |
| `DEFAULT_LOCALE` | `ru` | Язык по умолчанию (`ru` / `en`) |
| `DEFAULT_STEAM_REGION` | `ua` | Регион цен по умолчанию (`ua`, `us`, `eu`, `ru`, `kz`, `gb`) |
| `DATABASE_PATH` | `./data/freegamealert.db` | Путь к SQLite файлу |
| `LOG_LEVEL` | `info` | Уровень логирования Pino |
| `ITAD_API_KEY` | пусто | Опциональный ключ IsThereAnyDeal API v2 |
| `ENABLE_PROVIDERS` | все | Список провайдеров через запятую |

---

## 🧪 Тестирование

```bash
npm run typecheck   # Проверка типов TypeScript
npm run build       # Сборка в dist/
npm test            # Все unit и integration тесты (Vitest)
npm run smoke       # Живой dry-run опрос API и валидация эмбедов
```

---

## ℹ️ Благодарность / Attribution
Данные о части раздач получены через бесплатный открытый API [GamerPower.com](https://www.gamerpower.com). В уведомлениях, использующих данные GamerPower, бот автоматически указывает атрибуцию в подвале эмбеда.

### Источник раздачи из Reddit (опционально)

Bluesky FGF часто содержит только короткую ссылку на дискуссию Reddit. Чтобы
определить реальный магазин и показать кнопку получения ключа, можно подключить
официальный Reddit Data API: запросить разрешение на приложение по
[правилам Reddit](https://support.reddithelp.com/hc/en-us/articles/16160319875092-Reddit-Data-API-Wiki)
и указать в `.env` значения `REDDIT_CLIENT_ID`, `REDDIT_CLIENT_SECRET` и
`REDDIT_USER_AGENT` (уникальный агент приложения, например
`linux:FreeGameAlertDS:1.0 (by /u/yourusername)`). Бот автоматически получает
и обновляет OAuth-токен. Без доступа он не запрашивает Reddit, продолжая
использовать Bluesky и другие источники, а неизвестный магазин не угадывает.
