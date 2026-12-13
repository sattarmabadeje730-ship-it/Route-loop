import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { Flip } from "gsap/Flip";
import { MotionPathPlugin } from "gsap/MotionPathPlugin";

gsap.registerPlugin(ScrollTrigger, Flip, MotionPathPlugin);
window.gsap = gsap;
window.ScrollTrigger = ScrollTrigger;
window.Flip = Flip;
window.MotionPathPlugin = MotionPathPlugin;

const orderList = document.querySelector("#orders-list");
let orderCards = [...document.querySelectorAll(".order-card")];
let orderInputs = [...document.querySelectorAll(".order-checkbox")];
const selectedCount = document.querySelector("#selected-count");
const ordersTotal = document.querySelector("#orders-total");
const runStopCount = document.querySelector("#run-stop-count");
const runTotal = document.querySelector("#run-total");
const runFeedback = document.querySelector("#run-feedback");
const buildRunButton = document.querySelector("#build-run");
const mapCourier = document.querySelector(".builder-courier");
const builderMap = document.querySelector(".builder-map svg");
const heroMap = document.querySelector(".city-map");
const builderRoute = document.querySelector("#builder-route");
const heroRoute = document.querySelector("#hero-route");
const addOrderTrigger = document.querySelector("#add-order");
const addOrderDialog = document.querySelector("#add-order-dialog");
const addOrderForm = document.querySelector("#add-order-form");
const closeOrderDialog = document.querySelector("#close-order-dialog");
const orderFormError = document.querySelector("#order-form-error");
const motionPreference = window.matchMedia("(prefers-reduced-motion: reduce)");

function stopPosition(index, mapType) {
  const knownPositions = mapType === "builder"
    ? [[92, 93], [221, 169], [356, 102], [439, 165]]
    : [[169, 224], [272, 282], [436, 270], [569, 318]];
  if (knownPositions[index]) return knownPositions[index];
  const extraIndex = index - knownPositions.length + 1;
  if (mapType === "builder") {
    return [64 + ((extraIndex * 83) % 390), 54 + ((extraIndex * 47) % 118)];
  }
  return [70 + ((extraIndex * 127) % 560), 70 + ((extraIndex * 79) % 315)];
}

function createStopMarker(mapType, index) {
  const svgNamespace = "http://www.w3.org/2000/svg";
  const [x, y] = stopPosition(index, mapType);
  const marker = document.createElementNS(svgNamespace, "g");
  marker.setAttribute("class", mapType === "builder" ? "builder-stop" : "map-stop");
  marker.setAttribute(mapType === "builder" ? "data-order-stop" : "data-hero-stop", String(index));
  marker.setAttribute("transform", `translate(${x} ${y})`);

  const circle = document.createElementNS(svgNamespace, "circle");
  circle.setAttribute("r", mapType === "builder" ? "12" : "13");
  const label = document.createElementNS(svgNamespace, "text");
  label.setAttribute("y", "4");
  label.textContent = String(index + 1);
  marker.append(circle, label);
  (mapType === "builder" ? builderMap : heroMap).append(marker);
  return marker;
}

function ensureMapStops() {
  orderCards.forEach((card, index) => {
    const builderMarker = builderMap.querySelector(`[data-order-stop="${index}"]`)
      || createStopMarker("builder", index);
    const heroMarker = heroMap.querySelector(`[data-hero-stop="${index}"]`)
      || createStopMarker("hero", index);
    const active = card.querySelector("input").checked;
    builderMarker.classList.toggle("is-active", active);
    heroMarker.classList.toggle("is-active", active);
    builderMarker.setAttribute("aria-hidden", String(!active));
  });
}

function updateMapRoutes(selected) {
  const selectedIndexes = selected.map((card) => Number(card.dataset.order));
  const makePath = (mapType) => {
    const points = selectedIndexes.map((index) => stopPosition(index, mapType));
    if (!points.length) return "";
    let path = `M ${points[0][0]} ${points[0][1]}`;
    for (let index = 1; index < points.length; index += 1) {
      const previous = points[index - 1];
      const current = points[index];
      path += ` Q ${(previous[0] + current[0]) / 2} ${(previous[1] + current[1]) / 2} ${current[0]} ${current[1]}`;
    }
    return path;
  };
  builderRoute.setAttribute("d", makePath("builder"));
  heroRoute.setAttribute("d", makePath("hero"));
}

