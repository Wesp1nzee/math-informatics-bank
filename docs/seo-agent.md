# SEO-агент mimir и переезд с osnova-lab.ru

Цель — больше заявок на занятия из Яндекса и Google. В отчёт попадают формы, которые сохранились в PostgreSQL с источником `yandex` или `google`. Клики по Telegram и почте считаются отдельно. Источник определяется в браузере по первому переходу, рекламным меткам и referrer. Блокировки, переходы между устройствами, повторные заявки и скрытый referrer влияют на точность. Старые заявки без источника не пересчитываются.

Обычный запуск сайта без профиля `seo` оставляет агента выключенным. Для действующего VPS используйте прежний каталог проекта, имя Compose и тома. Все команды ниже выполняются из корня репозитория в Bash. Не удаляйте тома. Для первого развёртывания см. [инструкцию VPS](deployment.md).

## 1. Подготовить сайт и закрытые настройки

1. Запишите SHA работающей версии, сохраните вне VPS копии конфигурации, базы и медиа. Запустите `./deploy/backup.sh`. Убедитесь, что есть место для двух сборок Next.js. Не заменяйте действующий `deploy/.env.production` примером.
2. Чтобы перенести домен с прежним оформлением, выполните `git worktree add --detach /srv/site-before-move <SHA-действующего-сайта>` и задайте `FRONTEND_CONTEXT=/srv/site-before-move/frontend` в `deploy/.env.production`. Backend и Compose берите из версии с агентом. Если уже используете новый интерфейс, оставьте `FRONTEND_CONTEXT` пустым.
3. Пока оставьте `SITE_DOMAIN=osnova-lab.ru`, обе переменные `NEXT_PUBLIC_SITE_URL` и `NEXT_PUBLIC_API_BASE_URL` равными `https://osnova-lab.ru`. Для двух доменов временно укажите `ALLOWED_HOSTS=osnova-lab.ru,mimir-lab.ru,localhost,127.0.0.1,api` и `CORS_ORIGINS=https://osnova-lab.ru,https://mimir-lab.ru`. Оставьте `API_BASE_URL=http://api:8000`, без `COOKIE_DOMAIN`. На новом домене потребуется повторный вход.
4. Укажите текущий счётчик `NEXT_PUBLIC_YM_ID` для обеих сборок. В Метрике добавьте оба адреса, цель JavaScript `lead_form_submit` и отдельно события `lead_telegram_open`, `lead_email_open`. До запуска проверьте реквизиты оператора, политику обработки данных, согласия и настройки Вебвизора.

```bash
umask 077
mkdir -p deploy/secrets backups
test -e deploy/.env.seo || install -m 600 deploy/.env.seo.example deploy/.env.seo
site_compose() {
  docker compose --env-file deploy/.env.production -f compose.prod.yaml --profile seo "$@"
}
site_compose build api seo-agent
site_compose up -d --wait db api
site_compose exec -T db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB"' <deploy/seo-permissions.sql
site_compose exec db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB"'
```

API применяет миграции при старте. В psql задайте пароль через `\password seo_agent` и выйдите через `\q`. Используйте отдельный случайный пароль, например из `openssl rand -hex 32`. В `deploy/.env.seo` укажите `DATABASE_URL` с этим паролем, ролью `seo_agent` и реальным именем базы. Этой роли доступны четыре столбца заявок для подсчётов. Имена, контакты и сообщения закрыты.

**Секреты остаются на VPS.** Не публикуйте вывод `docker compose config` и не помещайте токены в `NEXT_PUBLIC_*`, Git, сообщения или снимки экрана.

| Параметр в deploy/.env.seo | Настройка |
|---|---|
| `SEO_BOT_TOKEN`, `SEO_OWNER_ID` | Создайте отдельного бота через @BotFather, отправьте ему /start в личном чате. Нужен числовой user ID владельца. Бот использует getUpdates, без webhook и других потребителей. Оповещения о самих заявках остаются у прежнего бота. |
| `SEO_YANDEX_TOKEN` | OAuth Яндекса с чтением Метрики и Вебмастера (`metrika:read`, `webmaster:hostinfo`). Подтвердите права на оба HTTPS-сайта и доступ к счётчику. |
| `SEO_GOOGLE_FILE=/run/seo/google.json` | Включите Search Console API, добавьте email сервисного аккаунта с правами чтения в оба ресурса. Положите ключ в `deploy/secrets/google.json`. Для ресурсов домена оставьте `SEO_GOOGLE_DOMAIN=true`, для двух префиксов HTTPS укажите `false`. |
| `SEO_DEEPSEEK_KEY`, `SEO_MODEL`, `SEO_BUDGET` | Выделите ключ агента. По умолчанию `deepseek-flash` и 15 USD за календарный месяц UTC. Ноль блокирует генерацию. |
| `SEO_AUTOPUBLISH=false` | Режим наблюдения и рекомендаций. Публикация одобренной владельцем статьи доступна и в этом режиме. |
| `SEO_PREVIOUS_HOST`, `SEO_RENEWAL` | Оставьте пустыми до переключения. |

