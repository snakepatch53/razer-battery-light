# Razer Battery & Light

Extensión de GNOME Shell + helper para ver la **batería** y controlar la **luz de la rueda** de ratones **Razer** desde la barra superior, sin OpenRazer, sin módulos del kernel y sin desactivar Secure Boot.

- Indicador compacto en la barra: `🖱🔋 75%`, colocado justo a la izquierda de los ajustes rápidos del sistema.
- Menú desplegable con secciones **BATERÍA** y **LUZ DE LA RUEDA** (todo configurable ahí mismo, sin ventana de preferencias):
  - batería actual, última actualización y botón de icono para refrescar;
  - actualización automática (desactivada / 1–60 min);
  - aviso de batería baja (10–30 %);
  - mostrar u ocultar el porcentaje en la barra;
  - interruptor de luz de la rueda, efecto al encender (Spectrum / Estática), color y brillo;
  - "Mantener al despertar": reaplica el estado elegido cuando el ratón despierta o se reconecta.
- **USB (dongle 2,4 GHz o cable):** cualquier ratón Razer (VID `1532`), con detección automática de zonas de luz (rueda, logo, underglow).
- **Bluetooth:** batería por el servicio estándar de BlueZ y luz por el servicio GATT de Razer (protocolo documentado para el Basilisk V3 X HyperSpeed).
- El indicador siempre está visible: si no hay ratón/dongle (o Bluetooth desconectado) muestra `🖱 🚫` atenuado en lugar del porcentaje, y las opciones del menú que dependen del ratón quedan deshabilitadas hasta que vuelva a conectarse.
- Sin demonios de systemd: todo vive dentro de la extensión y de un proceso hijo que muere con ella.

## Requisitos

- GNOME Shell 45–50 (probado en GNOME 50.1, Ubuntu 26.04, Wayland).
- `python3` (el helper usa solo la biblioteca estándar).
- Para Bluetooth: `python3-gi` (Gio/GLib) y BlueZ. Sin `python3-gi`, USB sigue funcionando y Bluetooth se desactiva.
- Un ratón Razer (inalámbrico con batería para ver el porcentaje).

## Instalación rápida (desde el release)

```bash
mkdir -p ~/razer-battery-light && \
curl -fsSL https://github.com/snakepatch53/razer-battery-light/releases/latest/download/razer-battery-light.tar.gz \
  | tar xz -C ~/razer-battery-light --strip-components=1
~/razer-battery-light/scripts/install.sh
```

El instalador:

1. Copia la extensión a `~/.local/share/gnome-shell/extensions/razer-battery@local/`.
2. Instala `/usr/local/bin/razer-hid` y la regla udev `/etc/udev/rules.d/80-razer-hid.rules` (pide `sudo` solo para esto).
3. Crea `~/.config/razer-hid/config.json` si no existe.
4. Añade `razer-battery@local` a las extensiones activadas de GNOME.

Después **cierra sesión y vuelve a entrar** (en Wayland es necesario para que GNOME Shell cargue la extensión). Verás el indicador en la barra superior.

