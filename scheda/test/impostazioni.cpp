// Legge impostazioni JSON, una per riga, e le riscrive corrette ("null" se illeggibili).
#include <iostream>
#include "../programma/impostazioni.h"
int main() { for (std::string l; std::getline(std::cin, l);) { Settings s; std::cout << (readSettings(l, s) ? writeSettings(s) : "null") << std::endl; } }
