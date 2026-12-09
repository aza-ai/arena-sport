# План миграции ARENA SPORT на Laravel 12 + MySQL 8 + Vue 3

## 1. Архитектура модульного монолита (Production Target)

```text
app/
├── Modules/
│   ├── Auth/          # Sanctum, 7 ролей, Policies, аудит входа
│   ├── Catalog/       # Sports, Facilities, Sections, Trainers
│   ├── Booking/       # SlotAvailabilityService, транзакционная бронь
│   ├── Training/      # TrainingSessions, Enrollments, квоты
│   ├── Billing/       # Memberships, Payments, Refunds (без хранения карт/CVV)
│   ├── Operations/    # Attendance, Reception desk, Reviews, News, Contacts
│   ├── Analytics/     # KPI агрегация, графики
│   └── AiGateway/     # Прокси к Gemini API (без передачи ПДн)
```

## 2. Критичная транзакция бронирования (Laravel + MySQL 8)

В MySQL 8 проверка пересечения слотов выполняется внутри `DB::transaction` с блокировкой строки объекта (`lockForUpdate()`):

```php
return DB::transaction(function () use ($dto, $user) {
    $facility = Facility::query()
        ->where('id', $dto->facilityId)
        ->lockForUpdate()
        ->firstOrFail();

    $hasOverlap = Booking::query()
        ->where('facility_id', $facility->id)
        ->where('booking_date', $dto->date)
        ->whereIn('status', ['pending', 'confirmed'])
        ->where('start_time', '<', $dto->endTime)
        ->where('end_time', '>', $dto->startTime)
        ->exists();

    if ($hasOverlap) {
        throw new SlotConflictException($this->alternativesService->suggest($facility, $dto));
    }

    return Booking::create([...]);
});
```

## 3. Разграничение прав (Laravel Policies)

- **TrainerPolicy**: доступ к своим `TrainingSession` и отметке `Attendance`; явный запрет (`false`) на `PaymentPolicy::viewAny` и `SystemSettingsPolicy`.
- **ReceptionPolicy**: доступ к `BookingPolicy`, `AttendancePolicy`, `UserMembershipPolicy`; запрет на `AuditLogPolicy` и `SystemSettingsPolicy`.
- **ManagerPolicy**: операционное управление без изменения системных настроек и ролей `super_admin`.
- **Admin / SuperAdmin**: полный доступ с обязательной записью в `audit_logs`.

## 4. Переход клиентского слоя на Vue 3 + TypeScript

Фронтенд-сервис `src/services/api.ts` изолирует все HTTP-вызовы. При миграции на Vue 3 достаточно перенести типы из `src/types/domain.ts` и модуль `src/services/api.ts` в Pinia-сторы (`useAuthStore`, `useBookingStore`, `useCatalogStore`).
