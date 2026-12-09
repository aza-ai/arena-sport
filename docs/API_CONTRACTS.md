# Спецификация REST API ARENA SPORT

Базовый префикс в текущем Express-прототипе: `/api` (в Laravel 12: `/api/v1`).
Авторизация: заголовок `Authorization: Bearer <token>`.

## Публичные маршруты
- `GET /api/health` — статус сервера, активный AI-режим (`gemini` | `demo`), флаг демо-режима.
- `GET /api/public/catalog` — виды спорта, объекты, тренеры, секции, расписание, абонементы, новости, опубликованные отзывы, акции, FAQ, галерея.
- `GET /api/bookings/availability?facilityId={id}&date={YYYY-MM-DD}` — доступность почасовых слотов объекта на дату.
- `POST /api/contacts` — отправка сообщения с формы контактов.

## Аутентификация и профиль
- `POST /api/auth/register` — регистрация клиента (`scrypt` хэш пароля).
- `POST /api/auth/login` — вход по email и паролю.
- `POST /api/auth/demo-login` — быстрый демо-вход по роли (только в `DEMO_MODE=true`).
- `POST /api/auth/claim-admin` — первичная установка пароля администратора при пустом `ADMIN_PASSCODE`.
- `POST /api/auth/reset-password-request` / `confirm` — сценарий сброса пароля.
- `PATCH /api/auth/profile` — обновление ФИО, телефона и предпочтительного спорта.

## Клиентские операции (требуется Bearer-токен)
- `GET /api/account/overview` — брони, записи на тренировки, абонементы, демо-чеки, посещения, уведомления.
- `POST /api/bookings` — транзакционное создание брони с проверкой конфликтов (`409 Conflict` + альтернативные слоты).
- `PATCH /api/bookings/{id}/cancel` — отмена бронирования владельцем или ресепшн.
- `POST /api/trainings/{id}/enroll` — запись на групповую тренировку (`membership` | `demo_single`).
- `DELETE /api/trainings/{id}/enroll` — отмена записи с возвратом квоты.
- `POST /api/memberships/purchase` — оформление абонемента (демо-оплата).
- `POST /api/reviews` — публикация отзыва.

## Персонал и Администратор (RBAC)
- `GET /api/admin/overview` (`view_dashboard`; для `trainer` финансовые KPI скрываются).
- `GET /api/admin/bookings`, `PATCH /api/admin/bookings/{id}/status` (`manage_bookings`).
- `GET /api/admin/payments` (`view_payments` — недоступно тренеру).
- `GET /api/admin/attendance`, `POST /api/admin/attendance` (`mark_attendance`).
- `POST /api/admin/trainings` (`manage_trainings`).
- `GET /api/admin/users`, `PATCH /api/admin/users/{id}/role` (`manage_users`).
- `POST /api/admin/facilities`, `POST /api/admin/news`, `POST /api/admin/promotions`, `PATCH /api/admin/reviews/{id}/status`.
- `GET /api/admin/audit-logs` (`view_audit_logs` — недоступно ресепшн и тренеру).
- `GET /api/admin/settings`, `PATCH /api/admin/settings` (`manage_settings` — недоступно ресепшн и тренеру).

## Серверный AI-шлюз
- `POST /api/ai/chat` — русскоязычный консультант по базе комплекса.
- `POST /api/ai/recommend` — персональный подбор спорта, залов, тренеров и тарифа.
- `GET /api/ai/occupancy-insights` — аналитика загруженности площадок.
- `POST /api/ai/alternatives` — альтернативные слоты при занятости зала.
- `GET /api/ai/admin-insights` (`use_admin_ai`) — сводка агрегированных KPI без ПДн.
