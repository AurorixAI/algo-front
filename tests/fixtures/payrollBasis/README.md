# Настоящие ответы сервера, выкладка В1 «Основа зарплаты» (27.11.2026)

Выгружено тестом `tests/test_payroll_b1_mock_pg.py` (`PAYROLL_B1_ANSWERS_DIR`): ответы настоящих ручек на настоящих данных, без правок руками. Мир: центр «Алго Тест», владелец Валиев Рустам, преподаватель Эргашев Камол (Группа 50 %, Индивидуально 60 %, делитель 12), замена Ли Сергей; «Математика 7» (пн и пт, девять учеников, 450 000: ученик на уроке = 18 750; девятый ученик заплатил 75 000 — его уроки с 06.11 не оплачены) и «Азизов» (индивидуально, 500 000: урок = 25 000). Сегодня чт 26.11.2026, 12:00. Ноябрь Камола: `paid` — 718 750, `held` — 756 250 (разница 37 500 = 2 × 18 750 за девятого ученика 06.11 и 13.11).

**Имена полей (В1, правка Б9):** основа МЕСЯЦА — `pay_basis` (`paid` | `held`) и `pay_basis_words` («за оплаченные уроки» / «за все проведённые уроки») в ответах списка месяца, расчёта, ведомости (и в списке ведомостей) и «Моей зарплаты»; в ответе ведомости `payout.basis` (`fresh` | `saved`) — другое, имя то же прежнее; в настройке `GET /org/payroll/basis` поле `basis` — действующее значение настройки. Слова основы показывает экран с сервера, сам не собирает.

**Окно смены основы (`GET/PUT /org/payroll/basis`):** поле `change_immediate` и готовая фраза `change_text`. Пока по зарплате ничего не записано (нет ни ведомости, ни выплаты) выбор действует СРАЗУ и его можно исправить: «Начнёт действовать сразу: по зарплате ещё ничего не записано.» (`unset/basis.json`, `unset/first_choice_corrected.json`; в журнале вид `corrected`: «исправлен первый выбор»). Как только есть ведомость или выплата — смена «со следующего месяца»: «Начнёт действовать с декабря 2026 — со следующего месяца. Ноябрь 2026 и закрытые месяцы считаются по прежнему правилу.» (`change/basis_pending.json`, `paid/basis.json`).

**Запись основы с ожиданием увиденного (пачка 2, Б10):** `PUT /org/payroll/basis` принимает `{basis, expected: {basis, pending_from, change_immediate}}` (то, что владелец видел; без `expected` или с мусором в `expected.basis` — 422, `unset/put_without_expected_422.json`, `unset/put_expected_basis_junk_422.json`). Настройка уже другая — 409 `PAYROLL_BASIS_CHANGED` с фразой «Настройку уже изменили: проверьте и выберите ещё раз» и полным ответом чтения в `detail.current` (`unset/put_step_already_chosen_409.json`, `change/put_stale_immediate_409.json`). Отмена ожидающей смены — `DELETE /org/payroll/basis/pending?from=ГГГГ-ММ` (`change/basis_pending_cancelled.json`; смены уже нет — 409 с текущим состоянием, `change/cancel_after_change_409.json`). Значение основы, не из допустимых, — 422 `POLICY_VALUE_INVALID` (`unset/put_value_invalid_422.json`). Готовые фразы строки настройки в ответе чтения: `since_line`, `pending_line`, `cancel_label`, `step_hint` (экран их не собирает).

