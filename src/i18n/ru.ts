import type { DealType, PlusOneReasonCode } from '../types/deal.js';

export interface Translations {
  free: string;
  discount100: string;
  dealTypes: Record<DealType, string>;
  dealTypeShort: Record<DealType, string>;
  labels: {
    source: string;
    platform: string;
    oldPrice: string;
    price: string;
    plusOne: string;
    endsAt: string;
    steamRating: string;
    cardsAndAchievements: string;
    instructions: string;
    noEndDate: string;
    freeWeekendNote: string;
    viaAttribution: (attr: string) => string;
    cardsYes: string;
    cardsNo: string;
    cardsNoDrops: string;
    achievements: (count: number) => string;
    reviews: (pct: number, count: string) => string;
    claimButton: string;
    redditButton: string;
    ggDealsButton: string;
    storeHubButton: (name: string) => string;
    steamButton: string;
    steamDbButton: string;
  };
  plusOne: {
    yes: string;
    no: string;
    na: string;
    unknown: string;
    reasons: Record<PlusOneReasonCode, string>;
  };
  presets: Record<'detailed' | 'compact' | 'card' | 'minimal' | 'gamer', { name: string; desc: string }>;
  ui: {
    noPermission: string;
    setupSuccess: (channelId: string) => string;
    dashboardTitle: string;
    tabOverview: string;
    tabChannels: string;
    tabStyle: string;
    tabFields: string;
    tabFilters: string;
    tabExtras: string;
    previewBtn: string;
    enabledOn: string;
    enabledOff: string;
    notSet: string;
    saved: string;
    invalidColor: string;
    invalidNumber: string;
    noDealsFound: string;
    activeDealsTitle: (page: number, totalPages: number, total: number) => string;
    prev: string;
    next: string;
    checkRunning: string;
    checkDone: (fetched: number, active: number, sent: number, failed: number) => string;
    statusTitle: string;
    samplePreviewHeader: string;
    modalCustomColorTitle: string;
    modalFooterTitle: string;
    modalKeywordsTitle: string;
    modalMinPriceTitle: string;
    modalEmojisTitle: string;
    modalDescLenTitle: string;
    fieldNames: Record<string, string>;
    toggleLabels: {
      enabled: string;
      onlyPlusOne: string;
      autoThread: string;
    };
    presetLabel: string;
    imageModeLabel: string;
    colorModeLabel: string;
    regionLabel: string;
    localeLabel: string;
    sourcesLabel: string;
    platformsLabel: string;
    typesLabel: string;
    mainChannelLabel: string;
    weekendChannelLabel: string;
    defaultRoleLabel: string;
    freeToKeepRoleLabel: string;
    freeWeekendRoleLabel: string;
    plusOneRoleLabel: string;
  };
}

