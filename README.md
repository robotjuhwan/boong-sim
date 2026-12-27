# BOONG-M3-Ultra Rev I — Real-Time 3D Digital Twin (C++17 WebAssembly + Three.js)

**Live Demo:** https://poul.kr/boong-sim/

Interactive 3D Hardware-in-the-Loop (HIL) Digital Twin for the **BOONG-M3-Ultra Rev I** (`27.81 L`, 3-cavity motorcycle-mounted automatic bungeoppang cooker).

- **Real ESP32-C3 C++17 Firmware (`boong_fw.wasm`)**: Compiled directly from `boong_controller.cpp` to WebAssembly (`wasm32-wasi` reactor) and executed live at 50 Hz inside the browser.
- **47 Real Rev I CAD STL Meshes (`parts_revI/`)**: Actual watertight mechanical geometry with X-Ray cutaway, `M7` Front PTFE Dam Gate interlock, `M8` Tail-to-Mouth Y-Laydown co-axial nozzle sweep, `M4` 3-piston vented telescopic stamp, dynamic crust browning, steam vent exhaust, and 6-DOF motorcycle road dynamics.
- **Zero External CDNs / Zero Backend**: 100% static client-side bundle.
