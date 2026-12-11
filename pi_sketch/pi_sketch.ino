// Vibration bracelet - Bluetooth LE control (Raspberry Pi Pico W, Arduino IDE)
//
// Board package : "Raspberry Pi Pico/RP2040/RP2350" by Earle Philhower
// Board         : Raspberry Pi Pico W
// IMPORTANT     : Tools -> IP/Bluetooth Stack -> "IPv4 + Bluetooth"
//
// Wiring: GP3 (physical pin 5) -> 1k resistor -> 2N2222A base
//
// ---------------- Bluetooth protocol ----------------
// Device name : "Bracelet"
// Service     : 7a1e0001-5b6c-4d2e-9f10-6a7b8c9d0e1f
// Command     : 7a1e0002-5b6c-4d2e-9f10-6a7b8c9d0e1f  (write / write without response / read)
//
// Write 1 to 3 bytes:  [pattern, intensity, repeat]
//   pattern   : 0 = stop
//               1 = short tap      2 = double tap     3 = triple fast
//               4 = long buzz      5 = heartbeat      6 = ramp up
//               7 = ramp down      8 = slow pulse     9 = constant on
//              10 = two long
//   intensity : 0-100 %   (optional, default 70)
//   repeat    : how many times to play, 0 = loop until next command
//               (optional, default 1)
//
// Examples:  02 46 01  -> double tap at 70 %, once
//            09 32      -> constant vibration at 50 % until a new command
//            03 64 00   -> triple fast at 100 %, repeat forever
//            00         -> stop
// A new command always interrupts the one that is playing.
// Reading the characteristic returns the current [pattern, intensity, repeat].
//
// Button      : 7a1e0003-5b6c-4d2e-9f10-6a7b8c9d0e1f  (read / notify)
// Pressing the Pico's BOOTSEL button sends a notification with 1 byte: a press counter
// (0-255, wraps). The app saves the current GPS position as a marker (red dot on the map).
// Feedback on the bracelet: 1 short tap = sent to the phone, 3 fast taps = no phone connected.
//
// ---------------- Clients ----------------
// This sketch is the only bracelet-side code. Both clients use the protocol above:
//   - webapp/bracelet.html  (Web Bluetooth test page: Chrome / Bluefy)
//   - Derivator app (app/)    finds the bracelet by its name "Bracelet"; UUIDs in app/src/config.js
// Navigation cues sent by the app (70 %, played once):
//   left = 1 short tap   right = 2 double tap   uturn = 4 long buzz   arrived = 5 heartbeat
// Game "Signals" (random, minutes apart): one short = 1, one long = 4, two short = 2, two long = 10
// The motor stops automatically when the phone disconnects.

#include <BTstackLib.h>
#include <BluetoothLock.h>
#include <ble/att_server.h>

const int MOTOR_PIN = 3;

// ---------- command shared between Bluetooth and loop() ----------
volatile uint8_t  cmdPattern   = 0;
volatile uint8_t  cmdIntensity = 70;
volatile uint8_t  cmdRepeat    = 1;
volatile uint32_t cmdCounter   = 0;   // increases on every new command

uint16_t commandHandle = 0;
uint32_t playingCounter = 0;          // which command loop() is playing

// ---------- BOOTSEL button -> phone ----------
uint16_t buttonHandle = 0;
volatile hci_con_handle_t phoneHandle = HCI_CON_HANDLE_INVALID;  // connected phone
uint8_t  pressCount = 0;

void startCommand(uint8_t pattern, uint8_t intensity, uint8_t repeat) {
  cmdPattern = pattern;
  cmdIntensity = intensity;
  cmdRepeat = repeat;
  cmdCounter++;
}

// Polls BOOTSEL (every 20 ms, debounced). Called from loop() and while patterns play.
void pollButton() {
  static uint32_t lastPoll = 0;
  static bool wasDown = false;
  static uint32_t downSince = 0;
  uint32_t now = millis();
  if (now - lastPoll < 20) return;
  lastPoll = now;

  bool down = BOOTSEL;
  if (down && !wasDown) downSince = now;
  if (!down && wasDown && now - downSince >= 40) {   // released after a real press
    pressCount++;
    bool sent = false;
    if (phoneHandle != HCI_CON_HANDLE_INVALID) {
      BluetoothLock lock;   // BTstack runs in the background – lock before calling it
      sent = att_server_notify(phoneHandle, buttonHandle, &pressCount, 1) == ERROR_CODE_SUCCESS;
    }
    Serial.printf("Button %d -> %s\n", pressCount, sent ? "sent to phone" : "NO PHONE");
    startCommand(sent ? 1 : 3, 70, 1);   // short tap = ok, triple fast = not connected
  }
  wasDown = down;
}

// ---------- motor helpers ----------

void setLevel(int percent) {
  percent = constrain(percent, 0, 100);
  analogWrite(MOTOR_PIN, map(percent, 0, 100, 0, 255));
}

// delay() that stops early when a new command arrives. Returns false if interrupted.
bool waitMs(int ms) {
  uint32_t start = millis();
  while ((int)(millis() - start) < ms) {
    pollButton();
    if (cmdCounter != playingCounter) return false;
    delay(2);
  }
  return true;
}

// One buzz with a short full-power kick so weak levels start reliably.
bool buzz(int percent, int onMs) {
  if (percent > 0) {
    setLevel(100);
    if (!waitMs(15)) return false;
    setLevel(percent);
    if (!waitMs(max(0, onMs - 15))) return false;
  }
  setLevel(0);
  return true;
}

