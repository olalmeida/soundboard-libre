const $ = id => document.getElementById(id);
const engine = new TheaterAudio();
let project, projects = [], cursor = 0, current = null, liveScene = null;
let cueStates = new Map(), unavailable = new Map();
const skippedCues = new Set();
let prepared = false, loading = false, editing = false, generation = 0, pending = false;
let saveQueue = Promise.resolve();
let functionMode = false;
const rows = () => project.scenes.flatMap(scene => scene.cues.map((cue, i) => ({ scene, cue, order: i + 1 })));
const resourceOf = id => project.resources.find(resource => resource.id === id);
const versionOf = resource => resource.versions.find(version => version.id === resource.active);
const notice = message => { $("notice").textContent = message; };

function node(tag, text, properties = {}) {
  return Object.assign(document.createElement(tag), { textContent: text, ...properties });
}
function button(text, click, parent, disabled = false) {
  const element = node("button", text, { type: "button", disabled });
  element.onclick = click;
  parent.append(element);
  return element;
}
function field(parent, label, control) {
  const wrapper = node("label", label);
  wrapper.append(control);
  parent.append(wrapper);
  return control;
}
function input(parent, label, value, change, properties = {}) {
  const control = field(parent, label, node("input", "", { value, ...properties }));
  control.onchange = () => {
    if (!control.checkValidity()) {
      control.reportValidity();
      control.value = value;
      return;
    }
    change(control.value);
  };
  return control;
}
function select(parent, label, value, choices, change) {
  const control = node("select");
  for (const [id, text] of choices) control.append(node("option", text, { value: id }));
  control.value = value;
  control.onchange = () => change(control.value);
  return field(parent, label, control);
}
function number(parent, label, value, max, change, nullable = false) {
  return input(parent, label, value ?? "", raw => change(raw === "" && nullable ? null : Number(raw)),
    { type: "number", min: 0, max, step: "any", required: !nullable });
}
function save() {
  const snapshot = structuredClone(project);
  saveQueue = saveQueue.catch(() => {}).then(() => saveProject(snapshot));
  saveQueue.catch(error => notice("No se pudo guardar el proyecto. " + error.message));
  return saveQueue;
}
function emergency() {
  generation++;
  engine.stop();
}
function reset(index = 0) {
  emergency();
  cursor = index;
  current = liveScene = null;
  cueStates.clear();
  skippedCues.clear();
  notice("");
  renderShow(true);
}
function invalidate() {
  emergency();
  prepared = false;
  engine.buffers.clear();
  unavailable.clear();
}
function openProject(next) {
  invalidate();
  project = next;
  localStorage.setItem("soundboard-project", next.id);
  reset();
  renderMixer();
  renderEditor();
  $("prepare").disabled = loading;
  $("functionMode").disabled = false;
  void prepare({ automatic: true });
}
async function addProject(next) {
  await saveProject(next);
  projects.push(next);
  openProject(next);
}

async function prepare({ automatic = false } = {}) {
  if (!project || loading) return;
  const target = project;
  const activeVersions = new Map(project.resources.map(resource => [resource.id, versionOf(resource)]));
  invalidate();
  loading = true;
  renderShow();
  const expected = generation;
  try {
    if (automatic) engine.initialize();
    else await engine.unlock();
    engine.mix(project.mixer);
    const buffers = new Map(), errors = new Map();
    for (const resource of target.resources) {
      if (expected !== generation) return;
      const version = activeVersions.get(resource.id);
      if (!version) continue;
      try {
        buffers.set(resource.id, await engine.decode(await readVersion(version), resource.bus === "AMB"));
      } catch (error) {
        errors.set(resource.id, error.message);
      }
    }
    if (expected !== generation) return;
    engine.buffers = buffers;
    unavailable = errors;
    prepared = true;
    const blocked = rows().filter(row => missingCueAudio(row.cue)).length;
    notice(automatic ? "" : blocked
      ? "Verificación completa. Cues con audio faltante: " + blocked + "."
      : "Verificación completa. Todos los cues se pueden ejecutar.");
  } catch (error) {
    notice("No se pudo preparar el audio. " + error.message);
  } finally {
    loading = false;
    renderShow();
    if (target !== project) void prepare({ automatic: true });
  }
}

