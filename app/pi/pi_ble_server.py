#!/usr/bin/env python3
"""
PiTrack – Raspberry Pi side.

Advertises a Bluetooth LE service the iPhone app connects to, and sends
events to the phone as JSON notifications, e.g.

    {"type": "vibrate", "pattern": "alert", "msg": "Obstacle!"}
    {"type": "info", "msg": "battery 80%"}

patterns understood by the app: tap | success | warning | alert

Ways to trigger an event:
  1. From any other script/shell on the Pi (local TCP, port 8765):
       echo alert | nc -q0 127.0.0.1 8765
       echo '{"type":"vibrate","pattern":"warning","msg":"Hot!"}' | nc -q0 127.0.0.1 8765
  2. A push button on a GPIO pin (optional, see BUTTON_GPIO below).
  3. In Python: call  await send_event({...})  from your own code in this file.

Navigation cues FROM the phone arrive on a second characteristic as JSON:
    {"type": "nav", "dir": "left" | "right" | "uturn" | "arrived", "in_m": 30}
→ handled in on_nav_cue() below. That's where you drive the bracelet.
"""

from __future__ import annotations  # lets this run on older Python (e.g. macOS) too

import asyncio
import json
import logging
import signal

from bless import (
    BlessServer,
    BlessGATTCharacteristic,
    GATTCharacteristicProperties,
    GATTAttributePermissions,
)

# Must match src/config.js in the app
SERVICE_UUID = "7a1e0001-5c3b-4f6e-9d2a-1b8c4e2f9a01"
EVENT_CHAR_UUID = "7a1e0002-5c3b-4f6e-9d2a-1b8c4e2f9a01"  # Pi -> phone (notify)
CMD_CHAR_UUID = "7a1e0003-5c3b-4f6e-9d2a-1b8c4e2f9a01"    # phone -> Pi (write)

DEVICE_NAME = "PiTrack"
TRIGGER_HOST, TRIGGER_PORT = "127.0.0.1", 8765
BUTTON_GPIO = None  # e.g. 17 to send an "alert" when a button on GPIO17 is pressed

# iOS normally negotiates an MTU of ~185 bytes; keep messages short.
MAX_PAYLOAD = 180
PATTERNS = {"tap", "success", "warning", "alert"}

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
log = logging.getLogger("pitrack")

server: BlessServer | None = None


async def send_event(event: dict) -> None:
    """Send one JSON event to the connected iPhone."""
    data = json.dumps(event, separators=(",", ":")).encode("utf-8")
    if len(data) > MAX_PAYLOAD:
        log.warning("event too long (%d bytes), truncating msg", len(data))
        event = {**event, "msg": str(event.get("msg", ""))[:60]}
        data = json.dumps(event, separators=(",", ":")).encode("utf-8")[:MAX_PAYLOAD]
    char = server.get_characteristic(EVENT_CHAR_UUID)
    char.value = bytearray(data)
    server.update_value(SERVICE_UUID, EVENT_CHAR_UUID)
    log.info("sent %s", data.decode())


def parse_trigger(line: str) -> dict | None:
    line = line.strip()
    if not line:
        return None
    if line.startswith("{"):
        try:
            return json.loads(line)
        except json.JSONDecodeError:
            log.warning("invalid JSON: %s", line)
            return None
    if line in PATTERNS:
        return {"type": "vibrate", "pattern": line}
    return {"type": "info", "msg": line}


async def handle_trigger_client(reader: asyncio.StreamReader, writer: asyncio.StreamWriter):
    try:
        while line := await reader.readline():
            event = parse_trigger(line.decode("utf-8", "replace"))
            if event:
                await send_event(event)
    finally:
        writer.close()


def setup_button(loop: asyncio.AbstractEventLoop):
    if BUTTON_GPIO is None:
        return None
    from gpiozero import Button  # only needed if you use a button

    button = Button(BUTTON_GPIO, bounce_time=0.1)
    button.when_pressed = lambda: asyncio.run_coroutine_threadsafe(
        send_event({"type": "vibrate", "pattern": "alert", "msg": "Button pressed"}), loop
    )
    log.info("button on GPIO%d active", BUTTON_GPIO)
    return button


def on_read(characteristic: BlessGATTCharacteristic, **kwargs) -> bytearray:
    return characteristic.value


def on_nav_cue(direction: str, in_m: int) -> None:
    """
    Called when the phone sends a navigation cue.
    direction: "left" | "right" | "uturn" | "arrived"
    >>> Put the bracelet control here (e.g. GPIO / motor driver). <<<
    """
    log.info("NAV CUE: %s (in %s m)", direction.upper(), in_m)


def on_write(characteristic: BlessGATTCharacteristic, value, **kwargs) -> None:
    characteristic.value = value
    if str(characteristic.uuid).lower() != CMD_CHAR_UUID:
        return
    try:
        msg = json.loads(bytes(value).decode("utf-8"))
    except (ValueError, UnicodeDecodeError):
        log.warning("unreadable command: %r", bytes(value))
        return
    if msg.get("type") == "nav":
        on_nav_cue(str(msg.get("dir", "")), int(msg.get("in_m", 0)))
    else:
        log.info("command from phone: %s", msg)


async def main():
    global server
    loop = asyncio.get_running_loop()

    server = BlessServer(name=DEVICE_NAME, loop=loop)
    server.read_request_func = on_read
    server.write_request_func = on_write

    await server.add_new_service(SERVICE_UUID)
    await server.add_new_characteristic(
        SERVICE_UUID,
        EVENT_CHAR_UUID,
        GATTCharacteristicProperties.read | GATTCharacteristicProperties.notify,
        bytearray(b'{"type":"info","msg":"ready"}'),
        GATTAttributePermissions.readable,
    )
    await server.add_new_characteristic(
        SERVICE_UUID,
        CMD_CHAR_UUID,
        GATTCharacteristicProperties.write | GATTCharacteristicProperties.write_without_response,
        None,
        GATTAttributePermissions.writeable,
    )
    await server.start()
    log.info("advertising as %s – open the app and tap Connect", DEVICE_NAME)

    trigger = await asyncio.start_server(handle_trigger_client, TRIGGER_HOST, TRIGGER_PORT)
    log.info("trigger socket on %s:%d", TRIGGER_HOST, TRIGGER_PORT)

    _button = setup_button(loop)  # keep a reference so it isn't garbage-collected

    stop = asyncio.Event()
    for sig in (signal.SIGINT, signal.SIGTERM):
        loop.add_signal_handler(sig, stop.set)
    await stop.wait()

    trigger.close()
    await server.stop()
    log.info("stopped")


if __name__ == "__main__":
    asyncio.run(main())
