import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import type { MissionConfig, Telemetry, WorldPoint } from '../types';
import { clampToWorld, distanceBetween } from './coordinates';
import { createTerrainGeometry, fbm, seededRandom, terrainHeight, terrainSlopeDegrees } from './terrain';

type EngineOptions = {
  canvas: HTMLCanvasElement;
  mission: MissionConfig;
  mode: 'preview' | 'play';
  stepsPer100m: number;
  reducedMotion: boolean;
  onTelemetry?: (telemetry: Telemetry) => void;
  onPathUpdate?: (path: WorldPoint[]) => void;
};

export class SimulationEngine {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly composer: EffectComposer;
  private readonly gtaoPass: GTAOPass;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(61, 1, 0.12, 3200);
  private readonly clock = new THREE.Clock();
  private readonly canvas: HTMLCanvasElement;
  private readonly mission: MissionConfig;
  private readonly mode: 'preview' | 'play';
  private readonly keys = new Set<string>();
  private readonly onTelemetry?: (telemetry: Telemetry) => void;
  private readonly onPathUpdate?: (path: WorldPoint[]) => void;
  private readonly resizeObserver: ResizeObserver;
  private readonly textureLoader = new THREE.TextureLoader();
  private readonly textures: THREE.Texture[] = [];
  private readonly velocity = new THREE.Vector2();
  private frameId = 0;
  private paused = false;
  private reducedMotion: boolean;
  private heading = 38;
  private pitch = -2;
  private position: WorldPoint;
  private distanceWalked = 0;
  private stepsPer100m: number;
  private elapsedSeconds = 0;
  private lastTelemetryAt = 0;
  private path: WorldPoint[];
  private slopeBlocked = false;
  private mouseLookActive = false;
  private walkPhase = 0;

  constructor(options: EngineOptions) {
    this.canvas = options.canvas;
    this.mission = options.mission;
    this.mode = options.mode;
    this.position = { ...options.mission.start };
    this.path = [{ ...options.mission.start }];
    this.stepsPer100m = options.stepsPer100m;
    this.reducedMotion = options.reducedMotion;
    this.onTelemetry = options.onTelemetry;
    this.onPathUpdate = options.onPathUpdate;

    this.renderer = new THREE.WebGLRenderer({
      canvas: options.canvas,
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
      stencil: false,
    });
    const pixelRatio = Math.min(window.devicePixelRatio, 1.65);
    this.renderer.setPixelRatio(pixelRatio);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.02;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.buildWorld();
    this.composer = new EffectComposer(this.renderer);
    this.composer.setPixelRatio(pixelRatio);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.gtaoPass = new GTAOPass(this.scene, this.camera, 1, 1);
    this.gtaoPass.blendIntensity = 0.72;
    this.gtaoPass.updateGtaoMaterial({ radius: 0.18, distanceExponent: 1.25, thickness: 1.2, distanceFallOff: 1, scale: 1, samples: 8, screenSpaceRadius: true });
    this.gtaoPass.updatePdMaterial({ radius: 6, rings: 2, samples: 12, lumaPhi: 10, depthPhi: 2, normalPhi: 4 });
    this.composer.addPass(this.gtaoPass);
    this.composer.addPass(new OutputPass());

    this.bindEvents();
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(this.canvas);
    this.resize();
    this.animate();
  }

  private loadTexture(path: string, repeatX: number, repeatY: number, colorTexture = false) {
    const texture = this.textureLoader.load(path);
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(repeatX, repeatY);
    texture.anisotropy = Math.min(16, this.renderer.capabilities.getMaxAnisotropy());
    if (colorTexture) texture.colorSpace = THREE.SRGBColorSpace;
    this.textures.push(texture);
    return texture;
  }

