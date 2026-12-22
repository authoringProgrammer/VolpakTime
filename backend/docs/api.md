# VolpakTime - API Endpoints

Base URL: `https://tu-servidor:3001/api`

## Autenticación

Todos los endpoints (excepto login) requieren header:
```
Authorization: Bearer <access_token>
```

Los endpoints marcados con 🔒 requieren rol `admin`.

---

## AUTH

| Método | Ruta | Descripción |
|--------|------|-------------|
| POST | `/auth/login` | Login con email + password → access_token + refresh_token |
| POST | `/auth/refresh` | Renovar access_token con refresh_token |
| POST | `/auth/logout` | Revocar refresh_token |
| GET | `/auth/me` | Datos del usuario autenticado |
| POST | `/auth/geo-consent` | Registrar aceptación de geolocalización (LOPDGDD) |

### POST /auth/login
```json
// Request
{ "email": "user@volpak.com", "password": "..." }

// Response 200
{
  "accessToken": "eyJ...",
  "refreshToken": "abc123...",
  "user": { "id": 1, "name": "Juan", "email": "...", "role": "worker" }
}
```

---

## TIME ENTRIES (fichajes)

| Método | Ruta | Descripción |
|--------|------|-------------|
| GET | `/entries?date=2024-12-22` | Fichajes del usuario para un día |
| GET | `/entries/range?from=...&to=...` | Fichajes en rango de fechas |
| POST | `/entries` | Crear fichaje (con geolocalización) |
| DELETE | `/entries/:id` | Borrar un fichaje propio |

### POST /entries
```json
// Request
{
  "date": "2024-12-22",
  "type": "entrada",           // entrada|pausa|vuelta|salida|trayecto_inicio|trayecto_fin
  "time": "08:30",
  "workMode": "volpak",        // solo en 'entrada': volpak|teletrabajo|viaje
  "auto": true,
  "latitude": 41.538592,
  "longitude": 2.167456,
  "accuracy": 15.3
}
```

---

## SPECIAL DAYS (vacaciones, festivos, viaje)

| Método | Ruta | Descripción |
|--------|------|-------------|
| GET | `/special-days?from=...&to=...` | Días especiales del usuario |
| 🔒 GET | `/special-days/user/:userId?from=...&to=...` | Días especiales de un usuario |
| 🔒 POST | `/special-days` | Marcar día especial para un usuario |
| 🔒 DELETE | `/special-days/:id` | Eliminar día especial |

### 🔒 POST /special-days
```json
{
  "userId": 5,
  "dates": ["2024-12-23", "2024-12-24"],
  "type": "vacaciones"       // vacaciones|festivo|viaje
}
```

---

## TRIPS (viajes con detalle)

| Método | Ruta | Descripción |
|--------|------|-------------|
| GET | `/trips` | Viajes del usuario autenticado |
| GET | `/trips/:id` | Detalle de un viaje |
| 🔒 GET | `/trips/user/:userId` | Viajes de un usuario |
| 🔒 POST | `/trips` | Crear viaje para un usuario |
| 🔒 PUT | `/trips/:id` | Editar viaje |
| 🔒 DELETE | `/trips/:id` | Eliminar viaje |

### 🔒 POST /trips
```json
{
  "userId": 5,
  "startDate": "2024-12-23",
  "endDate": "2024-12-27",
  "clientName": "Nestlé",
  "destination": "Vevey, Suiza",
  "project": "Línea de envasado L3",
  "machine": "POD-250",
  "notes": "Instalación + puesta en marcha"
}
```

---

## SCHEDULES (jornada laboral)

| Método | Ruta | Descripción |
|--------|------|-------------|
| GET | `/schedule` | Jornada del usuario |
| 🔒 GET | `/schedule/user/:userId` | Jornada de un usuario |
| 🔒 PUT | `/schedule/user/:userId` | Modificar jornada de un usuario |

---

## ADMIN - Gestión de Usuarios 🔒

| Método | Ruta | Descripción |
|--------|------|-------------|
| GET | `/admin/users` | Listar todos los usuarios |
| POST | `/admin/users` | Crear usuario |
| PUT | `/admin/users/:id` | Editar usuario (nombre, email, rol, activo) |
| PUT | `/admin/users/:id/password` | Resetear contraseña |
| GET | `/admin/users/:id/entries?from=...&to=...` | Ver fichajes de un usuario |
| GET | `/admin/users/:id/summary?from=...&to=...` | Resumen horas de un usuario |
| GET | `/admin/dashboard?date=...` | Vista general de todos los workers hoy |

### 🔒 POST /admin/users
```json
{
  "email": "tecnico@volpak.com",
  "password": "temporal123",
  "name": "Pedro García",
  "role": "worker"
}
```

### 🔒 GET /admin/dashboard
```json
// Response: estado actual de todos los workers
{
  "date": "2024-12-22",
  "workers": [
    {
      "id": 5,
      "name": "Pedro García",
      "status": "working",
      "workMode": "volpak",
      "lastEntry": "08:30",
      "netMinutes": 240,
      "specialDay": null,
      "trip": null
    },
    {
      "id": 6,
      "name": "Ana López",
      "status": "idle",
      "workMode": null,
      "lastEntry": null,
      "netMinutes": 0,
      "specialDay": "viaje",
      "trip": { "clientName": "Nestlé", "destination": "Vevey" }
    }
  ]
}
```

---

## GEO CONFIG 🔒

| Método | Ruta | Descripción |
|--------|------|-------------|
| GET | `/geo-config` | Ubicación de referencia (Volpak) |
| 🔒 PUT | `/geo-config` | Actualizar ubicación de referencia |
