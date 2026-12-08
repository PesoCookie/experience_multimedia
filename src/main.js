import * as THREE from 'three';
import './style.css';

const canvas = document.querySelector('#scene');
const stage = document.querySelector('.stage');
const cameraPreview = document.querySelector('#camera-preview');
const cameraToggle = document.querySelector('#camera-toggle');
const cameraButtonLabel = document.querySelector('#camera-button-label');
const cameraStatus = document.querySelector('#camera-status');
const cameraPlaceholder = document.querySelector('#camera-placeholder');
const cameraIndicator = document.querySelector('#camera-indicator');
const cameraLabel = document.querySelector('#camera-label');
const sceneStatus = document.querySelector('#scene-status');
const sensitivityInput = document.querySelector('#sensitivity');
const sensitivityValue = document.querySelector('#sensitivity-value');
const motionValue = document.querySelector('#motion-value');
const motionMeterFill = document.querySelector('#motion-meter-fill');
const motionCaption = document.querySelector('#motion-caption');
const resetButton = document.querySelector('#reset-scene');

const FRAME_WIDTH = 64;
const FRAME_HEIGHT = 48;
const FLOW_COLUMNS = 24;
const FLOW_ROWS = 18;
const PARTICLE_COUNT = 12500;
const VIEW_HALF_HEIGHT = 4.25;
const SCAN_INTERVAL = 0.1;
const lumaFrame = new Float32Array(FRAME_WIDTH * FRAME_HEIGHT);
let previousFrame;
let cameraStream;
let scanElapsed = 0;
let motionLevel = 0;
let halfWidth = VIEW_HALF_HEIGHT;
let halfHeight = VIEW_HALF_HEIGHT;
let renderer;

const flowX = new Float32Array(FLOW_COLUMNS * FLOW_ROWS);
const flowY = new Float32Array(FLOW_COLUMNS * FLOW_ROWS);
const captureCanvas = document.createElement('canvas');
captureCanvas.width = FRAME_WIDTH;
captureCanvas.height = FRAME_HEIGHT;
const captureContext = captureCanvas.getContext('2d', { willReadFrequently: true });

const scene = new THREE.Scene();
scene.background = new THREE.Color('#080b12');

const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 30);
camera.position.set(0, 0, 10);
camera.lookAt(0, 0, 0);

try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.8));
  renderer.setClearColor('#080b12');
} catch (error) {
  cameraStatus.textContent = 'WebGL est indisponible dans ce navigateur.';
  cameraToggle.disabled = true;
  sceneStatus.innerHTML = '<span class="status-dot" aria-hidden="true"></span> WEBGL INDISPONIBLE';
  throw new Error('Impossible d’initialiser WebGL.', { cause: error });
}

const positions = new Float32Array(PARTICLE_COUNT * 3);
const sizes = new Float32Array(PARTICLE_COUNT);
const phases = new Float32Array(PARTICLE_COUNT);
const velocitiesX = new Float32Array(PARTICLE_COUNT);
const velocitiesY = new Float32Array(PARTICLE_COUNT);

function randomBetween(min, max) {
  return min + Math.random() * (max - min);
}

function seedParticles() {
  for (let i = 0; i < PARTICLE_COUNT; i += 1) {
    positions[i * 3] = randomBetween(-halfWidth, halfWidth);
    positions[i * 3 + 1] = randomBetween(-halfHeight, halfHeight);
    positions[i * 3 + 2] = randomBetween(-0.2, 0.2);
    velocitiesX[i] = randomBetween(-0.08, 0.08);
    velocitiesY[i] = randomBetween(-0.08, 0.08);
  }
}

for (let i = 0; i < PARTICLE_COUNT; i += 1) {
  sizes[i] = randomBetween(1.2, 3.8);
  phases[i] = Math.random();
}
seedParticles();

const particleGeometry = new THREE.BufferGeometry();
particleGeometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
particleGeometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
particleGeometry.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));

