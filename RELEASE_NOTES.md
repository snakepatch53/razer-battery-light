# Razer Battery & Light v1.2.0

## Novedades

- **Indicador siempre visible:** ya no desaparece al desconectar el dongle o el ratón.
  - Sin ratón/dongle (o Bluetooth desconectado): `🖱 🚫` atenuado (`network-offline-symbolic`), sin porcentaje.
  - En el menú, la fila superior muestra `Desconectado` y se **deshabilitan** las opciones que dependen del ratón: `Luz de la rueda`, `Efecto al encender`, `Color`, `Brillo` y el botón `↻`. Las preferencias globales (`Actualización automática`, `Aviso de batería baja`, `Mostrar % en la barra`, `Mantener al despertar`) siguen activas.
  - Al reconectar (≤5 s) se restaura el porcentaje, se rehabilitan las opciones, se reaplica el estado de luz y se refresca la batería.
- Documentación actualizada (README, `docs/DEVELOPMENT.md`, `docs/AI-INSTALL.md`).
- Se mantiene el resto de v1.1.0: paquete `.deb` (extensión del sistema + `/usr/bin/razer-hid` + regla udev), instalador por script, soporte USB genérico Razer y Bluetooth (batería por BlueZ + luz por GATT legacy del V3 X HyperSpeed).

## Instalación

Con `.deb` (Debian/Ubuntu):

```bash
curl -fsSLO https://github.com/snakepatch53/razer-battery-light/releases/download/v1.2.0/razer-battery-light_1.2.0_all.deb
sudo apt install ./razer-battery-light_1.2.0_all.deb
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
