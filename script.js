import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

const copper = 0x8b5cf6;
const warmWhite = 0xe9e5ff;
const sceneInstances = [];
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

// Adiciona controles independentes de zoom às tabelas responsivas do relatório.
function initializeTableZoom() {
  const template = document.querySelector("#table-zoom-controls");
  if (!(template instanceof HTMLTemplateElement)) {
    throw new Error("O template de controles de zoom das tabelas não foi encontrado.");
  }

  document.querySelectorAll(".table-scroll table").forEach((table, index) => {
    const toolbar = template.content.firstElementChild.cloneNode(true);
    const tableId = table.id || `data-table-${index + 1}`;
    table.id = tableId;
    toolbar.setAttribute("aria-label", `Controles de zoom da tabela ${index + 1}`);

    const decreaseButton = toolbar.querySelector('[data-zoom-step="-1"]');
    const resetButton = toolbar.querySelector("[data-zoom-reset]");
    const increaseButton = toolbar.querySelector('[data-zoom-step="1"]');
    [decreaseButton, resetButton, increaseButton].forEach((button) => {
      button.setAttribute("aria-controls", tableId);
    });

    let zoom = 100;
    const updateZoom = () => {
      table.style.setProperty("--table-font-size", `${0.95 * zoom / 100}rem`);
      table.style.setProperty("--table-cell-padding", `${12 * zoom / 100}px ${14 * zoom / 100}px`);
      resetButton.textContent = `${zoom}%`;
      resetButton.setAttribute("aria-label", `Restaurar zoom da tabela; nível atual ${zoom}%`);
      decreaseButton.disabled = zoom <= 70;
      increaseButton.disabled = zoom >= 130;
    };

    decreaseButton.addEventListener("click", () => {
      zoom = Math.max(70, zoom - 10);
      updateZoom();
    });
    resetButton.addEventListener("click", () => {
      zoom = 100;
      updateZoom();
    });
    increaseButton.addEventListener("click", () => {
      zoom = Math.min(130, zoom + 10);
      updateZoom();
    });
    updateZoom();
    table.closest(".table-scroll").before(toolbar);
  });
}

initializeTableZoom();

