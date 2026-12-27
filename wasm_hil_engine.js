/**
 * BOONG-M3-Ultra Rev I — Browser-Native C++17 WebAssembly HIL Engine
 * ------------------------------------------------------------------
 * Loads the ACTUAL compiled ESP32-C3 C++17 firmware (`boong_fw.wasm`,
 * compiled straight from `firmware/esp32_c3_revI/src/boong_controller.cpp`)
 * and couples it with the exact 5-node lumped thermal + 6-DOF motorcycle
 * road physics plant + 5-layer hardware fault-injection switchboard.
 *
 * Works identically in modern browsers (`fetch`) and Node.js (`fs.readFile`)
 * with ZERO backend server required!
 */

const STATE_NAMES = {
  0: 'IDLE',
  1: 'ETA_WAIT',
  2: 'PREHEAT',
  3: 'DAM_CLOSE_CHECK',
  4: 'EXTRUDE_CAV',
  5: 'STAMP_LOCK',
  6: 'BAKE_FLASH',
  7: 'BAKE_SOAK',
  8: 'BAKE_SEAR',
  9: 'IMU_EJECT_GATE',
  10: 'EJECT',
  11: 'READY_PICKUP',
  12: 'FAULT_LOCKOUT',
};

const STATE_LABELS_KO = {
  0: '대기 (Standby 168°C)',
  1: 'GPS 도착예정 동기화 대기',
  2: '오븐 195°C · 배럴 55°C 예열',
  3: '[Rev I] 전면 PTFE 댐 게이트 닫힘 인터록 확인',
  4: '[Rev I] Y-Laydown 꼬리→입 동축 토출',
  5: '[Rev I] 3-피스톤 스팀벤트 160N 잠금',
  6: '1단계 급속 피막 굽기 (195°C)',
  7: '2단계 55°C 예열 앙금 침투 (184°C)',
  8: '3단계 바삭 시어링 & 스팀 배기 (198°C)',
  9: '6축 IMU 노면 충격 감시 게이트',
  10: '피스톤 상승 · 댐 개방 · 자동 배출',
  11: '조리 완료 — 전면 서랍 픽업 대기!',
  12: '안전 인터록 비상 정지 (FAULT LOCKOUT)',
};

const FLAVOR_NAMES = {
  0: 'NONE',
  1: '통팥 (Red Bean)',
  2: '반반 (Half-Half)',
  3: '슈크림 (Custard)',
};

const FAULT_MAP = [
  [1 << 0, 'OVEN_TCO_230C'],
  [1 << 1, 'BARREL_95C'],
  [1 << 2, 'LOW_BATT_42V'],
  [1 << 3, 'DAM_INTERLOCK'],
  [1 << 4, 'ESTOP'],
  [1 << 5, 'WARN_COLD_BAY_8C'],
  [1 << 6, 'WARN_BARREL_WALL_CAP'],
  [1 << 7, 'IMU_SHOCK_HOLD'],
];

function createWasiStubs(getMemory) {
  const noop0 = () => 0;
  return {
    wasi_snapshot_preview1: {
      proc_exit: (code) => {
        throw new Error(`WASM proc_exit(${code})`);
      },
      fd_close: noop0,
      fd_seek: noop0,
      fd_fdstat_get: noop0,
      fd_prestat_get: () => 8, // EBADF
      fd_prestat_dir_name: () => 8,
      fd_write: (fd, iovs, iovsLen, nwrittenPtr) => {
        const mem = getMemory();
        if (mem && nwrittenPtr) {
          const dv = new DataView(mem.buffer);
          let total = 0;
          for (let i = 0; i < iovsLen; i++) {
            total += dv.getUint32(iovs + i * 8 + 4, true);
          }
          dv.setUint32(nwrittenPtr, total, true);
        }
        return 0;
      },
      environ_sizes_get: (countPtr, sizePtr) => {
        const mem = getMemory();
        if (mem) {
          const dv = new DataView(mem.buffer);
          dv.setUint32(countPtr, 0, true);
          dv.setUint32(sizePtr, 0, true);
        }
        return 0;
      },
      environ_get: noop0,
      args_sizes_get: (argcPtr, argvBufSizePtr) => {
        const mem = getMemory();
        if (mem) {
          const dv = new DataView(mem.buffer);
          dv.setUint32(argcPtr, 0, true);
          dv.setUint32(argvBufSizePtr, 0, true);
        }
        return 0;
      },
      args_get: noop0,
      clock_time_get: (_id, _prec, outPtr) => {
        const mem = getMemory();
        if (mem && outPtr) {
          const dv = new DataView(mem.buffer);
          dv.setBigUint64(outPtr, BigInt(Date.now()) * 1000000n, true);
        }
        return 0;
      },
      random_get: (buf, len) => {
        const mem = getMemory();
        if (mem) {
          const u8 = new Uint8Array(mem.buffer, buf, len);
          for (let i = 0; i < len; i++) u8[i] = (Math.random() * 256) | 0;
        }
        return 0;
      },
    },
  };
}

