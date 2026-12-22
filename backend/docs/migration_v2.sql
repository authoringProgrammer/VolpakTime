-- VolpakTime Migration v2: UUID + audit fields + multi-user trips
-- Run this AFTER backing up: pg_dump -U postgres volpaktime > backup.sql
-- Then run: psql -U postgres -d volpaktime -f migration_v2.sql

BEGIN;

-- ============================================
-- 1. Add UUID columns to all tables
-- ============================================
ALTER TABLE users ADD COLUMN uuid UUID DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE refresh_tokens ADD COLUMN uuid UUID DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE time_entries ADD COLUMN uuid UUID DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE special_days ADD COLUMN uuid UUID DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE trips ADD COLUMN uuid UUID DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE geo_consent_log ADD COLUMN uuid UUID DEFAULT gen_random_uuid() NOT NULL;

-- Generate UUIDs for existing rows
UPDATE users SET uuid = gen_random_uuid();
UPDATE refresh_tokens SET uuid = gen_random_uuid();
UPDATE time_entries SET uuid = gen_random_uuid();
UPDATE special_days SET uuid = gen_random_uuid();
UPDATE trips SET uuid = gen_random_uuid();
UPDATE geo_consent_log SET uuid = gen_random_uuid();

-- ============================================
-- 2. Add UUID FK columns (pointing to users.uuid)
-- ============================================
ALTER TABLE refresh_tokens ADD COLUMN user_uuid UUID;
UPDATE refresh_tokens rt SET user_uuid = u.uuid FROM users u WHERE u.id = rt.user_id;
ALTER TABLE refresh_tokens ALTER COLUMN user_uuid SET NOT NULL;

ALTER TABLE schedules ADD COLUMN user_uuid UUID;
UPDATE schedules s SET user_uuid = u.uuid FROM users u WHERE u.id = s.user_id;
ALTER TABLE schedules ALTER COLUMN user_uuid SET NOT NULL;

ALTER TABLE time_entries ADD COLUMN user_uuid UUID;
UPDATE time_entries te SET user_uuid = u.uuid FROM users u WHERE u.id = te.user_id;
ALTER TABLE time_entries ALTER COLUMN user_uuid SET NOT NULL;

ALTER TABLE special_days ADD COLUMN user_uuid UUID;
UPDATE special_days sd SET user_uuid = u.uuid FROM users u WHERE u.id = sd.user_id;
ALTER TABLE special_days ALTER COLUMN user_uuid SET NOT NULL;

ALTER TABLE special_days ADD COLUMN set_by_uuid UUID;
UPDATE special_days sd SET set_by_uuid = u.uuid FROM users u WHERE u.id = sd.set_by;
ALTER TABLE special_days ALTER COLUMN set_by_uuid SET NOT NULL;

ALTER TABLE trips ADD COLUMN created_by_uuid UUID;
UPDATE trips t SET created_by_uuid = u.uuid FROM users u WHERE u.id = t.created_by;
ALTER TABLE trips ALTER COLUMN created_by_uuid SET NOT NULL;

ALTER TABLE geo_consent_log ADD COLUMN user_uuid UUID;
UPDATE geo_consent_log gc SET user_uuid = u.uuid FROM users u WHERE u.id = gc.user_id;
ALTER TABLE geo_consent_log ALTER COLUMN user_uuid SET NOT NULL;

