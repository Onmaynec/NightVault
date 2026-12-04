# NightVault 1.4.7

NightVault — self-hosted desktop messenger на Electron и Node.js с личными и групповыми чатами, файлами, E2EE-слоем, контактами, синхронизацией, модерацией и отдельной серверной админ-панелью.

Текущая ветка разработки усиливает эксплуатационную надёжность проекта: диагностику окружения, readiness-отчёты и выпуск Windows-сборок без жёстко прошитой версии.

## Быстрый запуск

```bat
npm install
npm run doctor
npm run verify
```

Клиент:

```bat
npm run client
```

Сервер:

```bat
npm run server
```

Админ-панель со встроенным сервером:

```bat
start-server-admin.bat
```

## Несколько клиентов на одном ПК

Для раздельных сессий, localStorage и E2EE-ключей используй именованные профили:

```bat
start-client-profile.bat test-account-1
start-client-profile.bat test-account-2
```

## Диагностика

Обычная проверка:

```bat
npm run doctor
```

Машиночитаемый отчёт:

```bat
node scripts/doctor.js --json
```

Строгий режим, в котором предупреждения также считаются ошибками:

```bat
node scripts/doctor.js --strict
```

Doctor проверяет обязательные файлы, Node.js, синхронизацию package-lock, changelog, доступность runtime-каталога, TLS-конфигурацию, CORS и базовые ресурсы системы.

## Readiness

`server/services/readiness.js` возвращает статусы `pass`, `warn` и `fail`, не раскрывая локальные пути в публичном отчёте. Проверяются:

- версия и схема данных;
- доступность runtime-каталога;
- контакты, файлы и журнал безопасности;
- E2EE и sync engine;
- TLS-пара, сетевой bind и CORS.

Подробности: `docs/OPERATIONAL_READINESS.md`.

## Проверки перед PR

```bat
npm run doctor
npm run check
node --test tests/readiness.test.js
npm test
node scripts/release-integrity.js
```

Для реального Electron smoke-test:

```bat
set NIGHTVAULT_FORCE_REAL_ELECTRON=1
npm run e2e:real
```

## Релиз

Release workflow сам читает версию из `package.json`. Для теговой сборки тег обязан точно совпадать с `v<package.version>`.

```bat
node scripts/release-integrity.js --tag v1.4.7
```

Полная процедура описана в `RELEASE_GUIDE.md`.

## Архитектурный принцип

NightVault сохраняет compatibility layers и не переписывает монолитный renderer одним большим изменением. Новые функции добавляются отдельными модулями, проверяются статическими аудитами и подключаются постепенно, чтобы не ломать сообщения, файлы и E2EE.