// Constrói a mola helicoidal e a massa, e permite alterar os parâmetros do modelo sem recriar a cena.
function createOscillator(scene, x, massKg, springConstant, amplitudeMeters, color = copper, radius = 0.14) {
  const topY = 1.72;
  const massHeight = 0.34;
  const massWidth = 0.58;
  const turns = 11;
  const segments = 220;
  const tubeSegments = 10;
  const tubeRadius = 0.018;
  const springPositions = new Float32Array((segments + 1) * (tubeSegments + 1) * 3);
  const springIndices = [];
  for (let segment = 0; segment < segments; segment += 1) {
    for (let tubeSegment = 0; tubeSegment < tubeSegments; tubeSegment += 1) {
      const current = segment * (tubeSegments + 1) + tubeSegment;
      const next = current + tubeSegments + 1;
      springIndices.push(current, current + 1, next, current + 1, next + 1, next);
    }
  }
  const springGeometry = new THREE.BufferGeometry();
  springGeometry.setAttribute("position", new THREE.BufferAttribute(springPositions, 3));
  springGeometry.setIndex(springIndices);
  const springTint = new THREE.Color(0xd8cbff).lerp(new THREE.Color(color), 0.18);
  const springMaterial = new THREE.MeshPhysicalMaterial({
    color: springTint,
    metalness: 0.88,
    roughness: 0.19,
    clearcoat: 0.8,
    clearcoatRoughness: 0.16,
    emissive: 0x1a0b32,
    emissiveIntensity: 0.28,
  });
  const spring = new THREE.Mesh(springGeometry, springMaterial);
  spring.castShadow = true;
  spring.receiveShadow = true;
  scene.add(spring);

  const massShape = new THREE.Shape();
  const corner = 0.055;
  massShape.moveTo(-massWidth / 2 + corner, -massHeight / 2);
  massShape.lineTo(massWidth / 2 - corner, -massHeight / 2);
  massShape.quadraticCurveTo(massWidth / 2, -massHeight / 2, massWidth / 2, -massHeight / 2 + corner);
  massShape.lineTo(massWidth / 2, massHeight / 2 - corner);
  massShape.quadraticCurveTo(massWidth / 2, massHeight / 2, massWidth / 2 - corner, massHeight / 2);
  massShape.lineTo(-massWidth / 2 + corner, massHeight / 2);
  massShape.quadraticCurveTo(-massWidth / 2, massHeight / 2, -massWidth / 2, massHeight / 2 - corner);
  massShape.lineTo(-massWidth / 2, -massHeight / 2 + corner);
  massShape.quadraticCurveTo(-massWidth / 2, -massHeight / 2, -massWidth / 2 + corner, -massHeight / 2);
  const massGeometry = new THREE.ExtrudeGeometry(massShape, {
    depth: 0.34,
    bevelEnabled: true,
    bevelThickness: 0.025,
    bevelSize: 0.025,
    bevelSegments: 3,
    curveSegments: 8,
  });
  massGeometry.translate(0, 0, -0.17);
  const massMaterial = new THREE.MeshPhysicalMaterial({
    color: warmWhite,
    roughness: 0.3,
    metalness: 0.32,
    clearcoat: 0.42,
    clearcoatRoughness: 0.24,
  });
  const mass = new THREE.Mesh(massGeometry, massMaterial);
  mass.position.x = x;
  mass.castShadow = true;
  mass.receiveShadow = true;
  scene.add(mass);

  const massEdge = new THREE.LineSegments(new THREE.EdgesGeometry(massGeometry), new THREE.LineBasicMaterial({ color: 0x8b5cf6 }));
  mass.add(massEdge);

  const bob = (time) => {
    const omega = Math.sqrt(springConstant / massKg);
    const equilibriumY = -0.22 - clamp((massKg * 9.81 / springConstant) * 0.035, 0, 0.62);
    const massY = equilibriumY + amplitudeMeters * 3 * Math.cos(omega * time);
    mass.position.y = massY;
    const startY = topY - 0.12;
    const endY = massY + massHeight / 2;
    for (let index = 0; index <= segments; index += 1) {
      const progress = index / segments;
      const angle = progress * Math.PI * 2 * turns;
      const springRadius = progress < 0.04 || progress > 0.96 ? radius * 0.5 : radius;
      const centerY = startY + (endY - startY) * progress;
      for (let tubeSegment = 0; tubeSegment <= tubeSegments; tubeSegment += 1) {
        const crossAngle = (tubeSegment / tubeSegments) * Math.PI * 2;
        const radialOffset = springRadius + tubeRadius * Math.cos(crossAngle);
        const vertex = index * (tubeSegments + 1) + tubeSegment;
        springGeometry.attributes.position.setXYZ(
          vertex,
          x + Math.cos(angle) * radialOffset,
          centerY + tubeRadius * Math.sin(crossAngle),
          Math.sin(angle) * radialOffset,
        );
      }
    }
    springGeometry.attributes.position.needsUpdate = true;
    springGeometry.computeVertexNormals();
    springGeometry.computeBoundingSphere();
  };

  const setParameters = (nextMassKg, nextSpringConstant, nextAmplitudeMeters) => {
    massKg = nextMassKg;
    springConstant = nextSpringConstant;
    amplitudeMeters = nextAmplitudeMeters;
  };

  return { bob, setParameters, topY, massWidth, x };
}