export class WasmDigitalTwinEngine {
  static async create(wasmBytesOrUrl = './boong_fw.wasm') {
    let bytes;
    if (wasmBytesOrUrl instanceof ArrayBuffer || ArrayBuffer.isView(wasmBytesOrUrl)) {
      bytes = wasmBytesOrUrl;
    } else {
      const res = await fetch(wasmBytesOrUrl);
      if (!res.ok) throw new Error(`Failed loading ${wasmBytesOrUrl}: HTTP ${res.status}`);
      bytes = await res.arrayBuffer();
    }

    let wasmMemory = null;
    const imports = createWasiStubs(() => wasmMemory);
    const { instance } = await WebAssembly.instantiate(bytes, imports);
    const exp = instance.exports;
    wasmMemory = exp.memory;

    if (typeof exp._initialize === 'function') {
      exp._initialize();
    }

    const szIn = exp.boong_wasm_sizeof_in();
    const szOut = exp.boong_wasm_sizeof_out();
    if (szIn !== 52 || szOut !== 176) {
      throw new Error(`WASM ABI mismatch: sizeof(in)=${szIn} (exp 52), sizeof(out)=${szOut} (exp 176)`);
    }

    return new WasmDigitalTwinEngine(exp);
  }

  constructor(exports) {
    this.exp = exports;
    this.handle = this.exp.boong_fw_create();
    this.inPtr = this.exp.boong_wasm_sensor_ptr();
    this.outPtr = this.exp.boong_wasm_output_ptr();
    this.decoder = new TextDecoder('utf-8');
    this.events = [];
    this.lastEventSeq = 0;
    this.reset();
  }

  _readCString(ptr) {
    if (!ptr) return '';
    const u8 = new Uint8Array(this.exp.memory.buffer);
    let end = ptr;
    while (end < u8.length && u8[end] !== 0) end++;
    return this.decoder.decode(u8.subarray(ptr, end));
  }

  _writeSensorInput(s) {
    const dv = new DataView(this.exp.memory.buffer, this.inPtr, 52);
    dv.setFloat32(0, s.t_lower_mold_c, true);
    dv.setFloat32(4, s.t_upper_mold_c, true);
    dv.setFloat32(8, s.t_barrel_wall_c, true);
    dv.setFloat32(12, s.t_barrel_core_c, true);
    dv.setFloat32(16, s.t_cold_bay_c, true);
    dv.setFloat32(20, s.v_bss_volts, true);
    dv.setFloat32(24, s.bike_speed_kmh, true);
    dv.setFloat32(28, s.imu_ax_g, true);
    dv.setFloat32(32, s.imu_ay_g, true);
    dv.setFloat32(36, s.imu_az_g, true);
    dv.setFloat32(40, s.gps_eta_sec, true);
    dv.setUint8(44, s.lim_dam_closed ? 1 : 0);
    dv.setUint8(45, s.lim_dam_open ? 1 : 0);
    dv.setUint8(46, s.lim_clamp_locked ? 1 : 0);
    dv.setUint8(47, s.lim_clamp_open ? 1 : 0);
    dv.setUint8(48, s.lim_tco_tripped ? 1 : 0);
    dv.setUint8(49, s.lim_estop_pressed ? 1 : 0);
  }

