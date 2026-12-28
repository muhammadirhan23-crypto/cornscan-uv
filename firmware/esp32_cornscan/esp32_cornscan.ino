/*
 * CornScan UV — Firmware ESP32 (Wi-Fi + Bluetooth BLE)
 * Menggantikan LCD fisik dengan mengirim data pembacaan langsung ke aplikasi CornScan UV.
 *
 * Pin contoh:
 * - SENSOR_PIN (ADC fotodioda/penguat): GPIO 34
 * - UV_LED_PIN: GPIO 26
 * - LID_SWITCH_PIN (limit switch tutup gelap, INPUT_PULLUP): GPIO 27
 */

#include <WiFi.h>
#include <WebServer.h>
#include <BLEDevice.h>
#include <BLEServer.h>
#include <BLEUtils.h>
#include <BLE2902.h>

const char* AP_SSID = "CornScan-UV-ESP32";
const char* AP_PASS = "12345678";

#define SENSOR_PIN 34
#define UV_LED_PIN 26
#define LID_SWITCH_PIN 27

#define SERVICE_UUID "6e400001-b5a3-f393-e0a9-e50e24dcca9e"
#define TX_CHAR_UUID "6e400003-b5a3-f393-e0a9-e50e24dcca9e"

WebServer server(80);
BLECharacteristic* pTxCharacteristic = nullptr;
bool bleConnected = false;
unsigned long lastBleSend = 0;

class ServerCallbacks : public BLEServerCallbacks {
  void onConnect(BLEServer*) override { bleConnected = true; }
  void onDisconnect(BLEServer* s) override {
    bleConnected = false;
    s->getAdvertising()->start();
  }
};

float readDeltaVMillivolts() {
  long sum = 0;
  for (int i = 0; i < 16; i++) {
    sum += analogRead(SENSOR_PIN);
    delay(5);
  }
  float avgRaw = sum / 16.0;
  return (avgRaw / 4095.0) * 3300.0;
}

String buildJsonPayload() {
  bool lidClosed = (digitalRead(LID_SWITCH_PIN) == LOW);
  digitalWrite(UV_LED_PIN, lidClosed ? HIGH : LOW);

  float u1 = readDeltaVMillivolts();
  float u2 = readDeltaVMillivolts();
  float u3 = readDeltaVMillivolts();
  float mean = (u1 + u2 + u3) / 3.0;

  String json = "{";
  json += "\"delta_v\":" + String(mean, 1) + ",";
  json += "\"ulangan\":[" + String(u1, 1) + "," + String(u2, 1) + "," + String(u3, 1) + "],";
  json += "\"uv_on\":" + String(lidClosed ? "true" : "false") + ",";
  json += "\"lid_closed\":" + String(lidClosed ? "true" : "false");
  json += "}";
  return json;
}

void handleData() {
  server.sendHeader("Access-Control-Allow-Origin", "*");
  server.send(200, "application/json", buildJsonPayload());
}

void setup() {
  Serial.begin(115200);
  pinMode(UV_LED_PIN, OUTPUT);
  pinMode(LID_SWITCH_PIN, INPUT_PULLUP);

  // 1. Wi-Fi Access Point (192.168.4.1/data)
  WiFi.softAP(AP_SSID, AP_PASS);
  server.on("/data", HTTP_GET, handleData);
  server.begin();

  // 2. Bluetooth Low Energy (Nordic UART Service)
  BLEDevice::init("CornScan-ESP32");
  BLEServer* pServer = BLEDevice::createServer();
  pServer->setCallbacks(new ServerCallbacks());
  BLEService* pService = pServer->createService(SERVICE_UUID);
  pTxCharacteristic = pService->createCharacteristic(
    TX_CHAR_UUID,
    BLECharacteristic::PROPERTY_NOTIFY
  );
  pTxCharacteristic->addDescriptor(new BLE2902());
  pService->start();
  pServer->getAdvertising()->start();
}

void loop() {
  server.handleClient();

  if (bleConnected && millis() - lastBleSend >= 1000) {
    lastBleSend = millis();
    String payload = buildJsonPayload();
    pTxCharacteristic->setValue(payload.c_str());
    pTxCharacteristic->notify();
  }
}
