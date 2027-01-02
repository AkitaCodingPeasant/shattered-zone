import * as THREE from 'three';

/** 特效共用的材質與貼圖。不匯入 effects.js，免得互相等待載入 */

// 輸出預乘透明度：rgb 是疊加的光，a 是蓋掉背景的量
export function shaderMaterial(vertexShader, fragmentShader, uniforms) {
  return new THREE.ShaderMaterial({
    vertexShader, fragmentShader, uniforms, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
  });
}
export const OUTPUT = `
  gl_FragColor = vec4(light, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor = vec4(gl_FragColor.rgb, clamp(cover, 0.0, 1.0));`;

let moteMap;
/** 圓形光點的貼圖：中間亮、往外淡出 */
export function moteTexture() {
  if (moteMap) return moteMap;
  const n = 32, data = new Uint8Array(n * n * 4);
  for (let i = 0; i < n * n; i++) {
    const r = Math.hypot((i % n + 0.5) / n * 2 - 1, (Math.floor(i / n) + 0.5) / n * 2 - 1);
    data.set([255, 255, 255, 255 * Math.max(0, 1 - r) ** 1.5], i * 4);
  }
  const map = new THREE.DataTexture(data, n, n);
  map.magFilter = map.minFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  return moteMap = map;
}