  private buildWorld() {
    this.scene.background = new THREE.Color('#9aadb3');
    const terrainMaterial = new THREE.MeshStandardMaterial({
      color: '#d7d3bd',
      vertexColors: true,
      roughness: 0.96,
      metalness: 0,
      map: this.loadTexture('./assets/textures/terrain/albedo.jpg', 135, 135, true),
      normalMap: this.loadTexture('./assets/textures/terrain/normal.jpg', 135, 135),
      roughnessMap: this.loadTexture('./assets/textures/terrain/roughness.jpg', 135, 135),
      normalScale: new THREE.Vector2(0.68, 0.68),
    });
    const terrain = new THREE.Mesh(createTerrainGeometry(), terrainMaterial);
    terrain.receiveShadow = true;
    this.scene.add(terrain);

    const ambient = new THREE.AmbientLight('#d8e4e5', 0.18);
    const hemisphere = new THREE.HemisphereLight('#c9e0ec', '#473e30', 1.28);
    this.scene.add(ambient, hemisphere);

    const sun = new THREE.DirectionalLight('#ffe7ba', 3.45);
    sun.position.set(-310, 470, 175);
    sun.target.position.set(45, 0, -40);
    sun.castShadow = true;
    sun.shadow.mapSize.set(4096, 4096);
    sun.shadow.camera.left = -570;
    sun.shadow.camera.right = 570;
    sun.shadow.camera.top = 570;
    sun.shadow.camera.bottom = -570;
    sun.shadow.camera.near = 30;
    sun.shadow.camera.far = 1200;
    sun.shadow.bias = -0.00045;
    sun.shadow.normalBias = 0.035;
    sun.shadow.radius = 3;
    this.scene.add(sun, sun.target);

    const coolFill = new THREE.DirectionalLight('#94b9d1', 0.58);
    coolFill.position.set(270, 190, -330);
    const warmRim = new THREE.DirectionalLight('#e8a66f', 0.36);
    warmRim.position.set(-180, 105, -420);
    this.scene.add(coolFill, warmRim);

    this.addSky();
    this.addDistantLandscape();
    this.addVegetation();
    this.addRocks();
    this.addTrail();
    this.addLandmarks();
  }