  _readActuatorOutput() {
    const dv = new DataView(this.exp.memory.buffer, this.outPtr, 176);
    return {
      duty_lower_oven: dv.getFloat32(0, true),
      duty_upper_oven: dv.getFloat32(4, true),
      duty_preheat_barrel: dv.getFloat32(8, true),
      duty_ram_air_fan: dv.getFloat32(12, true),
      m1_core_auger_rpm: dv.getFloat32(16, true),
      m2_dough_auger_rpm: dv.getFloat32(20, true),
      m3_x_target_mm: dv.getFloat32(24, true),
      m4_piston_target_mm: dv.getFloat32(28, true),
      m5_valve_angle_deg: dv.getFloat32(32, true),
      m6_ejector_target_mm: dv.getFloat32(36, true),
      m7_dam_target_mm: dv.getFloat32(40, true),
      m8_y_target_mm: dv.getFloat32(44, true),
      cur_x_mm: dv.getFloat32(48, true),
      cur_y_mm: dv.getFloat32(52, true),
      cur_piston_mm: dv.getFloat32(56, true),
      cur_dam_mm: dv.getFloat32(60, true),
      cur_ejector_mm: dv.getFloat32(64, true),
      cur_valve_deg: dv.getFloat32(68, true),
      clamp_force_n: dv.getFloat32(72, true),
      state: dv.getInt32(76, true),
      fault_flags: dv.getUint32(80, true),
      active_cavity: dv.getInt32(84, true),
      extrude_substage: dv.getInt32(88, true),
      state_elapsed_s: dv.getFloat32(92, true),
      batch_elapsed_s: dv.getFloat32(96, true),
      batch_remaining_s: dv.getFloat32(100, true),
      oven_setpoint_c: dv.getFloat32(104, true),
      barrel_setpoint_c: dv.getFloat32(108, true),
      est_total_current_a: dv.getFloat32(112, true),
      est_total_power_w: dv.getFloat32(116, true),
      batch_energy_wh: dv.getFloat32(120, true),
      imu_g_dyn: dv.getFloat32(124, true),
      bake_progress_01: dv.getFloat32(128, true),
      cav_fill_01: [dv.getFloat32(132, true), dv.getFloat32(136, true), dv.getFloat32(140, true)],
      cav_bake_01: [dv.getFloat32(144, true), dv.getFloat32(148, true), dv.getFloat32(152, true)],
      cav_flavor: [dv.getInt32(156, true), dv.getInt32(160, true), dv.getInt32(164, true)],
      total_fish_cooked: dv.getInt32(168, true),
      extruding_dough: dv.getUint8(172),
      extruding_core: dv.getUint8(173),
      steam_venting: dv.getUint8(174),
      buzzer_alert: dv.getUint8(175),
    };
  }

  _appendLog(tag, msg) {
    this.events.push({
      t: Math.round(this.simTimeS * 100) / 100,
      tag,
      msg,
    });
    if (this.events.length > 40) this.events.shift();
  }

  _captureFwEvent() {
    const seq = this.exp.boong_fw_event_seq(this.handle) >>> 0;
    if (seq !== this.lastEventSeq) {
      this.lastEventSeq = seq;
      const ptr = this.exp.boong_fw_last_event(this.handle);
      const txt = this._readCString(ptr);
      if (txt) this._appendLog('FW-C++', txt);
    }
  }

  reset() {
    this.exp.boong_fw_reset(this.handle);
    this.simTimeS = 0.0;
    this.ambientC = 2.0;

    // Lumped thermal states (start warm standby so interactive web demo responds immediately)
    this.tLowerC = 166.0;
    this.tUpperC = 165.0;
    this.tBarrelWallC = 54.0;
    this.tBarrelCoreC = 51.0;
    this.tColdBayC = 4.2;
    this.fishCoreC = 55.0;

    // Motorcycle & delivery telemetry
    this.targetSpeedKmh = 34.0;
    this.bikeSpeedKmh = 34.0;
    this.gpsEtaSec = 175.0;
    this.autoRoute = true;
    this.distanceM = 0.0;
    this.bikeRollDeg = 0.0;
    this.bikePitchDeg = 0.0;
    this.bikeHeaveMm = 0.0;

    // Road hazard transient
    this.hazardType = 'none';
    this.hazardTimerS = 0.0;
    this.hazardDurationS = 0.0;
    this.autoHazardCooldownS = 9.0;

    // 5-Layer hardware fault injection flags
    this.faultInject = {
      dam_jam: false,
      low_batt: false,
      tco_trip: false,
      barrel_overheat: false,
      estop: false,
    };

    this.sensor = {
      t_lower_mold_c: this.tLowerC,
      t_upper_mold_c: this.tUpperC,
      t_barrel_wall_c: this.tBarrelWallC,
      t_barrel_core_c: this.tBarrelCoreC,
      t_cold_bay_c: this.tColdBayC,
      v_bss_volts: 50.2,
      bike_speed_kmh: this.bikeSpeedKmh,
      imu_ax_g: 0.0,
      imu_ay_g: 0.0,
      imu_az_g: 1.0,
      gps_eta_sec: this.gpsEtaSec,
      lim_dam_closed: 1,
      lim_dam_open: 0,
      lim_clamp_locked: 0,
      lim_clamp_open: 1,
      lim_tco_tripped: 0,
      lim_estop_pressed: 0,
    };
    this.output = this._readActuatorOutput();
    this.events = [];
    this.lastEventSeq = 0;

    this.step(0.02, 1);
    this._appendLog('WASM', 'ESP32-C3 C++17 WebAssembly (boong_fw.wasm) HIL initialized @ 50Hz');
    return this.snapshot();
  }