async function initializeCityScene() {
  const container = document.querySelector("#city-scene");
  if (!container || motionPreference.matches) return;

  let THREE;
  try {
    THREE = await import("three");
  } catch (error) {
    console.warn(
      "Three.js city preview could not load; using the SVG map instead.",
      error,
    );
    return;
  }

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({
      alpha: true,
      antialias: true,
      powerPreference: "low-power",
    });
  } catch (error) {
    console.warn(
      "Three.js city preview unavailable; using the SVG map instead.",
      error,
    );
    return;
  }

  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  container.append(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(39, 1, 0.1, 80);
  camera.position.set(0, 15, 15);
  camera.lookAt(0, 0, 0);

  const city = new THREE.Group();
  city.rotation.x = -0.13;
  scene.add(city);
  scene.add(new THREE.HemisphereLight(0xb9d8e6, 0x0b1220, 1.7));

  const keyLight = new THREE.DirectionalLight(0xd6ff4f, 2.2);
  keyLight.position.set(-5, 11, 4);
  scene.add(keyLight);

  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(30, 21),
    new THREE.MeshBasicMaterial({
      color: 0x0b1220,
      transparent: true,
      opacity: 0.38,
    }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.04;
  city.add(ground);

  const grid = new THREE.GridHelper(28, 28, 0x334155, 0x233145);
  grid.position.y = 0.015;
  grid.material.transparent = true;
  grid.material.opacity = 0.48;
  city.add(grid);

  const blockMaterial = new THREE.MeshStandardMaterial({
    color: 0x243247,
    roughness: 0.86,
    metalness: 0.08,
    transparent: true,
    opacity: 0.84,
  });
  const blockGeometry = new THREE.BoxGeometry(1, 1, 1);
  let seed = 12;
  const random = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let row = -4; row <= 4; row += 1) {
    for (let column = -6; column <= 6; column += 1) {
      if (random() < 0.24) continue;
      const height = 0.14 + random() * 1.05;
      const block = new THREE.Mesh(blockGeometry, blockMaterial);
      block.position.set(column * 1.75, height / 2, row * 1.75);
      block.scale.set(1.05 + random() * 0.35, height, 0.95 + random() * 0.4);
      city.add(block);
    }
  }

  const resizeScene = () => {
    const { width, height } = container.getBoundingClientRect();
    if (!width || !height) return;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  };
  const resizeObserver = new ResizeObserver(resizeScene);
  resizeObserver.observe(container);
  resizeScene();

  let sceneVisible = false;
  const visibilityObserver = new IntersectionObserver(([entry]) => {
    sceneVisible = entry.isIntersecting;
  });
  visibilityObserver.observe(container);
  gsap.to(city.rotation, {
    y: 0.035,
    duration: 7,
    repeat: -1,
    yoyo: true,
    ease: "sine.inOut",
  });
  gsap.ticker.add(() => {
    if (sceneVisible && !motionPreference.matches)
      renderer.render(scene, camera);
  });
  document.querySelector(".map-panel").classList.add("has-three");
}

function formatNaira(amount) {
  return new Intl.NumberFormat("en-NG").format(amount);
}

function getSelectedOrders() {
  return orderCards.filter((card) => card.querySelector("input").checked);
}

function updateBuilder(animate = true) {
  const selected = getSelectedOrders();
  const count = selected.length;
  const total = selected.reduce(
    (sum, card) => sum + Number(card.dataset.price),
    0,
  );

  if (animate && window.gsap && window.Flip) {
    const state = window.Flip.getState(orderCards);
    selected.forEach((card) => orderList.append(card));
    orderCards
      .filter((card) => !card.querySelector("input").checked)
      .forEach((card) => orderList.append(card));
    window.Flip.from(state, {
      duration: 0.55,
      ease: "power3.inOut",
      stagger: 0.025,
      absolute: true,
    });
  } else {
    selected.forEach((card) => orderList.append(card));
    orderCards
      .filter((card) => !card.querySelector("input").checked)
      .forEach((card) => orderList.append(card));
  }

  orderCards.forEach((card) => {
    const checked = card.querySelector("input").checked;
    card.classList.toggle("is-selected", checked);
    card.querySelector(".order-select-label").textContent = checked
      ? "IN RUN"
      : "ADD TO RUN";
  });

  selectedCount.textContent = String(count);
  runStopCount.textContent = String(count);
  runTotal.textContent = formatNaira(total);
  buildRunButton.disabled = count === 0;
  buildRunButton.setAttribute(
    "aria-label",
    count
      ? `Animate sample run with ${count} ${count === 1 ? "stop" : "stops"}`
      : "Select at least one order to build a sample run",
  );
  runFeedback.textContent = count
    ? "Sample estimate only. No guaranteed savings or live route optimization."
    : "Select one or more sample orders to preview a delivery run.";
  ensureMapStops();
  updateMapRoutes(selected);
  document.querySelector("#select-all").textContent =
    count === orderInputs.length ? "Clear selection" : "Select all";

  document.querySelectorAll("[data-courier-price]").forEach((price) => {
    const option = Number(price.dataset.courierPrice);
    const amount = total + [600, 0, -600][option];
    price.textContent = `₦${formatNaira(Math.max(0, amount))}`;
  });

  const heroTotal = document.querySelector("[data-hero-total]");
  const heroOrderCount = document.querySelector("[data-counter]");
  heroTotal.textContent = formatNaira(total);
  heroOrderCount.textContent = String(count);
}