  private addSky() {
    const geometry = new THREE.SphereGeometry(1850, 48, 24);
    const material = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        topColor: { value: new THREE.Color('#557a91') },
        horizonColor: { value: new THREE.Color('#d7d1bf') },
        sunColor: { value: new THREE.Color('#ffd59c') },
      },
      vertexShader: `
        varying vec3 vWorldPosition;
        void main() {
          vec4 worldPosition = modelMatrix * vec4(position, 1.0);
          vWorldPosition = worldPosition.xyz;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 topColor;
        uniform vec3 horizonColor;
        uniform vec3 sunColor;
        varying vec3 vWorldPosition;
        float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float noise(vec2 p) {
          vec2 i = floor(p); vec2 f = fract(p); f = f*f*(3.0-2.0*f);
          return mix(mix(hash(i),hash(i+vec2(1.0,0.0)),f.x),mix(hash(i+vec2(0.0,1.0)),hash(i+vec2(1.0)),f.x),f.y);
        }
        float fbm(vec2 p) {
          float v=0.0; float a=0.5;
          for(int i=0;i<4;i++){v+=noise(p)*a;p*=2.03;a*=0.5;}
          return v;
        }
        void main() {
          vec3 direction = normalize(vWorldPosition);
          float h = direction.y;
          float mixValue = smoothstep(-0.07, 0.66, h);
          vec3 color = mix(horizonColor, topColor, mixValue);
          vec3 sunDirection = normalize(vec3(-0.55, 0.62, 0.35));
          float sun = pow(max(0.0, dot(direction, sunDirection)), 820.0);
          float glow = pow(max(0.0, dot(direction, sunDirection)), 28.0);
          float cloudNoise = fbm(direction.xz * 5.8 / max(0.18, h + 0.34));
          float clouds = smoothstep(0.57, 0.73, cloudNoise) * smoothstep(0.02, 0.32, h) * (1.0-smoothstep(0.55,0.82,h));
          color = mix(color, vec3(0.91,0.91,0.86), clouds * 0.46);
          color += sunColor * (sun * 1.3 + glow * 0.22);
          gl_FragColor = vec4(color, 1.0);
        }
      `,
    });
    this.scene.add(new THREE.Mesh(geometry, material));
  }

  private addDistantLandscape() {
    const segments = 112;
    const vertices: number[] = [];
    const colors: number[] = [];
    const indices: number[] = [];
    const innerColor = new THREE.Color('#6c735e');
    const ridgeColor = new THREE.Color('#737769');
    const farColor = new THREE.Color('#8d9286');

    for (let i = 0; i <= segments; i += 1) {
      const angle = (i / segments) * Math.PI * 2;
      const directionX = Math.cos(angle);
      const directionZ = Math.sin(angle);
      const ridgeNoise = fbm(Math.cos(angle) * 2.1 + 11, Math.sin(angle) * 2.1 - 7, 4);
      const ridgeY = 68 + ridgeNoise * 155 + Math.pow(Math.max(0, Math.sin(angle * 3.5 + 1.3)), 2) * 48;
      const points = [
        { radius: 645, y: -35 + ridgeNoise * 22, color: innerColor },
        { radius: 900 + ridgeNoise * 110, y: ridgeY, color: ridgeColor },
        { radius: 1540, y: -76, color: farColor },
      ];
      points.forEach((point) => {
        vertices.push(directionX * point.radius, point.y, directionZ * point.radius);
        colors.push(point.color.r, point.color.g, point.color.b);
      });
      if (i < segments) {
        const base = i * 3;
        const next = base + 3;
        indices.push(base, next, base + 1, base + 1, next, next + 1);
        indices.push(base + 1, next + 1, base + 2, base + 2, next + 1, next + 2);
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    const landscape = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, flatShading: true }));
    landscape.receiveShadow = true;
    this.scene.add(landscape);
  }

  private createPineCrownGeometry() {
    const profile = [
      { y: 2.4, radius: 1.1 }, { y: 3.1, radius: 3.7 }, { y: 3.9, radius: 2.7 },
      { y: 4.7, radius: 4.15 }, { y: 5.5, radius: 2.45 }, { y: 6.35, radius: 3.85 },
      { y: 7.15, radius: 2.15 }, { y: 8.05, radius: 3.45 }, { y: 8.9, radius: 1.85 },
      { y: 9.85, radius: 2.95 }, { y: 10.75, radius: 1.45 }, { y: 11.75, radius: 2.25 },
      { y: 12.7, radius: 1.05 }, { y: 13.75, radius: 1.45 }, { y: 14.9, radius: 0.08 },
    ];
    const radialSegments = 18;
    const vertices: number[] = [];
    const colors: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    const color = new THREE.Color();
    profile.forEach((ring, ringIndex) => {
      for (let segment = 0; segment <= radialSegments; segment += 1) {
        const u = segment / radialSegments;
        const angle = u * Math.PI * 2;
        const irregularity = 0.88 + Math.sin(angle * 5 + ringIndex * 1.91) * 0.07 + Math.sin(angle * 9 - ringIndex) * 0.035;
        const radius = ring.radius * irregularity;
        vertices.push(Math.cos(angle) * radius, ring.y + Math.sin(angle * 3 + ringIndex) * 0.08, Math.sin(angle) * radius);
        color.setHSL(0.285 + Math.sin(angle * 2 + ringIndex) * 0.018, 0.22 + (ringIndex % 3) * 0.025, 0.27 + u * 0.045 + (ringIndex % 2) * 0.035);
        colors.push(color.r, color.g, color.b);
        uvs.push(u, ring.y / 15);
      }
    });
    for (let ring = 0; ring < profile.length - 1; ring += 1) {
      for (let segment = 0; segment < radialSegments; segment += 1) {
        const a = ring * (radialSegments + 1) + segment;
        const b = a + 1;
        const c = a + radialSegments + 1;
        const d = c + 1;
        indices.push(a, c, b, b, c, d);
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    return geometry;
  }

  private addVegetation() {
    const random = seededRandom(14927);
    const count = 470;
    const trunkMaterial = new THREE.MeshStandardMaterial({
      color: '#97836b',
      roughness: 0.94,
      map: this.loadTexture('./assets/textures/pine/bark-albedo.jpg', 2, 3.5, true),
      normalMap: this.loadTexture('./assets/textures/pine/bark-normal.jpg', 2, 3.5),
      roughnessMap: this.loadTexture('./assets/textures/pine/bark-roughness.jpg', 2, 3.5),
      normalScale: new THREE.Vector2(0.74, 0.74),
    });
    const foliageMaterial = new THREE.MeshPhysicalMaterial({
      color: '#a8b59f',
      vertexColors: true,
      roughness: 0.82,
      metalness: 0,
      sheen: 0.5,
      sheenColor: new THREE.Color('#7d9b72'),
      sheenRoughness: 0.92,
      flatShading: true,
    });
    const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.34, 0.63, 11.6, 10), trunkMaterial, count);
    const crowns = new THREE.InstancedMesh(this.createPineCrownGeometry(), foliageMaterial, count);
    const trunkMatrix = new THREE.Matrix4();
    const crownMatrix = new THREE.Matrix4();
    const rotation = new THREE.Quaternion();
    const scale = new THREE.Vector3();
    const up = new THREE.Vector3(0, 1, 0);
    const color = new THREE.Color();
    let placed = 0;
    let attempts = 0;

    while (placed < count && attempts < count * 20) {
      attempts += 1;
      const x = (random() - 0.5) * 970;
      const z = (random() - 0.5) * 970;
      const slope = terrainSlopeDegrees(x, z);
      const h = terrainHeight(x, z);
      const forestBand = fbm(x * 0.008 + 12, z * 0.008 - 4, 3) + random() * 0.29;
      if (slope > 29 || h < -24 || forestBand < 0.53) continue;
      const size = 0.68 + random() * 0.66;
      rotation.setFromAxisAngle(up, random() * Math.PI * 2);
      scale.set(size * (0.88 + random() * 0.17), size, size * (0.88 + random() * 0.17));
      trunkMatrix.compose(new THREE.Vector3(x, h + 5.8 * size, z), rotation, scale);
      crownMatrix.compose(new THREE.Vector3(x, h, z), rotation, scale);
      trunks.setMatrixAt(placed, trunkMatrix);
      crowns.setMatrixAt(placed, crownMatrix);
      trunks.setColorAt(placed, color.setHSL(0.08, 0.12, 0.72 + random() * 0.18));
      crowns.setColorAt(placed, color.setHSL(0.28 + random() * 0.035, 0.1 + random() * 0.08, 0.76 + random() * 0.17));
      placed += 1;
    }
    [trunks, crowns].forEach((mesh) => {
      mesh.count = placed;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      this.scene.add(mesh);
    });

    this.addGroundCover();
  }

  private addGroundCover() {
    const random = seededRandom(61037);
    const grassCount = 1900;
    const grass = new THREE.InstancedMesh(
      new THREE.ConeGeometry(0.18, 1.15, 4),
      new THREE.MeshStandardMaterial({ color: '#70805a', roughness: 0.98, side: THREE.DoubleSide }),
      grassCount,
    );
    const matrix = new THREE.Matrix4();
    const quaternion = new THREE.Quaternion();
    const scale = new THREE.Vector3();
    const up = new THREE.Vector3(0, 1, 0);
    const color = new THREE.Color();
    let placed = 0;
    let attempts = 0;
    while (placed < grassCount && attempts < grassCount * 6) {
      attempts += 1;
      const x = (random() - 0.5) * 990;
      const z = (random() - 0.5) * 990;
      const h = terrainHeight(x, z);
      if (terrainSlopeDegrees(x, z) > 33 || h > 90 || h < -30) continue;
      const size = 0.55 + random() * 1.65;
      quaternion.setFromAxisAngle(up, random() * Math.PI * 2);
      scale.set(0.65 + random() * 0.8, size, 0.65 + random() * 0.8);
      matrix.compose(new THREE.Vector3(x, h + size * 0.55, z), quaternion, scale);
      grass.setMatrixAt(placed, matrix);
      grass.setColorAt(placed, color.setHSL(0.19 + random() * 0.08, 0.22 + random() * 0.16, 0.31 + random() * 0.16));
      placed += 1;
    }
    grass.count = placed;
    grass.receiveShadow = true;
    grass.instanceMatrix.needsUpdate = true;
    if (grass.instanceColor) grass.instanceColor.needsUpdate = true;
    this.scene.add(grass);

    const bushCount = 260;
    const bushes = new THREE.InstancedMesh(
      new THREE.IcosahedronGeometry(1.1, 1),
      new THREE.MeshStandardMaterial({ color: '#4f6244', roughness: 0.95, flatShading: true }),
      bushCount,
    );
    for (let i = 0; i < bushCount; i += 1) {
      const x = (random() - 0.5) * 960;
      const z = (random() - 0.5) * 960;
      const h = terrainHeight(x, z);
      quaternion.setFromAxisAngle(up, random() * Math.PI * 2);
      scale.set(0.65 + random() * 1.25, 0.55 + random() * 0.9, 0.65 + random() * 1.25);
      matrix.compose(new THREE.Vector3(x, h + 0.72, z), quaternion, scale);
      bushes.setMatrixAt(i, matrix);
      bushes.setColorAt(i, color.setHSL(0.24 + random() * 0.08, 0.2 + random() * 0.16, 0.25 + random() * 0.12));
    }
    bushes.castShadow = true;
    bushes.receiveShadow = true;
    if (bushes.instanceColor) bushes.instanceColor.needsUpdate = true;
    this.scene.add(bushes);
  }

  private addRocks() {
    const random = seededRandom(8321);
    const material = new THREE.MeshStandardMaterial({
      color: '#887f70',
      roughness: 0.92,
      metalness: 0,
      map: this.loadTexture('./assets/textures/terrain/albedo.jpg', 1.5, 1.5, true),
      normalMap: this.loadTexture('./assets/textures/terrain/normal.jpg', 1.5, 1.5),
      normalScale: new THREE.Vector2(0.72, 0.72),
    });
    const smallCount = 112;
    const largeCount = 58;
    const small = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1.65, 0), material, smallCount);
    const large = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(3.2, 1), material, largeCount);
    const matrix = new THREE.Matrix4();
    const quaternion = new THREE.Quaternion();
    const scale = new THREE.Vector3();
    const color = new THREE.Color();

    [small, large].forEach((mesh, groupIndex) => {
      for (let i = 0; i < mesh.count; i += 1) {
        const x = (random() - 0.5) * 970;
        const z = (random() - 0.5) * 970;
        const y = terrainHeight(x, z);
        quaternion.setFromEuler(new THREE.Euler(random() * 0.7, random() * Math.PI, random() * 0.7));
        const base = groupIndex === 0 ? 0.6 : 0.7;
        const sx = base + random() * (groupIndex === 0 ? 1.2 : 1.0);
        const sy = 0.35 + random() * (groupIndex === 0 ? 0.65 : 0.75);
        const sz = base + random() * (groupIndex === 0 ? 1.35 : 1.1);
        scale.set(sx, sy, sz);
        const radius = groupIndex === 0 ? 1.65 : 3.2;
        matrix.compose(new THREE.Vector3(x, y + radius * sy * 0.72, z), quaternion, scale);
        mesh.setMatrixAt(i, matrix);
        mesh.setColorAt(i, color.setHSL(0.1, 0.08 + random() * 0.08, 0.42 + random() * 0.16));
      }
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      this.scene.add(mesh);
    });
  }

  private createRibbon(points: THREE.Vector3[], halfWidth: number, yOffset: number, material: THREE.Material, centerOffset = 0) {
    const vertices: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    let cumulative = 0;
    points.forEach((point, index) => {
      const previous = points[Math.max(0, index - 1)];
      const next = points[Math.min(points.length - 1, index + 1)];
      const dx = next.x - previous.x;
      const dz = next.z - previous.z;
      const length = Math.hypot(dx, dz) || 1;
      const nx = -dz / length;
      const nz = dx / length;
      if (index > 0) cumulative += Math.hypot(point.x - points[index - 1].x, point.z - points[index - 1].z);
      for (const side of [-1, 1]) {
        const x = point.x + nx * (centerOffset + halfWidth * side);
        const z = point.z + nz * (centerOffset + halfWidth * side);
        vertices.push(x, terrainHeight(x, z) + yOffset, z);
        uvs.push(side < 0 ? 0 : 1, cumulative / 5.5);
      }
      if (index < points.length - 1) {
        const base = index * 2;
        indices.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
      }
    });
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    const ribbon = new THREE.Mesh(geometry, material);
    ribbon.receiveShadow = true;
    this.scene.add(ribbon);
    return ribbon;
  }

  private addTrail() {
    const controlPoints = [
      new THREE.Vector3(-480, 0, 365), new THREE.Vector3(-330, 0, 300), new THREE.Vector3(-155, 0, 205),
      new THREE.Vector3(-35, 0, 80), new THREE.Vector3(95, 0, -85), new THREE.Vector3(285, 0, -250), new THREE.Vector3(470, 0, -335),
    ];
    controlPoints.forEach((point) => { point.y = terrainHeight(point.x, point.z); });
    const curve = new THREE.CatmullRomCurve3(controlPoints, false, 'centripetal');
    const points = curve.getPoints(180).map((point) => new THREE.Vector3(point.x, terrainHeight(point.x, point.z), point.z));
    const trailMaterial = new THREE.MeshStandardMaterial({
      color: '#d2c1a3',
      roughness: 0.98,
      metalness: 0,
      map: this.loadTexture('./assets/textures/trail/albedo.jpg', 1, 1, true),
      normalMap: this.loadTexture('./assets/textures/trail/normal.jpg', 1, 1),
      roughnessMap: this.loadTexture('./assets/textures/trail/roughness.jpg', 1, 1),
      normalScale: new THREE.Vector2(0.82, 0.82),
    });
    this.createRibbon(points, 3.4, 0.18, trailMaterial);
    const rutMaterial = new THREE.MeshStandardMaterial({ color: '#5c5142', roughness: 1 });
    this.createRibbon(points, 0.11, 0.205, rutMaterial, -1.2);
    this.createRibbon(points, 0.11, 0.205, rutMaterial, 1.2);
    const edgeMaterial = new THREE.MeshStandardMaterial({ color: '#786b56', roughness: 1 });
    this.createRibbon(points, 0.1, 0.19, edgeMaterial, -3.25);
    this.createRibbon(points, 0.1, 0.19, edgeMaterial, 3.25);
  }

  private addLandmarks() {
    const group = new THREE.Group();
    const x = 92;
    const z = -88;
    const base = terrainHeight(x, z);
    const stone = new THREE.MeshStandardMaterial({
      color: '#a79d88',
      roughness: 0.93,
      map: this.loadTexture('./assets/textures/terrain/albedo.jpg', 2.2, 2.2, true),
      normalMap: this.loadTexture('./assets/textures/terrain/normal.jpg', 2.2, 2.2),
      normalScale: new THREE.Vector2(0.6, 0.6),
    });
    const tower = new THREE.Mesh(new THREE.CylinderGeometry(5.5, 7.5, 22, 14), stone);
    tower.position.set(x, base + 11, z);
    tower.castShadow = true;
    tower.receiveShadow = true;
    const roof = new THREE.Mesh(new THREE.ConeGeometry(7.8, 5.2, 14), new THREE.MeshStandardMaterial({ color: '#4b3b2e', roughness: 0.9 }));
    roof.position.set(x, base + 24.6, z);
    roof.castShadow = true;
    group.add(tower, roof);

    const windowMaterial = new THREE.MeshStandardMaterial({ color: '#171b18', roughness: 0.38, metalness: 0.15 });
    for (let i = 0; i < 4; i += 1) {
      const angle = i * Math.PI / 2;
      const windowMesh = new THREE.Mesh(new THREE.BoxGeometry(1.5, 2.5, 0.35), windowMaterial);
      windowMesh.position.set(x + Math.sin(angle) * 5.55, base + 14.5, z + Math.cos(angle) * 5.55);
      windowMesh.rotation.y = angle;
      group.add(windowMesh);
    }

    const mastX = -190;
    const mastZ = -315;
    const mastBase = terrainHeight(mastX, mastZ);
    const metal = new THREE.MeshStandardMaterial({ color: '#6d7473', metalness: 0.72, roughness: 0.38 });
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.56, 44, 10), metal);
    mast.position.set(mastX, mastBase + 22, mastZ);
    mast.castShadow = true;
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.82, 16, 12), new THREE.MeshStandardMaterial({ color: '#d35339', emissive: '#b32f20', emissiveIntensity: 2.2 }));
    beacon.position.set(mastX, mastBase + 44, mastZ);
    const beaconLight = new THREE.PointLight('#ff593e', 8, 75, 2);
    beaconLight.position.copy(beacon.position);
    group.add(mast, beacon, beaconLight);
    this.scene.add(group);
  }

  private bindEvents() {
    window.addEventListener('keydown', this.handleKeyDown, { passive: false });
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleWindowBlur);
    document.addEventListener('mousemove', this.handleMouseMove);
    document.addEventListener('pointerlockchange', this.handlePointerLockChange);
    this.canvas.addEventListener('click', this.requestPointerLock);
  }

  private handleKeyDown = (event: KeyboardEvent) => {
    const movementKeys = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'ShiftLeft', 'ShiftRight'];
    if (movementKeys.includes(event.code)) {
      event.preventDefault();
      this.keys.add(event.code);
    }
  };

  private handleKeyUp = (event: KeyboardEvent) => {
    this.keys.delete(event.code);
  };

  private handleWindowBlur = () => {
    this.keys.clear();
    this.velocity.set(0, 0);
  };

  private requestPointerLock = () => {
    if (this.mode !== 'play' || this.paused || document.pointerLockElement === this.canvas) return;
    this.canvas.focus();
    try {
      const request = this.canvas.requestPointerLock() as unknown as Promise<void> | undefined;
      request?.catch?.(() => undefined);
    } catch {
      this.mouseLookActive = false;
    }
  };

  private handlePointerLockChange = () => {
    this.mouseLookActive = document.pointerLockElement === this.canvas;
    this.emitTelemetry(performance.now(), true);
  };

  private handleMouseMove = (event: MouseEvent) => {
    if (this.mode === 'play' && this.mouseLookActive && !this.paused) {
      this.heading = (this.heading + event.movementX * 0.105 + 360) % 360;
      this.pitch = THREE.MathUtils.clamp(this.pitch - event.movementY * 0.085, -58, 64);
    }
  };

  private resize() {
    const width = Math.max(1, this.canvas.clientWidth);
    const height = Math.max(1, this.canvas.clientHeight);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
    this.composer.setSize(width, height);
  }

  private updateMovement(delta: number) {
    const leftTurn = this.keys.has('ArrowLeft');
    const rightTurn = this.keys.has('ArrowRight');
    const forwardInput = Number(this.keys.has('KeyW') || this.keys.has('ArrowUp')) - Number(this.keys.has('KeyS') || this.keys.has('ArrowDown'));
    const strafeInput = Number(this.keys.has('KeyD')) - Number(this.keys.has('KeyA'));
    const running = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
    const turnDirection = Number(rightTurn) - Number(leftTurn);
    this.heading = (this.heading + turnDirection * delta * 76 + 360) % 360;
    this.slopeBlocked = false;

    const inputLength = Math.hypot(forwardInput, strafeInput);
    const radians = THREE.MathUtils.degToRad(this.heading);
    if (inputLength > 0) {
      const normalizedForward = forwardInput / Math.max(1, inputLength);
      const normalizedStrafe = strafeInput / Math.max(1, inputLength);
      const backwardFactor = normalizedForward < -0.1 ? 0.68 : 1;
      const speed = (running ? 10.8 : 5.7) * backwardFactor;
      const targetX = (Math.sin(radians) * normalizedForward + Math.cos(radians) * normalizedStrafe) * speed;
      const targetZ = (-Math.cos(radians) * normalizedForward + Math.sin(radians) * normalizedStrafe) * speed;
      const acceleration = 1 - Math.exp(-delta * 11);
      this.velocity.lerp(new THREE.Vector2(targetX, targetZ), acceleration);
    } else {
      this.velocity.multiplyScalar(Math.exp(-delta * 13));
    }

    const travelX = this.velocity.x * delta;
    const travelZ = this.velocity.y * delta;
    const travelLength = Math.hypot(travelX, travelZ);
    if (travelLength > 0.0005) {
      const candidate = clampToWorld({ x: this.position.x + travelX, z: this.position.z + travelZ });
      const rise = terrainHeight(candidate.x, candidate.z) - terrainHeight(this.position.x, this.position.z);
      const travel = Math.max(0.001, distanceBetween(this.position, candidate));
      const approachSlope = Math.atan(Math.abs(rise) / travel) * 180 / Math.PI;
      const localSlope = terrainSlopeDegrees(candidate.x, candidate.z);
      if (approachSlope <= 39 && localSlope <= 43) {
        const moved = distanceBetween(this.position, candidate);
        this.position = candidate;
        this.distanceWalked += moved;
        this.walkPhase += moved * (running ? 2.35 : 1.92);
        if (distanceBetween(this.path[this.path.length - 1], candidate) >= 3) {
          this.path.push({ ...candidate });
          this.onPathUpdate?.([...this.path]);
        }
      } else {
        this.slopeBlocked = true;
        this.velocity.multiplyScalar(0.12);
      }
    }

    const movingSpeed = this.velocity.length();
    const bobStrength = movingSpeed > 0.3 && !this.reducedMotion ? (running ? 0.065 : 0.038) : 0;
    const bob = Math.sin(this.walkPhase) * bobStrength;
    const sway = Math.cos(this.walkPhase * 0.5) * bobStrength * 0.45;
    const eyeHeight = terrainHeight(this.position.x, this.position.z) + 1.72 + bob;
    const pitchRadians = THREE.MathUtils.degToRad(this.pitch);
    const cosPitch = Math.cos(pitchRadians);
    const direction = new THREE.Vector3(
      Math.sin(radians) * cosPitch,
      Math.sin(pitchRadians),
      -Math.cos(radians) * cosPitch,
    );
    this.camera.position.set(this.position.x + Math.cos(radians) * sway, eyeHeight, this.position.z + Math.sin(radians) * sway);
    this.camera.lookAt(this.camera.position.clone().add(direction.multiplyScalar(120)));
    const targetFov = running && inputLength > 0 ? 64 : 61;
    this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, targetFov, 1 - Math.exp(-delta * 5));
    this.camera.updateProjectionMatrix();
    this.elapsedSeconds += delta;
  }

  private updatePreview(elapsed: number) {
    const speed = this.reducedMotion ? 0.012 : 0.031;
    const angle = elapsed * speed + 0.72;
    const radius = 345;
    const x = Math.sin(angle) * radius - 15;
    const z = Math.cos(angle) * radius + 15;
    const y = terrainHeight(x, z) + 112;
    this.camera.position.set(x, y, z);
    this.camera.lookAt(0, 25, -35);
  }

  private emitTelemetry(now: number, force = false) {
    if (!this.onTelemetry || (!force && now - this.lastTelemetryAt < 100)) return;
    this.lastTelemetryAt = now;
    const hasMovementInput = this.keys.has('KeyW') || this.keys.has('KeyA') || this.keys.has('KeyS') || this.keys.has('KeyD') || this.keys.has('ArrowUp') || this.keys.has('ArrowDown');
    this.onTelemetry({
      position: { ...this.position },
      heading: this.heading,
      distanceWalked: this.distanceWalked,
      steps: Math.round((this.distanceWalked / 100) * this.stepsPer100m),
      elapsedSeconds: this.elapsedSeconds,
      isRunning: hasMovementInput && (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight')),
      slopeBlocked: this.slopeBlocked,
      mouseLookActive: this.mouseLookActive,
    });
  }

  private animate = () => {
    this.frameId = requestAnimationFrame(this.animate);
    const delta = Math.min(this.clock.getDelta(), 0.05);
    const elapsed = this.clock.elapsedTime;
    if (this.mode === 'preview') this.updatePreview(elapsed);
    else if (!this.paused) this.updateMovement(delta);
    this.emitTelemetry(performance.now());
    this.composer.render();
  };

  setPaused(paused: boolean) {
    this.paused = paused;
    if (paused) {
      this.velocity.set(0, 0);
      if (document.pointerLockElement === this.canvas) document.exitPointerLock?.();
    }
  }

  setStepsPer100m(value: number) {
    this.stepsPer100m = value;
  }

  setReducedMotion(value: boolean) {
    this.reducedMotion = value;
  }

  dispose() {
    cancelAnimationFrame(this.frameId);
    this.resizeObserver.disconnect();
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleWindowBlur);
    document.removeEventListener('mousemove', this.handleMouseMove);
    document.removeEventListener('pointerlockchange', this.handlePointerLockChange);
    this.canvas.removeEventListener('click', this.requestPointerLock);
    if (document.pointerLockElement === this.canvas) document.exitPointerLock?.();
    this.scene.traverse((object) => {
      if (object instanceof THREE.Mesh) {
        object.geometry.dispose();
        const materials = Array.isArray(object.material) ? object.material : [object.material];
        materials.forEach((material) => material.dispose());
      }
    });
    this.textures.forEach((texture) => texture.dispose());
    this.gtaoPass.dispose();
    this.composer.dispose();
    this.renderer.dispose();
  }
}
