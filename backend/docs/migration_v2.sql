-- VolpakTime Migration v2: UUID + audit fields + multi-user trips
-- IDEMPOTENT: safe to run multiple times
-- Run: psql -U postgres -d volpaktime -f migration_v2.sql

BEGIN;

-- ============================================
-- 1. Add UUID columns to all tables (if not exist)
-- ============================================
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='users' AND column_name='uuid') THEN
    ALTER TABLE users ADD COLUMN uuid UUID DEFAULT gen_random_uuid() NOT NULL;
    UPDATE users SET uuid = gen_random_uuid();
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='refresh_tokens' AND column_name='uuid') THEN
    ALTER TABLE refresh_tokens ADD COLUMN uuid UUID DEFAULT gen_random_uuid() NOT NULL;
    UPDATE refresh_tokens SET uuid = gen_random_uuid();
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='time_entries' AND column_name='uuid') THEN
    ALTER TABLE time_entries ADD COLUMN uuid UUID DEFAULT gen_random_uuid() NOT NULL;
    UPDATE time_entries SET uuid = gen_random_uuid();
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='special_days' AND column_name='uuid') THEN
    ALTER TABLE special_days ADD COLUMN uuid UUID DEFAULT gen_random_uuid() NOT NULL;
    UPDATE special_days SET uuid = gen_random_uuid();
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='trips' AND column_name='uuid') THEN
    ALTER TABLE trips ADD COLUMN uuid UUID DEFAULT gen_random_uuid() NOT NULL;
    UPDATE trips SET uuid = gen_random_uuid();
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='geo_consent_log' AND column_name='uuid') THEN
    ALTER TABLE geo_consent_log ADD COLUMN uuid UUID DEFAULT gen_random_uuid() NOT NULL;
    UPDATE geo_consent_log SET uuid = gen_random_uuid();
  END IF;
END $$;

-- ============================================
-- 2. Add UUID FK columns (if not exist)
-- ============================================
DO $$ BEGIN
  -- refresh_tokens.user_uuid
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='refresh_tokens' AND column_name='user_uuid') THEN
    ALTER TABLE refresh_tokens ADD COLUMN user_uuid UUID;
    UPDATE refresh_tokens rt SET user_uuid = u.uuid FROM users u WHERE u.id = rt.user_id;
    ALTER TABLE refresh_tokens ALTER COLUMN user_uuid SET NOT NULL;
  END IF;

  -- schedules.user_uuid
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='schedules' AND column_name='user_uuid') THEN
    ALTER TABLE schedules ADD COLUMN user_uuid UUID;
    UPDATE schedules s SET user_uuid = u.uuid FROM users u WHERE u.id = s.user_id;
    ALTER TABLE schedules ALTER COLUMN user_uuid SET NOT NULL;
  END IF;

  -- time_entries.user_uuid
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='time_entries' AND column_name='user_uuid') THEN
    ALTER TABLE time_entries ADD COLUMN user_uuid UUID;
    UPDATE time_entries te SET user_uuid = u.uuid FROM users u WHERE u.id = te.user_id;
    ALTER TABLE time_entries ALTER COLUMN user_uuid SET NOT NULL;
  END IF;

  -- special_days.user_uuid
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='special_days' AND column_name='user_uuid') THEN
    ALTER TABLE special_days ADD COLUMN user_uuid UUID;
    UPDATE special_days sd SET user_uuid = u.uuid FROM users u WHERE u.id = sd.user_id;
    ALTER TABLE special_days ALTER COLUMN user_uuid SET NOT NULL;
  END IF;

  -- special_days.set_by_uuid
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='special_days' AND column_name='set_by_uuid') THEN
    ALTER TABLE special_days ADD COLUMN set_by_uuid UUID;
    UPDATE special_days sd SET set_by_uuid = u.uuid FROM users u WHERE u.id = sd.set_by;
    ALTER TABLE special_days ALTER COLUMN set_by_uuid SET NOT NULL;
  END IF;

  -- trips.created_by_uuid
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='trips' AND column_name='created_by_uuid') THEN
    ALTER TABLE trips ADD COLUMN created_by_uuid UUID;
    UPDATE trips t SET created_by_uuid = u.uuid FROM users u WHERE u.id = t.created_by;
    ALTER TABLE trips ALTER COLUMN created_by_uuid SET NOT NULL;
  END IF;

  -- geo_consent_log.user_uuid
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='geo_consent_log' AND column_name='user_uuid') THEN
    ALTER TABLE geo_consent_log ADD COLUMN user_uuid UUID;
    UPDATE geo_consent_log gc SET user_uuid = u.uuid FROM users u WHERE u.id = gc.user_id;
    ALTER TABLE geo_consent_log ALTER COLUMN user_uuid SET NOT NULL;
  END IF;
