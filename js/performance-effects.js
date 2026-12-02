export const PERFORMANCE_EFFECTS = Object.freeze({
  particles: "Particles",
  clears: "Clear animations",
  score: "Score animations",
  transitions: "Screen and theme transitions",
  textures: "Textures",
  materials: "Material relief (use flat colors)",
  shadows: "Shadows",
  gradients: "Gradients",
  overlays: "Decorative overlays",
  audio: "Audio",
  pickup: "Pickup interpolation",
  interface: "Other interface animations",
});

export function effectControls(container, changed) {
  const inputs = {};
  const preset = document.createElement("button");
  preset.type = "button";
  preset.textContent = "Use lightweight preset";
  container.append(preset);
  for (const [key, name] of Object.entries(PERFORMANCE_EFFECTS)) {
    const label = document.createElement("label");
    const input = document.createElement("input");
    input.type = "checkbox";
    input.dataset.performanceEffect = key;
    label.append(input, " Disable " + name);
    container.append(label);
    inputs[key] = input;
  }
  const read = () => Object.fromEntries(Object.entries(inputs).map(([key, input]) => [key, input.checked]));
  function update() {
    const disabled = read();
    preset.textContent = Object.values(disabled).every(Boolean) ? "Restore all effects" : "Use lightweight preset";
    changed(disabled);
  }
  container.addEventListener("change", update);
  preset.addEventListener("click", () => {
    const disable = !Object.values(inputs).every(input => input.checked);
    for (const input of Object.values(inputs)) input.checked = disable;
    update();
  });
  return read;
}