const particleMaterial = new THREE.ShaderMaterial({
  uniforms: {
    uTime: { value: 0 },
    uPixelRatio: { value: renderer.getPixelRatio() },
    uEnergy: { value: 0 },
  },
  vertexShader: `
    attribute float aSize;
    attribute float aPhase;
    uniform float uTime;
    uniform float uPixelRatio;
    uniform float uEnergy;
    varying float vColor;
    varying float vAlpha;
    void main() {
      vec4 viewPosition = modelViewMatrix * vec4(position, 1.0);
      gl_Position = projectionMatrix * viewPosition;
      float shimmer = 0.82 + 0.18 * sin(uTime * 1.7 + aPhase * 22.0);
      gl_PointSize = aSize * uPixelRatio * shimmer * (1.0 + uEnergy * 0.45);
      vColor = fract(aPhase + position.x * 0.035 + uTime * 0.018);
      vAlpha = 0.34 + 0.3 * shimmer;
    }
  `,
  fragmentShader: `
    varying float vColor;
    varying float vAlpha;
    void main() {
      float radius = length(gl_PointCoord - vec2(0.5));
      float glow = 1.0 - smoothstep(0.04, 0.5, radius);
      vec3 aqua = vec3(0.31, 0.91, 0.79);
      vec3 violet = vec3(0.49, 0.46, 1.0);
      vec3 color = mix(aqua, violet, smoothstep(0.15, 0.9, vColor));
      gl_FragColor = vec4(color, glow * vAlpha);
    }
  `,
  transparent: true,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
});

const particles = new THREE.Points(particleGeometry, particleMaterial);
particles.frustumCulled = false;
scene.add(particles);

function resize() {
  const { width, height } = stage.getBoundingClientRect();
  if (!width || !height) return;
  halfHeight = VIEW_HALF_HEIGHT;
  halfWidth = halfHeight * (width / height);
  camera.left = -halfWidth;
  camera.right = halfWidth;
  camera.top = halfHeight;
  camera.bottom = -halfHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(width, height, false);
  particleMaterial.uniforms.uPixelRatio.value = renderer.getPixelRatio();
}

function setCameraActive(active) {
  cameraPlaceholder.classList.toggle('is-hidden', active);
  cameraPreview.classList.toggle('is-visible', active);
  cameraIndicator.classList.toggle('is-active', active);
  cameraLabel.textContent = active ? 'CAPTURE EN DIRECT' : 'CAMÉRA DÉSACTIVÉE';
  cameraButtonLabel.textContent = active ? 'Désactiver la caméra' : 'Activer la caméra';
  cameraToggle.classList.toggle('is-active', active);
  sceneStatus.classList.toggle('is-live', active);
  sceneStatus.innerHTML = `<span class="status-dot" aria-hidden="true"></span> ${active ? 'CAPTURE LOCALE' : 'CHAMP EN VEILLE'}`;
}

function stopCamera() {
  if (cameraStream) {
    for (const track of cameraStream.getTracks()) track.stop();
    cameraStream = undefined;
  }
  cameraPreview.pause();
  cameraPreview.srcObject = null;
  previousFrame = undefined;
  motionLevel = 0;
  flowX.fill(0);
  flowY.fill(0);
  cameraStatus.textContent = 'Caméra arrêtée. Ton image n’a pas été enregistrée.';
  motionCaption.textContent = 'FLUX PARTICULAIRE — EN ATTENTE DE MOUVEMENT';
  motionValue.textContent = '00';
  motionMeterFill.style.transform = 'scaleX(0)';
  setCameraActive(false);
}

async function startCamera() {
  if (!navigator.mediaDevices?.getUserMedia) {
    cameraStatus.textContent = 'La caméra nécessite HTTPS ou une adresse locale (localhost).';
    return;
  }

  cameraToggle.disabled = true;
  cameraStatus.textContent = 'En attente de l’autorisation caméra…';
  try {
    cameraStream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: {
        facingMode: 'user',
        width: { ideal: 640 },
        height: { ideal: 480 },
      },
    });
    cameraStream.getVideoTracks()[0]?.addEventListener('ended', () => {
      if (cameraStream) {
        stopCamera();
        cameraStatus.textContent = 'La caméra a été interrompue.';
      }
    }, { once: true });
    cameraPreview.srcObject = cameraStream;
    await cameraPreview.play();
    previousFrame = undefined;
    setCameraActive(true);
    cameraStatus.textContent = 'Bouge doucement devant l’objectif pour créer un courant.';
    motionCaption.textContent = 'FLUX PARTICULAIRE — MOUVEMENT EN DIRECT';
  } catch (error) {
    if (cameraStream) {
      for (const track of cameraStream.getTracks()) track.stop();
      cameraStream = undefined;
    }
    cameraPreview.srcObject = null;
    const messages = {
      NotAllowedError: 'Autorisation refusée. Tu peux l’activer dans les réglages du navigateur.',
      NotFoundError: 'Aucune caméra n’a été détectée sur cet appareil.',
      NotReadableError: 'La caméra est déjà utilisée par une autre application.',
    };
    cameraStatus.textContent = messages[error.name] || 'La caméra n’a pas pu démarrer. Vérifie ses réglages.';
    setCameraActive(false);
  } finally {
    cameraToggle.disabled = false;
  }
}

