# Steam-вход 15 декабря · этап nonce

Для четырёх событий в 11:53–11:54 по Минску передана метка `nonce`. В `c1d2945` и текущей локальной ветке соответствующий обработчик одинаков. Он переходит на этот этап после `verifySteam` и создания клиентов Supabase. Далее сервер вставляет SHA-256 одноразового значения в `public.steam_nonces`. Ошибка вставки и исключение запроса логируются одной меткой. Из неё нельзя отличить дубликат от ошибки прав, схемы или самого запроса. Проверка привязки сессии и работа с аккаунтом происходят позже.

В локальной схеме `nonce_hash` — первичный ключ, `created_at` заполняется автоматически, RLS включена. `service_role` имеет право записи, `anon` и `authenticated` лишены клиентского доступа. Локальные миграции не меняют эту таблицу.

Целевой тест в пустой PGlite подтвердил два успешных INSERT разных тестовых хешей от `service_role`, отказ для повторного хеша с SQLSTATE `23505`, запрет SELECT и INSERT для `anon` и `authenticated` с SQLSTATE `42501`. Тест выполнялся на уровне SQL с синтетическими строками. Steam, HTTP и рабочая база в проверке не участвовали.

## Минимальная read-only сверка рабочей схемы

При отдельном разрешении выполнить один запрос к системным каталогам через доверенный доступ к рабочей базе. Он не читает строки таблицы и не возвращает хеши или ключи.

```sql
with expected as (
  select to_regclass('public.steam_nonces') as table_oid
)
select
  c.oid is not null as table_exists,
  c.relrowsecurity as rls_enabled,
  has_schema_privilege('service_role', 'public', 'USAGE') as service_schema_usage,
  has_table_privilege('service_role', c.oid, 'INSERT') as service_insert,
  has_table_privilege('anon', c.oid, 'INSERT') as anon_insert,
  has_table_privilege('authenticated', c.oid, 'INSERT') as authenticated_insert,
  (select rolbypassrls from pg_roles where rolname = 'service_role') as service_bypass_rls,
  (select pg_get_constraintdef(k.oid)
   from pg_constraint k
   where k.conrelid = c.oid and k.contype = 'p') as primary_key
from expected e
left join pg_class c on c.oid = e.table_oid;
```

Этот результат характеризует схему и роль в базе. Он не устанавливает, какой ключ использовал Vercel, какая роль получилась у запроса и какой код вернул PostgREST на инцидент. Если метаданные совпадут, следующий источник доказательства — только код ошибки уже зарегистрированного запроса к `/rest/v1/steam_nonces` в указанном окне. Тела запросов, заголовки и значения nonce для диагностики не нужны. Причина в рабочей среде остаётся открытой.
