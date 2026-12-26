# Guía de desarrollo

Documentación técnica de **Razer Battery & Light**: arquitectura, protocolos, formato de datos y flujo de trabajo para desarrollar y publicar.

## 1. Arquitectura

```
┌──────────────────────────── GNOME Shell (proceso gnome-shell, usuario) ───────────────────────────┐
│  Extensión razer-battery@local                                                                    │
│   • Indicador en la barra: [icono ratón][icono batería][75%]                                      │
│   • Menú desplegable: BATERÍA / LUZ DE LA RUEDA                                                   │
│   • Lee y escribe ~/.config/razer-hid/config.json                                                 │
│   • Timer de refresco de batería (config.refresh_seconds)                                         │
│   • Lanza /usr/local/bin/razer-hid como procesos hijos:                                           │
│       - "state"  (refresco de batería + luz)                                                      │
│       - "present" (cada 5 s: ¿hay ratón Razer?)                                                   │
│       - "light on|off" (al cambiar la luz en el menú)                                             │
│       - "watch" (proceso persistente; se comunica por stdin; muere si la extensión muere)         │
└───────────────────────────────────────────────────────────────────────────────────────────────────┘
                                    │ ejecuta
                                    ▼
┌──────────────────────────── /usr/local/bin/razer-hid (Python 3, usuario) ─────────────────────────┐
│  DeviceLock (flock en $XDG_RUNTIME_DIR/razer-hid.lock) serializa accesos entre procesos            │
│                                                                                                   │
│  USB  (dongle 2,4 GHz o cable)                              Bluetooth (BlueZ por D-Bus del sistema)│
│   • /dev/hidraw* de dispositivos USB Razer (VID 1532)        • org.bluez Device1 (nombre Razer)   │
│   • Feature reports HID de 90 bytes (buffer 91)              • Batería: org.bluez.Battery1         │
│   • Comandos 07:80, 00:04, 0F:02/04/82/84                    • Luz: GATT vendor 52401523…          │
│   • Tablas BATT_TX / LED_TX (OpenRazer 3.11)                 • Claves 10:85 / 10:05 / 10:04 / 10:03│
└───────────────────────────────────────────────────────────────────────────────────────────────────┘
                                    │ permisos vía
                                    ▼
                 /etc/udev/rules.d/80-razer-hid.rules  →  grupo plugdev, 0660
                 (hidraw de Razer USB 1532:*, hidraw Bluetooth Razer 068e:*, eventos *Razer*)
```

No hay servicios de systemd ni módulos del kernel. El único proceso persistente es `razer-hid watch`, hijo de la extensión, que se comunica con ella por una tubería stdin: cuando la extensión se desactiva o gnome-shell muere, la tubería se cierra y el vigilante termina.

## 2. Estructura del repositorio y ubicaciones instaladas

| Repo | Instalado en | Notas |
|---|---|---|
| `extension/metadata.json`, `extension.js`, `stylesheet.css` | `~/.local/share/gnome-shell/extensions/razer-battery@local/` | Propiedad del usuario |
| `bin/razer-hid` | `/usr/local/bin/razer-hid` | `root:root 0755`, Python 3 solo stdlib (+ `gi` opcional para Bluetooth) |
| `udev/80-razer-hid.rules` | `/etc/udev/rules.d/80-razer-hid.rules` | `root:root 0644` |
| — | `~/.config/razer-hid/config.json` | Lo crea el instalador si no existe |
| `packaging/deb/*` | — | Plantillas del paquete `.deb`: `control.in`, `postinst`, `postrm`, `copyright` |
| `scripts/install.sh`, `scripts/uninstall.sh` | — | Instalación/desinstalación idempotentes (método script) |
| `scripts/build-release.sh`, `scripts/build-deb.sh` | — | Generan `dist/` (tarball, zip y `.deb`) |

El paquete `.deb` usa rutas estándar de paquete: extensión en `/usr/share/gnome-shell/extensions/razer-battery@local/`, helper en `/usr/bin/razer-hid` y regla udev en `/usr/lib/udev/rules.d/80-razer-hid.rules`. La extensión busca el helper primero en `/usr/bin/razer-hid` y, si no existe, en `/usr/local/bin/razer-hid`, así que ambos métodos conviven (aunque no deben instalarse a la vez para el mismo usuario).

