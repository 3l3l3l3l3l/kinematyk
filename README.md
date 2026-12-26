# Kinematyk

Przeglądarkowy symulator przemysłowej celi robotycznej **6-DOF & Multi-Robot Swarm (4×KR-6)** w estetyce HMI / SCADA (React 19, TypeScript, Three.js / WebGL, Zustand, Tailwind CSS).

![Kinematyk — podgląd celi Swarm](./public/preview.png)

## Demo

- **Live:** https://kinematyk.pages.dev

## Tryby pracy

- **SWARM CELL (domyślny):** 4 zsynchronizowane roboty `KR-6` wokół centralnego przenośnika taśmowego ze stołem obrotowym, uchwytem spawalniczym, wygrodzeniem bezpieczeństwa i kolumną Andon:
  - *Pick & Place Line* — pobieranie detali z taśmy (`R1`), obróbka na stole obrotowym (`R2`, `R3`) i paletyzacja (`R4`) z interlockiem stref współdzielonych `Z1` / `Z2`.
  - *Dual-Arm Spot Welding* — cztery głowice spawalnicze obrabiające centralną ramę stalową z efektami łuku i iskier.
  - *Swarm Mirror / Choreo* — harmoniczny ruch fazowy wszystkich ramion do testowania płynności IK i dystansów między robotami.
- **SINGLE ARM (Precision Lab):** pełna kontrola pojedynczego manipulatora — FK/IK (DLS + Jakobian), konfiguracje Łokieć ↑/↓ i Flip/No-Flip, ręczne waypointy `PTP`/`LIN`/`CIRC`, wygładzanie Zone/CNT, planowanie bezkolizyjne `RRT-Connect`, ploter SVG, spawanie, import `.stl`/`.obj`, I/O (`DI0–DI7`/`DO0–DO7`), E-STOP oraz kamera nadgarstkowa PiP.

## Funkcje inżynierskie

- **Collision Avoidance & Zone Locking:** bieżący pomiar minimalnych dystansów między segmentami/TCP sąsiednich robotów oraz automatyczne wstrzymywanie (interlock) przy zajętej strefie współdzielonej (zielona / żółta / czerwona).
- **Współdzielone zasoby PBR (60 FPS):** `ACESFilmicToneMapping` (`1.08`), `SRGBColorSpace`, `PCFSoftShadowMap` (`2048×2048`), proceduralne mapy `PMREMGenerator`, współdzielone tekstury i geometrie między 4 robotami oraz `InstancedMesh` dla śrub, żeber cokołu i rolek przenośnika.
- **Eksport kodu przemysłowego:** generator **KUKA KRL (`.src`)**, **ABB RAPID (`.mod`)** i **URScript (`.script`)** (plus `G-code` w trybie Single Arm) z podświetlaniem składni, kopiowaniem i pobieraniem.

## Skrypty

```bash
npm install
npm run dev        # lokalny serwer deweloperski
npm test           # testy jednostkowe FK/IK, RRT, Swarm & interlocków
npm run typecheck  # kontrola typów TypeScript
npm run build      # build produkcyjny do dist/
```
