const buses = ["AMB", "MUS", "SFX", "Master"];
const uid = () => crypto.randomUUID();
const newMixer = () => Object.fromEntries(buses.map(bus => [bus, { volume: 1, mute: false }]));
const defaultKeys = { go: " ", prev: "ArrowUp", forward: "ArrowDown", stop: "Escape", "SFX-01": "1", "SFX-03": "3", "SFX-04": "4", "SFX-05": "5" };
const actions = ["Play", "Stop", "Fade", "Crossfade"];
const pastorRevision = 3;
const newPastorAudio = new Set(["AMB-03", "MUS-02", "MUS-06", "MUS-07", "MUS-08", "MUS-09"]);
const library = [
  ["AMB-01", "Rebaño de ovejas", "media/AMB-01.mp3"],
  ["AMB-02", "Bullicio de ciudad", "media/AMB-02.mp3"],
  ["AMB-03", "Animales del pesebre", "Efectos de sonido/animales pesebre.wav"],
  ["MUS-01", "Música suave general", "banda sonora obra/AMBIENTAL GENERAL.mp3"],
  ["MUS-02", "Leitmotiv de Leví", "banda sonora obra/LEITMOTIV DE LEVI.mp3"],
  ["MUS-03", "Suspenso", "banda sonora obra/SUSPENSO.mp3"],
  ["MUS-04", "Emocional", "banda sonora obra/EMOCIONAL.mp3"],
  ["MUS-05", "Celestial", "banda sonora obra/CELESTIAL.mp3"],
  ["MUS-06", "Tensión", "banda sonora obra/TENSION.mp3"],
  ["MUS-07", "Melancólica", "banda sonora obra/MELANCOLIA.mp3"],
  ["MUS-08", "Triste", "banda sonora obra/TRISTE.mp3"],
  ["MUS-09", "Inspiradora", "banda sonora obra/INSPIRADORA.mp3"],
  ["MUS-10", "Maldad", "banda sonora obra/maldad.mp3"],
  ["SFX-01", "Ovejas alteradas", "Efectos de sonido/freesound_community-sheep-bleating-31117.mp3"],
  ["SFX-03", "Luminosidad del ángel", "Efectos de sonido/soundreality-whoosh-crystal-246753.mp3"],
  ["SFX-04", "Balido individual", "Efectos de sonido/stu9-small-sheep-352868.mp3"],
  ["SFX-05", "Llanto de bebé", "Efectos de sonido/690629_blaubeerbenno_newborn-baby-cry (mp3cut.net).mp3"]
];
const sequence = [
  "AMB-01 MUS-03 MUS-04 MUS-03",
  "MUS-01 MUS-06",
  "AMB-01 MUS-01 MUS-10 SFX-01 MUS-08",
  "AMB-02 MUS-06 MUS-02",
  "MUS-01 MUS-06 MUS-08",
  "AMB-01 MUS-01 MUS-05 SFX-03 SFX-01 MUS-01 MUS-02 MUS-07 MUS-02",
  "AMB-03 MUS-01 SFX-04 MUS-06 SFX-05 MUS-01",
  "MUS-08 MUS-02 MUS-09"
];

function makeProject(name, initial = false) {
  const resources = library.map(([id, label, path]) => ({
    id, label, bus: id.slice(0, 3), volume: 1,
    active: initial && path ? "original" : "",
    versions: initial && path ? [{ id: "original", name: path.split("/").pop(), path }] : []
  }));
  let number = 0;
  const scenes = initial ? sequence.map((row, i) => ({
    id: String(i + 1), name: "Escena " + (i + 1),
    cues: row.split(" ").map(resource => {
      const notes = scriptNotes[number++];
      // Keep the original cue IDs after the removed C11.
      const id = "C" + String(number < 11 ? number : number + 1).padStart(2, "0");
      return { ...newCue(resource), ...notes, id };
    })
  })) : [{ id: uid(), name: "Escena 1", cues: [] }];
  return { id: initial ? "pastor-alquilado" : uid(), name, scenes, resources, mixer: newMixer(),
    ...(initial ? { pastorRevision } : {}), keys: { ...defaultKeys }, ambientFade: 1.5, musicFade: 1.5, allFade: 2, monitor: "" };
}

function newCue(resource) {
  return { id: uid(), resource, action: resource.startsWith("MUS") ? "Crossfade" : "Play",
    volume: 1, seconds: null, trigger: "", notes: "" };
}

const scriptNotes = [
  ["Inicio de escena", "Mantener durante toda la escena"],
  ["Antes de «Listo Efraín, son solo estas ovejas»"],
  ["Antes de «¡Excelente trabajo hijo!»"],
  ["Antes de «Y algunos, más desafortunados que otros…»"],
  ["Inicio de escena"], ["Entra la mamá de Sara"],
  ["Inicio de escena", "Mantener durante toda la escena"], ["Antes de la risa de Leví"],
  ["Después de «tal vez solo te lleves una paliza»"],
  ["Entrada de Yaakov"],
  ["Después de «Adiosito Efrain, nos vemos mañana»"],
  ["Inicio de escena", "Mantener durante toda la escena"], ["Antes de «¡Alto!» del guardia"],
  ["Después de la salida de Matías"],
  ["Inicio de escena"], ["Marca de tensión del guion"], ["Antes de «¿Perder las ovejas?»"],
  ["Inicio de escena", "Mantener durante toda la escena"], ["Antes del diálogo de los pastores"],
  ["Después de «le gusta ayunar, así como a mí»"], ["Aparición del ángel"],
  ["Aparición del ángel", "Solo en los primeros segundos"], ["Después del anuncio del ángel"],
  ["Tras «Te espero allá…»"], ["Antes de la entrada de Marcos"], ["Al terminar el recuerdo"],
  ["Inicio de escena", "Ambiente suave durante toda la escena"], ["Antes de «Vaya, realmente está en un pesebre»"],
  ["Antes de «Ya calla esa oveja Matías»"], ["Antes de «¡Ya fue suficiente!» de María"],
  ["Tras el discurso de María sobre la ovejita"], ["Después del llanto"],
  ["Inicio de escena"], ["Antes de la entrada de Leví"], ["Después de «¡Pues estaremos alertas!»"]
].map(([trigger, notes = ""]) => ({ trigger, notes }));

