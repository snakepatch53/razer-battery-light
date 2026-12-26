# Razer Battery & Light v1.1.0

## Novedades

- **Paquete `.deb`** (`razer-battery-light_1.1.0_all.deb`) para Debian/Ubuntu:
  - extensión del sistema en `/usr/share/gnome-shell/extensions/razer-battery@local/`,
  - helper en `/usr/bin/razer-hid`,
  - regla udev en `/usr/lib/udev/rules.d/80-razer-hid.rules`,
  - `postinst` recarga udev e intenta activar la extensión para el usuario que instala; `postrm` la desactiva y recarga udev.
  - Instalación: `sudo apt install ./razer-battery-light_1.1.0_all.deb` y cerrar sesión / volver a entrar.
- La extensión ahora busca el helper en `/usr/bin/razer-hid` y, si no existe, en `/usr/local/bin/razer-hid`, para convivir con la instalación por script.
- Empaquetado: `scripts/build-deb.sh` y `packaging/deb/` (`control.in`, `postinst`, `postrm`, `copyright`); `build-release.sh` y el workflow de release adjuntan también el `.deb`.
- Documentación actualizada (README, `docs/DEVELOPMENT.md`, `docs/AI-INSTALL.md`).

## Incluye lo de v1.0.0

- Extensión de GNOME Shell (`razer-battery@local`) con indicador compacto `🖱🔋 75%` junto a los ajustes rápidos y menú desplegable con secciones **BATERÍA** y **LUZ DE LA RUEDA**.
- Helper `razer-hid` con soporte USB genérico para ratones Razer (VID `1532`, tabla de transaction IDs de 93 modelos de OpenRazer 3.11) y Bluetooth (batería por BlueZ `org.bluez.Battery1`, luz por GATT de Razer para el protocolo legacy del V3 X HyperSpeed).
- Regla udev de permisos (sin módulos del kernel ni cambios de Secure Boot).
- Instalador/desinstalador por script (`scripts/install.sh`, `scripts/uninstall.sh [--purge]`).

## Instalación rápida

Con `.deb` (Debian/Ubuntu):

```bash
curl -fsSLO https://github.com/snakepatch53/razer-battery-light/releases/download/v1.1.0/razer-battery-light_1.1.0_all.deb
sudo apt install ./razer-battery-light_1.1.0_all.deb
```

Con el instalador por script:

```bash
mkdir -p ~/razer-battery-light && \
curl -fsSL https://github.com/snakepatch53/razer-battery-light/releases/latest/download/razer-battery-light.tar.gz \
  | tar xz -C ~/razer-battery-light --strip-components=1
~/razer-battery-light/scripts/install.sh
```

Después, cierra sesión y vuelve a entrar (Wayland).

## Notas

- Probado en GNOME 50.1 (Ubuntu 26.04, Wayland) con Razer Basilisk V3 X HyperSpeed por USB.
- La ruta Bluetooth está implementada según la especificación de OpenSnek; la luz Bluetooth está validada para el protocolo legacy del V3 X HyperSpeed.
- La iluminación de los ratones Razer no se guarda en memoria onboard: si "Mantener al despertar" está activo, la extensión la reaplica mientras haya sesión de GNOME.
- Licencia: GPL-2.0-or-later.
