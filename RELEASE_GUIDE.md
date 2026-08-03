# NightVault release guide

Релиз создаётся из проверенного commit в `main`. Версия берётся только из `package.json`; workflow не должен содержать жёстко прошитый номер версии.

## 1. Подготовка ветки

```bat
git checkout main
git pull --ff-only
git checkout -b release/nightvault-X.Y.Z
```

Обнови:

- `package.json` и `package-lock.json`;
- `assets/changelog.json`;
- `release-history/read_versionX.Y.ZRELEASE.md`;
- пользовательскую документацию при необходимости.

Не используй patch-скрипт повторно на уже обновлённой ветке.

## 2. Локальная проверка

```bat
npm install
npm run doctor
npm run check
node --test tests/readiness.test.js
npm test
node scripts/release-integrity.js
```

Для строгой проверки предупреждений:

```bat
node scripts/doctor.js --strict
node scripts/release-integrity.js --strict
```

## 3. Реальная Electron проверка

```bat
set NIGHTVAULT_FORCE_REAL_ELECTRON=1
npm run e2e:real
start-server-admin.bat
start-client-profile.bat test-account-1
start-client-profile.bat test-account-2
```

Проверь вручную авторизацию, чаты, контакты, вложения, голосовые сообщения, профиль, настройки, E2EE Health, context menu, emoji panel, debug pack и админку.

## 4. Pull request

```bat
git status --short
git add -A
git commit -m "Release NightVault X.Y.Z"
git push -u origin release/nightvault-X.Y.Z
```

Создай PR в `main`, дождись зелёных проверок и только затем выполняй merge.

## 5. Тег

После merge:

```bat
git checkout main
git pull --ff-only
node -p "'v' + require('./package.json').version"
git tag vX.Y.Z
git push origin vX.Y.Z
```

Тег нельзя принудительно перезаписывать. `scripts/release-integrity.js` остановит сборку, если тег не совпадает с `package.json`.

## 6. Ожидаемые assets

```text
NightVault-Setup-X.Y.Z.exe
NightVault-Setup-X.Y.Z.exe.blockmap
NightVault-X.Y.Z-x64.exe
latest.yml
```

GitHub Actions также сохраняет Windows artifacts на 14 дней.

## 7. Rollback

Опубликованный тег и release не переписываются. При проблеме:

1. останови распространение проблемной версии;
2. создай revert commit или исправляющий PR;
3. выпусти новый patch-релиз `X.Y.(Z+1)`;
4. опиши причину и миграционные действия в release notes.