function missingCueAudio(cue) {
  if (cue.action === "Stop" || cue.action === "Fade") return false;
  return prepared ? !engine.buffers.has(cue.resource) : !versionOf(resourceOf(cue.resource));
}

function skipSelectedCue() {
  const list = rows();
  const next = list[cursor];
  if (pending || !next || !missingCueAudio(next.cue)) return;
  skippedCues.add(next.cue.id);
  notice(next.cue.id + " saltado. " + (list[cursor + 1] ? "El siguiente cue requiere GO." : "Fin de la lista."));
  navigate(cursor + 1);
  if (!$("go").disabled) $("go").focus({ preventScroll: true });
  else if (!$("skip").hidden) $("skip").focus({ preventScroll: true });
}
function duration(cue, resource) {
  if (cue.seconds !== null) return cue.seconds;
  if (cue.action === "Stop") return 0;
  if (resource.bus === "AMB") return project.ambientFade;
  if (cue.action === "Crossfade" && resource.bus === "MUS") return project.musicFade;
  return cue.action === "Fade" || cue.action === "Crossfade" ? project.allFade : 0;
}
function fire(resource, cue, seconds) {
  const voices = engine.playing(resource.bus);
  if (cue.action === "Stop" || cue.action === "Fade") {
    for (const voice of voices.filter(voice => voice.resource === resource.id)) engine.end(voice, seconds);
    return;
  }
  engine.start(resource, resource.volume * cue.volume, seconds);
  if (resource.bus !== "SFX" || cue.action === "Crossfade") {
    const outgoing = cue.action === "Play" && resource.bus === "MUS" ? 0 : seconds;
    for (const voice of voices) engine.end(voice, outgoing);
  }
}

async function execute(row, advance) {
  if (!row || !prepared || pending) return;
  if (missingCueAudio(row.cue)) {
    notice(row.cue.resource + " no está disponible. Usa Saltar cue para avanzar o carga el archivo.");
    return;
  }
  const token = generation;
  const expectedCursor = cursor;
  pending = true;
  try {
    await engine.unlock();
    if (generation !== token) return;
    const { cue, scene } = row;
    const resource = resourceOf(cue.resource);
    const startsAmbient = resource.bus === "AMB" && ["Play", "Crossfade"].includes(cue.action);
    if (liveScene && liveScene !== scene.id && !startsAmbient) engine.stop("AMB", project.ambientFade);
    fire(resource, cue, duration(cue, resource));
    liveScene = scene.id;
    current = row;
    skippedCues.delete(cue.id);
    cueStates.set(cue.id, (cueStates.get(cue.id) || 0) + 1);
    if (advance && cursor === expectedCursor) cursor++;
    notice("");
  } catch (error) {
    notice("Error al ejecutar el cue. " + error.message);
  } finally {
    pending = false;
    renderShow(true);
  }
}
async function quick(resource) {
  if (!prepared || !engine.buffers.has(resource.id)) return;
  const token = generation;
  try {
    await engine.unlock();
    if (token === generation) engine.start(resource, resource.volume, 0);
  } catch (error) { notice(error.message); }
}

function navigate(index) {
  cursor = Math.max(0, Math.min(rows().length, index));
  renderShow(true);
}
function renderPendingAudio(missing) {
  $("missingAudio").hidden = missing.length === 0;
  $("missingSummary").textContent = "Audios pendientes · " + missing.length;
  const list = $("missingList");
  list.replaceChildren();
  for (const resource of missing) {
    const item = node("li");
    const description = node("div");
    description.append(node("strong", resource.id + " · " + resource.label));
    const scenes = project.scenes.filter(scene => scene.cues.some(cue => cue.resource === resource.id));
    const detail = unavailable.has(resource.id) ? "No se pudo leer la versión activa" : "Sin versión activa";
    description.append(node("p", detail + (scenes.length ? " · " + scenes.map(scene => scene.name).join(", ") : ""), { className: "subtle" }));
    const file = audioFileInput(blob => {
      addAudioVersion(resource, blob, true);
      void prepare({ automatic: true });
    });
    file.hidden = true;
    const load = button("Cargar audio", () => file.click(), item, loading);
    load.setAttribute("aria-label", "Cargar audio para " + resource.label);
    item.prepend(description);
    item.append(file);
    list.append(item);
  }
}

