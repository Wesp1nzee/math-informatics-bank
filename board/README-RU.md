# Tutor Board для онлайн-занятий

Редактор из [Tutor Board](https://github.com/Wesp1nzee/tutor-board/tree/ea9978ec5f8dc6791090930fb732394797d6d1e0) собран для маршрута `/urok/<id>`. Папка `packages` содержит исходники Excalidraw и работу с PDF. В `tutor` находятся интерфейс урока, звонок, синхронизация и локальное хранилище преподавателя.

Для разработки используйте Node.js 22.22+ и Yarn Classic 1.22.22. Выполняйте команды из этой папки.

```sh
yarn install --frozen-lockfile --non-interactive
yarn test:typecheck
yarn tutor:lint
yarn tutor:test
yarn tutor:build
```

Для браузерной проверки `yarn tutor:e2e` сначала запустите API, сайт и Caddy по [инструкции для онлайн-занятий](../docs/online-lessons.md). Там же описаны перенос доски, требования к VPS и настройка TURN. Windows-приложение и его локальный сервер остаются в отдельном репозитории.
