import { FURNITURE, missingFurniture } from "../core/furniture.js";
import { jointGroups, PRESETS, COMPOSITION_PRESETS, jointControls, PUPPET_HEIGHT, DETAILED_RIG, HAND_PRESETS } from "../core/puppets.js";
import { SURFACE_GROUPS } from "../core/surfaces.js";
import { icon, hydrateIcons } from "./icons.js";
import { RATIOS } from "../core/defaults.js";
import { ORIGIN_PRESETS, planPointFromClient } from "../scene/light-origins.js";
import { lightPlanMarkup, planBoundsFromElement } from "./light-plan.js";
import { BEAM_PRESETS, beamDiameter } from "../core/light-beam.js";
const esc = (value) =>
  String(value).replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const get = (object, path) =>
  path.split(".").reduce((value, key) => value[key], object);
const set = (object, path, value) => {
  const parts = path.split("."),
    key = parts.pop();
  (parts.length ? get(object, parts.join(".")) : object)[key] = value;
};
const lightName = (light) =>
  ({
    "Principal · abertura superior": "Principal",
    "Relleno · puerta ventana": "Relleno",
    "Residual · aberturas derechas": "Residual",
  })[light.name] || light.name;
const labels = {
  objects: ["ESCENA", "Objetos"],
  figures: ["COMPOSICIÓN", "Maniquíes"],
  poseEditor: ["TALLER", "Editar pose"],
  camera: ["PUNTO DE VISTA", "Cámara"],
  lights: ["CLAROSCURO", "Iluminación"],
  frame: ["COMPOSICIÓN", "Encuadre"],
  project: ["TU TALLER", "Archivo"],
};
export class Interface {
  constructor(state, models, actions) {
    this.state = state;
    this.models = models;
    this.actions = actions;
    this.activePanel = null;
    this.selectedLight = 0;
    this.concentrateOnAim = [true, true, true];
    this.soloLight = null;
    this.menu = document.getElementById("main-menu");
    this.menuToggle = document.getElementById("menu-toggle");
    this.panel = document.getElementById("panel");
    this.body = document.getElementById("panel-body");
    hydrateIcons();
    this.menuToggle.onclick = () => this.setMenu(this.menu.hidden);
    const fullscreen = document.getElementById("fullscreen-toggle");
    fullscreen.onclick = () => this.toggleFullscreen();
    document.addEventListener("fullscreenchange", () => this.updateFullscreen());
    this.updateFullscreen();
    document
      .querySelectorAll("[data-panel]")
      .forEach((b) =>
        b.addEventListener("click", () =>
          this.open(
            this.activePanel === b.dataset.panel ? null : b.dataset.panel,
          ),
        ),
      );
    document.getElementById("close-panel").onclick = () => this.open(null);
    document.getElementById("import-model").onclick = () => {
      this.setMenu(false); actions.importModel();
    };
    document.getElementById("picture-view").onclick = () => {
      this.setMenu(false); actions.action("picture-view");
    };
    document.getElementById("camera-lock").onclick = () => {
      this.setMenu(false);
      actions.lock();
      this.update();
      this.refresh();
    };
    document.getElementById("fit-camera").onclick = () => { this.setMenu(false); actions.fit(); };
    document.getElementById("lighting-solo").onclick = () => { this.setMenu(false); actions.action("solo-light", "clear"); };
    document.getElementById("help-button").onclick = () => { this.setMenu(false); document.getElementById("help-dialog").showModal(); };
    document.getElementById("close-help").onclick = () =>
      document.getElementById("help-dialog").close();
    document.getElementById("help-dialog").addEventListener("click", (e) => {
      if (e.target === e.currentTarget) {
        const r = e.currentTarget.getBoundingClientRect();
        if (
          e.clientX < r.left ||
          e.clientX > r.right ||
          e.clientY < r.top ||
          e.clientY > r.bottom
        )
          e.currentTarget.close();
      }
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        if (!this.menu.hidden) this.setMenu(false);
        else if (this.activePanel) this.open(null);
      }
    });
    document.addEventListener("pointerdown", (e) => {
      if (!this.menu.hidden && !e.target.closest("#main-menu, #menu-toggle"))
        this.setMenu(false);
      // The scene and the docked editor remain independently interactive.
    });
    this.body.addEventListener("input", (e) => this.handleInput(e));
    this.body.addEventListener("change", (e) => {
      if (e.target.dataset.puppetHeight !== undefined) {this.handleInput(e);return;}
      if (e.target.dataset.beamWidth !== undefined) {
        this.handleInput(e);
        return;
      }
      if (
        e.target.type !== "range" &&
        !["number", "text", "color"].includes(e.target.type)
      )
        this.handleInput(e);
    });
    this.body.addEventListener("click", (e) => this.handleAction(e));
    this.body.addEventListener("pointerdown", (event) => {
      if (this.planGesture) {
        this.planGesture.moved = true;
        return;
      }
      const plan = event.target.closest("[data-light-plan]");
      if (plan && event.button === 0)
        this.planGesture = {
          plan,
          id: event.pointerId,
          x: event.clientX,
          y: event.clientY,
          moved: false,
        };
    });
    document.addEventListener("pointermove", (event) => {
      if (
        this.planGesture?.id === event.pointerId &&
        Math.hypot(
          event.clientX - this.planGesture.x,
          event.clientY - this.planGesture.y,
        ) > 8
      )
        this.planGesture.moved = true;
    });
    document.addEventListener("pointercancel", () => {
      this.planGesture = null;
    });
    document.addEventListener("pointerup", (event) => {
      const gesture = this.planGesture;
      this.planGesture = null;
      if (
        !gesture ||
        gesture.id !== event.pointerId ||
        gesture.moved ||
        Math.hypot(event.clientX - gesture.x, event.clientY - gesture.y) > 8
      )
        return;
      const svg = gesture.plan.querySelector("svg");
      const point = planPointFromClient(
        event.clientX,
        event.clientY,
        svg.getBoundingClientRect(),
        planBoundsFromElement(svg),
      );
      if (point) {
        const index = Number(gesture.plan.dataset.lightPlan);
        this.actions.action(
          "light-origin",
          [point[0], this.state.lights[index].position[1], point[1]],
          String(index),
        );
      }
    });
    this.body.addEventListener("keydown", (event) => {
      const plan = event.target.closest("[data-light-plan]");
      if (
        !plan ||
        !["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)
      )
        return;
      event.preventDefault();
      const index = Number(plan.dataset.lightPlan),
        point = this.state.lights[index].position.slice(),
        step = event.shiftKey ? 1 : 0.25;
      point[event.key === "ArrowLeft" || event.key === "ArrowRight" ? 0 : 2] +=
        (event.key === "ArrowLeft" || event.key === "ArrowUp" ? -1 : 1) * step;
      this.actions.action("light-origin", point, String(index));
    });
    this.body.addEventListener(
      "toggle",
      (event) => {
        if (event.target.matches(".light-card[open]")) {
          this.selectedLight = Number(event.target.dataset.light);
          this.actions.panelChanged?.("lights");
        }
      },
      true,
    );
    this.update();
  }
  range(path, label, min, max, step = 1, suffix = "") {
    const value = get(this.state, path);
    return `<label class="field"><span class="field-label">${label}<output data-output="${path}" data-suffix="${suffix}">${value}${suffix}</output></span><input aria-label="${label}" data-path="${path}" type="range" min="${min}" max="${max}" step="${step}" value="${value}"></label>`;
  }
  toggle(path, label) {
    return `<label class="toggle-row"><span>${label}</span><input type="checkbox" data-path="${path}" ${get(this.state, path) ? "checked" : ""}></label>`;
  }
  triple(path, label) {
    return `<div class="field"><span class="field-label">${label}</span><div class="triple">${["X", "Y", "Z"].map((axis, i) => `<label>${axis}<input type="number" aria-label="${label} ${axis}" data-path="${path}.${i}" value="${Number(get(this.state, path)[i].toFixed(3))}" step="any" min="-100000" max="100000"></label>`).join("")}</div></div>`;
  }
  setMenu(open) {
    this.menu.hidden = !open;
    this.menuToggle.setAttribute("aria-expanded", String(open));
    this.menuToggle.setAttribute("aria-label", open ? "Cerrar menú" : "Abrir menú");
    this.menuToggle.innerHTML = icon(open ? "close" : "menu");
  }
  updateFullscreen() {
    const button = document.getElementById("fullscreen-toggle");
    const supported = !!document.fullscreenEnabled && typeof document.documentElement.requestFullscreen === "function";
    button.hidden = !supported;
    const active = !!document.fullscreenElement;
    const label = active ? "Salir de pantalla completa" : "Pantalla completa";
    button.innerHTML = icon(active ? "minimize" : "fullscreen") + "<span>" + label + "</span>";
    button.setAttribute("aria-label", label);
  }
  async toggleFullscreen() {
    this.setMenu(false);
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else if (document.fullscreenEnabled) await document.documentElement.requestFullscreen();
      else this.actions.notify("El navegador no permite salir del área disponible.");
    } catch { this.actions.notify("El navegador no permitió activar pantalla completa."); }
    this.updateFullscreen();
  }
  open(name) {
    this.setMenu(false);
    if (this.activePanel === "poseEditor" && name !== "poseEditor") this.actions.closePose?.();
    this.activePanel = name;
    document.body.classList.toggle("posing", name === "poseEditor");
    this.panel.hidden = !name;
    this.panel.dataset.kind = name || "";
    document.body.classList.toggle("panel-open", !!name);
    document
      .querySelectorAll("[data-panel]")
      .forEach((b) =>
        b.setAttribute(
          "aria-expanded",
          b.dataset.panel === name ? "true" : "false",
        ),
      );
    if (name) this.refresh();
    this.actions.panelChanged?.(name);
  }
  refresh() {
    if (!this.activePanel) return;
    const [kicker, title] = labels[this.activePanel];
    this.panel.dataset.kind = this.activePanel === "lights" && this.state.surfaces?.enabled ? "surface" : this.activePanel;
    document.getElementById("panel-kicker").textContent = kicker;
    document.getElementById("panel-title").textContent = this.activePanel === "lights" && this.state.pictorial?.enabled ? "Estudio pictórico" : this.activePanel === "lights" && this.state.surfaces?.enabled ? "Paredes luminosas" : title;
    this.body.innerHTML = this[this.activePanel]();
    this.body.scrollTop = 0;
    this.actions.panelChanged?.(this.activePanel);
  }
  update() {
    const c = this.state.camera;
    document.getElementById("scene-title").textContent =
      this.state.title || "Sin título";
    document.getElementById("scene-subtitle").textContent =
      this.state.models.some((m) => m.kind === "builtin")
        ? "8,20 × 6,50 × 5,60 m · Sala de referencia"
        : `${this.state.models.length} modelos en la composición`;
    document.getElementById("projection-label").textContent =
      (c.projection === "perspective" ? "Perspectiva" : "Ortogonal") + (this.state.pictorial?.enabled ? " · Pictórico" : this.state.surfaces?.enabled ? " · Superficies" : "");
    const lock = document.getElementById("camera-lock");
    lock.innerHTML = icon(c.locked ? "lock" : "unlock") + "<span>" + (c.locked ? "Desbloquear cámara" : "Bloquear cámara") + "</span>";
    lock.classList.toggle("active", c.locked);
    lock.setAttribute(
      "aria-label",
      c.locked ? "Desbloquear cámara" : "Bloquear cámara",
    );
    lock.title = c.locked ? "Desbloquear cámara" : "Bloquear cámara";
    document.getElementById("fit-camera").disabled = c.locked;
    // Keep coordinates in step with navigation without replacing focused controls.
    if (this.activePanel === "figures") this.body.querySelectorAll('input[data-path$=".transform.position.1"]').forEach(input=>{if(document.activeElement!==input)input.value=Number(get(this.state,input.dataset.path).toFixed(3));});
    if (this.activePanel === "camera")
      this.body
        .querySelectorAll(
          'input[data-path^="camera.position"], input[data-path^="camera.target"], input[data-path="camera.zoom"]',
        )
        .forEach((input) => {
          if (document.activeElement !== input)
            input.value = Number(
              get(this.state, input.dataset.path).toFixed(3),
            );
        });
  }
  focusLight(index) {
    this.selectedLight = index;
    this.open("lights");
    const card = this.body.querySelector(`[data-light="${index}"].light-card`);
    card?.scrollIntoView?.({ block: "nearest" });
    card
      ?.querySelector('[data-action="aim-light"]')
      ?.focus({ preventScroll: true });
  }
  setSoloLight(index) {
    this.soloLight = index;
    const badge = document.getElementById("lighting-solo");
    badge.hidden = index === null;
    badge.textContent = index === null ? "" : `Solo luz ${index + 1} · Salir`;
  }
  setLightAiming(index) {
    const active = index !== null;
    document.body.classList.toggle("aiming-light", active);
    document.getElementById("light-aim-bar").hidden = !active;
    document
      .querySelectorAll("#menu-toggle, #main-menu, #panel")
      .forEach((el) => {
        el.inert = active;
      });
    if (active) {
      this.open(null);
      document.getElementById("light-aim-name").textContent =
        `Luz ${index + 1} · ${lightName(this.state.lights[index])}${this.state.lights[index].enabled ? "" : " (apagada)"}`;
      document.getElementById("cancel-light-aim").focus();
    }
  }
  showLightTarget(index, screen) {
    const marker = document.getElementById("light-target-marker");
    marker.hidden = !screen.visible;
    marker.style.left = `${screen.x}px`;
    marker.style.top = `${screen.y}px`;
    marker.querySelector(".target-label").textContent =
      `Destino · luz ${index + 1}`;
  }
  showLightOrigin(index, source, destination, rect) {
    const marker = document.getElementById("light-origin-marker"),
      status = document.getElementById("light-origin-status"),
      path = document.getElementById("light-path-overlay");
    marker.hidden = !source.visible;
    if (source.visible) {
      marker.style.left = `${source.x}px`;
      marker.style.top = `${source.y}px`;
      marker.querySelector(".target-label").textContent =
        `Origen · luz ${index + 1}`;
    }
    status.hidden = source.visible;
    if (!source.visible)
      status.textContent = source.atCamera
        ? `Origen de luz ${index + 1}: en la cámara`
        : `Origen de luz ${index + 1}: fuera del encuadre`;
    const drawable =
      source.inFront &&
      destination.inFront &&
      [source.x, source.y, destination.x, destination.y].every(Number.isFinite);
    path.toggleAttribute("hidden", !drawable);
    if (drawable) {
      path.style.left = `${rect.left}px`;
      path.style.top = `${rect.top}px`;
      path.style.width = `${rect.width}px`;
      path.style.height = `${rect.height}px`;
      path.setAttribute("viewBox", `0 0 ${rect.width} ${rect.height}`);
      const line = path.querySelector("line");
      for (const [name, value] of Object.entries({
        x1: source.x - rect.left,
        y1: source.y - rect.top,
        x2: destination.x - rect.left,
        y2: destination.y - rect.top,
      }))
        line.setAttribute(name, value);
    }
  }
  hideLightTarget() {
    for (const id of [
      "light-target-marker",
      "light-origin-marker",
      "light-origin-status",
      "light-path-overlay",
    ])
      document.getElementById(id).toggleAttribute("hidden", true);
  }
  handleInput(event) {
    const el = event.target;
    if (el.dataset.puppetHeight !== undefined) {
      if(event.type==="change"&&el.value!==""&&el.checkValidity())this.actions.action("puppet-height",el.value,el.dataset.puppetHeight);
      return;
    }
    if (el.dataset.poseField !== undefined) {
      this.actions.poseInput?.(el.dataset.poseField, el.value);
      if (el.type === "range") el.closest(".field")?.querySelector("output")?.replaceChildren(el.value + (el.dataset.poseField === "offset" ? " m" : "°"));
      return;
    }
    const lightCard = el.closest(".light-card");
    if (lightCard && this.selectedLight !== Number(lightCard.dataset.light)) {
      this.selectedLight = Number(lightCard.dataset.light);
      this.actions.panelChanged?.("lights");
    }
    if (el.dataset.originPreset !== undefined) {
      if (event.type === "change" && el.value)
        this.actions.action("origin-preset", el.value, el.dataset.originPreset);
      return;
    }
    if (el.dataset.concentrate !== undefined) {
      this.concentrateOnAim[Number(el.dataset.concentrate)] = el.checked;
      return;
    }
    if (el.dataset.beamWidth !== undefined) {
      if (event.type === "change" && el.value !== "" && el.checkValidity())
        this.actions.action("beam-width", el.value, el.dataset.beamWidth);
      return;
    }
    if (el.dataset.filter !== undefined) {
      const term = el.value.toLocaleLowerCase();
      this.body.querySelectorAll(".object-row").forEach((row) => {
        row.hidden = !row.textContent.toLocaleLowerCase().includes(term);
      });
      return;
    }
    if (el.dataset.object !== undefined) {
      const m = this.state.models.find((m) => m.id === el.dataset.model);
      if (el.checked)
        m.hidden = m.hidden.filter((key) => key !== el.dataset.object);
      else if (!m.hidden.includes(el.dataset.object))
        m.hidden.push(el.dataset.object);
      this.models.apply(m.id);
      this.actions.changed();
      return;
    }
    if (
      !el.dataset.path ||
      (el.type === "number" && el.value === "") ||
      (!["checkbox", "range"].includes(el.type) && !el.checkValidity())
    )
      return;
    // Selects/checkboxes emit both input and change: process once per value.
    const path = el.dataset.path,
      previous = get(this.state, path);
    const value =
      el.type === "checkbox"
        ? el.checked
        : ["number", "range"].includes(el.type)
          ? Number(el.value)
          : el.value;
    if (previous === value) return;
    set(this.state, path, value);
    try {
      this.actions.apply(path);
    } catch (error) {
      set(this.state, path, previous);
      el.value = previous;
      this.actions.notify(error.message);
      return;
    }
    const output = [...this.body.querySelectorAll("[data-output]")].find(
      (o) => o.dataset.output === path,
    );
    if (output) output.textContent = `${Math.round(value * Number(output.dataset.scale || 1) * 100) / 100}${output.dataset.suffix}`;
    if(path.endsWith(".name")&&this.activePanel==="figures")el.closest(".model-card")?.querySelector(".model-name")?.replaceChildren(value);
    if (path.startsWith("lights.")) this.syncLightLabels();
    this.update();
  }
  syncLightLabels() {
    this.body.querySelectorAll("[data-light-plan]").forEach((plan) => {
      const index = Number(plan.dataset.lightPlan);
      plan.innerHTML = lightPlanMarkup(
        this.models,
        this.state.lights[index],
        index,
      );
    });
    this.body.querySelectorAll("[data-source-coordinate]").forEach((input) => {
      if (input !== document.activeElement)
        input.value = Number(get(this.state, input.dataset.path).toFixed(3));
    });
    this.body.querySelectorAll("[data-target-summary]").forEach((el) => {
      el.textContent = this.targetSummary(
        this.state.lights[Number(el.dataset.targetSummary)],
      );
    });
    this.body.querySelectorAll("[data-beam-width]").forEach((el) => {
      if (el !== document.activeElement)
        el.value = Number(
          beamDiameter(this.state.lights[Number(el.dataset.beamWidth)]).toFixed(
            2,
          ),
        );
    });
    this.body
      .querySelectorAll('[data-action="beam-preset"]')
      .forEach((button) => {
        const active =
          Math.abs(
            this.state.lights[Number(button.dataset.id)].angle -
              Number(button.dataset.value),
          ) < 0.01;
        button.classList.toggle("active", active);
        button.setAttribute("aria-pressed", String(active));
      });
  }
  targetSummary(light) {
    return (
      light.target
        .map(
          (n, i) =>
            `${["X", "Y", "Z"][i]} ${n.toLocaleString("es-AR", { maximumFractionDigits: 2 })}`,
        )
        .join(" · ") + " m"
    );
  }
  handleAction(event) {
    const button = event.target.closest("button[data-action]");
    if (!button) return;
    const card = button.closest(".light-card");
    if (card) this.selectedLight = Number(card.dataset.light);
    this.actions.action(
      button.dataset.action,
      button.dataset.value,
      button.dataset.id,
    );
  }
  objects() {
    const available=missingFurniture(this.state.models,"all");
    const furniture=`<div class="section"><h3 class="section-title">Muebles de la escena</h3><button class="button primary full" data-action="furniture-add" data-value="all" ${available.length?"":"disabled"}>${icon("plus")}Incorporar todos los muebles</button><div class="preset-grid furniture-grid">${Object.entries(FURNITURE).map(([type,spec])=>`<button data-action="furniture-add" data-value="${type}" ${available.includes(type)?"":"disabled"}>${available.includes(type)?"+ ":"✓ "}${esc(spec.name)}</button>`).join("")}</div><p class="hint">Piezas a escala, en posiciones iniciales aproximadas a la referencia. Abrí cada mueble para ajustar posición, giro y tamaño.</p></div>`;
    return `<div class="section"><button class="button full" data-action="import">${icon("plus")}Importar OBJ / GLB</button><p class="hint">Mostrá u ocultá cada pieza. Los modelos se agregan sin invertir sus ejes.</p></div>${furniture}<input class="object-filter" type="text" placeholder="Buscar un objeto…" aria-label="Buscar un objeto" data-filter>${this.state.models
      .map((m, i) => {
        if (m.kind === "puppet") return "";
        const entry = this.models.entries.get(m.id),
          count = entry?.objects.length || 0;
        return `<details class="model-card" ${i === 0 && available.length===Object.keys(FURNITURE).length ? "open" : ""}><summary>${icon("objects")}<span class="model-name">${esc(m.name)}</span><span class="count">${count}</span></summary><div class="model-content">${this.toggle(`models.${i}.visible`, "Modelo visible")}<div class="model-actions"><button class="button" data-action="fit-model" data-id="${esc(m.id)}">${icon("fit")}Encuadrar</button>${m.kind !== "builtin" ? `<button class="icon-button" aria-label="Quitar ${esc(m.name)}" data-action="remove" data-id="${esc(m.id)}">${icon("trash")}</button>` : ""}</div>${!entry ? '<p class="hint">Modelo pendiente: volvé a importar el archivo original para recuperar su geometría.</p>' : ""}<details class="advanced"><summary>${m.kind==="furniture"?"Posición, giro y tamaño":"Posición, unidades y orientación"}</summary>${this.triple(`models.${i}.transform.position`, "Posición (m)")}${this.triple(`models.${i}.transform.rotation`, "Rotación (°)")}<label class="field"><span class="field-label">Escala uniforme</span><input type="number" aria-label="Escala uniforme" data-path="models.${i}.transform.scale" value="${m.transform.scale}" min="0.000001" max="10000" step="0.001"></label>${m.kind==="furniture"?"":`<div class="button-row"><button class="button" data-action="units-m" data-id="${m.id}">m</button><button class="button" data-action="units-cm" data-id="${m.id}">cm</button><button class="button" data-action="units-mm" data-id="${m.id}">mm</button></div><div class="button-row"><button class="button" data-action="up-y" data-id="${m.id}">Y arriba</button><button class="button" data-action="up-z" data-id="${m.id}">Z arriba</button></div><p class="hint">La escala convierte unidades a metros. Z arriba rota −90° sobre X, sin reflexión.</p>`}</details><div class="button-row"><button class="button" data-action="show-all" data-id="${m.id}">Mostrar piezas</button><button class="button" data-action="hide-all" data-id="${m.id}">Ocultar piezas</button></div>${(entry?.objects || []).map((o) => `<label class="object-row"><span title="${esc(o.name)}">${esc(o.name==="Descanso_macizo"?"Descanso flotante":o.name.replaceAll("_", " "))}</span><input type="checkbox" aria-label="Mostrar ${esc(o.name)}" data-object="${o.key}" data-model="${m.id}" ${!m.hidden.includes(o.key) ? "checked" : ""}></label>`).join("")}</div></details>`;
      })
      .join(
        "",
      )}<p class="hint">${this.models.entries.size} modelos · ${[...this.models.entries.values()].reduce((n, e) => n + e.objects.length, 0)} piezas</p>`;
  }

  figures() {
    const figures = this.state.models.map((m,i)=>({m,i})).filter(({m})=>m.kind==="puppet");
    const button=(action,label,m,extra="")=>`<button class="button ${extra}" data-action="${action}" data-id="${esc(m.id)}">${label}</button>`;
    return `<div class="section"><button class="button primary full" data-action="puppet-new">${icon("plus")}Nuevo maniquí básico</button><button class="button full" data-action="puppet-new-detailed">${icon("plus")}Nuevo maniquí detallado</button><p class="hint">Armá la pose aparte y congelala al incorporarla a la escena.</p></div>${figures.map(({m,i})=>{
      const path=`models.${i}`;
      return `<details class="model-card" ${(this.selectedFigure===m.id||(!this.selectedFigure&&i===figures[0].i))?"open":""}>
      <summary>${icon("puppet")}<span class="model-name">${esc(m.name)}${m.poseRig===DETAILED_RIG?' · anatómico':""}</span><span class="count">${(m.transform.scale*PUPPET_HEIGHT).toFixed(2)} m</span></summary><div class="model-content">
      <label class="field"><span class="field-label">Nombre</span><input type="text" data-path="${path}.name" maxlength="100" value="${esc(m.name)}" aria-label="Nombre de figura"></label>
      ${this.toggle(path+".visible","Visible")}${this.toggle(path+".magnet","Imán de superficie")}
      <label class="field"><span class="field-label">Punto de apoyo</span><select data-path="${path}.support" aria-label="Punto de apoyo">${[["lowest","Punto más bajo (de pie / suelo)"],["pelvis","Pelvis (sentado)"],["torso","Torso (recostado)"]].map(([v,n])=>`<option value="${v}" ${(m.support??"lowest")===v?"selected":""}>${n}</option>`).join("")}</select></label>
      ${button("puppet-place","Ubicar sobre superficie",m,"primary full")}
      <div class="field"><span class="field-label">Altura nominal (m)</span><input type="number" data-puppet-height="${esc(m.id)}" aria-label="Altura de figura" min="0.25" max="5" step="0.01" value="${(m.transform.scale*PUPPET_HEIGHT).toFixed(2)}"></div>
      ${this.range(path+".transform.rotation.1","Giro horizontal",-180,180,1,"°")}
      <details class="advanced"><summary>Posición y rotación fina</summary>${this.triple(path+".transform.position","Posición (m)")}${this.triple(path+".transform.rotation","Rotación (°)")}</details>
      ${button("puppet-context","Editar pose en contexto",m,"full")}${button("puppet-workshop","Editar pose en taller",m,"full")}${m.poseRig!==DETAILED_RIG?button("puppet-upgrade","Convertir en detallado",m,"full"):""}
      <div class="button-row">${button("puppet-snap","Reapoyar",m)}${button("puppet-duplicate","Duplicar",m)}${button("remove","Quitar",m)}</div></div></details>`;
    }).join("") || '<p class="hint">Todavía no hay maniquíes en esta composición.</p>'}
    <p class="hint">${figures.length} figuras · ${this.state.poses.length} poses guardadas. Se incluyen en el JSON.</p>`;
  }
  poseEditor() {
    const e=this.actions.editor;
    if(!e?.active)return "";
    const pose=e.record.pose, joint=e.joint, values=pose[joint], detailed=e.record.poseRig===DETAILED_RIG;
    const opts=(list)=>list.map((p,i)=>`<option value="${i}">${esc(p.name)}</option>`).join("");
    return `<div class="pose-toolbar"><button class="button primary" data-action="puppet-confirm">${e.original||this.state.models.some(m=>m.id===e.record.id)?"Aplicar pose":"Incorporar a la escena"}</button><button class="button" data-action="puppet-cancel">Cancelar</button></div>
    <p class="hint">${detailed?"Maniquí anatómico · 53 articulaciones. ":""}${e.contextual?"Edición local: la cámara y la escena original quedan intactas.":"Taller independiente. Tocá una parte del maniquí o elegí una articulación."}</p>
    <div class="button-row pose-views">${[["front","Frente"],["left","Perfil"],["back","Dorso"],["three","3/4"]].map(([v,n])=>`<button class="button" data-action="puppet-view" data-value="${v}">${n}</button>`).join("")}</div>
    ${detailed?`<div class="section pose-detail"><h3 class="section-title">Primeros planos</h3><div class="preset-grid">${[["hand-l","Mano izq."],["hand-r","Mano der."],["foot-l","Pie izq."],["foot-r","Pie der."]].map(([v,n])=>`<button data-action="puppet-view" data-value="${v}">${n}</button>`).join("")}</div>
    <div class="hand-presets">${[["l","Mano izq."],["r","Mano der."]].map(([s,n])=>`<label class="field"><span class="field-label">${n} · gesto rápido</span><select data-pose-field="hand:${s}" aria-label="Gesto ${n}"><option value="">Elegir gesto…</option>${HAND_PRESETS.map(([id,label])=>`<option value="${id}">${label}</option>`).join("")}</select></label>`).join("")}</div>
    <div class="hand-presets">${[["l","Mano izq."],["r","Mano der."]].map(([s,n])=>`<label class="field"><span class="field-label">${n} · giro de palma</span><select data-pose-field="palm:${s}" aria-label="Giro de palma ${n}"><option value="">Orientar palma…</option><option value="down">Palma abajo</option><option value="neutral">Neutra · pulgar adelante</option><option value="up">Palma arriba</option></select></label>`).join("")}</div><p class="hint">Gira el antebrazo. Con el brazo recto puede compensar el giro del hombro sin moverlo.</p></div>`:""}
    <label class="field"><span class="field-label">Pose inicial</span><select data-pose-field="preset"><option value="">Elegí una pose…</option><optgroup label="Preestablecidas">${opts(PRESETS)}</optgroup><optgroup label="Mi composición · los diez personajes">${COMPOSITION_PRESETS.map((p,i)=>`<option value="composition:${i}">${esc(p.name)}</option>`).join("")}</optgroup>${this.state.poses.length?`<optgroup label="Mis poses">${this.state.poses.map((p,i)=>`<option value="saved:${i}">${esc(p.name)}${p.poseRig===DETAILED_RIG?" · detallada":""}</option>`).join("")}</optgroup>`:""}</select></label>
    <label class="field"><span class="field-label">Articulación</span><select data-pose-field="joint" aria-label="Articulación">${jointGroups(e.record.poseRig).map(([group,items])=>`<optgroup label="${group}">${items.map(([id,label])=>`<option value="${id}" ${id===joint?"selected":""}>${label}</option>`).join("")}</optgroup>`).join("")}</select></label>
    <div class="pose-axes">${jointControls(joint,e.record.poseRig).map(c=>`<div class="field"><span class="field-label">${c.label}<output>${values[c.axis]*c.sign||0}°</output></span><div class="pose-adjust"><button type="button" class="button" aria-label="Reducir ${c.label} 5 grados" data-action="puppet-adjust" data-value="${c.axis}:-5">−</button><input type="range" aria-label="${c.label}" data-pose-field="axis:${c.axis}" min="${c.min}" max="${c.max}" step="1" value="${values[c.axis]*c.sign||0}"><button type="button" class="button" aria-label="Aumentar ${c.label} 5 grados" data-action="puppet-adjust" data-value="${c.axis}:5">+</button></div></div>`).join("")}</div>
    <button class="button full" data-action="puppet-reset-joint">Restablecer articulación</button>
    ${e.contextual?`<label class="field"><span class="field-label">Contexto cercano</span><select data-pose-field="radius"><option value="0.5" ${e.radius===.5?"selected":""}>0,5 m</option><option value="1" ${e.radius===1?"selected":""}>1 m</option><option value="2" ${e.radius===2?"selected":""}>2 m</option><option value="4" ${e.radius===4?"selected":""}>4 m</option></select></label>
    <label class="field"><span class="field-label">Ajuste vertical local<output>${(e.record.transform.position[1]-e.initialY).toFixed(2)} m</output></span><input type="range" aria-label="Ajuste vertical local" data-pose-field="offset" min="-0.5" max="0.5" step="0.005" value="${e.record.transform.position[1]-e.initialY}"></label>`:""}
    <details class="advanced"><summary>Guardar pose reutilizable</summary><label class="field"><span class="field-label">Nombre de pose</span><input type="text" maxlength="100" data-pose-field="name" value="${esc(e.nameDraft)}"></label><button class="button full" data-action="puppet-save-pose">Guardar en mis poses</button></details>`;
  }

  syncPoseControls(){
    const e=this.actions.editor;
    if(!e?.active)return;
    for(const c of jointControls(e.joint,e.record.poseRig)){
      const input=this.body.querySelector(`[data-pose-field="axis:${c.axis}"]`);
      if(!input)continue;
      const value=e.record.pose[e.joint][c.axis]*c.sign||0;
      input.value=value;input.closest(".field")?.querySelector("output")?.replaceChildren(value+"°");
    }
  }

  camera() {
    const c = this.state.camera;
    return `<h3 class="section-title">Vista del cuadro</h3><button class="button full" data-action="picture-view">${icon("frame")}Recuperar vista fija</button><button class="button full" data-action="picture-save">${icon("camera")}Guardar encuadre actual</button><p class="hint">${this.state.pictureView ? "Encuadre personalizado guardado." : "Encuadre frontal de referencia."} Conserva la cámara y la proporción sin cambiar las figuras ni las luces.</p>${this.toggle("camera.locked", "Bloquear cámara")}<p class="hint">El candado conserva la posición, el objetivo y la óptica de la cámara.</p><fieldset ${c.locked ? "disabled" : ""}><div class="segmented"><button data-action="projection" data-value="perspective" class="${c.projection === "perspective" ? "active" : ""}">Perspectiva</button><button data-action="projection" data-value="orthographic" class="${c.projection === "orthographic" ? "active" : ""}">Ortogonal</button></div><h3 class="section-title">Vistas ortogonales</h3><div class="preset-grid">${[
      ["front", "Frente"],
      ["back", "Dorso"],
      ["left", "Izquierda"],
      ["right", "Derecha"],
      ["top", "Superior"],
      ["bottom", "Inferior"],
    ]
      .map(
        ([v, l]) =>
          `<button data-action="view" data-value="${v}">${l}</button>`,
      )
      .join(
        "",
      )}</div>${c.projection === "perspective" ? this.range("camera.fov", "Campo de visión", 10, 120, 1, "°") : this.range("camera.zoom", "Zoom ortogonal", 0.1, 10, 0.1, "×")}<button class="button full" data-action="fit">${icon("fit")}Encuadrar todos los objetos</button><button class="button full" data-action="initial-camera">${icon("reset")}Volver a la sala</button><details class="advanced"><summary>Posición y punto de interés</summary>${this.triple("camera.position", "Posición (m)")}${this.triple("camera.target", "Mirar hacia (m)")}</details></fieldset><p class="hint">Frente mira desde +Z: X crece hacia la derecha. Las vistas ortogonales permiten medir sin convergencia.</p>`;
  }
  lights() {
    if (this.state.pictorial?.enabled) return this.pictorialPanel();
    if (this.state.surfaces?.enabled) return this.surfacePanel();
    return this.lightingModes() + `<p class="hint">Primero ubicá el origen; después elegí el destino. La línea señala la dirección; los muros pueden bloquear la luz.</p>${this.state.lights
      .map(
        (
          light,
          i,
        ) => `<details class="light-card" data-light="${i}" ${i === this.selectedLight ? "open" : ""}>
      <summary><span class="light-number">${i + 1}</span><span>${esc(lightName(light))}</span></summary>
      <div class="light-content">
        ${this.toggle(`lights.${i}.enabled`, "Luz encendida")}
        <button class="button full ${this.soloLight === i ? "active" : ""}" data-action="solo-light" data-value="${i}" aria-pressed="${this.soloLight === i}">${icon("eye")}${this.soloLight === i ? "Mostrar todas las luces" : "Ver solo esta luz"}</button>
        ${this.soloLight === i ? '<p class="hint">Vista temporal: solo esta luz, sin ambiente. Podés salir con el botón superior.</p>' : ""}
        <div class="light-origin-controls">
          <h3 class="section-title">Origen · desde dónde sale</h3>
          <div class="source-coordinates triple">${["X · lateral", "Y · altura", "Z · fondo"].map((label, axis) => `<label>${label}<input type="number" data-source-coordinate data-path="lights.${i}.position.${axis}" aria-label="Origen de luz ${i + 1} ${["X", "Y", "Z"][axis]} en metros" step="any" min="-100000" max="100000" value="${Number(light.position[axis].toFixed(3))}"></label>`).join("")}</div>
          <div class="light-plan" data-light-plan="${i}" tabindex="0" role="group" aria-label="Plano de origen de luz ${i + 1}. Tocá para mover X y Z; las teclas de dirección también lo mueven.">${lightPlanMarkup(this.models, light, i)}</div>
          <div class="plan-legend"><span><i class="legend-origin"></i>Origen</span><span><i class="legend-destination"></i>Destino</span><span>Vista superior · metros</span></div>
          <p class="hint">Tocá el plano para ubicar el origen. Y determina la altura. Fondo arriba, frente abajo.</p>
          <label class="field"><span class="field-label">Ubicación rápida</span><select data-origin-preset="${i}" aria-label="Ubicación rápida de luz ${i + 1}" ${this.models.entries.has("sala-v04") ? "" : "disabled"}><option value="">Elegir ubicación de la sala…</option>${ORIGIN_PRESETS.map((p) => `<option value="${p.id}">${p.label}</option>`).join("")}</select></label>
          <button class="button full" data-action="light-from-view" data-value="${i}">${icon("camera")}Luz desde esta vista</button>
          <button class="button full" data-action="show-light-target" data-value="${i}">${icon("eye")}Ver origen y destino</button>
        </div>
        <div class="light-target-controls">
          <h3 class="section-title">Destino · hacia dónde apunta</h3>
          <label class="toggle-row"><span>Concentrar al apuntar</span><input type="checkbox" data-concentrate="${i}" aria-label="Concentrar luz ${i + 1} al apuntar" ${this.concentrateOnAim[i] ? "checked" : ""}></label>
          <button class="button primary full" data-action="aim-light" data-value="${i}">${icon("target")}Apuntar en la escena</button>
          <p class="hint">Tocá una superficie. Con Concentrar, el haz se reduce a un máximo aproximado de 1,50 m para distinguir el destino; después podés ampliarlo.</p>
          <div class="target-summary"><span data-target-summary="${i}">${esc(this.targetSummary(light))}</span><button class="button" data-action="show-light-target" data-value="${i}" aria-label="Ver punto de luz ${i + 1}">${icon("eye")}Ver punto</button></div>
          <details class="advanced"><summary>Ajuste preciso del punto</summary>${this.triple(`lights.${i}.target`, "Punto iluminado (m)")}</details>
        </div>
        ${this.range(`lights.${i}.intensity`, "Intensidad", 0, 500, 1, " cd")}
        <h3 class="section-title">Ancho del haz</h3>
        <div class="beam-presets">${BEAM_PRESETS.map((preset) => `<button class="button ${Math.abs(light.angle - preset.angle) < 0.01 ? "active" : ""}" aria-pressed="${Math.abs(light.angle - preset.angle) < 0.01}" data-action="beam-preset" data-id="${i}" data-value="${preset.angle}">${preset.label}</button>`).join("")}</div>
        <label class="field"><span class="field-label">Ancho a esa distancia (m)</span><input type="number" data-beam-width="${i}" aria-label="Ancho del haz de luz ${i + 1} en metros" value="${Number(beamDiameter(light).toFixed(2))}" min="0.01" step="any"></label>
        <p class="hint">Ancho aproximado. En una superficie oblicua, la mancha se alarga.</p>
        ${this.range(`lights.${i}.penumbra`, "Borde suave", 0, 1, 0.05)}
        ${this.toggle(`lights.${i}.shadows`, "Proyectar sombras")}
        <details class="advanced"><summary>Ángulo preciso</summary><label class="field"><span class="field-label">Semiángulo del haz (°)</span><input type="number" aria-label="Semiángulo de luz ${i + 1}" data-path="lights.${i}.angle" value="${light.angle}" min="0.5" max="85" step="any"></label></details>
      </div>
    </details>`,
      )
      .join(
        "",
      )}<div class="section">${this.range("appearance.ambient", "Luz ambiente", 0, 1, 0.01)}${this.range("appearance.exposure", "Exposición", 0.1, 4, 0.05)}${this.toggle("appearance.helpers", "Mostrar guías de luces y ejes")}</div><button class="button full" data-action="reset-lights">${icon("reset")}Restablecer iluminación</button><p class="hint">La luz ambiente aclara las sombras sin rebotes físicos. Para estudiar contrastes profundos, reducí su intensidad.</p>`;
  }
  lightingModes() {
    const pictorial = !!this.state.pictorial?.enabled, surfaces = !!this.state.surfaces?.enabled;
    return `<div class="segmented lighting-modes" aria-label="Modo de iluminación">
      <button data-action="pictorial-mode" data-value="false" class="${!pictorial && !surfaces ? "active" : ""}">Focos</button>
      <button data-action="surface-mode" class="${surfaces ? "active" : ""}">Superficies</button>
      <button data-action="pictorial-mode" data-value="true" class="${pictorial ? "active" : ""}">Pictórico</button>
    </div>`;
  }
  surfacePanel() {
    const room = this.state.models.find(m=>m.id==="sala-v04" && m.visible);
    const hint = !room ? "Los rebotes requieren la sala de referencia." :
      this.models.bounceStudy?.error ? "Mapa de rebotes no disponible." :
      !this.models.bounceStudy?.ready ? "Cargando rebotes…" :
      room.hidden.length ? "Rebotes de la sala completa." : "";
    const labels = {upper:"Planta alta",left:"Lateral izq.",right:"Lateral der."};
    return this.lightingModes() +
      '<div class="surface-controls">' +
      SURFACE_GROUPS.map(({key,label}) => '<div class="surface-control" title="'+esc(label)+'">' +
        this.pictRange('surfaces.'+key,labels[key],0,2,.01) + '</div>').join('') +
      '<div class="surface-control bounce-control" title="0% · sin rebotes de la sala; 100% · dos rebotes difusos">' +
        this.pictRange('surfaces.bounce','Rebotes',0,2,.01) + '</div>' +
      '<p class="hint surface-note">Principal: fondo y escalera. Laterales: modelado. Rebotes: sala y sombras suaves.'+(hint? " "+hint:"")+'</p>' +
      '<button class="button surface-reset" data-action="surface-reset" title="Restablecer intensidades">'+icon("reset")+'Restablecer</button></div>';
  }
  pictRange(path,label,min=0,max=1,step=.01,suffix='%',scale=100) {
    const value=get(this.state,path),shown=Math.round(value*scale*100)/100;
    return '<label class="field"><span class="field-label">'+label+'<output data-output="'+path+'" data-scale="'+scale+'" data-suffix="'+suffix+'">'+shown+suffix+'</output></span><input aria-label="'+label+'" data-path="'+path+'" type="range" min="'+min+'" max="'+max+'" step="'+step+'" value="'+value+'"></label>';
  }
  pictorialPanel() {
    const p=this.state.pictorial;
    let html=this.lightingModes();
    html+='<p class="hint">Componé una mancha de valor sobre el volumen. La pared izquierda y el piso se regulan por separado.</p>';
    html+='<div class="button-row"><button class="button" data-action="pictorial-preset">Fondo y escalera</button><button class="button" data-action="pictorial-view">Vista frontal</button></div>';
    html+='<section class="section"><h3 class="section-title">Mancha principal</h3><button class="button primary full" data-action="pictorial-pick">'+icon('target')+'Mover mancha en la escena</button>';
    html+=this.pictRange('pictorial.strength','Fuerza de la mancha');
    html+=this.pictRange('pictorial.radius.0','Ancho',.3,12,.1,' m',2);
    html+=this.pictRange('pictorial.radius.1','Alto',.3,6,.1,' m',2);
    html+=this.pictRange('pictorial.rotation','Inclinación',-180,180,1,'°',1);
    html+=this.pictRange('pictorial.softness','Suavidad del borde',.01,1,.01);
    html+='<details class="advanced"><summary>Centro y profundidad</summary>'+this.triple('pictorial.center','Centro de la mancha (m)')+this.pictRange('pictorial.radius.2','Profundidad',.3,10,.1,' m',2)+'</details></section>';
    html+='<section class="section"><h3 class="section-title">Valores por zona</h3>';
    for(const [key,label] of [['back','Fondo'],['stairs','Escalera'],['left','Pared izquierda'],['floor','Piso'],['other','Otras superficies']]){
      html+='<div class="pictorial-zone">'+this.pictRange('pictorial.zones.'+key,label)+this.toggle('pictorial.receives.'+key,'Recibe mancha · '+label)+'</div>';
    }
    html+='</section><section class="section"><h3 class="section-title">Claroscuro y forma</h3>'+this.pictRange('pictorial.shadow','Valor general de las sombras')+this.pictRange('pictorial.form','Modelado del volumen')+'</section>';
    html+='<p class="hint">En 0%, el modelado mantiene los valores planos. Al subirlo aparece una gradación suave según la orientación de las formas. Los focos quedan disponibles en el otro modo.</p>';
    return html;
  }
  frame() {
    return `<div class="section"><h3 class="section-title">Proporción de la imagen</h3><div class="ratio-buttons">${Object.entries(
      RATIOS,
    )
      .map(
        ([key, ratio]) =>
          `<button data-action="ratio" data-value="${key}" class="${this.state.frame.ratio === key ? "active" : ""}"><span class="ratio-shape" style="width:${ratio ? 22 * ratio : 30}px"></span>${key === "free" ? "Pantalla" : key}</button>`,
      )
      .join(
        "",
      )}</div>${typeof this.state.frame.ratio==="number"?'<p class="hint">Proporción personalizada · vista del cuadro ('+this.state.frame.ratio.toFixed(3)+':1).</p>':""}${this.toggle("frame.thirds", "Guía de tercios")}<p class="hint">4:5 corresponde a un estudio vertical de 40 × 50 cm. El encuadre se conserva al exportar la imagen.</p></div><div class="section"><h3 class="section-title">Apariencia</h3><label class="field"><span class="field-label">Material neutro</span><select aria-label="Valor del material neutro" data-path="appearance.material">${[
      ["#d8d8d8", "Gris claro"],
      ["#c5c5c5", "Gris medio"],
      ["#888888", "Gris oscuro"],
    ]
      .map(
        ([value, label]) =>
          `<option value="${value}" ${this.state.appearance.material === value ? "selected" : ""}>${label}</option>`,
      )
      .join(
        "",
      )}</select></label><label class="color-row">Fondo<input type="color" aria-label="Color del fondo" data-path="appearance.background" value="${this.state.appearance.background}"></label><label class="field"><span class="field-label">Calidad</span><select data-path="appearance.quality" aria-label="Calidad de renderizado"><option value="balanced" ${this.state.appearance.quality === "balanced" ? "selected" : ""}>Equilibrada · móvil</option><option value="high" ${this.state.appearance.quality === "high" ? "selected" : ""}>Alta · sombras 2048</option></select></label></div><button class="button primary full" data-action="png">${icon("image")}Exportar imagen PNG</button><p class="hint">Imagen del encuadre a la resolución actual, sin controles ni guías.</p>`;
  }
  project() {
    return `<div class="section"><label class="field"><span class="field-label">Nombre de la composición</span><input type="text" aria-label="Nombre de la composición" data-path="title" value="${esc(this.state.title)}" maxlength="100"></label><div class="measure"><span>Guardado</span><strong>En este navegador</strong></div><p class="hint">Los parámetros se guardan automáticamente. Los modelos también, cuando hay espacio. Conservá una copia JSON para trasladar o recuperar el trabajo.</p></div><div class="section"><h3 class="section-title">Composición portable</h3><button class="button primary full" data-action="export">${icon("export")}Exportar JSON con modelos</button><button class="button full" data-action="import-project">${icon("import")}Abrir composición JSON</button><p class="hint">El JSON incluye cámara, encuadre, luces, visibilidad y los OBJ / GLB importados. Abrir un proyecto reemplaza la composición actual.</p></div><div class="section"><button class="button full" data-action="save">${icon("folder")}Guardar ahora</button><button class="button danger full" data-action="reset">${icon("reset")}Restablecer escena de prueba</button></div><div class="measure"><span>Atelier 3D</span><strong>v0.4</strong></div><p class="hint">Todo el procesamiento ocurre en tu dispositivo. Los archivos importados no se envían a ningún servidor.</p>`;
  }
  notify(message, duration = 6500) {
    clearTimeout(this.toastTimer);
    const toast = document.getElementById("toast");
    toast.textContent = message;
    toast.hidden = false;
    this.toastTimer = setTimeout(() => {
      toast.hidden = true;
    }, duration);
  }
  status(message, error = false) {
    const el = document.getElementById("save-status");
    el.textContent = message;
    el.classList.toggle("error", error);
  }
}