function renderReadiness() {
  const missing = project.resources.filter(resource => !versionOf(resource) || unavailable.has(resource.id));
  renderPendingAudio(missing);
  const count = project.resources.length;
  const detail = missing.length ? " · Faltan o no se pueden leer: " + missing.map(resource => resource.id).join(", ") : "";
  $("readiness").textContent = loading ? "Verificando y decodificando audios…" :
    (prepared ? engine.buffers.size + "/" + count + " recursos listos" :
      count - missing.length + "/" + count + " recursos asignados · Precarga pendiente") + detail;
  if (prepared) {
    const perBus = buses.slice(0, 3).map(bus => {
      const items = project.resources.filter(resource => resource.bus === bus);
      return bus + " " + items.filter(resource => engine.buffers.has(resource.id)).length + "/" + items.length;
    });
    $("readiness").textContent += " · " + perBus.join(" · ");
  }
  $("prepare").disabled = loading;
}
function rowLabel(row) {
  return row ? row.cue.id + " · " + resourceOf(row.cue.resource).label + " · " + row.cue.action : "—";
}
function keyLabel(key) {
  return ({ " ": "Espacio", Escape: "Esc", ArrowUp: "↑", ArrowDown: "↓" })[key] || key || "—";
}
function renderRehearsal() {
  const control = $("rehearsalScene");
  const selected = control.value;
  const scenes = project.scenes.filter(scene => scene.cues.length);
  control.replaceChildren(...scenes.map(scene => node("option", scene.name, { value: scene.id })));
  if (scenes.some(scene => scene.id === selected)) control.value = selected;
  control.disabled = $("startRehearsal").disabled = $("firstCue").disabled = loading || !scenes.length;
}

function positionRehearsal(index, message) {
  reset(index);
  notice(message);
  const target = !$("go").disabled ? $("go") : !$("skip").hidden ? $("skip") : $("prepare");
  target.focus({ preventScroll: true });
  $("go").scrollIntoView({ block: "center" });
}

function returnToFirstCue() {
  if (loading || !rows().length) return;
  positionRehearsal(0, "Primer cue seleccionado. Pulsa GO para comenzar.");
}