## 3. La extensión (`extension/extension.js`)

- API moderna de extensiones (GNOME 45+): `export default class ... extends Extension`, `enable()` / `disable()`.
- **Indicador:** `PanelMenu.Button` con clase `razer-panel-button`, contiene un `St.BoxLayout` (`panel-status-menu-box razer-panel-box`) con `input-mouse-symbolic` (opacidad 190), el icono de batería según nivel e etiqueta `75%`. El espaciado y los rellenos se ajustan **solo por CSS** (en GNOME 50 `St.BoxLayout` ya no tiene la propiedad JS `spacing`).
- **Posición:** `Main.panel.addToStatusArea(uuid, indicator, 0, 'right')` y después `_positionIndicator()` mueve el contenedor justo antes de `Main.panel.statusArea.quickSettings.container`. Se reintenta al actualizarse `Main.sessionMode` y con un timeout de 1 s.
- **Presencia:** cada 5 s (`PRESENCE_POLL_SECONDS`) ejecuta `razer-hid present`. El indicador nunca se oculta: con `0` se muestra `🖱` + `network-offline-symbolic` atenuados, sin porcentaje, la fila del menú pasa a `Desconectado` y `_syncSensitivity()` deshabilita las opciones que hablan con el ratón (`Luz de la rueda`, `Efecto al encender`, `Color`, `Brillo`) y oculta el botón `↻`; las preferencias globales (refresco, aviso, mostrar %, mantener al despertar) siguen activas. Al volver `1` se rehabilitan, se arranca el vigilante, se reaplica la luz y se refresca.
- **Menú:** se construye una vez en `_buildMenu()`. Los submenús usan `PopupSubMenuMenuItem` con `Ornament.CHECK` en la opción activa; los interruptores son `PopupSwitchMenuItem` con un icono insertado en el índice 1. `_syncFns` mantiene la UI sincronizada con `_config`; `_uiSyncing` evita bucles al actualizar interruptores.
- **Config:** `_loadConfig()` / `_saveConfig()` usan `GLib.file_get_contents` y `GLib.file_set_contents` sobre `~/.config/razer-hid/config.json`, con saneado de valores. Cualquier cambio en el menú guarda, sincroniza, reprograma el timer y ejecuta `light on|off` (el helper lee el archivo, por eso se guarda antes de llamarlo).
- **Refresco:** `_runHelper(['state'], cb)` lanza el helper de forma asíncrona; parsea el JSON, actualiza icono/porcentaje/hora (`ahora`, `hace N min/h/d`), comprueba el aviso de batería baja (histéresis de 5 puntos, `notify-send`) y llama a `_ensureWatcher()`.
- **Vigilante:** `_startWatcher()` lanza `razer-hid watch` con `STDIN_PIPE`; `_ensureWatcher()` lo relanza si murió; `_stopWatcher()` hace `force_exit()` al desactivar.
- **Estilos:** `stylesheet.css` se carga con `St.ThemeContext.get_for_stage(global.stage).get_theme().load_stylesheet(...)` y se descarga en `disable()`. Los selectores `#panel .panel-button .razer-panel-box …` tienen mayor especificidad que los del tema Yaru para anular sus márgenes/rellenos.

## 4. El helper (`bin/razer-hid`)

Subcomandos: `battery`, `state`, `present`, `light on|off`, `watch`.

### 4.1 Transporte USB (hidraw)

