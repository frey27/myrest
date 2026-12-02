# 05 — Infraestructura como código en GCP (São Paulo)

Etapa: 0 · Épica: E0-05

## Qué construir
Terraform que crea Cloud Run, Cloud SQL, Pub/Sub, Secret Manager y Cloud Storage en São Paulo, con alertas de gasto y sin secretos en el repositorio.

## Bloqueado por
- 01

## Estado
ready-for-human

## Criterios de aceptación
- [ ] `terraform plan` es limpio y reproducible desde cero
- [ ] El entorno de prueba responde a una verificación de salud
- [ ] Alertas de gasto en US$50 y US$100
- [ ] Sin secretos ni valores sensibles hardcodeados en el repositorio; `.env.example` sin valores
- [ ] Cloud SQL con copias automáticas diarias y recuperación a un punto en el tiempo habilitadas
- [ ] Pruebas escritas desde estos criterios donde aplique (parte de este ticket requiere acceso humano al proyecto de GCP)
- [ ] CI en verde
- [ ] Nota de traspaso escrita