  submitOrder(c1, c2, c3, etaSec) {
    this.gpsEtaSec = Number(etaSec);
    this.exp.boong_fw_submit_order(this.handle, c1 | 0, c2 | 0, c3 | 0, this.gpsEtaSec);
    this._captureFwEvent();
    return this.snapshot();
  }

  ackPickup() {
    this.exp.boong_fw_ack_pickup(this.handle);
    this._captureFwEvent();
    return this.snapshot();
  }

  clearFaults() {
    for (const k of Object.keys(this.faultInject)) this.faultInject[k] = false;
    this.tLowerC = Math.min(this.tLowerC, 185.0);
    this.tUpperC = Math.min(this.tUpperC, 185.0);
    this.tBarrelWallC = Math.min(this.tBarrelWallC, 64.0);
    this.exp.boong_fw_clear_faults(this.handle);
    this._captureFwEvent();
    this._appendLog('SAFETY', 'All hardware fault injections cleared & controller reset');
    return this.snapshot();
  }

  setControls(payload) {
    if ('bike_speed_kmh' in payload) {
      this.targetSpeedKmh = Math.max(0.0, Math.min(80.0, Number(payload.bike_speed_kmh)));
    }
    if ('gps_eta_sec' in payload) {
      this.gpsEtaSec = Number(payload.gps_eta_sec);
    }
    if ('auto_route' in payload) {
      this.autoRoute = Boolean(payload.auto_route);
    }
    if (payload.hazard) {
      this._triggerHazard(String(payload.hazard));
    }
    if (payload.fault_inject && typeof payload.fault_inject === 'object') {
      for (const [k, v] of Object.entries(payload.fault_inject)) {
        if (k in this.faultInject) {
          this.faultInject[k] = Boolean(v);
          this._appendLog('INJECT', `Fault injection \`${k}\` -> ${v ? 'ON' : 'OFF'}`);
        }
      }
    }
    return this.snapshot();
  }

  _triggerHazard(kind) {
    const durations = { swerve_r: 2.8, swerve_l: 2.8, brake: 2.2, pothole: 1.3 };
    if (!(kind in durations)) return;
    this.hazardType = kind;
    this.hazardTimerS = 0.0;
    this.hazardDurationS = durations[kind];
    const labels = {
      swerve_r: 'Road Hazard: 40° Right Swerve (0.72G lateral)',
      swerve_l: 'Road Hazard: 40° Left Swerve (-0.72G lateral)',
      brake: 'Road Hazard: 0.88G Emergency Braking',
      pothole: 'Road Hazard: 2.50G Pothole Vertical Shock',
    };
    this._appendLog('ROAD', labels[kind]);
  }