function renderShow(scroll = false) {
  const list = rows();
  const next = list[cursor];
  $("title").textContent = project.name;
  $("sceneNow").textContent = (project.scenes.find(scene => scene.id === liveScene)?.name || "Sin escena activa") +
    (next ? " · Selección: " + next.scene.name : "");
  $("current").textContent = rowLabel(current);
  $("next").textContent = rowLabel(next);
  $("trigger").textContent = next?.cue.trigger || "";
  $("technical").textContent = next?.cue.notes || "";
  $("go").querySelector("kbd").textContent = keyLabel(project.keys.go);
  $("stop").querySelector("kbd").textContent = keyLabel(project.keys.stop);
  const canSkip = !!next && missingCueAudio(next.cue);
  $("skip").hidden = !canSkip;
  $("go").disabled = !prepared || !next || canSkip;
  $("repeat").disabled = !prepared || !current;
  $("prev").disabled = cursor === 0;
  $("forward").disabled = cursor >= list.length - 1;
  $("scenes").replaceChildren();
  for (const scene of project.scenes) {
    button(scene.name, () => navigate(list.findIndex(row => row.scene.id === scene.id)), $("scenes"), !scene.cues.length);
  }
  const oldScroll = $("cueList").scrollTop;
  $("cueList").replaceChildren();
  list.forEach((row, index) => {
    const li = node("li");
    const runCount = cueStates.get(row.cue.id);
    const missing = missingCueAudio(row.cue);
    const status = skippedCues.has(row.cue.id) ? "Saltado" : runCount ? "Ejecutado ×" + runCount : "Pendiente";
    const control = button(row.scene.name + " / " + row.order + " · " + rowLabel(row), () => navigate(index), li);
    control.append(node("small", [status, missing ? "Falta audio" : ""].filter(Boolean).join(" · ")));
    control.setAttribute("aria-current", String(index === cursor));
    $("cueList").append(li);
  });
  $("cueList").scrollTop = oldScroll;
  if (scroll && next) {
    const viewport = $("cueList").getBoundingClientRect();
    const selected = $("cueList").children[cursor].getBoundingClientRect();
    if (selected.bottom > viewport.bottom) $("cueList").scrollTop += selected.bottom - viewport.bottom;
    if (selected.top < viewport.top) $("cueList").scrollTop += selected.top - viewport.top;
  }
  $("effects").replaceChildren();
  for (const resource of project.resources.filter(resource => resource.bus === "SFX")) {
    const control = button(resource.label, () => quick(resource), $("effects"), !engine.buffers.has(resource.id));
    if (project.keys[resource.id]) control.append(node("kbd", keyLabel(project.keys[resource.id])));
  }
  renderReadiness();
  renderRehearsal();
}
function refreshMeters() {
  for (const bus of buses) {
    const output = $("meter-" + bus);
    if (!output) continue;
    const voices = engine.playing(bus);
    const latest = voices.at(-1);
    output.textContent = latest ? (bus === "Master" ? voices.length + " pistas" :
      latest.label + (voices.length > 1 ? " +" + (voices.length - 1) : "")) +
      " · " + fmtTime(engine.context.currentTime - latest.start) + (latest.stopping ? " · Fade" : "") : "En espera";
  }
}
function renderMixer() {
  $("mixer").replaceChildren();
  for (const bus of buses) {
    const config = project.mixer[bus];
    const panel = node("div", "", { className: "bus" });
    panel.append(node("strong", bus), node("output", "", { id: "meter-" + bus }));
    const slider = input(panel, "Nivel · " + Math.round(config.volume * 100) + "%", config.volume,
      () => save(), { type: "range", min: 0, max: 1, step: .01 });
    slider.oninput = () => {
      config.volume = Number(slider.value);
      slider.parentElement.firstChild.textContent = "Nivel · " + Math.round(config.volume * 100) + "%";
      engine.mix(project.mixer);
    };
    const controls = node("div", "", { className: "actions" });
    const mute = button("Mute", () => {
      config.mute = !config.mute;
      mute.setAttribute("aria-pressed", String(config.mute));
      mute.textContent = config.mute ? "Silenciado" : "Mute";
      engine.mix(project.mixer);
      save();
    }, controls);
    mute.setAttribute("aria-pressed", String(config.mute));
    if (config.mute) mute.textContent = "Silenciado";
    button("Fade", () => engine.stop(bus, project.allFade), controls);
    button("Stop", () => bus === "Master" ? emergency() : engine.stop(bus), controls);
    panel.append(controls);
    $("mixer").append(panel);
  }
  refreshMeters();
}