-- ============================================
-- 3. Create trip_users junction (before dropping trips.user_id)
-- ============================================
CREATE TABLE trip_users (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id    UUID NOT NULL,
  user_id    UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Migrate existing trip->user relationships
INSERT INTO trip_users (trip_id, user_id)
SELECT t.uuid, u.uuid FROM trips t JOIN users u ON u.id = t.user_id;

-- ============================================
-- 4. Add audit fields to time_entries
-- ============================================
ALTER TABLE time_entries ADD COLUMN is_manual BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE time_entries ADD COLUMN modified_at TIMESTAMPTZ;
ALTER TABLE time_entries ADD COLUMN modified_by UUID;

-- ============================================
-- 5. Drop old integer PKs and FKs, rename uuid columns
-- ============================================

-- Drop old constraints and indexes
ALTER TABLE refresh_tokens DROP CONSTRAINT IF EXISTS refresh_tokens_user_id_fkey;
ALTER TABLE schedules DROP CONSTRAINT IF EXISTS schedules_user_id_fkey;
ALTER TABLE time_entries DROP CONSTRAINT IF EXISTS time_entries_user_id_fkey;
ALTER TABLE special_days DROP CONSTRAINT IF EXISTS special_days_user_id_fkey;
ALTER TABLE special_days DROP CONSTRAINT IF EXISTS special_days_set_by_fkey;
ALTER TABLE trips DROP CONSTRAINT IF EXISTS trips_user_id_fkey;
ALTER TABLE trips DROP CONSTRAINT IF EXISTS trips_created_by_fkey;
ALTER TABLE geo_consent_log DROP CONSTRAINT IF EXISTS geo_consent_log_user_id_fkey;

DROP INDEX IF EXISTS idx_rt_user;
DROP INDEX IF EXISTS idx_rt_token;
DROP INDEX IF EXISTS idx_te_user_date;
DROP INDEX IF EXISTS idx_te_date;
DROP INDEX IF EXISTS idx_sd_user_date;
DROP INDEX IF EXISTS idx_trip_user_dates;
DROP INDEX IF EXISTS idx_gc_user;

-- Drop unique constraint on special_days before dropping columns
ALTER TABLE special_days DROP CONSTRAINT IF EXISTS special_days_user_id_day_date_key;

-- Drop old PK columns
ALTER TABLE refresh_tokens DROP CONSTRAINT refresh_tokens_pkey CASCADE;
ALTER TABLE refresh_tokens DROP COLUMN id;
ALTER TABLE refresh_tokens DROP COLUMN user_id;
ALTER TABLE refresh_tokens RENAME COLUMN uuid TO id;
ALTER TABLE refresh_tokens RENAME COLUMN user_uuid TO user_id;
ALTER TABLE refresh_tokens ADD PRIMARY KEY (id);

ALTER TABLE users DROP CONSTRAINT users_pkey CASCADE;
ALTER TABLE users DROP COLUMN id;
ALTER TABLE users RENAME COLUMN uuid TO id;
ALTER TABLE users ADD PRIMARY KEY (id);

ALTER TABLE time_entries DROP CONSTRAINT time_entries_pkey CASCADE;
ALTER TABLE time_entries DROP COLUMN id;
ALTER TABLE time_entries DROP COLUMN user_id;
ALTER TABLE time_entries RENAME COLUMN uuid TO id;
ALTER TABLE time_entries RENAME COLUMN user_uuid TO user_id;
ALTER TABLE time_entries ADD PRIMARY KEY (id);

ALTER TABLE special_days DROP CONSTRAINT special_days_pkey CASCADE;
ALTER TABLE special_days DROP COLUMN id;
ALTER TABLE special_days DROP COLUMN user_id;
ALTER TABLE special_days DROP COLUMN set_by;
ALTER TABLE special_days RENAME COLUMN uuid TO id;
ALTER TABLE special_days RENAME COLUMN user_uuid TO user_id;
ALTER TABLE special_days RENAME COLUMN set_by_uuid TO set_by;
ALTER TABLE special_days ADD PRIMARY KEY (id);

-- schedules uses user_id as PK
ALTER TABLE schedules DROP CONSTRAINT schedules_pkey CASCADE;
ALTER TABLE schedules DROP COLUMN user_id;
ALTER TABLE schedules RENAME COLUMN user_uuid TO user_id;
ALTER TABLE schedules ADD PRIMARY KEY (user_id);

ALTER TABLE trips DROP CONSTRAINT trips_pkey CASCADE;
ALTER TABLE trips DROP COLUMN id;
ALTER TABLE trips DROP COLUMN user_id;
ALTER TABLE trips DROP COLUMN created_by;
ALTER TABLE trips RENAME COLUMN uuid TO id;
ALTER TABLE trips RENAME COLUMN created_by_uuid TO created_by;
ALTER TABLE trips ADD PRIMARY KEY (id);

ALTER TABLE geo_consent_log DROP CONSTRAINT geo_consent_log_pkey CASCADE;
ALTER TABLE geo_consent_log DROP COLUMN id;
ALTER TABLE geo_consent_log DROP COLUMN user_id;
ALTER TABLE geo_consent_log RENAME COLUMN uuid TO id;
ALTER TABLE geo_consent_log RENAME COLUMN user_uuid TO user_id;
ALTER TABLE geo_consent_log ADD PRIMARY KEY (id);

-- ============================================
-- 6. Add new FK constraints with UUIDs
-- ============================================
ALTER TABLE refresh_tokens ADD CONSTRAINT fk_rt_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE;
ALTER TABLE schedules ADD CONSTRAINT fk_sched_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE;
ALTER TABLE time_entries ADD CONSTRAINT fk_te_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE;
ALTER TABLE time_entries ADD CONSTRAINT fk_te_modified_by FOREIGN KEY (modified_by) REFERENCES users(id);
ALTER TABLE special_days ADD CONSTRAINT fk_sd_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE;
ALTER TABLE special_days ADD CONSTRAINT fk_sd_set_by FOREIGN KEY (set_by) REFERENCES users(id);
ALTER TABLE trips ADD CONSTRAINT fk_trip_created FOREIGN KEY (created_by) REFERENCES users(id);
ALTER TABLE trip_users ADD CONSTRAINT fk_tu_trip FOREIGN KEY (trip_id) REFERENCES trips(id) ON DELETE CASCADE;
ALTER TABLE trip_users ADD CONSTRAINT fk_tu_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE;
ALTER TABLE geo_consent_log ADD CONSTRAINT fk_gc_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE;

-- Unique constraint for trip_users
ALTER TABLE trip_users ADD CONSTRAINT uq_trip_user UNIQUE (trip_id, user_id);

-- Unique constraint for special_days
ALTER TABLE special_days ADD CONSTRAINT uq_sd_user_date UNIQUE (user_id, day_date);

-- ============================================
-- 7. Recreate indexes
-- ============================================
DROP INDEX IF EXISTS idx_users_email;
DROP INDEX IF EXISTS idx_users_role;
CREATE INDEX idx_users_email ON users(email);
CREATE INDEX idx_users_role ON users(role);
CREATE INDEX idx_rt_user ON refresh_tokens(user_id);
CREATE INDEX idx_rt_token ON refresh_tokens(token_hash);
CREATE INDEX idx_te_user_date ON time_entries(user_id, entry_date);
CREATE INDEX idx_te_date ON time_entries(entry_date);
CREATE INDEX idx_te_geo ON time_entries(latitude, longitude) WHERE latitude IS NOT NULL;
CREATE INDEX idx_sd_user_date ON special_days(user_id, day_date);
CREATE INDEX idx_trip_dates ON trips(start_date, end_date);
CREATE INDEX idx_tu_trip ON trip_users(trip_id);
CREATE INDEX idx_tu_user ON trip_users(user_id);
CREATE INDEX idx_gc_user ON geo_consent_log(user_id);

-- ============================================
-- 8. Recreate triggers (drop old ones first)
-- ============================================
DROP TRIGGER IF EXISTS trg_users_updated ON users;
DROP TRIGGER IF EXISTS trg_schedules_updated ON schedules;
DROP TRIGGER IF EXISTS trg_geo_config_updated ON geo_config;
DROP TRIGGER IF EXISTS trg_trips_updated ON trips;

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