  step(dtTotal = 0.05, substeps = 3) {
    const nSteps = Math.max(1, Math.min(80, substeps | 0));
    const dt = Math.max(0.002, Math.min(0.025, dtTotal / nSteps));

    for (let i = 0; i < nSteps; i++) {
      this.simTimeS += dt;

      // 1. Motorcycle speed & GPS ETA progression
      if (this.autoRoute) {
        let cruise = this.targetSpeedKmh + 6.0 * Math.sin(this.simTimeS * 0.14);
        if (this.hazardType === 'brake') {
          cruise = Math.max(4.0, this.bikeSpeedKmh - 32.0 * dt);
        }
        this.bikeSpeedKmh += (Math.max(0.0, cruise) - this.bikeSpeedKmh) * Math.min(1.0, dt * 1.8);
        if (this.gpsEtaSec > 0.0 && this.bikeSpeedKmh > 1.0) {
          this.gpsEtaSec = Math.max(0.0, this.gpsEtaSec - dt);
        }
        this.autoHazardCooldownS -= dt;
        if (this.autoHazardCooldownS <= 0.0 && this.hazardType === 'none') {
          const idx = Math.floor(this.simTimeS * 7.3) % 4;
          this._triggerHazard(['swerve_r', 'pothole', 'brake', 'swerve_l'][idx]);
          this.autoHazardCooldownS = 16.0;
        }
      } else {
        this.bikeSpeedKmh += (this.targetSpeedKmh - this.bikeSpeedKmh) * Math.min(1.0, dt * 2.5);
        if (this.gpsEtaSec > 0.0 && this.bikeSpeedKmh > 1.0) {
          this.gpsEtaSec = Math.max(0.0, this.gpsEtaSec - dt);
        }
      }

      this.distanceM += (this.bikeSpeedKmh / 3.6) * dt;

      // 2. 6-DOF Road Dynamics & MPU6050 IMU Acceleration
      let axG = 0.02 * Math.sin(this.simTimeS * 5.1);
      let ayG = 0.02 * Math.cos(this.simTimeS * 4.3);
      let azG = 1.0 + 0.03 * Math.sin(this.simTimeS * 14.0) * (this.bikeSpeedKmh / 45.0);
      let targetRoll = 1.5 * Math.sin(this.simTimeS * 0.8);
      let targetPitch = 0.4 * Math.sin(this.simTimeS * 1.3);
      let targetHeave = 0.6 * Math.sin(this.simTimeS * 14.0) * (this.bikeSpeedKmh / 45.0);

      if (this.hazardType !== 'none') {
        this.hazardTimerS += dt;
        const u = this.hazardTimerS / Math.max(0.1, this.hazardDurationS);
        if (u >= 1.0) {
          this.hazardType = 'none';
        } else {
          const env = Math.sin(Math.PI * u);
          if (this.hazardType === 'swerve_r') {
            ayG += 0.72 * env;
            targetRoll = 40.0 * env;
          } else if (this.hazardType === 'swerve_l') {
            ayG -= 0.72 * env;
            targetRoll = -40.0 * env;
          } else if (this.hazardType === 'brake') {
            axG -= 0.88 * env;
            targetPitch = 9.5 * env;
          } else if (this.hazardType === 'pothole') {
            const shock = 1.55 * Math.sin(3.0 * Math.PI * u) * Math.exp(-1.35 * u);
            azG += shock;
            targetHeave = 24.0 * Math.sin(3.0 * Math.PI * u) * Math.exp(-1.5 * u);
            targetPitch = -5.0 * shock;
          }
        }
      }

      this.bikeRollDeg += (targetRoll - this.bikeRollDeg) * Math.min(1.0, dt * 10.0);
      this.bikePitchDeg += (targetPitch - this.bikePitchDeg) * Math.min(1.0, dt * 12.0);
      this.bikeHeaveMm += (targetHeave - this.bikeHeaveMm) * Math.min(1.0, dt * 18.0);

      // 3. 48V BSS Voltage Model
      const iLoad = this.output.est_total_current_a;
      const vBss = this.faultInject.low_batt ? 41.2 : 50.2 - 0.055 * iLoad;

      // 4. Lumped-Capacitance 5-Node Thermal Plant
      const pLoIn = 520.0 * this.output.duty_lower_oven;
      const pHiIn = 520.0 * this.output.duty_upper_oven;
      const st = this.output.state;
      let pBakeLoad = 0.0;
      if (st === 4 || st === 5) pBakeLoad = 140.0;
      else if (st === 6) pBakeLoad = 260.0;
      else if (st === 7) pBakeLoad = 175.0;
      else if (st === 8) pBakeLoad = 210.0;

      const pLoLoss = 0.42 * (this.tLowerC - this.ambientC) + 0.25 * (this.tLowerC - this.tUpperC);
      const pHiLoss = 0.48 * (this.tUpperC - this.ambientC) + 0.25 * (this.tUpperC - this.tLowerC);
      this.tLowerC += ((pLoIn - pLoLoss - 0.55 * pBakeLoad) / 1354.0) * dt;
      this.tUpperC += ((pHiIn - pHiLoss - 0.45 * pBakeLoad) / 1336.0) * dt;

      const pBarIn =
        240.0 * this.output.duty_preheat_barrel +
        0.12 * Math.max(0.0, this.tLowerC - this.tBarrelWallC);
      const qWallToCore = 9.5 * (this.tBarrelWallC - this.tBarrelCoreC);
      const qBarLoss = 0.55 * (this.tBarrelWallC - this.ambientC);
      this.tBarrelWallC += ((pBarIn - qWallToCore - qBarLoss) / 140.0) * dt;

      const qCoreRefill = this.output.extruding_core
        ? (45.0 * (this.tBarrelCoreC - this.tColdBayC)) / 50.0
        : 0.0;
      this.tBarrelCoreC += ((qWallToCore - qCoreRefill) / 610.0) * dt;

      const hRam = 0.8 + 0.14 * this.bikeSpeedKmh + 3.2 * this.output.duty_ram_air_fan;
      const qOvenLeak = (0.085 * Math.max(0.0, this.tUpperC - this.tColdBayC)) / (1.0 + 0.22 * hRam);
      const qPcmCool = 1.6 * (this.tColdBayC - 4.0) + 0.25 * (this.tColdBayC - this.ambientC);
      this.tColdBayC += ((qOvenLeak - qPcmCool) / 1800.0) * dt;

      if (st <= 3) {
        this.fishCoreC = this.tBarrelCoreC;
      } else if (st === 6 || st === 7 || st === 8) {
        this.fishCoreC += (82.0 - this.fishCoreC) * (dt / 72.0);
      }

      // 5. Populate Hardware Sensor Struct + Fault Overrides
      const damPhysClosed = this.faultInject.dam_jam ? 0 : this.output.cur_dam_mm <= 0.6 ? 1 : 0;
      this.sensor = {
        t_lower_mold_c: this.faultInject.tco_trip ? 236.0 : this.tLowerC,
        t_upper_mold_c: this.tUpperC,
        t_barrel_wall_c: this.faultInject.barrel_overheat ? 98.5 : this.tBarrelWallC,
        t_barrel_core_c: this.tBarrelCoreC,
        t_cold_bay_c: this.tColdBayC,
        v_bss_volts: vBss,
        bike_speed_kmh: this.bikeSpeedKmh,
        imu_ax_g: axG,
        imu_ay_g: ayG,
        imu_az_g: azG,
        gps_eta_sec: this.gpsEtaSec,
        lim_dam_closed: damPhysClosed,
        lim_dam_open: this.output.cur_dam_mm >= 51.0 ? 1 : 0,
        lim_clamp_locked: this.output.cur_piston_mm <= 0.6 ? 1 : 0,
        lim_clamp_open: this.output.cur_piston_mm >= 35.0 ? 1 : 0,
        lim_tco_tripped: this.faultInject.tco_trip ? 1 : 0,
        lim_estop_pressed: this.faultInject.estop ? 1 : 0,
      };

      // 6. EXECUTE REAL COMPILED C++17 ESP32-C3 FIRMWARE TICK INSIDE WEBASSEMBLY!
      this._writeSensorInput(this.sensor);
      this.exp.boong_fw_tick(this.handle, dt, this.inPtr, this.outPtr);
      this.output = this._readActuatorOutput();
      this._captureFwEvent();
    }

    return this.snapshot();
  }