function update(value, key, next) {
  value[key] = next;
  save();
}
function structuralChange() {
  reset();
  save();
  renderEditor();
}
function resourceChanged() {
  invalidate();
  save();
  renderShow();
  renderEditor();
}
function renderEditor() {
  if (!editing) return;
  const controls = $("projectControls");
  controls.replaceChildren();
  select(controls, "Abrir proyecto", project.id, projects.map(item => [item.id, item.name]),
    id => openProject(projects.find(item => item.id === id)));
  button("Nuevo proyecto", async () => {
    try { await addProject(makeProject("Nuevo proyecto")); }
    catch (error) { notice(error.message); }
  }, controls);
  const restore = node("input", "", { type: "file", accept: ".json,application/json", hidden: true });
  restore.onchange = async () => {
    const file = restore.files[0];
    if (!file) return;
    try {
      await addProject(await importProject(file));
      notice("Respaldo restaurado como proyecto independiente.");
    } catch (error) { notice("No se pudo importar. " + error.message); }
    restore.value = "";
  };
  controls.append(restore);
  button("Importar respaldo", () => restore.click(), controls);
  const exportButton = button("Exportar respaldo", async () => {
    exportButton.disabled = true;
    try { await exportProject(project); }
    catch (error) { notice("No se pudo exportar. " + error.message); }
    finally { exportButton.disabled = false; }
  }, controls);
  button("Volver al primer cue", returnToFirstCue, controls, !rows().length);
  button("Detener monitor", () => engine.stopPreview(), controls);

  const settings = $("settings");
  settings.replaceChildren();
  input(settings, "Nombre del proyecto", project.name, value => {
    if (!value.trim()) return;
    update(project, "name", value.trim());
    $("title").textContent = project.name;
    controls.querySelector("select").selectedOptions[0].textContent = project.name;
  }, { required: true });
  for (const [id, label] of [["ambientFade", "Transición AMB (s)"], ["musicFade", "Crossfade MUS (s)"], ["allFade", "Fade All (s)"]]) {
    number(settings, label, project[id], 60, value => update(project, id, value));
  }
  const monitor = node("select");
  monitor.append(node("option", "Salida predeterminada", { value: "" }));
  field(settings, "Salida de preescucha", monitor);
  monitor.onchange = () => update(project, "monitor", monitor.value);
  if (engine.previewAudio.setSinkId && navigator.mediaDevices?.enumerateDevices) {
    navigator.mediaDevices.enumerateDevices().then(devices => {
      for (const device of devices.filter(device => device.kind === "audiooutput" && device.deviceId !== "default" && device.deviceId)) {
        monitor.append(node("option", device.label || "Salida " + monitor.length, { value: device.deviceId }));
      }
      if (project.monitor && !Array.from(monitor.options).some(option => option.value === project.monitor)) {
        monitor.append(node("option", "Salida guardada (verificar conexión)", { value: project.monitor }));
      }
      monitor.value = project.monitor;
    }).catch(error => notice("No se pudieron listar salidas. " + error.message));
    if (navigator.mediaDevices.selectAudioOutput) button("Elegir salida de monitor", async () => {
      try {
        const device = await navigator.mediaDevices.selectAudioOutput();
        await engine.previewAudio.setSinkId(device.deviceId);
        update(project, "monitor", device.deviceId);
        renderEditor();
      } catch (error) { notice(error.message); }
    }, settings);
  } else {
    monitor.disabled = true;
  }

  const descriptions = { go: "GO", prev: "Anterior", forward: "Siguiente", stop: "Stop All" };
  for (const id of Object.keys(defaultKeys)) {
    const key = input(settings, "Atajo · " + (descriptions[id] || id), keyLabel(project.keys[id]), () => {}, { readOnly: true });
    key.onkeydown = event => {
      if (event.key === "Tab" || event.ctrlKey || event.altKey || event.metaKey || event.repeat) return;
      event.preventDefault();
      const value = event.key === "Backspace" && id !== "stop" ? "" :
        event.key.length === 1 ? event.key.toLowerCase() : event.key;
      if (!value && id === "stop") return;
      if (!["", " ", "Escape", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(value) && !/^[a-z0-9]$/.test(value)) return;
      if (value && Object.entries(project.keys).some(([other, used]) => other !== id && used === value)) {
        notice("Ese atajo ya está asignado.");
        return;
      }
      update(project.keys, id, value);
      key.value = keyLabel(value);
      notice("");
      renderShow();
    };
    key.title = "Pulsa una tecla. Retroceso borra la asignación.";
  }
  renderScenesEditor();
  renderResources();
}

function renderScenesEditor() {
  const container = $("editCues");
  const open = new Set([...container.querySelectorAll("details[open]")].map(detail => detail.dataset.scene));
  container.replaceChildren();
  button("Añadir escena", () => {
    const id = uid();
    project.scenes.push({ id, name: "Escena " + (project.scenes.length + 1), cues: [] });
    structuralChange();
    [...container.querySelectorAll("details")].find(detail => detail.dataset.scene === id).open = true;
  }, container);
  project.scenes.forEach((scene, sceneIndex) => {
    const section = node("details", "", { open: open.has(scene.id) });
    section.dataset.scene = scene.id;
    const heading = node("summary", scene.name + " · " + scene.cues.length + " cues");
    section.append(heading);
    const sceneControls = node("div", "", { className: "actions" });
    input(sceneControls, "Nombre de escena", scene.name, value => {
      if (!value.trim()) return;
      update(scene, "name", value.trim());
      heading.textContent = scene.name + " · " + scene.cues.length + " cues";
      renderShow();
    }, { required: true });
    orderButtons(sceneControls, project.scenes, sceneIndex, structuralChange);
    button("Eliminar escena", () => {
      if (scene.cues.length && !confirm("¿Eliminar esta escena y sus cues?")) return;
      project.scenes.splice(sceneIndex, 1);
      structuralChange();
    }, sceneControls, project.scenes.length === 1);
    button("Añadir cue", () => {
      scene.cues.push({ ...newCue(project.resources[0].id), id: nextCueId() });
      structuralChange();
    }, sceneControls, !project.resources.length);
    section.append(sceneControls);
    scene.cues.forEach((cue, index) => {
      const row = node("div", "", { className: "edit-row" });
      row.append(node("strong", (index + 1) + " · " + cue.id));
      const fields = node("div", "", { className: "form-grid" });
      select(fields, "Recurso", cue.resource, project.resources.map(resource => [resource.id, resource.id + " · " + resource.label]),
        value => { update(cue, "resource", value); renderShow(); });
      select(fields, "Acción", cue.action, actions.map(action => [action, action]),
        value => { update(cue, "action", value); renderShow(); });
      number(fields, "Volumen (0–1)", cue.volume, 1, value => update(cue, "volume", value));
      number(fields, "Transición (s, vacío usa el ajuste general)", cue.seconds, 60, value => update(cue, "seconds", value), true);
      input(fields, "Activador", cue.trigger, value => { update(cue, "trigger", value); renderShow(); });
      const notes = field(fields, "Notas técnicas", node("textarea", "", { value: cue.notes, rows: 2 }));
      notes.onchange = () => { update(cue, "notes", notes.value); renderShow(); };
      row.append(fields);
      const buttons = node("div", "", { className: "actions" });
      orderButtons(buttons, scene.cues, index, structuralChange);
      select(buttons, "Mover a escena", scene.id, project.scenes.map(item => [item.id, item.name]), id => {
        scene.cues.splice(index, 1);
        project.scenes.find(item => item.id === id).cues.push(cue);
        structuralChange();
      });
      button("Seleccionar para ensayo", () => {
        navigate(rows().findIndex(item => item.cue === cue));
        $("go").scrollIntoView({ block: "center" });
      }, buttons);
      button("Eliminar cue", () => {
        scene.cues.splice(index, 1);
        structuralChange();
      }, buttons);
      row.append(buttons);
      section.append(row);
    });
    container.append(section);
  });
}

function nextCueId() {
  const used = new Set(rows().map(row => row.cue.id));
  let n = 1;
  while (used.has("C" + String(n).padStart(2, "0"))) n++;
  return "C" + String(n).padStart(2, "0");
}
function orderButtons(parent, items, index, change) {
  const move = offset => {
    const other = index + offset;
    [items[index], items[other]] = [items[other], items[index]];
    change();
  };
  button("Subir", () => move(-1), parent, index === 0);
  button("Bajar", () => move(1), parent, index === items.length - 1);
}
function audioFileInput(onFile) {
  const control = node("input", "", { type: "file", accept: ".wav,.mp3" });
  control.onchange = () => {
    const blob = control.files[0];
    control.value = "";
    if (!blob) return;
    if (!/\.(mp3|wav)$/i.test(blob.name)) {
      notice("Selecciona un WAV o MP3.");
      return;
    }
    onFile(blob);
  };
  return control;
}

function addAudioVersion(resource, blob, activate = false) {
  const version = { id: uid(), name: blob.name, blob };
  resource.versions.push(version);
  if (activate || !resource.active) resource.active = version.id;
  resourceChanged();
}

function renderResources() {
  const container = $("resources");
  container.replaceChildren();
  for (const resource of project.resources) {
    const panel = node("div", "", { className: "resource" });
    panel.append(node("h3", resource.id + " · " + resource.label));
    input(panel, "Nombre del recurso", resource.label, label => {
      if (!label.trim()) return;
      update(resource, "label", label.trim());
      panel.querySelector("h3").textContent = resource.id + " · " + resource.label;
      renderShow();
    }, { required: true });
    number(panel, "Volumen del recurso (0–1)", resource.volume, 1, value => update(resource, "volume", value));
    const versions = resource.versions.map(version => [version.id, version.name]);
    select(panel, "Versión activa", resource.active, [["", "Sin audio"], ...versions], value => {
      resource.active = value;
      resourceChanged();
    });
    field(panel, "Añadir versión WAV o MP3", audioFileInput(blob => addAudioVersion(resource, blob)));
    if (versions.length) {
      const audition = select(panel, "Versión para comparar", resource.active || versions[0][0], versions, () => {});
      button("Escuchar en monitor", async () => {
        try { await engine.preview(resource.versions.find(version => version.id === audition.value), project.monitor); }
        catch (error) { notice("Falló la preescucha. " + error.message); }
      }, panel);
      button("Quitar versión seleccionada", () => {
        const version = resource.versions.find(version => version.id === audition.value);
        if (!confirm("¿Quitar " + version.name + " de este proyecto?")) return;
        resource.versions = resource.versions.filter(item => item !== version);
        if (resource.active === version.id) resource.active = "";
        resourceChanged();
      }, panel);
    }
    container.append(panel);
  }
}

$("prepare").onclick = () => prepare();
$("firstCue").onclick = returnToFirstCue;
$("startRehearsal").onclick = () => {
  const index = rows().findIndex(row => row.scene.id === $("rehearsalScene").value);
  if (loading || index === -1) return;
  positionRehearsal(index, rows()[index].scene.name + " seleccionada para ensayo. Pulsa GO para comenzar.");
};
$("stop").onclick = emergency;
$("fade").onclick = () => { generation++; engine.stop("Master", project.allFade); };
$("go").onclick = () => execute(rows()[cursor], true);
$("prev").onclick = () => navigate(cursor - 1);
$("forward").onclick = () => navigate(cursor + 1);
$("skip").onclick = skipSelectedCue;
$("repeat").onclick = () => execute(current, false);
function setEditing(active) {
  editing = active;
  $("edit").hidden = !editing;
  $("mode").setAttribute("aria-pressed", String(editing));
  $("mode").textContent = editing ? "Cerrar edición" : "Editar / ensayar";
  if (editing) {
    renderEditor();
    $("edit").scrollIntoView({ block: "start" });
  } else {
    engine.stopPreview();
    renderShow();
    window.scrollTo(0, 0);
  }
}

function setFunctionMode(active) {
  functionMode = active;
  document.body.classList.toggle("function-mode", active);
  $("functionMode").setAttribute("aria-pressed", String(active));
  $("functionMode").textContent = active ? "Salir del modo función" : "Modo función";
  if (active) {
    if (editing) setEditing(false);
    window.scrollTo(0, 0);
    renderShow(true);
    $("go").focus({ preventScroll: true });
  } else {
    $("functionMode").focus({ preventScroll: true });
  }
}

$("mode").onclick = () => { if (project) setEditing(!editing); };
$("functionMode").onclick = async () => {
  if (functionMode) {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else setFunctionMode(false);
    } catch {
      notice("Usa el control del navegador para salir de pantalla completa.");
    }
    return;
  }
  setFunctionMode(true);
  try {
    await document.documentElement.requestFullscreen();
  } catch {
    notice("Modo función activo en la ventana. El navegador no abrió pantalla completa.");
  }
};
document.addEventListener("fullscreenchange", () => {
  if (functionMode && !document.fullscreenElement) setFunctionMode(false);
});

