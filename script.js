document.getElementById("year").textContent = new Date().getFullYear();

const observer = new IntersectionObserver((entries) => {
  entries.forEach((entry) => {
    if (!entry.isIntersecting) return;
    entry.target.classList.add("is-visible");
    observer.unobserve(entry.target);
  });
}, { threshold: 0.16 });

document.querySelectorAll(".project, .skills, .statement, .contact").forEach((element) => observer.observe(element));

const glassNav = document.querySelector(".nav");
const glassPreview = document.getElementById("nav-glass-preview");
if (glassPreview && new URLSearchParams(window.location.search).get("glass") === "classic") {
  glassPreview.disabled = true;
}

/* Optics reference: https://github.com/iyinchao/liquid-glass-studio
 * The Studio shader uses the rim distance and surface normal to refract
 * individual color channels. Here the stationary lens is baked into a map
 * so the browser can apply it directly to the live HTML backdrop.
 */
(() => {
  const nav = glassNav;
  const filter = document.getElementById("nav-glass-filter");
  const image = document.getElementById("nav-refraction-map");
  const svgBackdrop = window.CSS && CSS.supports("backdrop-filter", "url(#nav-glass-filter)");
  if (!filter || !image || !svgBackdrop || !window.ResizeObserver || glassPreview?.disabled) return;

  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  // All channels use one normal field. Slightly different sample distances
  // split existing light at a contrast boundary, even without pointer input.
  const glassIndex = 1.47;
  const edgeDistance = 14;
  const maxShift = 13;
  const channels = [1.12, 1, .86];
  filter.querySelectorAll("feDisplacementMap").forEach((node, i) => {
    node.setAttribute("scale", 2 * maxShift * channels[i]);
  });

  // The same bevel profile applies to every pixel and every viewport.
  const angleLimit = Math.acos(.18);
  const shiftLimit = Math.tan(angleLimit - Math.asin(Math.sin(angleLimit) / glassIndex));
  const profile = Array.from({length: 65}, (_, i) => {
    const t = i / 64;
    const angle = Math.min(angleLimit, Math.acos(t));
    const ray = Math.asin(Math.sin(angle) / glassIndex);
    return -Math.tan(angle - ray) * (1 - t * t) / shiftLimit;
  });

  let previousWidth = 0;
  let previousHeight = 0;

  function paintLens(width, height) {
    if (!width || !height || (width === previousWidth && height === previousHeight)) return;
    previousWidth = width;
    previousHeight = height;

    // One map texel per two CSS pixels is enough for the smooth bevel.
    // Using an odd grid puts a real neutral texel at each symmetry axis.
    canvas.width = Math.ceil(width / 4) * 2 + 1;
    canvas.height = Math.ceil(height / 4) * 2 + 1;
    const map = ctx.createImageData(canvas.width, canvas.height);
    const r = height / 2;
    const straight = Math.max(0, width / 2 - r);

    // A circular bevel supplies a surface angle for each depth into the rim.
    // Snell's law converts that angle into an inward offset on the backdrop.
    for (let y = 0; y < canvas.height; y++) {
      const dy = (y + .5) * height / canvas.height - r;
      for (let x = 0; x < canvas.width; x++) {
        const px = (x + .5) * width / canvas.width - width / 2;
        const dx = px - Math.max(-straight, Math.min(straight, px));
        const length = Math.hypot(dx, dy);
        const depth = r - length;
        let shift = 0;
        if (length > 0 && depth < edgeDistance) {
          const sample = Math.max(0, depth) * 64 / edgeDistance;
          const index = Math.floor(sample);
          shift = (profile[index] + (profile[index + 1] - profile[index]) * (sample - index)) / length;
        }

        const at = (y * canvas.width + x) * 4;
        map.data[at] = Math.round(127.5 * (1 + dx * shift));
        map.data[at + 1] = Math.round(127.5 * (1 + dy * shift));
        map.data[at + 3] = 255;
      }
    }
    ctx.putImageData(map, 0, 0);
    filter.setAttribute("width", width);
    filter.setAttribute("height", height);
    image.setAttribute("width", width);
    image.setAttribute("height", height);
    image.setAttribute("href", canvas.toDataURL("image/png"));
    nav.classList.add("lens-ready");
  }

  const observer = new ResizeObserver(([entry]) => {
    const size = entry.borderBoxSize?.[0];
    paintLens(Math.round(size?.inlineSize ?? nav.offsetWidth), Math.round(size?.blockSize ?? nav.offsetHeight));
  });
  observer.observe(nav, {box: "border-box"});
})();

// One moving lens keeps the link hit areas still, even during fast pointer sweeps.
const hoverLens = document.createElement("span");
hoverLens.className = "nav-hover-lens";
hoverLens.setAttribute("aria-hidden", "true");
glassNav.append(hoverLens);
glassNav.classList.add("hover-lens-ready");
const navLinks = [...glassNav.querySelectorAll("nav a")];
let hoveredLink = null;
let focusedLink = null;

function positionHoverLens() {
  const link = hoveredLink || focusedLink;
  glassNav.classList.toggle("has-hover-lens", Boolean(link));
  if (!link) {
    glassNav.style.setProperty("--glass-light", "0");
    return;
  }
  const bounds = glassNav.getBoundingClientRect();
  const target = link.getBoundingClientRect();
  hoverLens.style.width = `${target.width}px`;
  hoverLens.style.height = `${target.height}px`;
  hoverLens.style.transform = `translate3d(${target.left - bounds.left}px, ${target.top - bounds.top}px, 0)`;
  hoverLens.classList.toggle("is-github", link.classList.contains("nav-github"));
  glassNav.style.setProperty("--glass-light", "1");
  glassNav.style.setProperty("--glass-x", `${target.left - bounds.left + target.width / 2}px`);
  glassNav.style.setProperty("--glass-y", `${target.top - bounds.top + target.height / 2}px`);
}

navLinks.forEach((link) => {
  link.addEventListener("pointerenter", (event) => {
    if (event.pointerType === "touch") return;
    hoveredLink = link;
    positionHoverLens();
  });
  link.addEventListener("focus", () => {
    focusedLink = link.matches(":focus-visible") ? link : null;
    positionHoverLens();
  });
  link.addEventListener("blur", () => {
    focusedLink = null;
    positionHoverLens();
  });
});
glassNav.querySelector("nav").addEventListener("pointerleave", () => {
  hoveredLink = null;
  positionHoverLens();
});
if ("ResizeObserver" in window) {
  const hoverResize = new ResizeObserver(positionHoverLens);
  hoverResize.observe(glassNav);
  navLinks.forEach((link) => hoverResize.observe(link));
}
