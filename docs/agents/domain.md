# Documentación de dominio

Cómo deben leer las skills de ingeniería la documentación de dominio de este repo antes de explorar código.

## Antes de explorar, leer

- `GLOSSARY.md` en la raíz, si existe.
- `docs/adr/`: ADRs que toquen el área en la que se va a trabajar.

Ninguno de los dos existe todavía. No lo señales ni propongas crearlos de entrada: `domain-modeling` los crea cuando un término o una decisión lo justifique. Mientras tanto, el dominio de MyRest vive en `docs/00-decisiones-que-prevalecen.md` (qué manda) y `docs/referencia/02-arquitectura.md` (módulos, eventos, fronteras).

## Estructura (single-context)

```
/
├── GLOSSARY.md          (aún no existe)
├── docs/adr/             (aún no existe)
└── docs/                 (especificación, arquitectura, catálogo de eventos)
```

Este repo es de un solo contexto (no monorepo con `packages/*` propios): no hay `GLOSSARY-MAP.md` ni glosarios por paquete.

## Usar el vocabulario del glosario

Cuando `GLOSSARY.md` exista, usa sus términos tal cual (por ejemplo, "sede" y no "local"/"tienda"; ver las erratas de `docs/00-decisiones-que-prevalecen.md`) en títulos de ticket, nombres de prueba y propuestas de refactor.

## Señalar conflictos con ADRs

Si una propuesta contradice un ADR existente, decirlo explícitamente en vez de pasarlo por encima en silencio.