Чтобы узнать ID, **до старта агента** отправьте боту уникальную фразу. Эта команда выводит только ID и имена отправителей из последних личных сообщений. Сверьте своё имя и ID. Дайте пользователю контейнера доступ только к каталогу и файлу Google.

```bash
site_compose run --rm --no-deps -T seo-agent python - <<'PY'
import os, httpx
url = "https://api.telegram.org/bot" + os.environ["SEO_BOT_TOKEN"] + "/getUpdates"
for item in httpx.get(url).json().get("result", []):
    chat = item.get("message", {}).get("chat", {})
    if chat.get("type") == "private":
        print(chat["id"], chat.get("username"))
PY
agent_uid=$(site_compose run --rm --no-deps -T seo-agent id -u)
sudo chown "$agent_uid" deploy/secrets deploy/secrets/google.json
sudo chmod 700 deploy/secrets
sudo chmod 400 deploy/secrets/google.json
site_compose run --rm --no-deps seo-agent python -m scripts.seo_check
```

Проверка показывает доступ к PostgreSQL, сайту, Telegram, DeepSeek, Google, Метрике и Вебмастеру. Она не рассылает сообщения и не запускает платную генерацию. При ошибке исправьте доступ и повторите. Для одного мониторинга можно оставить ключи пустыми, проверка обозначит эти интеграции как недоступные.

## 2. Проверить новый домен до переключения

Настройте A и при наличии IPv6 корректные AAAA для обоих доменов и обоих www на VPS. Проверьте порты 80/443, DNS и подтверждение прав через DNS TXT. На время проверки остановите публикацию материалов. Снимок хранит только публичные пути. Каждую попытку делайте с новым именем.

```bash
baseline="osnova-$(date -u +%Y%m%dT%H%M%SZ).seo-snapshot.json"
site_compose exec -T api python -m scripts.site_move snapshot "/tmp/$baseline"
site_compose cp "api:/tmp/$baseline" "backups/$baseline"
site_compose -f compose.prepare.yaml up -d --build --wait web-next caddy
check_move() {
  site_compose exec -T api sh -c 'cat > "/tmp/$1"' sh "$baseline" <"backups/$baseline"
  site_compose exec -T api python -m scripts.site_move "$1" "/tmp/$baseline"
}
check_move before
```

Временный `web-next` использует ту же базу и собирается с URL mimir. Дождитесь выдачи TLS. Проверьте вручную главную, задачу, статью, авторизацию и форму. Команда `before` проверяет доступность, карту, robots.txt, canonical, заголовки, ссылки и наличие старых адресов. Устраните ошибки до включения 301. Не держите две индексируемые копии дольше проверки. Если проверка не удалась, верните штатный Caddy командой `site_compose up -d --no-deps --force-recreate caddy` и остановите `web-next` через временный файл Compose.

## 3. Переключить домен

Если агент работал на старом сайте, остановите его через `site_compose stop seo-agent`. Повторите резервное копирование. Подготовьте новый образ до остановки временного сайта.

- В `deploy/.env.production` задайте `SITE_DOMAIN=mimir-lab.ru`, `NEXT_PUBLIC_SITE_URL=https://mimir-lab.ru`, `NEXT_PUBLIC_API_BASE_URL=https://mimir-lab.ru`, `ALLOWED_HOSTS=mimir-lab.ru,localhost,127.0.0.1,api`, `CORS_ORIGINS=https://mimir-lab.ru`.
- В `deploy/.env.seo` задайте `SEO_PREVIOUS_HOST=osnova-lab.ru` и `SEO_RENEWAL` с фактической датой окончания регистрации старого домена в формате YYYY-MM-DD. Напоминание придёт при остатке до 45 дней.

```bash
live_compose() { site_compose -f compose.move.yaml "$@"; }
live_compose build web
live_compose up -d --wait api web caddy
site_compose -f compose.prepare.yaml stop web-next
check_move after
live_compose run --rm --no-deps seo-agent python -m scripts.seo_check
```

**При всех следующих обновлениях Caddy применяйте оба файла** `-f compose.prod.yaml -f compose.move.yaml`. Иначе старый домен потеряет редиректы. Bash-функции и имя `baseline` действуют в текущей сессии. После нового входа восстановите их. Не запускайте одновременно конфигурации prepare и move.