END $$;

-- ============================================
-- 3. Create trip_users junction table
-- ============================================
CREATE TABLE IF NOT EXISTS trip_users (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id    UUID NOT NULL,
  user_id    UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Migrate existing trip->user relationships (only if trips still has user_id integer column)
DO $$ BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name='trips' AND column_name='user_id'
    AND data_type = 'integer'
  ) THEN
    INSERT INTO trip_users (trip_id, user_id)
    SELECT t.uuid, u.uuid FROM trips t JOIN users u ON u.id = t.user_id
    ON CONFLICT DO NOTHING;
  END IF;
END $$;

-- ============================================
-- 4. Add audit fields to time_entries (if not exist)
-- ============================================
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='time_entries' AND column_name='is_manual') THEN
    ALTER TABLE time_entries ADD COLUMN is_manual BOOLEAN NOT NULL DEFAULT false;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='time_entries' AND column_name='modified_at') THEN
    ALTER TABLE time_entries ADD COLUMN modified_at TIMESTAMPTZ;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='time_entries' AND column_name='modified_by') THEN
    ALTER TABLE time_entries ADD COLUMN modified_by UUID;
  END IF;
END $$;

-- ============================================
-- 5. Drop old integer PKs and FKs, rename uuid columns
--    Only if uuid column still exists (not yet renamed)
-- ============================================

-- Drop old FK constraints (safe with IF EXISTS)
ALTER TABLE refresh_tokens DROP CONSTRAINT IF EXISTS refresh_tokens_user_id_fkey;
ALTER TABLE schedules DROP CONSTRAINT IF EXISTS schedules_user_id_fkey;
ALTER TABLE time_entries DROP CONSTRAINT IF EXISTS time_entries_user_id_fkey;
ALTER TABLE special_days DROP CONSTRAINT IF EXISTS special_days_user_id_fkey;
ALTER TABLE special_days DROP CONSTRAINT IF EXISTS special_days_set_by_fkey;
ALTER TABLE trips DROP CONSTRAINT IF EXISTS trips_user_id_fkey;
ALTER TABLE trips DROP CONSTRAINT IF EXISTS trips_created_by_fkey;
ALTER TABLE geo_consent_log DROP CONSTRAINT IF EXISTS geo_consent_log_user_id_fkey;

-- Drop old indexes
DROP INDEX IF EXISTS idx_rt_user;
DROP INDEX IF EXISTS idx_rt_token;
DROP INDEX IF EXISTS idx_te_user_date;
DROP INDEX IF EXISTS idx_te_date;
DROP INDEX IF EXISTS idx_sd_user_date;
DROP INDEX IF EXISTS idx_trip_user_dates;
DROP INDEX IF EXISTS idx_gc_user;
DROP INDEX IF EXISTS idx_users_email;
DROP INDEX IF EXISTS idx_users_role;

-- Drop unique constraint on special_days
ALTER TABLE special_days DROP CONSTRAINT IF EXISTS special_days_user_id_day_date_key;
ALTER TABLE special_days DROP CONSTRAINT IF EXISTS uq_sd_user_date;