// Desenha o suporte fixo que serve de referência visual para cada mola.
function addRig(scene, oscillator, width = 1) {
  const { topY, massWidth, x } = oscillator;
  const rigMaterial = new THREE.MeshPhysicalMaterial({ color: 0x51466e, metalness: 0.82, roughness: 0.22, clearcoat: 0.72 });
  const beam = new THREE.Mesh(new THREE.BoxGeometry(width, 0.085, 0.15), rigMaterial);
  beam.position.set(x, topY + 0.18, 0);
  beam.castShadow = true;
  beam.receiveShadow = true;
  scene.add(beam);

  const support = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.052, 0.83, 24), rigMaterial);
  support.position.set(x - width / 2 + 0.09, topY - 0.19, 0);
  support.castShadow = true;
  scene.add(support);

  const hook = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.018, 12, 32), new THREE.MeshPhysicalMaterial({ color: copper, metalness: 0.85, roughness: 0.2, clearcoat: 0.7 }));
  hook.rotation.x = Math.PI / 2;
  hook.position.set(x, topY - 0.07, 0);
  hook.castShadow = true;
  scene.add(hook);

  const ferrule = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.045, 24), rigMaterial);
  ferrule.position.set(x, topY - 0.115, 0);
  ferrule.castShadow = true;
  scene.add(ferrule);

  const ground = new THREE.Mesh(new THREE.BoxGeometry(massWidth * 1.7, 0.012, 0.8), new THREE.MeshBasicMaterial({ color: 0x6f42b5, transparent: true, opacity: 0.38 }));
  ground.position.set(x, -1.22, 0);
  scene.add(ground);
}

// Inicializa iluminação, câmera, canvas e osciladores de cada painel 3D.
function makeScene(element, type) {
  const springLabels = type === "comparison" ? [...element.querySelectorAll(".spring-label")] : [];
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 50);
  camera.position.set(0, 0.15, type === "comparison" ? 7.9 : 5.3);

  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(element.clientWidth, element.clientHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.22;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  element.replaceChildren(renderer.domElement, ...springLabels);
  const environmentGenerator = new THREE.PMREMGenerator(renderer);
  const studioEnvironment = new RoomEnvironment();
  scene.environment = environmentGenerator.fromScene(studioEnvironment, 0.04).texture;
  environmentGenerator.dispose();

  scene.add(new THREE.HemisphereLight(0xe5dcff, 0x211333, 1.25));
  const keyLight = new THREE.DirectionalLight(0xf0eaff, 3.1);
  keyLight.position.set(-3.2, 4.5, 4);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(1024, 1024);
  keyLight.shadow.camera.left = -4;
  keyLight.shadow.camera.right = 4;
  keyLight.shadow.camera.top = 4;
  keyLight.shadow.camera.bottom = -4;
  keyLight.shadow.bias = -0.0004;
  scene.add(keyLight);
  const fillLight = new THREE.PointLight(0x8b5cf6, 8, 12);
  fillLight.position.set(2.7, 0.6, 2.4);
  scene.add(fillLight);
  const rimLight = new THREE.PointLight(0xc084fc, 6, 10);
  rimLight.position.set(-2.2, 1.4, -1.1);
  scene.add(rimLight);

  const instances = [];
  if (type === "comparison") {
    const springConstants = [2.25, 3.00, 5.30, 9.81, 15.00];
    const massKg = 0.0602;
    const spacing = 0.92;
    springConstants.forEach((springConstant, index) => {
      const x = (index - (springConstants.length - 1) / 2) * spacing;
      const oscillator = createOscillator(scene, x, massKg, springConstant, 0.055, copper + index * 0x020202, 0.085);
      addRig(scene, oscillator, 0.72);
      instances.push({ oscillator, massKg, springConstant, amplitudeMeters: 0.055 });
    });
  } else {
    const initial = type === "hero"
      ? { massKg: 0.48, springConstant: 8, amplitudeMeters: 0.08 }
      : { massKg: 0.5, springConstant: 8, amplitudeMeters: 0.06 };
    const oscillator = createOscillator(scene, 0, initial.massKg, initial.springConstant, initial.amplitudeMeters);
    addRig(scene, oscillator);
    instances.push({ ...initial, oscillator, bob: oscillator.bob });
  }

  const resizeObserver = new ResizeObserver(() => {
    const width = element.clientWidth;
    const height = element.clientHeight;
    if (!width || !height) return;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height);
  });
  resizeObserver.observe(element);

  return { renderer, scene, camera, instances, element, springLabels };
}