  snapshot() {
    const o = this.output;
    const s = this.sensor;
    const st = o.state;
    const ff = o.fault_flags >>> 0;
    const activeFaults = [];
    for (const [bit, name] of FAULT_MAP) {
      if (ff & bit) activeFaults.push(name);
    }

    return {
      sim_time_s: Math.round(this.simTimeS * 100) / 100,
      firmware_engine: 'ESP32-C3 C++17 WebAssembly (boong_fw.wasm LIVE)',
      state_id: st,
      state_name: STATE_NAMES[st] ?? String(st),
      state_label_ko: STATE_LABELS_KO[st] ?? '',
      fault_flags: ff,
      active_faults: activeFaults,
      sensors: {
        t_lower_mold_c: Number(s.t_lower_mold_c.toFixed(2)),
        t_upper_mold_c: Number(s.t_upper_mold_c.toFixed(2)),
        t_barrel_wall_c: Number(s.t_barrel_wall_c.toFixed(2)),
        t_barrel_core_c: Number(s.t_barrel_core_c.toFixed(2)),
        t_cold_bay_c: Number(s.t_cold_bay_c.toFixed(2)),
        t_fish_core_c: Number(this.fishCoreC.toFixed(1)),
        v_bss_volts: Number(s.v_bss_volts.toFixed(2)),
        bike_speed_kmh: Number(s.bike_speed_kmh.toFixed(1)),
        imu_ax_g: Number(s.imu_ax_g.toFixed(3)),
        imu_ay_g: Number(s.imu_ay_g.toFixed(3)),
        imu_az_g: Number(s.imu_az_g.toFixed(3)),
        imu_g_dyn: Number(o.imu_g_dyn.toFixed(3)),
        gps_eta_sec: Number(s.gps_eta_sec.toFixed(1)),
        lim_dam_closed: s.lim_dam_closed,
        lim_clamp_locked: s.lim_clamp_locked,
      },
      bike: {
        roll_deg: Number(this.bikeRollDeg.toFixed(2)),
        pitch_deg: Number(this.bikePitchDeg.toFixed(2)),
        heave_mm: Number(this.bikeHeaveMm.toFixed(2)),
        distance_m: Number(this.distanceM.toFixed(1)),
        auto_route: this.autoRoute,
        hazard: this.hazardType,
      },
      actuators: {
        duty_lower_oven: Number(o.duty_lower_oven.toFixed(3)),
        duty_upper_oven: Number(o.duty_upper_oven.toFixed(3)),
        duty_preheat_barrel: Number(o.duty_preheat_barrel.toFixed(3)),
        duty_ram_air_fan: Number(o.duty_ram_air_fan.toFixed(3)),
        m1_core_auger_rpm: Number(o.m1_core_auger_rpm.toFixed(1)),
        m2_dough_auger_rpm: Number(o.m2_dough_auger_rpm.toFixed(1)),
        cur_x_mm: Number(o.cur_x_mm.toFixed(2)),
        cur_y_mm: Number(o.cur_y_mm.toFixed(2)),
        cur_piston_mm: Number(o.cur_piston_mm.toFixed(2)),
        cur_dam_mm: Number(o.cur_dam_mm.toFixed(2)),
        cur_ejector_mm: Number(o.cur_ejector_mm.toFixed(2)),
        cur_valve_deg: Number(o.cur_valve_deg.toFixed(1)),
        clamp_force_n: Number(o.clamp_force_n.toFixed(1)),
        extruding_dough: o.extruding_dough,
        extruding_core: o.extruding_core,
        steam_venting: o.steam_venting,
        buzzer_alert: o.buzzer_alert,
      },
      batch: {
        active_cavity: o.active_cavity,
        extrude_substage: o.extrude_substage,
        state_elapsed_s: Number(o.state_elapsed_s.toFixed(2)),
        batch_elapsed_s: Number(o.batch_elapsed_s.toFixed(1)),
        batch_remaining_s: Number(o.batch_remaining_s.toFixed(1)),
        oven_setpoint_c: Number(o.oven_setpoint_c.toFixed(1)),
        barrel_setpoint_c: Number(o.barrel_setpoint_c.toFixed(1)),
        est_total_current_a: Number(o.est_total_current_a.toFixed(2)),
        est_total_power_w: Number(o.est_total_power_w.toFixed(1)),
        batch_energy_wh: Number(o.batch_energy_wh.toFixed(2)),
        bake_progress_01: Number(o.bake_progress_01.toFixed(3)),
        cav_fill_01: o.cav_fill_01.map((v) => Number(v.toFixed(3))),
        cav_bake_01: o.cav_bake_01.map((v) => Number(v.toFixed(3))),
        cav_flavor: o.cav_flavor,
        cav_flavor_names: o.cav_flavor.map((f) => FLAVOR_NAMES[f] ?? '?'),
        total_fish_cooked: o.total_fish_cooked,
      },
      fault_inject: { ...this.faultInject },
      events: this.events.slice(-16),
    };
  }
}
