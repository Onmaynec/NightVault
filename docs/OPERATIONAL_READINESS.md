# Operational readiness

## Цель

Проверки readiness отвечают на два разных вопроса:

- `scripts/doctor.js` — можно ли безопасно запускать и собирать проект в текущем окружении;
- `server/services/readiness.js` — готовы ли подсистемы уже запущенного NightVault.

## Статусы

- `pass` — проверка пройдена;
- `warn` — приложение может работать, но конфигурацию стоит усилить;
- `fail` — запуск или эксплуатация небезопасны либо подсистема не готова.

Общий `ok` становится `false` только при наличии `fail`. Поле `degraded` показывает состояние без ошибок, но с предупреждениями.

## Публичные и приватные отчёты

По умолчанию readiness не возвращает локальные пути к данным, сертификату и ключу. Они добавляются только при вызове:

```js
collectReadinessReport(db, config, { private: true });
```

Приватный режим предназначен для локальной админ-панели и debug report, а не для публичного HTTP endpoint.

## Сеть

Без TLS безопасным считается только loopback bind:

```text
127.0.0.1
localhost
::1
```

При использовании `0.0.0.0`, LAN, Radmin VPN или другого сетевого интерфейса настрой TLS либо ограничь доступ доверенной сетью и firewall.

TLS-переменные задаются парой:

```bat
set NIGHTVAULT_TLS_CERT=C:\NightVault\certs\server.crt
set NIGHTVAULT_TLS_KEY=C:\NightVault\certs\server.key
```

Частичная конфигурация считается ошибкой.

## CORS

Не используй `*` для публичного сервера. Указывай точные origins:

```bat
set NIGHTVAULT_CORS_ORIGINS=null,https://chat.example.com
```

## CI и release

Перед сборкой workflow выполняет:

```bat
node scripts/release-integrity.js
npm run doctor
npm run check
npm test
```

Для теговой сборки дополнительно проверяется точное совпадение тега с `v<package.version>`.