const heroElement = document.querySelector('[data-three-scene="hero"]');
const comparisonElement = document.querySelector('[data-three-scene="comparison"]');
const simulatorElement = document.querySelector('[data-three-scene="simulator"]');
const heroScene = heroElement ? makeScene(heroElement, "hero") : null;
const comparisonScene = comparisonElement ? makeScene(comparisonElement, "comparison") : null;
const simulatorScene = simulatorElement ? makeScene(simulatorElement, "simulator") : null;
[heroScene, comparisonScene, simulatorScene].forEach((scene) => {
  if (scene) sceneInstances.push(scene);
});

const sliders = {
  mass: document.querySelector("#mass-slider"),
  spring: document.querySelector("#spring-slider"),
  amplitude: document.querySelector("#amplitude-slider"),
};
const outputs = {
  mass: document.querySelector("#mass-output"),
  spring: document.querySelector("#spring-output"),
  amplitude: document.querySelector("#amplitude-output"),
  period: document.querySelector("#period-value"),
  frequency: document.querySelector("#frequency-value"),
  tenPeriods: document.querySelector("#ten-period-value"),
};
const trialBody = document.querySelector("#trials-body");
const trialCount = document.querySelector("#trial-count");
const trialEmpty = document.querySelector("#trials-empty");
let trialNumber = 0;
let positionChart;

// Mantém valores físicos legíveis e usa a convenção decimal local nos painéis.
const numberFormat = (value, digits = 2) => new Intl.NumberFormat("pt-BR", {
  minimumFractionDigits: digits,
  maximumFractionDigits: digits,
}).format(value);

// Lê os controles e converte a amplitude de centímetros para metros para os cálculos físicos.
function getParameters() {
  return {
    massKg: Number(sliders.mass.value),
    springConstant: Number(sliders.spring.value),
    amplitudeMeters: Number(sliders.amplitude.value) / 100,
  };
}

// Atualiza visualmente o preenchimento do slider sem alterar seu valor ou intervalo.
function updateRangeFill(input) {
  const progress = ((Number(input.value) - Number(input.min)) / (Number(input.max) - Number(input.min))) * 100;
  input.style.setProperty("--range-progress", `${progress}%`);
}

// Recalcula T, f e 10T e aplica os três controles ao oscilador 3D ativo.
function updateSimulator() {
  const { massKg, springConstant, amplitudeMeters } = getParameters();
  const omega = Math.sqrt(springConstant / massKg);
  const period = 2 * Math.PI / omega;
  const frequency = 1 / period;

  outputs.mass.value = `${numberFormat(massKg)} kg`;
  outputs.spring.value = `${numberFormat(springConstant, 1)} N/m`;
  outputs.amplitude.value = `${numberFormat(amplitudeMeters * 100, 0)} cm`;
  outputs.period.textContent = `${numberFormat(period)} s`;
  outputs.frequency.textContent = `${numberFormat(frequency)} Hz`;
  outputs.tenPeriods.textContent = `${numberFormat(period * 10)} s`;
  Object.values(sliders).forEach(updateRangeFill);

  if (!simulatorScene) return;
  const active = simulatorScene.instances[0];
  active.massKg = massKg;
  active.springConstant = springConstant;
  active.amplitudeMeters = amplitudeMeters;
  active.oscillator.setParameters(massKg, springConstant, amplitudeMeters);
}