| Файл | Состояние | Ручка |
|---|---|---|
| `unset/basis.json` | ничего не выбрано | `GET /org/payroll/basis` |
| `unset/month_list.json` | список месяца: отказ, суммы нет | `GET /org/payroll/months/2026-11` |
| `unset/calculate.json` | расчёт месяца: отказ, суммы нет | `POST /org/payroll/months/2026-11/calculate` |
| `unset/save_sheet.json` | создание ведомости: отказ, суммы нет | `POST /org/payroll/sheets` |
| `unset/sheets_list.json` | список ведомостей: отказ, суммы нет | `GET /org/payroll/sheets` |
| `unset/month_excel.json` | Excel месяца: отказ, суммы нет | `GET /org/payroll/months/2026-11/export.xlsx` |
| `unset/payout.json` | выплата: отказ, суммы нет | `POST /org/payroll/sheets/{id}/payouts` |
| `unset/my_payroll_month.json` | «Моя зарплата», месяц: отказ для преподавателя | `GET /org/me/payroll?month=2026-11` |
| `unset/my_payroll_months.json` | «Моя зарплата», список: отказ для преподавателя | `GET /org/me/payroll/months` |
| `unset/settings.json` | настройки зарплаты открыты (делитель) | `GET /org/payroll/settings` |
| `unset/removal_impact.json` | увольнение преподавателя: зарплатной части нет | `GET /org/members/{id}/removal-impact` |
| `unset/refused_admin.json` | администратору зарплата закрыта (403, как раньше) | `GET /org/payroll/months/2026-11` |
| `unset/put_without_expected_422.json` | запись основы без `expected` (что владелец видел): отказ 422 | `PUT /org/payroll/basis` |
| `unset/put_expected_basis_junk_422.json` | запись основы, где в `expected.basis` мусор (не `paid` / `held` / null): отказ 422 | `PUT /org/payroll/basis` |
| `unset/put_value_invalid_422.json` | запись недопустимого значения основы: отказ 422 POLICY_VALUE_INVALID | `PUT /org/payroll/basis` |
| `unset/first_choice.json` | первый выбор: «за все проведённые уроки» (действует на все месяцы) | `PUT /org/payroll/basis` |
| `unset/put_step_already_chosen_409.json` | шаг выбора, когда основу уже выбрал другой владелец (в `expected` «не выбрано»): отказ 409 PAYROLL_BASIS_CHANGED с текущим состоянием | `PUT /org/payroll/basis` |
| `unset/first_choice_corrected.json` | исправление первого выбора, пока по зарплате ничего не записано: «за оплаченные уроки» действует СРАЗУ (смены «с декабря» нет) | `PUT /org/payroll/basis` |
| `unset/basis_history_after_correction.json` | журнал: первый выбор и его исправление (вид corrected) | `GET /org/payroll/basis/history` |
| `paid/month_list.json` | список месяца, ноябрь на paid | `GET /org/payroll/months/2026-11` |
| `paid/calculate_kamol.json` | расчёт Камола | `POST /org/payroll/months/2026-11/calculate` |
| `paid/calculate_li.json` | расчёт Ли С. (замена 16.11) | `POST /org/payroll/months/2026-11/calculate` |
| `paid/sheet_saved.json` | ведомость сохранена (черновик: месяц идёт) | `POST /org/payroll/sheets` |
| `paid/sheet_get.json` | ведомость | `GET /org/payroll/sheets/{id}` |
| `paid/sheets_list.json` | список ведомостей | `GET /org/payroll/sheets?month=2026-11` |
| `paid/payout_created.json` | выплата 300 000 (аванс 15.11 по макету) | `POST /org/payroll/sheets/{id}/payouts` |
| `paid/month_list_with_sheet.json` | список месяца после сохранения и выплаты | `GET /org/payroll/months/2026-11` |
| `paid/my_payroll_month.json` | «Моя зарплата» Камола, ноябрь (идёт) | `GET /org/me/payroll?month=2026-11` |
| `paid/my_payroll_months.json` | «Моя зарплата», список месяцев | `GET /org/me/payroll/months` |
| `paid/export_sheet.xlsx` | Excel ведомости Камола | `GET /org/payroll/sheets/{id}/export.xlsx` |
| `paid/export_month.xlsx` | Excel месяца | `GET /org/payroll/months/2026-11/export.xlsx` |
| `paid/basis.json` | настройка: действует paid | `GET /org/payroll/basis` |
| `change/put_stale_immediate_409.json` | запись под устаревшим «сразу» (после первой ведомости смена идёт со следующего месяца): отказ 409 PAYROLL_BASIS_CHANGED с текущим состоянием | `PUT /org/payroll/basis` |
| `change/basis_pending.json` | выбрано «за все проведённые уроки» со следующего месяца: действует paid, ждёт смена с декабря 2026 (в центре уже есть ведомость и выплата: окно «со следующего месяца») | `PUT /org/payroll/basis` |
| `change/basis_history.json` | журнал выбора основы | `GET /org/payroll/basis/history` |
| `change/basis_pending_cancelled.json` | «Отменить смену с декабря 2026»: отдельная ручка, ожидающей смены нет | `DELETE /org/payroll/basis/pending?from=2026-12` |
| `change/basis_after_change.json` | 02.12: смена вступила в силу | `GET /org/payroll/basis` |
| `change/cancel_after_change_409.json` | «Отменить» после вступления смены в силу: отказ 409 PAYROLL_BASIS_CHANGED, новая смена не создаётся | `DELETE /org/payroll/basis/pending?from=2026-12` |
| `change/month_list_2026-11_after_change.json` | ноябрь после смены: по-прежнему paid | `GET /org/payroll/months/2026-11` |
| `change/month_list_2026-12.json` | декабрь: held | `GET /org/payroll/months/2026-12` |
| `change/my_payroll_months_after_change.json` | «Моя зарплата» Камола после смены: ноябрь paid, декабрь held | `GET /org/me/payroll/months` |
| `change/sheets_list_after_change.json` | ведомость ноября после смены остаётся paid | `GET /org/payroll/sheets` |
| `held/month_list.json` | список месяца, ноябрь на held | `GET /org/payroll/months/2026-11` |
| `held/calculate_kamol.json` | расчёт Камола | `POST /org/payroll/months/2026-11/calculate` |
| `held/calculate_li.json` | расчёт Ли С. (замена 16.11) | `POST /org/payroll/months/2026-11/calculate` |
| `held/tick_refused.json` | отметка «начислить» в месяце на held: отказ | `POST /org/payroll/sheets` |
| `held/sheet_saved.json` | ведомость сохранена (черновик: месяц идёт) | `POST /org/payroll/sheets` |
| `held/sheet_get.json` | ведомость | `GET /org/payroll/sheets/{id}` |
| `held/sheets_list.json` | список ведомостей | `GET /org/payroll/sheets?month=2026-11` |
| `held/payout_created.json` | выплата 300 000 (аванс 15.11 по макету) | `POST /org/payroll/sheets/{id}/payouts` |
| `held/month_list_with_sheet.json` | список месяца после сохранения и выплаты | `GET /org/payroll/months/2026-11` |
| `held/my_payroll_month.json` | «Моя зарплата» Камола, ноябрь (идёт) | `GET /org/me/payroll?month=2026-11` |
| `held/my_payroll_months.json` | «Моя зарплата», список месяцев | `GET /org/me/payroll/months` |
| `held/export_sheet.xlsx` | Excel ведомости Камола | `GET /org/payroll/sheets/{id}/export.xlsx` |
| `held/export_month.xlsx` | Excel месяца | `GET /org/payroll/months/2026-11/export.xlsx` |
| `held/basis.json` | настройка: действует held | `GET /org/payroll/basis` |