bool pulses(int percent, int onMs, int offMs, int count) {
  for (int i = 0; i < count; i++) {
    if (!buzz(percent, onMs)) return false;
    if (!waitMs(offMs)) return false;
  }
  return true;
}

bool ramp(int fromP, int toP, int durationMs, int steps = 20) {
  for (int i = 0; i <= steps; i++) {
    setLevel(fromP + (toP - fromP) * i / steps);
    if (!waitMs(durationMs / steps)) return false;
  }
  setLevel(0);
  return true;
}

// Play one round of a pattern at intensity p. Returns false if interrupted.
bool playOnce(int pattern, int p) {
  switch (pattern) {
    case 1: return buzz(p, 80) && waitMs(300);                     // short tap
    case 2: return pulses(p, 80, 120, 2) && waitMs(300);           // double tap
    case 3: return pulses(p, 60, 60, 3) && waitMs(300);            // triple fast
    case 4: return buzz(p, 800) && waitMs(300);                    // long buzz
    case 5: return buzz(p, 100) && waitMs(100) &&
                   buzz(p / 2 + 20, 100) && waitMs(600);           // heartbeat
    case 6: return ramp(30, p, 1000) && waitMs(300);               // ramp up
    case 7: return ramp(p, 30, 1000) && waitMs(300);               // ramp down
    case 8: return pulses(p, 300, 700, 1);                         // slow pulse
    case 9: setLevel(p); return waitMs(100);                       // constant on
    case 10: return pulses(p, 700, 400, 2) && waitMs(300);         // two long
    default: setLevel(0); return waitMs(50);                       // stop / unknown
  }
}

// ---------- Bluetooth callbacks ----------

void deviceConnected(BLEStatus status, BLEDevice *device) {
  if (status != BLE_STATUS_OK || !device) return;
  phoneHandle = device->getHandle();
  Serial.println("Phone connected");
}

void deviceDisconnected(BLEDevice *device) {
  (void) device;
  phoneHandle = HCI_CON_HANDLE_INVALID;
  Serial.println("Phone disconnected - stopping motor");
  cmdPattern = 0;
  cmdCounter++;
  BTstack.startAdvertising();   // let the phone find us again
}

uint16_t gattRead(uint16_t handle, uint8_t *buffer, uint16_t size) {
  (void) size;
  if (handle == buttonHandle) {
    if (buffer) buffer[0] = pressCount;
    return 1;
  }
  if (handle != commandHandle) return 0;
  if (buffer) {
    buffer[0] = cmdPattern;
    buffer[1] = cmdIntensity;
    buffer[2] = cmdRepeat;
  }
  return 3;
}

int gattWrite(uint16_t handle, uint8_t *buffer, uint16_t size) {
  if (handle != commandHandle || size < 1) return 0;
  cmdPattern   = buffer[0];
  cmdIntensity = size >= 2 ? min((int)buffer[1], 100) : 70;
  cmdRepeat    = size >= 3 ? buffer[2] : 1;
  cmdCounter++;               // tells loop() a new command arrived
  return 0;
}

// ---------- setup / loop ----------

void setup() {
  Serial.begin(115200);
  pinMode(MOTOR_PIN, OUTPUT);
  analogWriteFreq(1000);      // if the motor whines, try 200 or 20000
  analogWriteRange(255);
  setLevel(0);

  BTstack.setBLEDeviceConnectedCallback(deviceConnected);
  BTstack.setBLEDeviceDisconnectedCallback(deviceDisconnected);
  BTstack.setGATTCharacteristicRead(gattRead);
  BTstack.setGATTCharacteristicWrite(gattWrite);

  BTstack.addGATTService(new UUID("7a1e0001-5b6c-4d2e-9f10-6a7b8c9d0e1f"));
  commandHandle = BTstack.addGATTCharacteristicDynamic(
      new UUID("7a1e0002-5b6c-4d2e-9f10-6a7b8c9d0e1f"),
      ATT_PROPERTY_READ | ATT_PROPERTY_WRITE | ATT_PROPERTY_WRITE_WITHOUT_RESPONSE, 0);
  buttonHandle = BTstack.addGATTCharacteristicDynamic(
      new UUID("7a1e0003-5b6c-4d2e-9f10-6a7b8c9d0e1f"),
      ATT_PROPERTY_READ | ATT_PROPERTY_NOTIFY, 0);

  BTstack.setup("Bracelet");
  BTstack.startAdvertising();

  buzz(60, 150);              // short buzz = powered on and advertising
  Serial.println("Bracelet ready - waiting for Bluetooth commands");
}

void loop() {
  pollButton();

  // New command?
  if (cmdCounter != playingCounter) {
    playingCounter = cmdCounter;
    setLevel(0);
    Serial.printf("Command: pattern %d, intensity %d %%, repeat %d\n",
                  cmdPattern, cmdIntensity, cmdRepeat);
  }

  uint8_t pattern = cmdPattern;
  if (pattern == 0) { setLevel(0); delay(10); return; }

  uint8_t repeat = (pattern == 9) ? 0 : cmdRepeat;   // constant on stays on
  int played = 0;
  while (repeat == 0 || played < repeat) {
    if (!playOnce(pattern, cmdIntensity)) return;   // interrupted by new command
    played++;
  }

  // Finished: go idle until the next command
  setLevel(0);
  if (cmdCounter == playingCounter) cmdPattern = 0;
}