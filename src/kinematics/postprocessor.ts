export type PostProcessorFormat = 'krl' | 'rapid' | 'urscript' | 'gcode';

export interface ExportableStep {
  type: 'PTP' | 'LIN' | 'CIRC' | 'WAIT' | 'GRIPPER' | 'TOOL' | 'WAIT_SENSOR' | 'WAIT_DI' | 'SET_DO' | 'IF_GOTO' | 'LOOP' | 'ENDLOOP' | 'CALL';
  label?: string;
  pose?: { x: number; y: number; z: number; roll: number; pitch: number; yaw: number };
  viaPose?: { x: number; y: number; z: number; roll: number; pitch: number; yaw: number };
  jointsDeg?: [number, number, number, number, number, number];
  speed?: number;
  zoneMm?: number;
  waitMs?: number;
  gripper?: 'open' | 'close';
  toolOn?: boolean;
  ioIndex?: number;
  ioValue?: 0 | 1;
  gotoStep?: number;
  loopCount?: number;
  subName?: string;
}

const f = (n: number, d = 2) => (Math.abs(n) < 0.005 ? 0 : n).toFixed(d);

/**
 * Translates simulator program steps into real industrial robot controller languages.
 */
export function exportProgramCode(
  format: PostProcessorFormat,
  programName: string,
  steps: readonly ExportableStep[],
): string {
  const safeName = programName.replace(/[^a-zA-Z0-9_]/g, '_').slice(0, 28) || 'kr600_prog';

  if (format === 'krl') {
    const lines: string[] = [
      `&ACCESS RVP`,
      `&REL 1`,
      `DEF ${safeName}( )`,
      `  ; Wygenerowano przez KR-600 Simulator`,
      `  BAS (#INITMOV, 0)`,
      `  $VEL.CP = 0.50`,
    ];
    for (const s of steps) {
      const z = s.zoneMm && s.zoneMm > 0 ? ' C_DIS' : '';
      if (s.type === 'PTP') {
        if (s.jointsDeg) {
          lines.push(`  PTP {A1 ${f(s.jointsDeg[0], 1)}, A2 ${f(s.jointsDeg[1], 1)}, A3 ${f(s.jointsDeg[2], 1)}, A4 ${f(s.jointsDeg[3], 1)}, A5 ${f(s.jointsDeg[4], 1)}, A6 ${f(s.jointsDeg[5], 1)}}${z ? ' C_PTP' : ''}`);
        } else if (s.pose) {
          lines.push(`  PTP {X ${f(s.pose.x)}, Y ${f(s.pose.y)}, Z ${f(s.pose.z)}, A ${f(s.pose.yaw, 1)}, B ${f(s.pose.pitch, 1)}, C ${f(s.pose.roll, 1)}}${z ? ' C_PTP' : ''}`);
        }
      } else if (s.type === 'LIN' && s.pose) {
        lines.push(`  $VEL.CP = ${f((s.speed ?? 50) / 100, 2)}`);
        lines.push(`  LIN {X ${f(s.pose.x)}, Y ${f(s.pose.y)}, Z ${f(s.pose.z)}, A ${f(s.pose.yaw, 1)}, B ${f(s.pose.pitch, 1)}, C ${f(s.pose.roll, 1)}}${z}`);
      } else if (s.type === 'CIRC' && s.viaPose && s.pose) {
        lines.push(`  CIRC {X ${f(s.viaPose.x)}, Y ${f(s.viaPose.y)}, Z ${f(s.viaPose.z)}, A ${f(s.viaPose.yaw, 1)}, B ${f(s.viaPose.pitch, 1)}, C ${f(s.viaPose.roll, 1)}}, {X ${f(s.pose.x)}, Y ${f(s.pose.y)}, Z ${f(s.pose.z)}, A ${f(s.pose.yaw, 1)}, B ${f(s.pose.pitch, 1)}, C ${f(s.pose.roll, 1)}}${z}`);
      } else if (s.type === 'WAIT') {
        lines.push(`  WAIT SEC ${f((s.waitMs ?? 300) / 1000, 3)}`);
      } else if (s.type === 'WAIT_SENSOR') {
        lines.push(`  WAIT FOR $IN[1]`);
      } else if (s.type === 'WAIT_DI') {
        lines.push(`  WAIT FOR $IN[${(s.ioIndex ?? 0) + 1}] == ${s.ioValue ? 'TRUE' : 'FALSE'}`);
      } else if (s.type === 'SET_DO') {
        lines.push(`  $OUT[${(s.ioIndex ?? 0) + 1}] = ${s.ioValue ? 'TRUE' : 'FALSE'}`);
      } else if (s.type === 'GRIPPER') {
        lines.push(`  $OUT[1] = ${s.gripper === 'close' ? 'TRUE' : 'FALSE'} ; ${s.gripper === 'close' ? 'GRIP CLOSE' : 'GRIP OPEN'}`);
      } else if (s.type === 'TOOL') {
        lines.push(`  $OUT[2] = ${s.toolOn ? 'TRUE' : 'FALSE'} ; TOOL ${s.toolOn ? 'ON' : 'OFF'}`);
      } else if (s.type === 'LOOP') {
        lines.push(`  FOR i = 1 TO ${s.loopCount ?? 2}`);
      } else if (s.type === 'ENDLOOP') {
        lines.push(`  ENDFOR`);
      } else if (s.type === 'IF_GOTO') {
        lines.push(`  IF $IN[${(s.ioIndex ?? 0) + 1}] == ${s.ioValue ? 'TRUE' : 'FALSE'} THEN`);
        lines.push(`    ; GOTO STEP ${s.gotoStep ?? 1}`);
        lines.push(`  ENDIF`);
      } else if (s.type === 'CALL') {
        lines.push(`  ${s.subName ?? 'SUB_PROC'}()`);
      }
    }
    lines.push(`END`);
    return lines.join('\n');
  }

  if (format === 'rapid') {
    const lines: string[] = [
      `MODULE ${safeName}`,
      `  ! Wygenerowano przez KR-600 Simulator`,
      `  PROC main()`,
    ];
    for (const s of steps) {
      const zone = s.zoneMm && s.zoneMm > 0 ? `z${Math.round(s.zoneMm)}` : 'fine';
      const spd = `v${Math.max(100, Math.round((s.speed ?? 50) * 10))}`;
      if (s.type === 'PTP' && s.pose) {
        lines.push(`    MoveJ [[${f(s.pose.x)},${f(s.pose.y)},${f(s.pose.z)}],[0,1,0,0],[0,0,0,0],[9E9,9E9,9E9,9E9,9E9,9E9]], ${spd}, ${zone}, tool0;`);
      } else if (s.type === 'PTP' && s.jointsDeg) {
        lines.push(`    MoveAbsJ [[${s.jointsDeg.map((j) => f(j, 1)).join(',')}],[9E9,9E9,9E9,9E9,9E9,9E9]], ${spd}, ${zone}, tool0;`);
      } else if (s.type === 'LIN' && s.pose) {
        lines.push(`    MoveL [[${f(s.pose.x)},${f(s.pose.y)},${f(s.pose.z)}],[0,1,0,0],[0,0,0,0],[9E9,9E9,9E9,9E9,9E9,9E9]], ${spd}, ${zone}, tool0;`);
      } else if (s.type === 'CIRC' && s.viaPose && s.pose) {
        lines.push(`    MoveC [[${f(s.viaPose.x)},${f(s.viaPose.y)},${f(s.viaPose.z)}],[0,1,0,0],[0,0,0,0],[9E9,9E9,9E9,9E9,9E9,9E9]], [[${f(s.pose.x)},${f(s.pose.y)},${f(s.pose.z)}],[0,1,0,0],[0,0,0,0],[9E9,9E9,9E9,9E9,9E9,9E9]], ${spd}, ${zone}, tool0;`);
      } else if (s.type === 'WAIT') {
        lines.push(`    WaitTime ${f((s.waitMs ?? 300) / 1000, 3)};`);
      } else if (s.type === 'WAIT_SENSOR') {
        lines.push(`    WaitDI di0_sensor, 1;`);
      } else if (s.type === 'WAIT_DI') {
        lines.push(`    WaitDI di${s.ioIndex ?? 0}, ${s.ioValue ?? 1};`);
      } else if (s.type === 'SET_DO') {
        lines.push(`    SetDO do${s.ioIndex ?? 0}, ${s.ioValue ?? 0};`);
      } else if (s.type === 'GRIPPER') {
        lines.push(`    SetDO do_gripper, ${s.gripper === 'close' ? 1 : 0};`);
      } else if (s.type === 'TOOL') {
        lines.push(`    SetDO do_tool, ${s.toolOn ? 1 : 0};`);
      } else if (s.type === 'LOOP') {
        lines.push(`    FOR i FROM 1 TO ${s.loopCount ?? 2} DO`);
      } else if (s.type === 'ENDLOOP') {
        lines.push(`    ENDFOR`);
      } else if (s.type === 'IF_GOTO') {
        lines.push(`    IF di${s.ioIndex ?? 0} = ${s.ioValue ?? 1} THEN ! STEP ${s.gotoStep ?? 1}`);
        lines.push(`    ENDIF`);
      } else if (s.type === 'CALL') {
        lines.push(`    ${s.subName ?? 'sub_proc'};`);
      }
    }
    lines.push(`  ENDPROC`, `ENDMODULE`);
    return lines.join('\n');
  }

  if (format === 'urscript') {
    const lines: string[] = [
      `def ${safeName}():`,
      `  # Wygenerowano przez KR-600 Simulator`,
    ];
    for (const s of steps) {
      const r = s.zoneMm && s.zoneMm > 0 ? `, r=${f(s.zoneMm * 0.001, 3)}` : '';
      if (s.type === 'PTP' && s.jointsDeg) {
        const rads = s.jointsDeg.map((d) => f((d * Math.PI) / 180, 4)).join(', ');
        lines.push(`  movej([${rads}], a=1.2, v=${f((s.speed ?? 60) / 100, 2)}${r})`);
      } else if (s.type === 'PTP' && s.pose) {
        lines.push(`  movej(p[${f(s.pose.x * 0.001, 4)}, ${f(s.pose.y * 0.001, 4)}, ${f(s.pose.z * 0.001, 4)}, 3.1416, 0.0, 0.0], a=1.2, v=${f((s.speed ?? 60) / 100, 2)}${r})`);
      } else if (s.type === 'LIN' && s.pose) {
        lines.push(`  movel(p[${f(s.pose.x * 0.001, 4)}, ${f(s.pose.y * 0.001, 4)}, ${f(s.pose.z * 0.001, 4)}, 3.1416, 0.0, 0.0], a=0.8, v=${f(((s.speed ?? 50) / 100) * 0.4, 3)}${r})`);
      } else if (s.type === 'CIRC' && s.viaPose && s.pose) {
        lines.push(`  movec(p[${f(s.viaPose.x * 0.001, 4)}, ${f(s.viaPose.y * 0.001, 4)}, ${f(s.viaPose.z * 0.001, 4)}, 3.1416, 0.0, 0.0], p[${f(s.pose.x * 0.001, 4)}, ${f(s.pose.y * 0.001, 4)}, ${f(s.pose.z * 0.001, 4)}, 3.1416, 0.0, 0.0], a=0.8, v=${f(((s.speed ?? 50) / 100) * 0.35, 3)}${r})`);
      } else if (s.type === 'WAIT') {
        lines.push(`  sleep(${f((s.waitMs ?? 300) / 1000, 3)})`);
      } else if (s.type === 'WAIT_SENSOR') {
        lines.push(`  while not get_digital_in(0):`);
        lines.push(`    sync()`);
        lines.push(`  end`);
      } else if (s.type === 'WAIT_DI') {
        lines.push(`  while get_digital_in(${s.ioIndex ?? 0}) != ${s.ioValue ? 'True' : 'False'}:`);
        lines.push(`    sync()`);
        lines.push(`  end`);
      } else if (s.type === 'SET_DO') {
        lines.push(`  set_digital_out(${s.ioIndex ?? 0}, ${s.ioValue ? 'True' : 'False'})`);
      } else if (s.type === 'GRIPPER') {
        lines.push(`  set_digital_out(0, ${s.gripper === 'close' ? 'True' : 'False'})`);
      } else if (s.type === 'TOOL') {
        lines.push(`  set_digital_out(1, ${s.toolOn ? 'True' : 'False'})`);
      } else if (s.type === 'LOOP') {
        lines.push(`  i = 0`);
        lines.push(`  while i < ${s.loopCount ?? 2}:`);
      } else if (s.type === 'ENDLOOP') {
        lines.push(`    i = i + 1`);
        lines.push(`  end`);
      } else if (s.type === 'IF_GOTO') {
        lines.push(`  if get_digital_in(${s.ioIndex ?? 0}) == ${s.ioValue ? 'True' : 'False'}: # GOTO ${s.gotoStep ?? 1}`);
        lines.push(`    pass`);
        lines.push(`  end`);
      } else if (s.type === 'CALL') {
        lines.push(`  ${s.subName ?? 'sub_proc'}()`);
      }
    }
    lines.push(`end`, `${safeName}()`);
    return lines.join('\n');
  }

  // Standard G-code (.gcode)
  const lines: string[] = [
    `; KR-600 Simulator -> ${safeName}.gcode`,
    `G21 ; mm`,
    `G90 ; absolute`,
  ];
  for (const s of steps) {
    if (s.type === 'PTP' && s.pose) {
      lines.push(`G0 X${f(s.pose.x)} Y${f(s.pose.y)} Z${f(s.pose.z)}`);
    } else if (s.type === 'LIN' && s.pose) {
      const feed = Math.round(((s.speed ?? 50) / 100) * 6000);
      lines.push(`G1 X${f(s.pose.x)} Y${f(s.pose.y)} Z${f(s.pose.z)} F${feed}`);
    } else if (s.type === 'CIRC' && s.viaPose && s.pose) {
      const feed = Math.round(((s.speed ?? 50) / 100) * 5000);
      lines.push(`; CIRC VIA (${f(s.viaPose.x)}, ${f(s.viaPose.y)}, ${f(s.viaPose.z)})`);
      lines.push(`G2 X${f(s.pose.x)} Y${f(s.pose.y)} Z${f(s.pose.z)} F${feed}`);
    } else if (s.type === 'WAIT') {
      lines.push(`G4 P${Math.round(s.waitMs ?? 300)}`);
    } else if (s.type === 'TOOL') {
      lines.push(s.toolOn ? `M3 S1000` : `M5`);
    } else if (s.type === 'GRIPPER') {
      lines.push(s.gripper === 'close' ? `M3 ; GRIP CLOSE` : `M5 ; GRIP OPEN`);
    } else if (s.type === 'WAIT_SENSOR' || s.type === 'WAIT_DI') {
      lines.push(`; WAIT DI${s.ioIndex ?? 0}=${s.ioValue ?? 1}`);
    } else if (s.type === 'SET_DO') {
      lines.push(`; SET DO${s.ioIndex ?? 0}=${s.ioValue ?? 0}`);
    }
  }
  lines.push(`M30`);
  return lines.join('\n');
}