function readLuminanceFrame() {
  if (!cameraStream || cameraPreview.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) return false;
  captureContext.drawImage(cameraPreview, 0, 0, FRAME_WIDTH, FRAME_HEIGHT);
  const { data } = captureContext.getImageData(0, 0, FRAME_WIDTH, FRAME_HEIGHT);
  for (let i = 0, pixel = 0; i < lumaFrame.length; i += 1, pixel += 4) {
    lumaFrame[i] = (data[pixel] * 0.2126 + data[pixel + 1] * 0.7152 + data[pixel + 2] * 0.0722) / 255;
  }
  return true;
}

function estimateMotion(deltaTime) {
  if (!previousFrame) {
    previousFrame = lumaFrame.slice();
    return;
  }

  const sensitivity = Number(sensitivityInput.value) / 1000;
  const pixelStepX = (FRAME_WIDTH - 6) / (FLOW_COLUMNS - 1);
  const pixelStepY = (FRAME_HEIGHT - 6) / (FLOW_ROWS - 1);
  const worldPerPixelX = (halfWidth * 2) / FRAME_WIDTH;
  const worldPerPixelY = (halfHeight * 2) / FRAME_HEIGHT;
  let totalStrength = 0;

  for (let gy = 0; gy < FLOW_ROWS; gy += 1) {
    for (let gx = 0; gx < FLOW_COLUMNS; gx += 1) {
      const x = 3 + Math.round(gx * pixelStepX);
      const y = 3 + Math.round(gy * pixelStepY);
      let xx = 0;
      let xy = 0;
      let yy = 0;
      let xt = 0;
      let yt = 0;
      let temporalChange = 0;
      let samples = 0;

      for (let oy = -2; oy <= 2; oy += 1) {
        for (let ox = -2; ox <= 2; ox += 1) {
          const index = (y + oy) * FRAME_WIDTH + x + ox;
          const right = index + 1;
          const left = index - 1;
          const below = index + FRAME_WIDTH;
          const above = index - FRAME_WIDTH;
          const gxValue =
            (lumaFrame[right] - lumaFrame[left] + previousFrame[right] - previousFrame[left]) * 0.25;
          const gyValue =
            (lumaFrame[below] - lumaFrame[above] + previousFrame[below] - previousFrame[above]) * 0.25;
          const timeValue = lumaFrame[index] - previousFrame[index];
          xx += gxValue * gxValue;
          xy += gxValue * gyValue;
          yy += gyValue * gyValue;
          xt += gxValue * timeValue;
          yt += gyValue * timeValue;
          temporalChange += Math.abs(timeValue);
          samples += 1;
        }
      }

      const fieldIndex = gy * FLOW_COLUMNS + gx;
      const averageChange = temporalChange / samples;
      const determinant = xx * yy - xy * xy;
      let targetX = 0;
      let targetY = 0;
      let strength = 0;

      if (averageChange > sensitivity && determinant > 0.000002) {
        const u = THREE.MathUtils.clamp((-yy * xt + xy * yt) / determinant, -4, 4);
        const v = THREE.MathUtils.clamp((xy * xt - xx * yt) / determinant, -4, 4);
        const speed = Math.hypot(u, v);
        strength = THREE.MathUtils.clamp((averageChange - sensitivity) / (sensitivity * 3), 0, 1);
        if (speed > 0.18) {
          const interval = Math.max(deltaTime, 0.06);
          targetX = (u * worldPerPixelX * strength * 0.8) / interval;
          targetY = (-v * worldPerPixelY * strength * 0.8) / interval;
          totalStrength += strength;
        }
      }

      flowX[fieldIndex] = THREE.MathUtils.lerp(flowX[fieldIndex], targetX, 0.42);
      flowY[fieldIndex] = THREE.MathUtils.lerp(flowY[fieldIndex], targetY, 0.42);
    }
  }

  previousFrame.set(lumaFrame);
  motionLevel = THREE.MathUtils.lerp(motionLevel, Math.min(1, totalStrength / 20), 0.35);
  const level = Math.round(motionLevel * 100);
  motionValue.textContent = String(level).padStart(2, '0');
  motionMeterFill.style.transform = `scaleX(${motionLevel})`;
  if (level > 8) motionCaption.textContent = 'FLUX PARTICULAIRE — COURANT ACTIVÉ';
  else motionCaption.textContent = 'FLUX PARTICULAIRE — EN ATTENTE DE MOUVEMENT';
}