// Plota x(t) = A₀ cos(ωt) por dois períodos; cada novo ensaio substitui a curva anterior.
function createPositionChart(period, amplitudeCm) {
  if (!window.Chart) {
    throw new Error("Chart.js não foi carregado. Verifique a conexão com a CDN.");
  }
  const points = Array.from({ length: 121 }, (_, index) => {
    const time = (period * 2 * index) / 120;
    const position = amplitudeCm * Math.cos((2 * Math.PI * time) / period);
    return { x: Number(time.toFixed(3)), y: Number(position.toFixed(3)) };
  });

  if (!positionChart) {
    const context = document.querySelector("#position-chart");
    positionChart = new window.Chart(context, {
      type: "line",
      data: {
        datasets: [{
          label: "Posição (cm)",
          data: points,
          borderColor: "#c084fc",
          backgroundColor: "rgba(139, 92, 246, .18)",
          borderWidth: 2,
          pointRadius: 0,
          fill: true,
          tension: 0.25,
        }],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: { duration: 350 },
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: "#140f26",
            borderColor: "rgba(192, 132, 252, .38)",
            borderWidth: 1,
            titleColor: "#ffffff",
            bodyColor: "#cbd5e1",
            callbacks: {
              title: (items) => `t = ${numberFormat(items[0].parsed.x)} s`,
              label: (item) => `x = ${numberFormat(item.parsed.y)} cm`,
            },
          },
        },
        scales: {
          x: {
            type: "linear",
            title: { display: true, text: "Tempo (s)", color: "#a9a0bb", font: { family: "JetBrains Mono", size: 9 } },
            grid: { color: "rgba(192, 132, 252, .12)" },
            ticks: { color: "#a9a0bb", maxTicksLimit: 6, font: { family: "JetBrains Mono", size: 8 } },
          },
          y: {
            title: { display: true, text: "Posição (cm)", color: "#a9a0bb", font: { family: "JetBrains Mono", size: 9 } },
            grid: { color: "rgba(192, 132, 252, .12)" },
            ticks: { color: "#a9a0bb", font: { family: "JetBrains Mono", size: 8 } },
          },
        },
      },
    });
  } else {
    positionChart.data.datasets[0].data = points;
    positionChart.update();
  }
}

// Registra os parâmetros e resultados do ensaio no caderno virtual e atualiza o gráfico.
function registerTrial() {
  const { massKg, springConstant, amplitudeMeters } = getParameters();
  const period = 2 * Math.PI * Math.sqrt(massKg / springConstant);
  const frequency = 1 / period;
  trialNumber += 1;
  trialEmpty?.remove();

  const row = document.createElement("tr");
  [
    String(trialNumber).padStart(2, "0"),
    numberFormat(massKg),
    numberFormat(springConstant, 1),
    numberFormat(amplitudeMeters * 100, 0),
    numberFormat(period),
    numberFormat(frequency),
    numberFormat(period * 10),
  ].forEach((value) => {
    const cell = document.createElement("td");
    cell.textContent = value;
    row.append(cell);
  });
  trialBody.prepend(row);
  trialCount.textContent = `${trialNumber} ${trialNumber === 1 ? "ENSAIO" : "ENSAIOS"}`;
  createPositionChart(period, amplitudeMeters * 100);
}

Object.values(sliders).forEach((slider) => slider.addEventListener("input", updateSimulator));
document.querySelector("#record-trial").addEventListener("click", registerTrial);
updateSimulator();

// Atualiza as posições das molas e renderiza cada canvas em cada quadro da animação.
function animate(time) {
  const seconds = time / 1000;
  sceneInstances.forEach(({ renderer, scene, camera, instances, element, springLabels }) => {
    instances.forEach((instance) => {
      instance.oscillator.bob(seconds);
    });
    if (springLabels.length) {
      camera.updateMatrixWorld();
      const width = element.clientWidth;
      const height = element.clientHeight;
      instances.forEach(({ oscillator }, index) => {
        const projected = new THREE.Vector3(oscillator.x, -1.42, 0).project(camera);
        springLabels[index].style.left = `${(projected.x + 1) * width / 2}px`;
        springLabels[index].style.top = `${(1 - projected.y) * height / 2}px`;
      });
    }
    renderer.render(scene, camera);
  });
  requestAnimationFrame(animate);
}
requestAnimationFrame(animate);