- Candidatos: nodos `/sys/class/hidraw/hidraw*` cuyo `device/uevent` contiene `HID_ID=0003:00001532:<pid>` (bus USB, VID Razer). Se ordenan primero las interfaces con `bInterfaceProtocol == 02` (ratón).
- **Importante:** `HIDIOCSFEATURE`/`HIDIOCGFEATURE` esperan que el primer byte sea el número de reporte (`0x00`), así que se usan buffers de **91 bytes**: `00` + reporte Razer de 90 bytes. La respuesta se lee igual y se descarta el primer byte.
- Reporte Razer (90 bytes):

  | Offset | Tamaño | Campo |
  |---:|---:|---|
  | 0 | 1 | status (petición `0x00`; respuesta `0x01` busy, `0x02` éxito, `0x03` fallo, `0x04` timeout, `0x05` no soportado) |
  | 1 | 1 | transaction id |
  | 2–3 | 2 | remaining packets (big-endian, 0) |
  | 4 | 1 | protocol type (0) |
  | 5 | 1 | data size |
  | 6 | 1 | command class |
  | 7 | 1 | command id (bit 7 = 0 set, 1 get) |
  | 8–87 | 80 | argumentos |
  | 88 | 1 | CRC = XOR de bytes 2..87 |
  | 89 | 1 | reservado (0) |

- Hay ~32 ms de espera entre el SET y el GET (`_xfer_once`). `command_ex()` devuelve `(respuesta_o_None, replied)`; `replied` distingue "el dispositivo contestó con error" de "no contestó" (dongle sin ratón, ratón dormido).
- **Transaction IDs:** `BATT_TX` y `LED_TX` están generados a partir de `razermouse_driver.c` de OpenRazer 3.11 (`razer_attr_read_charge_level` y `razer_attr_read/write_led_brightness`). Algunos modelos usan distinto tx para batería y luz (p. ej. `0x006F`, `0x0070`, `0x007A`, `0x007B`). Para PIDs desconocidos se asume `0x1F` (ratones Razer modernos).
- **Detección (`probe_usb`, cacheada por proceso):**
  - batería: `07:80`, size 2, args `[]` → `args[1]` crudo 0–255 → `round(raw*100/255)`;
  - LEDs: lee brillo con `0F:84`, size 3, args `[0x01, led]` para `led` en `(0x01, 0x04, 0x0A, 0x00)` → `args[2]`; los que respondan se guardan en `info["leds"]`;
  - estado de luz: `efecto` con `0F:82`, size 0x0C, args `[0x00, led] + [0]*10` → `args[2]`; `light` = `"on"` si `max(brillos) > 0`.
- **Aplicar luz (`usb_apply_fd`):**
  - modo driver (mejor esfuerzo): `00:04`, size 2, args `[0x03, 0x00]`;
  - apagar: por cada LED, `0F:02` size 6 `[0x01, led, 0x00, 0, 0, 0]` (efecto none) + `0F:04` size 3 `[0x01, led, 0x00]` (brillo 0); verifica brillo 0;
  - encender Spectrum: `0F:02` size 6 `[0x01, led, 0x03, 0, 0, 0]`; Estática: `0F:02` size 9 `[0x01, led, 0x01, 0x00, 0x00, 0x01, R, G, B]`; después `0F:04` size 3 `[0x01, led, brillo]`; verifica brillo.
- La luz se escribe con `VARSTORE (0x01)` (almacén persistente), pero en muchos modelos (incluido el V3 X HyperSpeed) la iluminación no se guarda en memoria onboard: al despertar/reconectar vuelve el efecto por defecto. De ahí el vigilante.

### 4.2 Transporte Bluetooth (BlueZ D-Bus)

- Se usa `Gio` (PyGObject) contra el bus del sistema (`org.bluez`). Si `gi` no está, todas las funciones Bluetooth devuelven `None`/`False` y el helper sigue funcionando por USB.
- **Dispositivos:** `GetManagedObjects` en `/`; se consideran `Device1` con nombre que contenga `razer`, `basilisk`, `deathadder`, `viper`, `naga`, `cobra`, `mamba`, `orochi`, `pro click…` o con el UUID del servicio vendor. Se prefieren conectados.
- **Batería:** `org.bluez.Battery1.Percentage` (servicio estándar 0x180F/0x2A19) si existe. Si no, lectura vendor `05 81 00 01` (1 byte): para PID BT `0x00BA` (V3 X) siempre escala 0–255; en otros, `<=100` se toma como porcentaje directo y si no se escala.
- **Luz (servicio vendor, UUIDs en minúsculas):**
  - servicio `52401523-f97c-7f90-0e7f-6c6f4e36db1c`
  - escritura (Write Request) `52401524-f97c-7f90-0e7f-6c6f4e36db1c`
  - notificación `52401525-f97c-7f90-0e7f-6c6f4e36db1c`
