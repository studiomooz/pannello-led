// Quel poco di Arduino e FreeRTOS che serve per provare pannello.cpp sul computer. Il tempo è simulato.
#pragma once
#include <stdint.h>
#include <stdlib.h>
#include <string.h>
#include <sys/time.h>
#include <time.h>
#include <algorithm>
#include <condition_variable>
#include <deque>
#include <functional>
#include <mutex>
#include <string>
#include <vector>
using std::min;
extern uint64_t clockMs;  // orologio simulato: avanza solo con le attese
inline uint32_t millis() { return clockMs; }
#define pdMS_TO_TICKS(x) (x)
#define portMAX_DELAY 0xffffffffu
typedef int* SemaphoreHandle_t;
inline SemaphoreHandle_t xSemaphoreCreateRecursiveMutex() { return new int(0); }
inline void xSemaphoreTakeRecursive(SemaphoreHandle_t s, uint32_t) { ++*s; }
inline void xSemaphoreGiveRecursive(SemaphoreHandle_t s) { if (--*s < 0) abort(); }
struct Queue { size_t size; std::deque<std::vector<uint8_t>> items; };
typedef Queue* QueueHandle_t;
inline QueueHandle_t xQueueCreate(int, size_t size) { return new Queue{size, {}}; }
inline void xQueueReset(QueueHandle_t q) { q->items.clear(); }
inline void xQueueSend(QueueHandle_t q, const void* d, uint32_t) { q->items.emplace_back((const uint8_t*)d, (const uint8_t*)d + q->size); }
void tick(uint32_t ms);  // fa passare il tempo e consegna le risposte dei pannelli
inline bool xQueueReceive(QueueHandle_t q, void* d, uint32_t ms) {
  for (uint32_t t = 0; q->items.empty() && t < ms; t += 5) tick(5);
  if (q->items.empty()) return false;
  memcpy(d, q->items.front().data(), q->size);
  q->items.pop_front();
  return true;
}
inline void vTaskDelay(uint32_t ms) { tick(ms); }
inline void xTaskCreate(void (*)(void*), const char*, int, void*, int, void*) {}