const sampledFlow = new Float32Array(2);
function sampleFlow(x, y) {
  const normalizedX = THREE.MathUtils.clamp((x + halfWidth) / (halfWidth * 2), 0, 1);
  const normalizedY = THREE.MathUtils.clamp((halfHeight - y) / (halfHeight * 2), 0, 1);
  const gridX = normalizedX * (FLOW_COLUMNS - 1);
  const gridY = normalizedY * (FLOW_ROWS - 1);
  const x0 = Math.floor(gridX);
  const y0 = Math.floor(gridY);
  const x1 = Math.min(x0 + 1, FLOW_COLUMNS - 1);
  const y1 = Math.min(y0 + 1, FLOW_ROWS - 1);
  const tx = gridX - x0;
  const ty = gridY - y0;
  const topLeft = y0 * FLOW_COLUMNS + x0;
  const topRight = y0 * FLOW_COLUMNS + x1;
  const bottomLeft = y1 * FLOW_COLUMNS + x0;
  const bottomRight = y1 * FLOW_COLUMNS + x1;
  const topX = THREE.MathUtils.lerp(flowX[topLeft], flowX[topRight], tx);
  const bottomX = THREE.MathUtils.lerp(flowX[bottomLeft], flowX[bottomRight], tx);
  const topY = THREE.MathUtils.lerp(flowY[topLeft], flowY[topRight], tx);
  const bottomY = THREE.MathUtils.lerp(flowY[bottomLeft], flowY[bottomRight], tx);
  sampledFlow[0] = THREE.MathUtils.lerp(topX, bottomX, ty);
  sampledFlow[1] = THREE.MathUtils.lerp(topY, bottomY, ty);
  return sampledFlow;
}

function updateParticles(deltaTime, elapsed) {
  const drag = Math.exp(-deltaTime * 0.82);
  for (let i = 0; i < PARTICLE_COUNT; i += 1) {
    const index = i * 3;
    let x = positions[index];
    let y = positions[index + 1];
    sampleFlow(x, y);
    const inputX = sampledFlow[0];
    const inputY = sampledFlow[1];
    const curl = Math.sin(y * 0.8 + elapsed * 0.22 + phases[i] * 4) * 0.1;
    velocitiesX[i] = (velocitiesX[i] + (inputX + curl) * deltaTime * 1.45) * drag;
    velocitiesY[i] = (velocitiesY[i] + (inputY + Math.cos(x * 0.55 - elapsed * 0.2) * 0.08) * deltaTime * 1.45) * drag;
    x += velocitiesX[i] * deltaTime;
    y += velocitiesY[i] * deltaTime;

    if (x < -halfWidth) x = halfWidth;
    else if (x > halfWidth) x = -halfWidth;
    if (y < -halfHeight) y = halfHeight;
    else if (y > halfHeight) y = -halfHeight;
    positions[index] = x;
    positions[index + 1] = y;
  }
  particleGeometry.attributes.position.needsUpdate = true;
  particleMaterial.uniforms.uTime.value = elapsed;
  particleMaterial.uniforms.uEnergy.value = motionLevel;
}

cameraToggle.addEventListener('click', () => {
  if (cameraStream) stopCamera();
  else startCamera();
});

sensitivityInput.addEventListener('input', () => {
  sensitivityValue.textContent = sensitivityInput.value;
});

resetButton.addEventListener('click', () => {
  seedParticles();
  particleGeometry.attributes.position.needsUpdate = true;
  flowX.fill(0);
  flowY.fill(0);
  motionLevel = 0;
  motionValue.textContent = '00';
  motionMeterFill.style.transform = 'scaleX(0)';
  motionCaption.textContent = cameraStream
    ? 'FLUX PARTICULAIRE — MOUVEMENT EN DIRECT'
    : 'FLUX PARTICULAIRE — EN ATTENTE DE MOUVEMENT';
});

window.addEventListener('beforeunload', stopCamera);
window.addEventListener('resize', resize);
resize();

let previousTime = performance.now();
function animate(now) {
  const deltaTime = Math.min((now - previousTime) / 1000, 0.04);
  previousTime = now;
  const elapsed = now / 1000;
  scanElapsed += deltaTime;

  if (cameraStream && scanElapsed >= SCAN_INTERVAL) {
    const sampleDelta = scanElapsed;
    scanElapsed = 0;
    if (readLuminanceFrame()) {
      estimateMotion(sampleDelta);
    }
  }

  updateParticles(deltaTime, elapsed);
  renderer.render(scene, camera);
  requestAnimationFrame(animate);
}

requestAnimationFrame(animate);
