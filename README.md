# Phase 2 Drainage Cleaning System — 3D Model & Simulation

An interactive, offline-ready **3D WebGL2 engineering simulation** and **CAD mesh assembly (`.OBJ` / `.STL`)** illustrating the **Phase 2 Future Scope** of your automated drainage cleaning system.

## Phase 2 Concept Modeled
1. **Perpendicular Filter Mesh**: Placed perpendicularly across the drainage channel so water flows freely downstream while floating trash (plastic bottles, cans, wrappers, bags) is blocked and accumulated upstream.
2. **Side-Mounted Rotating Collector Machine**: Installed on a concrete platform on the side bank (never blocking water flow). Its slewing turret lowers a **perforated scoop rake** in front of the mesh, scoops trapped debris, lifts to let water drain back into the channel, rotates over the side bank, and **pours the trash into the Trash Collector Bin**.
3. **Water Level Sensor & Continuous Auto-Operation**: Continuously monitors water depth. Whenever water flow is **at or above the minimum/normal threshold**, the collector cycles continuously; when flow drops **below minimum**, it automatically enters **Standby** to conserve power.

## How to Run in VS Code

### Option 1: One-Click with `F5` (Recommended)
1. Open the `drainage-cleaning-phase2` folder in **VS Code** (`File -> Open Folder...`).
2. Press **`F5`** (uses `.vscode/launch.json` + `.vscode/tasks.json` to start the local Python HTTP server on port `8080` and launch Chrome).

### Option 2: VS Code Terminal + Simple Browser
1. Open VS Code Terminal (`Ctrl + ~`).
2. Run:
   ```bash
   python3 -m http.server 8080
   ```
3. Open `http://localhost:8080` in your browser or open VS Code Command Palette (`Cmd+Shift+P` -> **Simple Browser: Show** -> `http://localhost:8080`).

### Option 3: VS Code Live Preview / Live Server Extension
- Right-click `index.html` -> **Show Preview** (Live Preview) or **Open with Live Server**.

## 3D CAD Model Files
Ready-to-open static 3D model files are in `models/`:
- `models/drainage_phase2_assembly.obj` (+ `.mtl` material colors)
- `models/drainage_phase2_assembly.stl` (binary STL for Fusion 360 / SolidWorks / Blender / 3D printing)
- You can also click **Export 3D Model (.STL)** inside the live simulation UI to download the 3D assembly directly.

Regenerate static models anytime with:
```bash
python3 export_3d_model.py
```
## Team Members
- [Nishanth] (@Nishanth4ce))](https://github.com/Nishanth4ce) — Role (Hardware & ESP32)
