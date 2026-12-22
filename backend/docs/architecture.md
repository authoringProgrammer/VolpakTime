# VolpakTime - Arquitectura del Sistema

## Visión General

```
┌──────────────────┐         ┌──────────────────┐         ┌──────────────┐
│  Frontend (SPA)  │  HTTPS  │  Backend (API)   │         │    MySQL     │
│  GitHub Pages    │◄───────►│  Node.js+Express │◄───────►│   Database   │
│  HTML/CSS/JS     │  JSON   │  Windows Server  │         │              │
└──────────────────┘         └──────────────────┘         └──────────────┘
```

- **Frontend**: GitHub Pages (estático, SPA)
- **Backend**: Node.js + Express en tu servidor Windows
- **Base de datos**: MySQL en el mismo servidor
- **Autenticación**: JWT (access token + refresh token)
- **Comunicación**: REST API sobre HTTPS

## Requisitos del Servidor Windows

- Node.js >= 18
- PostgreSQL >= 14
- HTTPS (certificado SSL) - necesario para que el frontend en GitHub Pages pueda llamar al backend
- Puerto abierto para la API (ej: 3001) o reverse proxy configurado

## Seguridad

- Passwords hasheados con bcrypt (12 rounds)
- JWT access tokens (15 min TTL)
- JWT refresh tokens (7 días TTL, almacenados en BD, revocables)
- CORS configurado solo para el dominio de GitHub Pages
- Rate limiting en login (máx 5 intentos/min por IP)
- Validación de inputs con express-validator
- Helmet para headers de seguridad HTTP
- Geolocalización solo se registra en el momento del fichaje (LOPDGDD)