document.addEventListener("keydown", event => {
  if (!project || event.repeat || event.isComposing || event.ctrlKey || event.altKey || event.metaKey ||
      event.target.closest?.("input,textarea,select,[contenteditable=true]")) return;
  const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
  if (key === project.keys.stop) { event.preventDefault(); emergency(); return; }
  if (editing) return;
  const id = Object.keys(project.keys).find(action => project.keys[action] === key);
  if (!id) return;
  event.preventDefault();
  if (id === "go") execute(rows()[cursor], true);
  else if (id === "prev") navigate(cursor - 1);
  else if (id === "forward") navigate(Math.min(rows().length - 1, cursor + 1));
  else {
    const resource = resourceOf(id);
    if (resource) quick(resource);
  }
});

async function init() {
  try {
    projects = await getProjects();
    if (!projects.length) {
      const initial = makeProject("Pastor alquilado", true);
      await saveProject(initial);
      projects.push(initial);
    }
    for (const item of projects) {
      if (updatePastor(item)) await saveProject(item);
    }
    openProject(projects.find(item => item.id === localStorage.getItem("soundboard-project")) || projects[0]);
    setInterval(refreshMeters, 200);
    if (navigator.storage?.persisted && navigator.storage.persist) {
      if (!(await navigator.storage.persisted())) await navigator.storage.persist();
    }
  } catch (error) {
    $("readiness").textContent = "No se pudo abrir el almacenamiento local. " + error.message;
  }
}
init();
