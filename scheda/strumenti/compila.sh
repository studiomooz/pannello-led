#!/bin/bash
# Compila il programma per i tre tipi di scheda e aggiorna installa/file.
# Servono arduino-cli, il pacchetto ESP32 3.3.13 e le librerie NimBLE-Arduino 2.6.1 e ArduinoJson 7.4.2.
set -e
cd "$(dirname "$0")/.."
for b in esp32 esp32s3 esp32c3; do
  arduino-cli compile --fqbn "esp32:esp32:$b:PartitionScheme=huge_app" --output-dir "/tmp/scheda-$b" programma
  for f in bootloader partitions; do cp "/tmp/scheda-$b/programma.ino.$f.bin" "installa/file/$b-$f.bin"; done
  cp "/tmp/scheda-$b/programma.ino.bin" "installa/file/$b-programma.bin"
done