-- ---- refresh_tokens ----
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='refresh_tokens' AND column_name='uuid') THEN
    ALTER TABLE refresh_tokens DROP CONSTRAINT IF EXISTS refresh_tokens_pkey CASCADE;
    ALTER TABLE refresh_tokens DROP COLUMN IF EXISTS id;
    ALTER TABLE refresh_tokens DROP COLUMN IF EXISTS user_id;
    ALTER TABLE refresh_tokens RENAME COLUMN uuid TO id;
    ALTER TABLE refresh_tokens RENAME COLUMN user_uuid TO user_id;
    ALTER TABLE refresh_tokens ADD PRIMARY KEY (id);
  END IF;
END $$;

-- ---- users ----
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='users' AND column_name='uuid') THEN
    ALTER TABLE users DROP CONSTRAINT IF EXISTS users_pkey CASCADE;
    ALTER TABLE users DROP COLUMN IF EXISTS id;
    ALTER TABLE users RENAME COLUMN uuid TO id;
    ALTER TABLE users ADD PRIMARY KEY (id);
  END IF;
END $$;

-- ---- time_entries ----
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='time_entries' AND column_name='uuid') THEN
    ALTER TABLE time_entries DROP CONSTRAINT IF EXISTS time_entries_pkey CASCADE;
    ALTER TABLE time_entries DROP COLUMN IF EXISTS id;
    ALTER TABLE time_entries DROP COLUMN IF EXISTS user_id;
    ALTER TABLE time_entries RENAME COLUMN uuid TO id;
    ALTER TABLE time_entries RENAME COLUMN user_uuid TO user_id;
    ALTER TABLE time_entries ADD PRIMARY KEY (id);
  END IF;
END $$;

-- ---- special_days ----
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='special_days' AND column_name='uuid') THEN
    ALTER TABLE special_days DROP CONSTRAINT IF EXISTS special_days_pkey CASCADE;
    ALTER TABLE special_days DROP COLUMN IF EXISTS id;
    ALTER TABLE special_days DROP COLUMN IF EXISTS user_id;
    ALTER TABLE special_days DROP COLUMN IF EXISTS set_by;
    ALTER TABLE special_days RENAME COLUMN uuid TO id;
    ALTER TABLE special_days RENAME COLUMN user_uuid TO user_id;
    ALTER TABLE special_days RENAME COLUMN set_by_uuid TO set_by;
    ALTER TABLE special_days ADD PRIMARY KEY (id);
  END IF;
END $$;

-- ---- schedules ----
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='schedules' AND column_name='user_uuid') THEN
    ALTER TABLE schedules DROP CONSTRAINT IF EXISTS schedules_pkey CASCADE;
    ALTER TABLE schedules DROP COLUMN IF EXISTS user_id;
    ALTER TABLE schedules RENAME COLUMN user_uuid TO user_id;
    ALTER TABLE schedules ADD PRIMARY KEY (user_id);
  END IF;
END $$;

-- ---- trips ----
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='trips' AND column_name='uuid') THEN
    ALTER TABLE trips DROP CONSTRAINT IF EXISTS trips_pkey CASCADE;
    ALTER TABLE trips DROP COLUMN IF EXISTS id;
    ALTER TABLE trips DROP COLUMN IF EXISTS user_id;
    ALTER TABLE trips DROP COLUMN IF EXISTS created_by;
    ALTER TABLE trips RENAME COLUMN uuid TO id;
    ALTER TABLE trips RENAME COLUMN created_by_uuid TO created_by;
    ALTER TABLE trips ADD PRIMARY KEY (id);
  END IF;
END $$;

-- ---- geo_consent_log ----
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='geo_consent_log' AND column_name='uuid') THEN
    ALTER TABLE geo_consent_log DROP CONSTRAINT IF EXISTS geo_consent_log_pkey CASCADE;
    ALTER TABLE geo_consent_log DROP COLUMN IF EXISTS id;
    ALTER TABLE geo_consent_log DROP COLUMN IF EXISTS user_id;
    ALTER TABLE geo_consent_log RENAME COLUMN uuid TO id;
    ALTER TABLE geo_consent_log RENAME COLUMN user_uuid TO user_id;
    ALTER TABLE geo_consent_log ADD PRIMARY KEY (id);
  END IF;
