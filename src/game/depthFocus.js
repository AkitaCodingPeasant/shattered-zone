import * as THREE from 'three';

/**
 * 演出的景深：對焦距離上的東西清楚，前後依深度逐漸模糊。只在演出步驟寫了 focus 時才多畫這一道。
 * 清楚的前景不會被模糊的背景沾到，邊緣保持銳利。發光特效沒有深度，會跟著背後的東西一起模糊。
 */
const SAMPLES = 56;

export class DepthFocus {
  constructor(renderer) {
    this.renderer = renderer;
    this.target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
    this.material = new THREE.ShaderMaterial({
      depthTest: false, depthWrite: false, toneMapped: false,
      uniforms: {
        tColor: { value: null }, tDepth: { value: null }, near: { value: 1 }, far: { value: 100 },
        distance: { value: 1 }, blur: { value: 0 }, front: { value: 0 }, aspect: { value: 1 },
      },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: /* glsl */ `
        uniform sampler2D tColor, tDepth;
        uniform float near, far, distance, blur, front, aspect;
        varying vec2 vUv;
        float depthAt(vec2 uv) {
          float z = texture2D(tDepth, uv).x * 2.0 - 1.0;
          return 2.0 * near * far / (far + near - z * (far - near));
        }
        // 模糊半徑，以畫面高度為 1
        float spread(float z) { return blur * smoothstep(0.1, 0.75, abs(distance / z - 1.0)) * (z < distance ? 1.0 - front : 1.0); }
        void main() {
          float z = depthAt(vUv), own = spread(z), total = 1.0;
          vec3 sum = texture2D(tColor, vUv).rgb;
          for (int i = 1; i < ${SAMPLES}; i++) {
            float r = blur * sqrt(float(i) / ${SAMPLES}.0), a = float(i) * 2.399963;
            vec2 uv = vUv + vec2(cos(a) / aspect, sin(a)) * r;
            float d = depthAt(uv), reach = spread(d);
            if (d > z) reach = min(reach, own); // 後面的東西不能糊到前面來
            float w = smoothstep(r - blur * 0.12, r + blur * 0.02, reach);
            sum += texture2D(tColor, uv).rgb * w;
            total += w;
          }
          gl_FragColor = vec4(sum / total, 1.0);
        }
      `,
    });
    this.scene = new THREE.Scene();
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.material);
    this.quad.frustumCulled = false;
    this.scene.add(this.quad);
  }

  /** 回傳模糊後的畫面。source 是帶深度的場景；front 1 = 比焦點近的東西也保持清楚 */
  render(source, camera, { distance, blur, front = 0 }) {
    const { target, renderer, material: { uniforms: u } } = this, { width, height } = source;
    if (target.width !== width || target.height !== height) target.setSize(width, height);
    u.tColor.value = source.texture;
    u.tDepth.value = source.depthTexture;
    u.near.value = camera.near;
    u.far.value = camera.far;
    u.distance.value = distance;
    u.blur.value = blur;
    u.front.value = front;
    u.aspect.value = width / height;
    renderer.setRenderTarget(target);
    renderer.render(this.scene, camera);
    return target.texture;
  }

  dispose() {
    this.target.dispose();
    this.material.dispose();
    this.quad.geometry.dispose();
  }
}