Для GET/HEAD старый домен и www должны отдавать 301 сразу на соответствующий HTTPS-адрес mimir с путём и параметрами. POST на старый адрес отклоняется. `after` проверяет старые URL, карту, robots.txt и пример с параметрами. Отдельно проверьте www и HTTPS в браузере. При серьёзной проблеме до подачи заявок на переезд восстановите предыдущие настройки домена и сборку `site_compose up -d --build --wait api web caddy`, сохранив актуальную БД. Постоянные редиректы могут оставаться в кеше браузера.

Отправьте `https://mimir-lab.ru/sitemap.xml` в обе системы. В старых ресурсах подайте заявки через «Переезд сайта» Яндекса и Change of Address Google. Сохраните права, DNS, TLS и продлевайте старый домен минимум год после перехода. После проверки индексации нового домена уберите `FRONTEND_CONTEXT` и выполните `live_compose up -d --build --wait web`, затем снова `check_move after`. Именно эта версия фронтенда поддерживает атрибуцию заявок и динамические SEO-правки. Если том карты создался при старой сборке, проверьте запись в него командой `live_compose exec -T web test -w /app/sitemaps`. При необходимости выполните `live_compose exec -T -u root web chown nextjs:nodejs /app/sitemaps`.

## 4. Эксплуатация

```bash
live_compose up -d --no-deps seo-agent
live_compose ps
live_compose logs --tail 60 seo-agent
```

До переезда эти же команды можно выполнять через `site_compose` с прежним доменом в режиме наблюдения. При смене домена отсчёт наблюдений начинается заново. После изменения настроек применяйте `live_compose up -d --no-deps --force-recreate seo-agent`. Для полной остановки используйте `live_compose stop seo-agent`.

- Каждые 5 минут агент проверяет главную и БД. Ежедневно обходит карту, проверяет 301 со старого домена и www после переезда и загружает отчёты. Источники могут запаздывать. Яндекс при первом запуске даёт только недавнюю историю, статистика за 28 дней накапливается постепенно. Позиции взвешены по показам. Трафик и заявки сравниваются через 7, 14 и 28 дней. Такие сравнения сами по себе не доказывают эффект правки.
- В Telegram доступны `/status`, `/report`, `/positions`, `/leads`, `/budget`, `/ideas`, `/drafts`, `/changes`. Еженедельно приходит сводка. При наличии темы создаётся черновик статьи с разбором. Проверьте условие, решение и ответ, затем выберите «Одобрить», «Отклонить» или «Доработать». В банк задач агент ничего не добавляет. Изменённый вручную черновик требует новой проверки в админке.
- После проверки отчётов и тестовой заявки включите `SEO_AUTOPUBLISH=true` и пересоздайте контейнер. Автоматика требует двух недель наблюдения, 14 обходов, актуальной статистики трёх источников и Telegram. Разрешены только title, description и до трёх внутренних ссылок в блоке «По теме». Лимит — три правки за семь дней, одна на URL за 28 дней. При несовпадении HTML с ожидаемым агент возвращает прежнюю версию. Статьи всегда требуют подтверждения.
- `/pause` останавливает публикации, `/resume` снимает паузу в пределах настроек. Сбор данных и генерация продолжаются. `/changes 12` покажет правку страницы, `/rollback 12` предложит кнопку возврата версии или снятия статьи. Остановка контейнера сохраняет ранее опубликованные изменения.
- DeepSeek получает публичные материалы и признаки спроса. Контакты и исходные поисковые запросы не передаются. Перед каждым запросом резервируется верхняя оценка стоимости, при таймауте резерв сохраняется. На 80% приходит предупреждение. Бюджет ограничивает расчётные расходы этого агента. Сверяйте цены в `ai.PRICES` с [тарифами](https://api-docs.deepseek.com/quick_start/pricing), контролируйте фактический баланс и другие приложения с доступом к аккаунту.
- Для внешней проверки при недоступности самого VPS включите GitHub Actions, задайте переменную репозитория `MONITOR_DOMAIN=mimir-lab.ru` и, при необходимости, секреты отдельного бота `MONITOR_TELEGRAM_TOKEN`, `MONITOR_TELEGRAM_OWNER`. Расписание примерно раз в 15 минут работает после попадания workflow в основную ветку. Учитывайте квоту Actions.
- Перед восстановлением БД остановите агент. После восстановления повторите выдачу прав, проверьте пароль и `seo_check`. Сверьте расходы текущего месяца с кабинетом DeepSeek, поскольку восстановление меняет историю резервов. До сверки оставьте `SEO_BUDGET=0`.