END $$;

-- ============================================
-- 6. Add FK constraints (idempotent)
-- ============================================
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_rt_user') THEN
    ALTER TABLE refresh_tokens ADD CONSTRAINT fk_rt_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_sched_user') THEN
    ALTER TABLE schedules ADD CONSTRAINT fk_sched_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_te_user') THEN
    ALTER TABLE time_entries ADD CONSTRAINT fk_te_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_te_modified_by') THEN
    ALTER TABLE time_entries ADD CONSTRAINT fk_te_modified_by FOREIGN KEY (modified_by) REFERENCES users(id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_sd_user') THEN
    ALTER TABLE special_days ADD CONSTRAINT fk_sd_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_sd_set_by') THEN
    ALTER TABLE special_days ADD CONSTRAINT fk_sd_set_by FOREIGN KEY (set_by) REFERENCES users(id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_trip_created') THEN
    ALTER TABLE trips ADD CONSTRAINT fk_trip_created FOREIGN KEY (created_by) REFERENCES users(id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_tu_trip') THEN
    ALTER TABLE trip_users ADD CONSTRAINT fk_tu_trip FOREIGN KEY (trip_id) REFERENCES trips(id) ON DELETE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_tu_user') THEN
    ALTER TABLE trip_users ADD CONSTRAINT fk_tu_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_gc_user') THEN
    ALTER TABLE geo_consent_log ADD CONSTRAINT fk_gc_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE;
  END IF;
END $$;

-- Unique constraints
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='uq_trip_user') THEN
    ALTER TABLE trip_users ADD CONSTRAINT uq_trip_user UNIQUE (trip_id, user_id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='uq_sd_user_date') THEN
    ALTER TABLE special_days ADD CONSTRAINT uq_sd_user_date UNIQUE (user_id, day_date);
  END IF;
END $$;

-- ============================================
-- 7. Recreate indexes
-- ============================================
CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
CREATE INDEX IF NOT EXISTS idx_users_role ON users(role);
CREATE INDEX IF NOT EXISTS idx_rt_user ON refresh_tokens(user_id);
CREATE INDEX IF NOT EXISTS idx_rt_token ON refresh_tokens(token_hash);
CREATE INDEX IF NOT EXISTS idx_te_user_date ON time_entries(user_id, entry_date);
CREATE INDEX IF NOT EXISTS idx_te_date ON time_entries(entry_date);
CREATE INDEX IF NOT EXISTS idx_te_geo ON time_entries(latitude, longitude) WHERE latitude IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_sd_user_date ON special_days(user_id, day_date);
CREATE INDEX IF NOT EXISTS idx_trip_dates ON trips(start_date, end_date);
CREATE INDEX IF NOT EXISTS idx_tu_trip ON trip_users(trip_id);
CREATE INDEX IF NOT EXISTS idx_tu_user ON trip_users(user_id);
CREATE INDEX IF NOT EXISTS idx_gc_user ON geo_consent_log(user_id);

-- ============================================
-- 8. Recreate triggers
-- ============================================
DROP TRIGGER IF EXISTS trg_users_updated ON users;
DROP TRIGGER IF EXISTS trg_schedules_updated ON schedules;
DROP TRIGGER IF EXISTS trg_geo_config_updated ON geo_config;
DROP TRIGGER IF EXISTS trg_trips_updated ON trips;
DROP TRIGGER IF EXISTS trg_time_entries_modified ON time_entries;

CREATE TRIGGER trg_users_updated BEFORE UPDATE ON users
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

CREATE TRIGGER trg_schedules_updated BEFORE UPDATE ON schedules
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

CREATE TRIGGER trg_geo_config_updated BEFORE UPDATE ON geo_config
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

CREATE TRIGGER trg_trips_updated BEFORE UPDATE ON trips
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

CREATE OR REPLACE FUNCTION update_modified_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.modified_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_time_entries_modified BEFORE UPDATE ON time_entries
  FOR EACH ROW EXECUTE FUNCTION update_modified_at();

COMMIT;
