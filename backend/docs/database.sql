-- VolpakTime Database Schema
-- PostgreSQL 14+

CREATE DATABASE volpaktime;
\c volpaktime;

-- ============================================
-- TYPES
-- ============================================
CREATE TYPE user_role AS ENUM ('admin', 'worker');
CREATE TYPE entry_type AS ENUM ('entrada', 'pausa', 'vuelta', 'salida', 'trayecto_inicio', 'trayecto_fin');
CREATE TYPE work_mode_type AS ENUM ('oficina', 'teletrabajo', 'viaje');
CREATE TYPE special_day_type AS ENUM ('vacaciones', 'festivo', 'viaje', 'baja');

-- ============================================
-- USERS
-- ============================================
CREATE TABLE users (
  id            SERIAL PRIMARY KEY,
  email         VARCHAR(255) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  name          VARCHAR(100) NOT NULL,
  role          user_role NOT NULL DEFAULT 'worker',
  active        BOOLEAN NOT NULL DEFAULT true,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_users_email ON users(email);
CREATE INDEX idx_users_role ON users(role);

-- ============================================
-- REFRESH TOKENS (revocables)
-- ============================================
CREATE TABLE refresh_tokens (
  id          SERIAL PRIMARY KEY,
  user_id     INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash  VARCHAR(255) NOT NULL,
  expires_at  TIMESTAMPTZ NOT NULL,
  revoked     BOOLEAN NOT NULL DEFAULT false,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_rt_user ON refresh_tokens(user_id);
CREATE INDEX idx_rt_token ON refresh_tokens(token_hash);

-- ============================================
-- SCHEDULES (jornada laboral por usuario)
-- ============================================
CREATE TABLE schedules (
  user_id         INT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  mon_thu_minutes SMALLINT NOT NULL DEFAULT 510,  -- 8h30 = 510 min
  fri_minutes     SMALLINT NOT NULL DEFAULT 360,  -- 6h00 = 360 min
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================
-- GEO CONFIG (ubicación de referencia Volpak)
-- ============================================
CREATE TABLE geo_config (
  id      SERIAL PRIMARY KEY,
  name    VARCHAR(100) NOT NULL DEFAULT 'Volpak',
  lat     NUMERIC(10, 7) NOT NULL,
  lng     NUMERIC(10, 7) NOT NULL,
  radius  SMALLINT NOT NULL DEFAULT 500,  -- metros
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO geo_config (name, lat, lng, radius)
VALUES ('Volpak', 41.5385920, 2.1674560, 500);

-- ============================================
-- TIME ENTRIES (fichajes)
-- ============================================
CREATE TABLE time_entries (
  id         SERIAL PRIMARY KEY,
  user_id    INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  entry_date DATE NOT NULL,
  type       entry_type NOT NULL,
  time       TIME NOT NULL,
  work_mode  work_mode_type,  -- solo en 'entrada'
  auto       BOOLEAN NOT NULL DEFAULT true,

  -- Geolocalización (solo en el momento del fichaje - LOPDGDD)
  latitude   NUMERIC(10, 7),
  longitude  NUMERIC(10, 7),
  accuracy   NUMERIC(8, 2),  -- precisión en metros

  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_te_user_date ON time_entries(user_id, entry_date);
CREATE INDEX idx_te_date ON time_entries(entry_date);

-- ============================================
-- SPECIAL DAYS (vacaciones, festivos, viaje)
-- Solo el admin puede crearlos/editarlos
-- ============================================
CREATE TABLE special_days (
  id         SERIAL PRIMARY KEY,
  user_id    INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day_date   DATE NOT NULL,
  type       special_day_type NOT NULL,
  set_by     INT NOT NULL REFERENCES users(id),  -- admin que lo marcó
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  UNIQUE (user_id, day_date)
);

CREATE INDEX idx_sd_user_date ON special_days(user_id, day_date);

-- ============================================
-- TRIPS (información detallada de viajes)
-- ============================================
CREATE TABLE trips (
  id            SERIAL PRIMARY KEY,
  user_id       INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  start_date    DATE NOT NULL,
  end_date      DATE NOT NULL,
  client_name   VARCHAR(200) NOT NULL,
  destination   VARCHAR(200) NOT NULL,
  project       VARCHAR(200),
  machine       VARCHAR(200),          -- máquina/equipo
  notes         TEXT,
  created_by    INT NOT NULL REFERENCES users(id),  -- admin que lo creó
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_trip_user_dates ON trips(user_id, start_date, end_date);

-- ============================================
-- GEO CONSENT LOG (registro de consentimiento - LOPDGDD)
-- ============================================
CREATE TABLE geo_consent_log (
  id          SERIAL PRIMARY KEY,
  user_id     INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  accepted    BOOLEAN NOT NULL,
  ip_address  VARCHAR(45),
  user_agent  VARCHAR(500),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_gc_user ON geo_consent_log(user_id);

-- ============================================
-- FUNCTION: auto-update updated_at
-- ============================================
CREATE OR REPLACE FUNCTION update_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_users_updated BEFORE UPDATE ON users
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

CREATE TRIGGER trg_schedules_updated BEFORE UPDATE ON schedules
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

CREATE TRIGGER trg_geo_config_updated BEFORE UPDATE ON geo_config
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

CREATE TRIGGER trg_trips_updated BEFORE UPDATE ON trips
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

-- ============================================
-- ADMIN SEED (ejecutar tras crear la BD)
-- Genera el hash con: node -e "require('bcrypt').hash('Volpak2024!',12).then(h=>console.log(h))"
-- ============================================
-- INSERT INTO users (email, password_hash, name, role)
-- VALUES ('admin@volpak.com', '$2b$12$HASH_AQUI', 'Administrador', 'admin');
-- INSERT INTO schedules (user_id, mon_thu_minutes, fri_minutes)
-- VALUES (1, 510, 360);
