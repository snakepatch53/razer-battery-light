# Razer Battery & Light v1.0.0

Primera versión pública.

## Incluye

- Extensión de GNOME Shell (`razer-battery@local`) con indicador compacto en la barra: icono de ratón + batería + porcentaje, colocado junto a los ajustes rápidos del sistema.
- Menú desplegable con:
  - **BATERÍA:** porcentaje, última actualización, botón de refresco, refresco automático (desactivado / 1–60 min), aviso de batería baja (10–30 %), mostrar/ocultar porcentaje.
  - **LUZ DE LA RUEDA:** encendida/apagada, efecto al encender (Spectrum / Estática), color y brillo, mantener estado al despertar/reconectar.
- Helper `razer-hid`:
  - USB (dongle 2,4 GHz o cable): cualquier ratón Razer (VID `1532`), con detección automática de zonas de luz (rueda, logo, underglow) y tabla de transaction IDs de 93 modelos (OpenRazer 3.11).
  - Bluetooth: batería por BlueZ (`org.bluez.Battery1`) y luz por GATT de Razer (protocolo documentado para Basilisk V3 X HyperSpeed).
- Regla udev de permisos (sin módulos del kernel; compatible con Secure Boot).
- Instalador y desinstalador idempotentes (`scripts/install.sh`, `scripts/uninstall.sh`).
- Documentación: README, guía de desarrollo y guía de instalación para agentes de IA.

## Instalación rápida

```bash
mkdir -p ~/razer-battery-light && \
curl -fsSL https://github.com/snakepatch53/razer-battery-light/releases/latest/download/razer-battery-light.tar.gz \
  | tar xz -C ~/razer-battery-light --strip-components=1
~/razer-battery-light/scripts/install.sh
```

Después, cierra sesión y vuelve a entrar (Wayland).

## Notas

- Probado en GNOME 50.1 (Ubuntu 26.04, Wayland) con Razer Basilisk V3 X HyperSpeed por USB.
- La ruta Bluetooth está implementada según la especificación de OpenSnek; la luz Bluetooth está validada para el protocolo legacy del V3 X HyperSpeed. Reporta cualquier problema.
- La iluminación de los ratones Razer no se guarda en memoria onboard: si "Mantener al despertar" está activo, la extensión la reaplica mientras haya sesión de GNOME.
- Licencia: GPL-2.0-or-later.