También puedes descargar el `.tar.gz`/`.zip` desde la página de [Releases](https://github.com/snakepatch53/razer-battery-light/releases), descomprimirlo y ejecutar `./scripts/install.sh`.

## Instalación con paquete `.deb` (Debian/Ubuntu)

Descarga `razer-battery-light_<version>_all.deb` del release e instálalo:

```bash
sudo apt install ./razer-battery-light_1.1.0_all.deb
```

El paquete instala la extensión en `/usr/share/gnome-shell/extensions/razer-battery@local/`, el helper en `/usr/bin/razer-hid` y la regla udev en `/usr/lib/udev/rules.d/80-razer-hid.rules`, recarga udev e intenta activar la extensión para tu usuario (a partir de `SUDO_USER`). Si no la activa (por ejemplo si se instala desde una interfaz gráfica), ejecuta `gnome-extensions enable razer-battery@local` o actívala en la app Extensiones. Después cierra sesión y vuelve a entrar.

Dependencias del paquete: `python3` y `gnome-shell (>= 45)`; recomienda `python3-gi` y `bluez` para Bluetooth.

Desinstalar: `sudo apt remove razer-battery-light` (la configuración `~/.config/razer-hid/` se conserva; bórrala a mano si quieres). No mezcles la instalación `.deb` con la del script en el mismo usuario (ambas usan el mismo UUID); si cambias de método, desinstala antes el otro.

## Uso

- **Barra superior:** icono de ratón + batería (y `75%` si "Mostrar % en la barra" está activo). Al hacer clic se abre el menú. Si el ratón/dongle se desconecta, el indicador permanece con `🖱 🚫` atenuado y se restaura solo (≤5 s) al reconectar.
- **Menú → BATERÍA:** `🔋 75% · hace 2 min` con botón `↻` para actualizar; submenús de refresco automático y aviso de batería baja; interruptor para mostrar/ocultar el porcentaje.
- **Menú → LUZ DE LA RUEDA:** interruptor de luz; "Efecto al encender" (Spectrum o Estática con color y brillo presets); "Mantener al despertar".
- **CLI:**

  ```bash
  razer-hid state          # JSON: batería, luz, efecto, brillo, nombre, transporte (usb/bt)
  razer-hid battery        # p. ej. "75 %"
  razer-hid present        # 1 si hay un ratón Razer presente, 0 si no
  razer-hid light off      # apaga la luz ahora (según la config)
  razer-hid light on       # enciende con el efecto/color/brillo de la config
  ```

### Configuración

`~/.config/razer-hid/config.json` (se puede editar a mano o desde el menú; la extensión lo guarda al cambiar opciones):

| Clave | Valores | Descripción |
|---|---|---|
| `light` | `"off"` / `"on"` | Estado deseado de la luz. |
| `enforce_on_wake` | `true` / `false` | Reaplicar el estado al despertar/reconectar el ratón. |
| `on_effect` | `"static"` / `"spectrum"` | Efecto al encender. |
| `on_color` | `[R, G, B]` (0–255) | Color cuando el efecto es estático. |
| `on_brightness` | 1–255 | Brillo cuando está encendida (presets 25/50/75/100 %). |
| `refresh_seconds` | 0–86400 | Refresco automático de batería (0 = solo manual). |
| `low_battery_threshold` | 0–100 | Aviso de batería baja (0 = desactivado). |
| `show_percent` | `true` / `false` | Mostrar el porcentaje junto al icono. |

## Desinstalación

```bash
~/razer-battery-light/scripts/uninstall.sh          # conserva la configuración
~/razer-battery-light/scripts/uninstall.sh --purge  # borra también ~/.config/razer-hid
```

Cierra sesión y vuelve a entrar después.

## Solución de problemas

- **No aparece el indicador o sale `🖱 🚫` con el ratón conectado:** `razer-hid present` debe devolver `1` y `razer-hid state` un JSON con batería. Comprueba `gnome-extensions info razer-battery@local` (debe decir `Estado: ACTIVADO` / `State: ENABLED`) y reinicia la sesión si acabas de actualizar. Errores en `journalctl --user -b -o cat | grep -i razer`.
- **No lee la batería:** `razer-hid state` debe devolver un JSON con `"battery"` numérico. Si devuelve `null`, prueba con el dongle en modo 2,4 GHz o empareja por Bluetooth en Configuración → Bluetooth.
- **Bluetooth:** empareja primero el ratón desde GNOME; `razer-hid state` debe mostrar `"transport": "bt"`. Si hay dongle y Bluetooth conectados a la vez, se prefiere Bluetooth.
- **La luz se enciende sola tras apagar/prender el ratón:** activa "Mantener al despertar" en el menú. La iluminación de los ratones Razer no se guarda en su memoria onboard; por eso hace falta reaplicarla.
- **Permisos:** `/dev/hidraw*` de Razer y los eventos `/dev/input/event*` con nombre `*Razer*` deben pertenecer al grupo `plugdev` (`ls -l /dev/hidraw*`).

## Limitaciones conocidas

- La extensión y su vigilante solo actúan con la **sesión de GNOME iniciada** (en la pantalla de login no hay nada aplicándolo).
- **Bluetooth:** la batería usa el servicio estándar de batería de BlueZ (debería funcionar en cualquier ratón Razer Bluetooth); la **luz** implementa el protocolo BLE "legacy" documentado para el Basilisk V3 X HyperSpeed, por lo que en otros modelos Bluetooth puede no estar soportada. Solo se probó a fondo la ruta USB; la ruta Bluetooth está implementada según la especificación de OpenSnek y pendiente de validación en más hardware.
- Con varios ratones del **mismo modelo** conectados a la vez se gestiona el primero que responda; no hay UI multi-ratón.
- Probado en GNOME 50.1 (Ubuntu 26.04, Wayland). En GNOME 45–49 debería funcionar (misma API de extensiones) pero no está verificado.
- El modo Bluetooth de un ratón puede requerir emparejarlo antes desde Configuración de GNOME; el helper no empareja.

## Desarrollo y agentes de IA

- Arquitectura, protocolos y guía de desarrollo: [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md).
- Instalación automática por un agente de IA: [docs/AI-INSTALL.md](docs/AI-INSTALL.md) (también enlazado desde [AGENTS.md](AGENTS.md)).

## Créditos y licencia

- Tablas de IDs de transacción USB derivadas del driver de [OpenRazer](https://github.com/openrazer/openrazer) (GPL-2.0).
- Protocolo GATT de Razer documentado por [OpenSnek](https://github.com/gh123man/OpenSnek).
- Iconos simbólicos de Adwaita / GNOME.

Licencia: **GPL-2.0-or-later** (ver [LICENSE](LICENSE)).