orderList.addEventListener("change", (event) => {
  if (event.target.matches(".order-checkbox")) updateBuilder();
});

document.querySelector("#select-all").addEventListener("click", (event) => {
  const selectAll = orderInputs.some((input) => !input.checked);
  orderInputs.forEach((input) => {
    input.checked = selectAll;
  });
  event.currentTarget.textContent = selectAll
    ? "Clear selection"
    : "Select all";
  updateBuilder();
});

addOrderTrigger.addEventListener("click", () => {
  orderFormError.hidden = true;
  orderFormError.textContent = "";
  addOrderDialog.showModal();
});

closeOrderDialog.addEventListener("click", () => addOrderDialog.close());

addOrderDialog.addEventListener("click", (event) => {
  if (event.target === addOrderDialog) addOrderDialog.close();
});

addOrderForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const formData = new FormData(addOrderForm);
  const customer = String(formData.get("customer") || "").trim();
  const area = String(formData.get("area") || "").trim();
  const item = String(formData.get("item") || "").trim();
  const price = Math.round(Number(formData.get("price")));

  if (!customer || !area || !item || !Number.isFinite(price) || price < 1) {
    orderFormError.textContent = "Enter a customer, area, item, and a valid price to add this sample order.";
    orderFormError.hidden = false;
    return;
  }

  const orderIndex = orderCards.length;
  const orderId = `#RL-${2048 + orderIndex}`;
  const card = document.createElement("label");
  card.className = "order-card is-selected";
  card.dataset.order = String(orderIndex);
  card.dataset.price = String(price);
  card.innerHTML = `
    <input type="checkbox" class="order-checkbox" checked />
    <span class="check-ui" aria-hidden="true">✓</span>
    <span class="order-id">${orderId}</span>
    <span class="order-info"><strong></strong><small><span></span> <i>·</i> <span></span></small></span>
    <span class="order-price">₦${formatNaira(price)}</span>
    <span class="order-select-label">IN RUN</span>`;
  card.querySelector(".order-info strong").textContent = customer;
  const detailSpans = card.querySelectorAll(".order-info small span");
  detailSpans[0].textContent = area;
  detailSpans[1].textContent = item;
  orderList.append(card);
  orderCards = [...document.querySelectorAll(".order-card")];
  orderInputs = [...document.querySelectorAll(".order-checkbox")];
  ordersTotal.textContent = String(orderCards.length);
  addOrderDialog.close();
  addOrderForm.reset();
  updateBuilder();
  card.scrollIntoView({ behavior: motionPreference.matches ? "auto" : "smooth", block: "nearest" });
});

buildRunButton.addEventListener("click", () => {
  const selected = getSelectedOrders();
  if (!selected.length) return;

  runFeedback.textContent = `Sample run ready: ${selected.length} ${selected.length === 1 ? "order" : "orders"} grouped for review. No courier has been booked.`;
  if (!window.gsap || motionPreference.matches) return;

  if (window.MotionPathPlugin) {
    window.gsap.registerPlugin(window.MotionPathPlugin);
    window.gsap.killTweensOf(mapCourier);
    window.gsap.set(mapCourier, { opacity: 1 });
    window.gsap.to(mapCourier, {
      duration: 2.4,
      ease: "power1.inOut",
      motionPath: {
        path: "#builder-route",
        align: "#builder-route",
        alignOrigin: [0.5, 0.5],
      },
      onComplete: () => window.gsap.set(mapCourier, { opacity: 0 }),
    });
  }
  window.gsap.fromTo(
    "#builder-route",
    { strokeDashoffset: 1 },
    { strokeDashoffset: 0, duration: 1.15, ease: "power2.inOut" },
  );
});

document.querySelectorAll(".select-option").forEach((button) => {
  button.addEventListener("click", () => {
    document.querySelectorAll(".select-option").forEach((option) => {
      const selected = option === button;
      option.setAttribute("aria-pressed", String(selected));
      option.classList.toggle("is-selected", selected);
      option.innerHTML = selected
        ? 'Selected <span aria-hidden="true">✓</span>'
        : "Select option";
    });
  });
});

const acceptJob = document.querySelector(".accept-job");
const declineJob = document.querySelector(".decline-job");
const riderFeedback = document.querySelector(".rider-feedback");

acceptJob.addEventListener("click", () => {
  acceptJob.setAttribute("aria-pressed", "true");
  declineJob.setAttribute("aria-pressed", "false");
  acceptJob.classList.add("is-confirmed");
  declineJob.classList.remove("is-confirmed");
  riderFeedback.textContent =
    "Sample response recorded. This did not accept a real delivery.";
});