// Anima a entrada dos cartões durante a rolagem sem esconder conteúdo se a CDN falhar.
if (window.gsap && window.ScrollTrigger && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
  window.gsap.registerPlugin(window.ScrollTrigger);
  document.documentElement.classList.add("js-motion");
  window.gsap.utils.toArray(".reveal").forEach((element) => {
    window.gsap.fromTo(element,
      { y: 22, autoAlpha: 0 },
      {
        y: 0,
        autoAlpha: 1,
        duration: 0.75,
        ease: "power2.out",
        scrollTrigger: { trigger: element, start: "top 88%", once: true },
      },
    );
  });
  document.querySelectorAll(".button").forEach((button) => {
    const moveX = window.gsap.quickTo(button, "x", { duration: 0.35, ease: "power3.out" });
    const moveY = window.gsap.quickTo(button, "y", { duration: 0.35, ease: "power3.out" });
    button.addEventListener("pointermove", (event) => {
      const bounds = button.getBoundingClientRect();
      moveX((event.clientX - bounds.left - bounds.width / 2) * 0.08);
      moveY((event.clientY - bounds.top - bounds.height / 2) * 0.08);
      button.style.setProperty("--pointer-x", `${event.clientX - bounds.left}px`);
      button.style.setProperty("--pointer-y", `${event.clientY - bounds.top}px`);
    });
    button.addEventListener("pointerleave", () => {
      moveX(0);
      moveY(0);
    });
  });
}

// Navega os carrosséis por rolagem horizontal e mantém o indicador sincronizado.
document.querySelectorAll("[data-carousel]").forEach((carousel) => {
  const track = carousel.querySelector(".carousel-track");
  const slides = Array.from(track.querySelectorAll(".carousel-slide"));
  const position = carousel.querySelector("[data-position]");
  let current = 0;

  slides.forEach((slide) => {
    const media = slide.querySelector(":scope > img, :scope > video");
    if (!media) return;

    const backdrop = document.createElement("div");
    backdrop.className = "carousel-backdrop";
    backdrop.setAttribute("aria-hidden", "true");

    const backdropMedia = media.cloneNode(true);
    backdropMedia.removeAttribute("id");
    if (backdropMedia instanceof HTMLImageElement) {
      backdropMedia.alt = "";
    } else {
      backdropMedia.muted = true;
      backdropMedia.defaultMuted = true;
      backdropMedia.loop = true;
      backdropMedia.autoplay = false;
      backdropMedia.playsInline = true;
      backdropMedia.removeAttribute("controls");
    }

    backdrop.append(backdropMedia);
    slide.insertBefore(backdrop, media);
  });

  const syncVideos = () => {
    slides.forEach((slide, index) => {
      const isCurrent = index === current;
      const slideVideo = slide.querySelector(":scope > video");
      if (slideVideo) {
        if (isCurrent) {
          slideVideo.play().catch((error) => {
            console.error("Não foi possível reproduzir o vídeo do carrossel.", error);
          });
        } else {
          slideVideo.pause();
        }
      }

      const backdropVideo = slide.querySelector(".carousel-backdrop video");
      if (backdropVideo) {
        if (isCurrent) {
          backdropVideo.play().catch((error) => {
            console.error("Não foi possível reproduzir o fundo desfocado do vídeo do carrossel.", error);
          });
        } else {
          backdropVideo.pause();
        }
      }
    });
  };

  const updatePosition = () => {
    if (!slides.length) return;
    const next = Math.round(track.scrollLeft / Math.max(track.clientWidth, 1));
    const nextCurrent = Math.max(0, Math.min(slides.length - 1, next));
    if (nextCurrent !== current) {
      current = nextCurrent;
      syncVideos();
    }
    if (position) position.textContent = `${current + 1} / ${slides.length}`;
  };

  const goTo = (index) => {
    current = (index + slides.length) % slides.length;
    syncVideos();
    slides[current].scrollIntoView({ behavior: "smooth", block: "nearest", inline: "start" });
    if (position) position.textContent = `${current + 1} / ${slides.length}`;
  };

  carousel.querySelector("[data-prev]")?.addEventListener("click", () => goTo(current - 1));
  carousel.querySelector("[data-next]")?.addEventListener("click", () => goTo(current + 1));
  track.addEventListener("scroll", updatePosition, { passive: true });
  syncVideos();
});