const db = new Promise((resolve, reject) => {
  const request = indexedDB.open("soundboard-teatral", 1);
  request.onupgradeneeded = () => request.result.createObjectStore("projects", { keyPath: "id" });
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});
async function database(mode, operation) {
  const connection = await db;
  return new Promise((resolve, reject) => {
    const transaction = connection.transaction("projects", mode);
    const request = operation(transaction.objectStore("projects"));
    transaction.oncomplete = () => resolve(request.result);
    transaction.onabort = () => reject(transaction.error);
  });
}
const saveProject = project => database("readwrite", store => store.put(project));
const getProjects = () => database("readonly", store => store.getAll());

function updatePastor(project) {
  const previousRevision = project.pastorRevision || 0;
  if ((project.id !== "pastor-alquilado" && !previousRevision) || previousRevision >= pastorRevision) return false;
  if (previousRevision < 2) {
    project.resources = project.resources.filter(resource => resource.id !== "SFX-02");
    for (const scene of project.scenes) scene.cues = scene.cues.filter(cue => cue.resource !== "SFX-02");
    delete project.keys["SFX-02"];
  }
  for (const [id, , path] of library) {
    if (!path || !/^(AMB|MUS)-/.test(id)) continue;
    if (previousRevision === 2 && !newPastorAudio.has(id)) continue;
    const resource = project.resources.find(item => item.id === id);
    if (!resource || resource.versions.length) continue;
    resource.versions.push({ id: "original", name: path.split("/").pop(), path });
    resource.active = "original";
  }
  project.pastorRevision = pastorRevision;
  return true;
}

function versionURL(path) {
  return path.split("/").map(encodeURIComponent).join("/");
}
async function readVersion(version) {
  if (version.blob) return version.blob;
  const response = await fetch(versionURL(version.path));
  if (!response.ok) throw Error("Archivo no disponible");
  return response.blob();
}

async function exportProject(project) {
  const portable = structuredClone(project);
  for (const resource of portable.resources) {
    for (const version of resource.versions) {
      const blob = await readVersion(version);
      version.data = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result.split(",")[1]);
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(blob);
      });
      version.type = blob.type;
      delete version.blob;
      delete version.path;
    }
  }
  const blob = new Blob([JSON.stringify({ schema: 1, project: portable })], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = Object.assign(document.createElement("a"), { href: url, download: project.name + ".json" });
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function importProject(file) {
  const { schema, project } = JSON.parse(await file.text());
  const valid = (condition) => { if (!condition) throw Error("El respaldo tiene datos inválidos"); };
  const string = value => typeof value === "string";
  const range = (value, maximum) => Number.isFinite(value) && value >= 0 && value <= maximum;
  const unique = items => new Set(items).size === items.length;
  valid(schema === 1 && project && string(project.name) && project.name.trim() &&
    Array.isArray(project.resources) && Array.isArray(project.scenes) && project.scenes.length);
  const resourceIds = project.resources.map(r => r.id);
  valid(unique(resourceIds) && unique(project.scenes.map(s => s.id)));
  for (const resource of project.resources) {
    valid(string(resource.id) && string(resource.label) && buses.slice(0, 3).includes(resource.bus) &&
      range(resource.volume, 1) && Array.isArray(resource.versions) &&
      unique(resource.versions.map(v => v.id)) &&
      (resource.active === "" || resource.versions.some(v => v.id === resource.active)));
    for (const version of resource.versions) {
      valid(string(version.id) && string(version.name) && string(version.data));
      const bytes = Uint8Array.from(atob(version.data), char => char.charCodeAt(0));
      version.blob = new Blob([bytes], { type: string(version.type) ? version.type : "" });
      delete version.data;
      delete version.path;
    }
  }
  for (const scene of project.scenes) {
    valid(string(scene.id) && string(scene.name) && Array.isArray(scene.cues));
    for (const cue of scene.cues) {
      valid(string(cue.id) && resourceIds.includes(cue.resource) && actions.includes(cue.action) &&
        range(cue.volume, 1) && (cue.seconds === null || range(cue.seconds, 60)) &&
        string(cue.trigger) && string(cue.notes));
    }
  }
  valid(unique(project.scenes.flatMap(s => s.cues.map(c => c.id))));
  for (const bus of buses) valid(range(project.mixer?.[bus]?.volume, 1) && typeof project.mixer[bus].mute === "boolean");
  for (const field of ["ambientFade", "musicFade", "allFade"]) valid(range(project[field], 60));
  const keys = Object.keys(defaultKeys).map(id => project.keys?.[id]);
  valid(keys.every(string) && unique(keys.filter(Boolean)) && project.keys.stop);
  updatePastor(project);
  return { ...project, id: uid(), monitor: "" };
}