export const ru: Translations = {
  free: 'БЕСПЛАТНО',
  discount100: '-100%',
  dealTypes: {
    free_to_keep: '🆓 100% скидка (навсегда)',
    steam_key: '🔑 Бесплатный ключ Steam',
    free_weekend: '⏳ Бесплатные выходные',
    dlc: '🧩 Бесплатное DLC',
    loot: '🎒 Внутриигровой лут / набор',
    beta: '🧪 Бета-тест / Ранний доступ',
  },
  dealTypeShort: {
    free_to_keep: '100% скидка',
    steam_key: 'Ключ Steam',
    free_weekend: 'Бесплатные выходные',
    dlc: 'DLC',
    loot: 'Лут',
    beta: 'Бета',
  },
  labels: {
    source: '📍 Откуда раздача',
    platform: '🖥️ Платформа',
    oldPrice: '💰 Старая цена',
    price: '💰 Цена',
    plusOne: '🏅 +1 к значку коллекционера',
    endsAt: '⏰ До окончания',
    steamRating: '⭐ Отзывы Steam',
    cardsAndAchievements: '🃏 Карточки и достижения',
    instructions: '📋 Как забрать',
    noEndDate: 'Пока есть ключи / дата не указана',
    freeWeekendNote: 'Временный доступ — игра пропадёт из библиотеки после окончания акции.',
    viaAttribution: (attr) => `Данные: ${attr}`,
    cardsYes: 'Карточки есть (выпадают)',
    cardsNo: 'Без карточек',
    cardsNoDrops: 'Карточки есть (не выпадают)',
    achievements: (count) => `🏆 Достижения: ${count}`,
    reviews: (pct, count) => `${pct}% положительных (${count})`,
    claimButton: '🎁 Забрать раздачу',
    redditButton: '💬 Тред на Reddit',
    ggDealsButton: '📰 Инструкция на GG.deals',
    storeHubButton: (name) => `🔗 Сайт ${name}`,
    steamButton: '🎮 Страница Steam',
    steamDbButton: '📊 SteamDB',
  },
  plusOne: {
    yes: '✅ Да (+1 к значку)',
    no: '❌ Нет (+0)',
    na: '➖ Не применимо (не Steam)',
    unknown: '❔ Не проверено',
    reasons: {
      retail_steam_key: 'Активация ключом Steam даёт +1 к счётчику игр',
      steam_store_no_cost: 'Прямая раздача 100% в Steam (No Cost) обычно не даёт +1 и карточки',
      free_weekend: 'Бесплатные выходные не добавляют игру навсегда и не дают +1',
      profile_features_limited: 'Функции профиля ограничены (Profile Features Limited)',
      steam_learning: 'Steam ещё изучает игру (Steam is learning about this game)',
      not_base_game: 'Это DLC, лут или бета, а не основная игра',
      f2p_game: 'Бесплатная игра (Free-to-Play) не даёт +1',
      not_steam: 'Раздача не для Steam',
      unverified: 'Не удалось автоматически проверить страницу игры в Steam',
    },
  },
  presets: {
    detailed: { name: '📋 Подробный (detailed)', desc: 'Все поля, баннер, описание, +1 и таймер' },
    compact: { name: '⚡ Компактный (compact)', desc: 'Мини-карточка с миниатюрой и главными данными' },
    card: { name: '🖼️ Карточка (card)', desc: 'Акцент на большом превью, цене, +1 и сроке' },
    minimal: { name: '🌿 Минималистичный (minimal)', desc: 'Одна чистая строка с ключевыми фактами' },
    gamer: { name: '🎯 Геймер (gamer)', desc: 'Расширенная аналитика Steam: рейтинг, карточки, ачивки' },
  },
  ui: {
    noPermission: '❌ Для изменения настроек нужно право **Управление сервером (Manage Server)**.',
    setupSuccess: (channelId) => `✅ Бот настроен! Уведомления о раздачах будут приходить в <#${channelId}>. Откройте \`/settings\` для тонкой настройки.`,
    dashboardTitle: '⚙️ Настройки FreeGameAlertDS',
    tabOverview: 'Обзор',
    tabChannels: 'Каналы и роли',
    tabStyle: 'Стиль',
    tabFields: 'Поля',
    tabFilters: 'Фильтры',
    tabExtras: 'Доп.',
    previewBtn: '👁️ Предпросмотр',
    enabledOn: '🟢 Включено',
    enabledOff: '🔴 Выключено',
    notSet: 'Не задано',
    saved: '✅ Настройки сохранены.',
    invalidColor: '❌ Неверный HEX-цвет. Пример: `#ff9800` или `#2ecc71`.',
    invalidNumber: '❌ Введите корректное число.',
    noDealsFound: 'Сейчас нет активных раздач по заданным фильтрам.',
    activeDealsTitle: (page, totalPages, total) => `🎮 Активные раздачи (${total}) — стр. ${page}/${totalPages}`,
    prev: '◀ Назад',
    next: 'Вперёд ▶',
    checkRunning: '🔄 Запускаю проверку всех источников… Это может занять 10–25 секунд.',
    checkDone: (fetched, active, sent, failed) =>
      `✅ Проверка завершена!\n• Получено записей: **${fetched}**\n• Актуальных после объединения: **${active}**\n• Отправлено уведомлений: **${sent}**\n• Ошибок доставки: **${failed}**`,
    statusTitle: '📊 Статус FreeGameAlertDS',
    samplePreviewHeader: '👁️ **Предпросмотр отображения раздач** (тестовые примеры, не отправлено в основной канал):',
    modalCustomColorTitle: 'Свой цвет эмбеда (HEX)',
    modalFooterTitle: 'Свой текст подвала (footer)',
    modalKeywordsTitle: 'Стоп-слова (через запятую)',
    modalMinPriceTitle: 'Минимальная старая цена ($ USD)',
    modalEmojisTitle: 'Авто-реакции (эмодзи через запятую)',
    modalDescLenTitle: 'Макс. длина описания (50–1000)',
    fieldNames: {
      showDescription: 'Мини-описание игры',
      showOldPrice: 'Старая цена и скидка',
      showSource: 'Откуда раздача',
      showPlatform: 'Платформа активации',
      showPlusOne: '+1 к значку коллекционера',
      showEndTime: 'Таймер окончания',
      showSteamRating: 'Отзывы Steam',
      showCardsAndAchievements: 'Карточки и достижения',
      showInstructions: 'Инструкция получения',
      showButtons: 'Кнопки-ссылки',
      showSteamDbButton: 'Кнопка SteamDB',
      showFooter: 'Подвал (footer)',
    },
    toggleLabels: {
      enabled: 'Уведомления бота',
      onlyPlusOne: 'Только игры с +1',
      autoThread: 'Создавать ветку (thread)',
    },
    presetLabel: 'Вариант отображения (пресет)',
    imageModeLabel: 'Режим изображений',
    colorModeLabel: 'Режим цвета полосы',
    regionLabel: 'Регион цен Steam/Epic',
    localeLabel: 'Язык уведомлений',
    sourcesLabel: 'Источники раздач',
    platformsLabel: 'Целевые платформы',
    typesLabel: 'Типы раздач',
    mainChannelLabel: 'Основной канал раздач',
    weekendChannelLabel: 'Отдельный канал бесплатных выходных',
    defaultRoleLabel: 'Роль для всех раздач',
    freeToKeepRoleLabel: 'Роль для 100% скидок и ключей',
    freeWeekendRoleLabel: 'Роль для бесплатных выходных',
    plusOneRoleLabel: 'Роль для раздач с +1',
  },
};
