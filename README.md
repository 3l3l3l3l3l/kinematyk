# Kinematyk

Interaktywny symulator robota przemysłowego 6-DOF działający w przeglądarce (React 19, TypeScript, Three.js / WebGL, Zustand, Tailwind CSS).

![Kinematyk — podgląd symulatora](./public/preview.png)

## Demo

- **Live:** https://kinematyk.pages.dev

## Funkcje

- **Kinematyka prosta i odwrotna (FK/IK):** parametry Denavita-Hartenberga, solver DLS z wyborem konfiguracji (Łokieć ↑/↓, Flip/No-Flip), wykrywanie osobliwości Jakobianu i analiza manipulowalności.
- **Planowanie ruchu:** trajektorie `PTP`, `LIN` i `CIRC` z wygładzaniem narożników (Zone/CNT), planowanie bezkolizyjne `RRT-Connect` oraz obsługa osi zewnętrznych (`E1` szyna liniowa, `E2` stół obrotowy).
- **Realistyczne środowisko 3D (PBR):** renderer `ACESFilmicToneMapping`, proceduralne środowisko refleksyjne `PMREMGenerator`, miękkie cienie `PCFSoftShadowMap` (`2048×2048`), tekstury proceduralne (pomarańcz proszkowy, szczotkowane aluminium, czarny polimer, posadzka betonowo-epoksydowa, strefa bezpieczeństwa z podziałką metryczną).
- **Narzędzia i procesy:** dwuszczękowy chwytak równoległy, przyssawka próżniowa, palnik spawalniczy (łuk, iskry, chłodzenie spoiny) i ploter z importem SVG.
- **Panel HMI (Teach Pendant):** ciemny grafitowy interfejs operatorski z odczytami monospace dla `J1–J6` i `TCP (X, Y, Z, R, P, Y)`, paskami zakresów pracy, estymatorem momentów (Nm), telemetrią, I/O (`DI0–DI7` / `DO0–DO7`), E-STOP oraz kamerą nadgarstkową PiP.
- **Postprocesor:** eksport programów do `KUKA KRL (.src)`, `ABB RAPID (.mod)`, `URScript (.script)` oraz `G-code (.gcode)` oraz zapis/odczyt JSON.
- **Scena CAD:** import własnych modeli `.stl` / `.obj` jako detali lub przeszkód kolizyjnych.

## Stack

- React 19 + TypeScript + Vite
- Three.js (WebGL, PBR, EffectComposer)
- Zustand
- Tailwind CSS v4
- Vitest

## Skrypty

```bash
npm install
npm run dev        # lokalny serwer deweloperski
npm test           # testy jednostkowe kinematyki, RRT i postprocesora
npm run typecheck  # sprawdzenie typów TypeScript
npm run build      # produkcyjny build do katalogu dist/
```
