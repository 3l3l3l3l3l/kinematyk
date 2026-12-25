import * as THREE from 'three';
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import type { Vec3 } from '../kinematics';

const geometryRegistry = new Map<string, THREE.BufferGeometry>();
let meshSeq = 1;

export function getCustomGeometry(id: string): THREE.BufferGeometry | undefined {
  return geometryRegistry.get(id);
}

export function disposeAllCustomGeometries(): void {
  geometryRegistry.forEach((g) => g.dispose());
  geometryRegistry.clear();
}

/**
 * Loads a user-supplied .stl or .obj File, normalizes it into millimeters (target max dimension ~110 mm
 * if unit scale looks like meters or tiny/huge), centers XY and seats bottom flush on local -sizeZ/2.
 */
export async function importCustomModelFile(file: File): Promise<{
  id: string;
  name: string;
  sizeMm: Vec3;
}> {
  const ext = file.name.split('.').pop()?.toLowerCase();
  const buffer = await file.arrayBuffer();
  let mergedGeo: THREE.BufferGeometry;

  if (ext === 'stl') {
    const loader = new STLLoader();
    mergedGeo = loader.parse(buffer);
  } else if (ext === 'obj') {
    const loader = new OBJLoader();
    const text = new TextDecoder().decode(buffer);
    const group = loader.parse(text);
    const found: THREE.BufferGeometry[] = [];
    group.traverse((child) => {
      if (child instanceof THREE.Mesh && child.geometry instanceof THREE.BufferGeometry) {
        found.push(child.geometry.clone());
      }
    });
    if (found.length === 0) {
      throw new Error('Plik OBJ nie zawiera żadnej siatki trójkątów.');
    }
    mergedGeo = found[0]!;
  } else {
    throw new Error('Obsługiwane formaty: .stl oraz .obj.');
  }

  mergedGeo.computeVertexNormals();
  mergedGeo.computeBoundingBox();
  const box = mergedGeo.boundingBox!;
  const rawSize = new THREE.Vector3();
  box.getSize(rawSize);
  const rawMax = Math.max(rawSize.x, rawSize.y, rawSize.z, 1e-6);

  // Auto-scale so imported CAD parts sit naturally on the workbench (~90 mm–140 mm)
  const targetMm = rawMax < 2.0 ? 1000 : rawMax > 400 ? 120 / rawMax : rawMax < 15 ? 100 / rawMax : 1;
  mergedGeo.scale(targetMm, targetMm, targetMm);
  mergedGeo.computeBoundingBox();
  const b2 = mergedGeo.boundingBox!;
  const center = new THREE.Vector3();
  b2.getCenter(center);
  mergedGeo.translate(-center.x, -center.y, -center.z);

  const finalSize = new THREE.Vector3();
  b2.getSize(finalSize);

  const id = `mesh-${meshSeq++}-${Date.now()}`;
  geometryRegistry.set(id, mergedGeo);

  return {
    id,
    name: file.name.replace(/\.(stl|obj)$/i, '').slice(0, 22),
    sizeMm: [
      Math.max(12, Math.round(finalSize.x)),
      Math.max(12, Math.round(finalSize.y)),
      Math.max(12, Math.round(finalSize.z)),
    ],
  };
}