declineJob.addEventListener("click", () => {
  declineJob.setAttribute("aria-pressed", "true");
  acceptJob.setAttribute("aria-pressed", "false");
  declineJob.classList.add("is-confirmed");
  acceptJob.classList.remove("is-confirmed");
  riderFeedback.textContent =
    "Sample response recorded. No real job was declined.";
});

const menuToggle = document.querySelector(".menu-toggle");
const primaryNav = document.querySelector(".primary-nav");

function closeMenu() {
  menuToggle.setAttribute("aria-expanded", "false");
  menuToggle.setAttribute("aria-label", "Open menu");
  primaryNav.classList.remove("is-open");
  document.body.classList.remove("menu-open");
}

menuToggle.addEventListener("click", () => {
  const expanded = menuToggle.getAttribute("aria-expanded") === "true";
  menuToggle.setAttribute("aria-expanded", String(!expanded));
  menuToggle.setAttribute("aria-label", expanded ? "Open menu" : "Close menu");
  primaryNav.classList.toggle("is-open", !expanded);
  document.body.classList.toggle("menu-open", !expanded);
});

primaryNav
  .querySelectorAll("a")
  .forEach((link) => link.addEventListener("click", closeMenu));
document.querySelector("#year").textContent = String(new Date().getFullYear());

updateBuilder(false);
void initializeCityScene();

if (
  window.gsap &&
  window.ScrollTrigger &&
  window.Flip &&
  !motionPreference.matches
) {
  window.gsap.registerPlugin(window.ScrollTrigger, window.Flip);
  if (window.MotionPathPlugin)
    window.gsap.registerPlugin(window.MotionPathPlugin);

  const heroRoute = document.querySelector("#hero-route");
  const heroTimeline = window.gsap.timeline({
    defaults: { ease: "power3.out" },
  });
  heroTimeline
    .from(".status-strip", { y: -18, opacity: 0, duration: 0.45 })
    .from(".site-header", { y: -14, opacity: 0, duration: 0.45 }, "-=0.2")
    .from(
      ".hero-copy .eyebrow",
      { y: 12, opacity: 0, duration: 0.35 },
      "-=0.12",
    )
    .from(".hero h1", { y: 35, opacity: 0, duration: 0.75 }, "-=0.12")
    .from(
      ".hero-description, .hero-actions, .hero-proof",
      { y: 18, opacity: 0, duration: 0.5, stagger: 0.1 },
      "-=0.35",
    )
    .from(
      ".map-panel",
      {
        y: 26,
        rotateX: 5,
        opacity: 0,
        duration: 0.75,
        transformPerspective: 900,
      },
      "-=0.55",
    )
    .from(
      ".map-floating-card",
      { y: 18, opacity: 0, scale: 0.94, duration: 0.4, stagger: 0.12 },
      "-=0.35",
    )
    .from(
      ".hero-benefits > div",
      { y: 15, opacity: 0, duration: 0.4, stagger: 0.09 },
      "-=0.2",
    );

  if (heroRoute)
    window.gsap.fromTo(
      heroRoute,
      { strokeDashoffset: 1 },
      { strokeDashoffset: 0, duration: 1.8, ease: "power2.inOut", delay: 0.9 },
    );

  window.gsap.utils.toArray(".section-reveal").forEach((element) => {
    window.gsap.from(element, {
      y: 32,
      opacity: 0,
      duration: 0.7,
      ease: "power3.out",
      scrollTrigger: { trigger: element, start: "top 84%", once: true },
    });
  });

  window.gsap.utils.toArray(".process-step").forEach((step, index) => {
    window.ScrollTrigger.create({
      trigger: step,
      start: "top 72%",
      end: "bottom 40%",
      onEnter: () => setActiveProcessStep(index),
      onEnterBack: () => setActiveProcessStep(index),
    });
  });
} else {
  document
    .querySelectorAll(".section-reveal")
    .forEach((element) => element.classList.add("is-visible"));
}

function setActiveProcessStep(activeIndex) {
  document
    .querySelectorAll(".process-step")
    .forEach((step, index) =>
      step.classList.toggle("is-active", index === activeIndex),
    );
  const fill = document.querySelector(".process-rail-fill");
  if (window.matchMedia("(max-width: 720px)").matches) {
    fill.style.height = `${(activeIndex / 3) * 100}%`;
  } else {
    fill.style.width = `${(activeIndex / 3) * 100}%`;
  }
}

if ("IntersectionObserver" in window) {
  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting)
          setActiveProcessStep(Number(entry.target.dataset.stepIndex));
      });
    },
    { rootMargin: "-35% 0px -45% 0px" },
  );
  document.querySelectorAll(".process-step").forEach((step, index) => {
    step.dataset.stepIndex = String(index);
    observer.observe(step);
  });
}