- **Intercambio (`BleExchange`):**
  1. `StartNotify` en la característica de notificación y suscripción a `PropertiesChanged` (`Value`).
  2. Cabecera de petición de 8 bytes: `[req_id, len(payload), 0, 0, key0, key1, key2, key3]`; el payload se envía en trozos de 20 bytes con `WriteValue` y `options {'type': 'request'}`.
  3. Cabecera de notificación: normalmente 20 bytes en V3 X (`byte0=req`, `byte1=payload_len`, `byte7=status`), 8 bytes en V3 Pro; los frames siguientes son continuación del payload (se concatenan hasta `payload_len`). El parser está en `_handle_frame()`.
  4. Timeout de 2,5 s; `StopNotify` y baja de la suscripción en `close()`.
- **Claves de luz usadas (ruta legacy del V3 X HyperSpeed Bluetooth):**

  | Uso | Key | Payload |
  |---|---|---|
  | Leer brillo | `10 85 01 01` | — (1 byte) |
  | Escribir brillo | `10 05 01 00` | `[brillo]` |
  | Color estático | `10 04 00 00` | `04 00 00 00 00 R G B` |
  | Modo Spectrum | `10 03 00 00` | `08 00 00 00` |

  Apagar = brillo `00`; encender Spectrum = modo Spectrum + brillo; encender Estática = color + brillo; se verifica leyendo el brillo.
- **Limitación:** este camino corresponde al protocolo BLE "legacy". Ratones Bluetooth con luces por zonas (p. ej. Basilisk V3 Pro, claves `10 03 00 <led>` / `10 05 01 <led>`) tendrán batería por el servicio estándar, pero puede que la luz no se controle con estas claves.

### 4.3 Estado, configuración y bloqueo

- `state` devuelve: `{"battery": int|null, "light": "on"|"off"|null, "effect": int|null, "brightness": int|null, "name": str|null, "transport": "usb"|"bt"|null}`.
- Orden de resolución: si hay un Razer conectado por Bluetooth se intenta primero Bluetooth; luego USB; luego Bluetooth (emparejados). Así se evita esperar timeouts del dongle cuando el ratón está en modo Bluetooth.
- `DeviceLock` usa `flock` sobre `$XDG_RUNTIME_DIR/razer-hid.lock` (o `/tmp`).
- `watch`: obtiene los nodos `/dev/input/event*` cuyo nombre evdev (`EVIOCGNAME`) contiene `razer`; ante actividad reaplica el estado deseado con `enforce_desired()` (throttle 2 s en USB, 30 s si el último transporte fue Bluetooth). Si stdin (tubería de la extensión) se cierra, termina.

## 5. Protocolo y modelo de datos: ejemplos rápidos

```bash
razer-hid state
# {"battery": 75, "light": "off", "effect": 0, "brightness": 0, "transport": "usb", "name": "Razer Basilisk V3 X HyperSpeed"}
razer-hid light on
razer-hid light off
razer-hid present
```

## 6. Desarrollo y pruebas

Requisitos: `python3`, `node` (solo para comprobar sintaxis del JS), `gjs` (pruebas sueltas), GNOME Shell 45–50, `shellcheck`/`bash -n` opcional.

1. Edita en el repo (`extension/`, `bin/`).
2. Comprobaciones rápidas:
   ```bash
   node --input-type=module --check < extension/extension.js
   python3 -c "compile(open('bin/razer-hid').read(), 'razer-hid', 'exec')"
   bash -n scripts/install.sh scripts/uninstall.sh scripts/build-release.sh
   ```
3. Instala/actualiza en tu sistema con `./scripts/install.sh` (idempotente; usa `sudo` para helper y udev).
4. **En Wayland hay que cerrar sesión y volver a entrar** para que GNOME Shell recargue la extensión (no hay forma de reiniciar el shell en caliente).
5. Diagnóstico:
   ```bash
   gnome-extensions info razer-battery@local     # Estado: ACTIVADO
   journalctl --user -b -o cat | grep -i razer   # errores JS de la extensión y logs de razer-hid
   razer-hid state
   ls -l /dev/hidraw* /dev/input/event*          # nodos Razer en root:plugdev 0660
   ```
6. Pruebas manuales útiles:
   - USB: `razer-hid light on`, mirar la rueda; `razer-hid state`; `razer-hid light off`.
   - Vigilante: con `light` en `"off"`, `razer-hid light on` y mover el ratón → en ~2 s debe volver a apagarse (log en `journalctl -t razer-hid`).
   - Presencia: desenchufar el dongle → en ≤5 s el indicador pasa a `🖱 🚫` atenuado, el menú muestra `Desconectado` y las opciones del ratón quedan deshabilitadas; reconectarlo → vuelve a `🖱 🔋 75%` y se rehabilitan.
   - Bluetooth: emparejar en Configuración → Bluetooth, cambiar el interruptor del ratón a BT, `razer-hid state` debe mostrar `"transport": "bt"`.
   - Parser BLE sin hardware: se puede instanciar `BleExchange` con `object.__new__` y alimentar `_handle_frame()` con tramas sintéticas (cabecera 20 bytes con status `0x02`, continuación con el payload; status `0x03/0x05`; `req` ajeno ignorado).

## 7. Añadir o ajustar un modelo

- **USB, modelo conocido de OpenRazer:** añade su PID a `BATT_TX` y/o `LED_TX` en `bin/razer-hid` (tablas generadas desde `razermouse_driver.c`). La detección de LEDs es automática.
- **USB, modelo nuevo desconocido:** se prueba con tx `0x1F` y LEDs `(0x01, 0x04, 0x0A, 0x00)`. Si no responde, comprueba su transaction id en OpenRazer y añádelo a las tablas.
- **Bluetooth:** la batería usa el servicio estándar; si el modelo usa luces por zonas (V3 Pro/35K) habría que añadir sus claves (`10 03 00 <led>` con payload de 10 bytes y `10 05 01 <led>`) en `bt_apply()` / `bt_state()`.
- **Varios ratones del mismo modelo:** hoy se usa el primero que responde; habría que identificar por puerto USB/ruta sysfs y multiplicar la UI.

## 8. Publicación de releases

- Versión en el tag git (`v1.1.0`). El flujo `.github/workflows/release.yml` se dispara al empujar un tag `v*`: construye los archivos con `scripts/build-release.sh` (que a su vez llama a `scripts/build-deb.sh` si existe `dpkg-deb`) y crea el GitHub Release con:
  - `razer-battery-light-<version>.tar.gz`
  - `razer-battery-light.tar.gz` (copia con nombre estable para `releases/latest/download/…`)
  - `razer-battery-light-<version>.zip`
  - `razer-battery-light_<version>_all.deb` (extensión del sistema + `/usr/bin/razer-hid` + regla udev + scripts `postinst`/`postrm`)
- En local: `./scripts/build-release.sh 1.1.0` deja los artefactos en `dist/`. El `.deb` se puede construir solo con `./scripts/build-deb.sh 1.1.0`; para inspeccionarlo: `dpkg-deb -I dist/razer-battery-light_1.1.0_all.deb` y `dpkg-deb -c …`.
- Para una nueva versión: actualiza `RELEASE_NOTES.md`, haz commit, `git tag vX.Y.Z && git push origin vX.Y.Z`.

## 9. Limitaciones conocidas / ideas

- La extensión solo actúa con sesión GNOME iniciada (no en GDM).
- La luz no persiste tras apagado/reconexión del ratón en muchos modelos (limitación de firmware Razer); el vigilante lo reaplica.
- Bluetooth: protocolo de luz legacy validado solo según especificación para V3 X; falta probar en más modelos.
- Sin UI multi-ratón.
- Posible mejora: leer Bluetooth directamente desde la extensión (Gio.DBus) para la presencia y evitar lanzar `razer-hid present` cada 5 s.
