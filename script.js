const NASA_DATA = {
  updated: "2026-04-29",
  composition: [
    { key: "ordinary", label: "ORDINARY MATTER", value: 5, shade: 235 },
    { key: "darkMatter", label: "DARK MATTER", value: 27, shade: 130 },
    { key: "darkEnergy", label: "DARK ENERGY", value: 68, shade: 42 },
  ],
  exoplanetArchive: {
    tapBase: "https://exoplanetarchive.ipac.caltech.edu/TAP/sync",
    table: "ps",
    sourceLabel: "NASA EXOPLANET ARCHIVE",
  },
};

const staticFallbackData = {
  status: "FALLBACK",
  confirmedPlanets: 6000,
  methods: [
    { discoverymethod: "Transit", count: 4400 },
    { discoverymethod: "Radial Velocity", count: 1100 },
    { discoverymethod: "Microlensing", count: 240 },
    { discoverymethod: "Imaging", count: 90 },
    { discoverymethod: "Transit Timing Variations", count: 35 },
  ],
  years: [
    { disc_year: 1995, count: 1 },
    { disc_year: 2010, count: 500 },
    { disc_year: 2014, count: 1800 },
    { disc_year: 2018, count: 3800 },
    { disc_year: 2022, count: 5000 },
    { disc_year: 2025, count: 6000 },
  ],
};

const pixelSize = 4;
const pointer = {
  optical: { x: 0.5, y: 0.5, active: false },
  generative: { x: 0.5, y: 0.5, active: false },
};
const hitRegions = {
  opticalCanvas: [],
  informationalCanvas: [],
  generativeCanvas: [],
};
let exoplanetData = { ...staticFallbackData };
let topologyVersion = 0;
let recomputeMessageUntil = 0;

function seededRandom(seed) {
  let value = seed >>> 0;
  return function next() {
    value += 0x6d2b79f5;
    let t = value;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function setupCanvas(canvas) {
  const ratio = window.devicePixelRatio || 1;
  const rect = canvas.getBoundingClientRect();
  canvas.width = Math.max(1, Math.floor(rect.width * ratio));
  canvas.height = Math.max(1, Math.floor(rect.height * ratio));
  const ctx = canvas.getContext("2d");
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.imageSmoothingEnabled = false;
  return { ctx, width: rect.width, height: rect.height };
}

function shade(value, alpha = 1) {
  return `rgba(${value}, ${value}, ${value}, ${alpha})`;
}

function clear(ctx, width, height, tone = 0) {
  ctx.fillStyle = shade(tone);
  ctx.fillRect(0, 0, width, height);
}

function drawPixel(ctx, x, y, size, tone, alpha = 1) {
  ctx.fillStyle = shade(tone, alpha);
  ctx.fillRect(Math.round(x), Math.round(y), size, size);
}

function drawText(ctx, text, x, y, tone = 190, size = 12) {
  ctx.fillStyle = shade(tone);
  ctx.font = `${size}px Consolas, monospace`;
  ctx.fillText(text, x, y);
}

function tapUrl(query) {
  const params = new URLSearchParams({
    query,
    format: "json",
  });
  return `${NASA_DATA.exoplanetArchive.tapBase}?${params.toString()}`;
}

async function fetchJson(query) {
  const response = await fetch(tapUrl(query), { cache: "no-store" });
  if (!response.ok) throw new Error(`NASA TAP ${response.status}`);
  return response.json();
}

function readField(row, names, fallback = undefined) {
  for (const name of names) {
    if (row && row[name] !== undefined && row[name] !== null) return row[name];
  }
  return fallback;
}

async function loadExoplanetData() {
  const liveStatus = document.querySelector("#liveStatus");
  const topologyStatus = document.querySelector("#topologyStatus");
  try {
    const [countRows, methodRows, yearRows] = await Promise.all([
      fetchJson("select count(pl_name) as count from ps where default_flag=1"),
      fetchJson("select discoverymethod,count(pl_name) as count from ps where default_flag=1 group by discoverymethod order by count desc"),
      fetchJson("select disc_year,count(pl_name) as count from ps where default_flag=1 and disc_year is not null group by disc_year order by disc_year"),
    ]);

    exoplanetData = {
      status: "CONNECTED",
      confirmedPlanets: Number(readField(countRows[0], ["count", "COUNT"], staticFallbackData.confirmedPlanets)),
      methods: methodRows
        .map((row) => ({
          discoverymethod: readField(row, ["discoverymethod", "DISCOVERYMETHOD"], "Unknown"),
          count: Number(readField(row, ["count", "COUNT"], 0)),
        }))
        .filter((row) => row.count > 0),
      years: yearRows
        .map((row) => ({
          disc_year: Number(readField(row, ["disc_year", "DISC_YEAR"])),
          count: Number(readField(row, ["count", "COUNT"], 0)),
        }))
        .filter((row) => Number.isFinite(row.disc_year) && row.count > 0),
    };
    liveStatus.textContent = "LIVE DATA: CONNECTED";
    topologyStatus.textContent = "TOPOLOGY: GENERATED FROM CURRENT NASA DATA";
  } catch (error) {
    exoplanetData = { ...staticFallbackData };
    liveStatus.textContent = "LIVE DATA: FALLBACK";
    topologyStatus.textContent = "TOPOLOGY: GENERATED FROM STATIC FALLBACK DATA";
  }
  topologyVersion += 1;
}

function renderOptical(time) {
  const canvas = document.querySelector("#opticalCanvas");
  const { ctx, width, height } = setupCanvas(canvas);
  const random = seededRandom(1609);
  const regions = [];
  clear(ctx, width, height, 4);

  const shiftX = pointer.optical.active ? (pointer.optical.x - 0.5) * 26 : 0;
  const shiftY = pointer.optical.active ? (pointer.optical.y - 0.5) * 18 : 0;
  const cx = width * 0.52 + shiftX;
  const cy = height * 0.5 + shiftY;
  const radius = Math.min(width, height) * 0.43;

  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.clip();
  clear(ctx, width, height, 9);

  for (let i = 0; i < 390; i += 1) {
    const a = random() * Math.PI * 2;
    const r = Math.sqrt(random()) * radius * 0.96;
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r;
    const flicker = Math.sin(time * 0.0015 + i * 2.17) * 16;
    const tone = 118 + random() * 94 + flicker;
    const size = random() > 0.94 ? 2 : 1;
    ctx.fillStyle = shade(tone, 0.78);
    ctx.fillRect(x, y, size, size);
    if (i % 97 === 0) {
      regions.push({
        x: x - 10,
        y: y - 10,
        w: 20,
        h: 20,
        label: "OBSERVED LIGHT\nOPTICAL MEDIUM\nHUMAN EYE",
      });
    }
  }

  ctx.globalAlpha = 0.28;
  for (let i = 0; i < 840; i += 1) {
    const t = random();
    const x = cx - radius * 1.05 + t * radius * 2.1;
    const band = Math.sin(t * Math.PI * 2.2) * 18;
    const y = cy + band + (random() - 0.5) * 74;
    if ((x - cx) ** 2 + (y - cy) ** 2 < radius ** 2) {
      ctx.fillStyle = shade(150 + random() * 55, 0.36);
      ctx.fillRect(x, y, random() > 0.98 ? 2 : 1, 1);
    }
  }
  ctx.globalAlpha = 1;

  ctx.strokeStyle = shade(170, 0.34);
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(cx, cy, radius - 0.5, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy, radius * 0.74, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = shade(190, 0.42);
  ctx.beginPath();
  ctx.moveTo(cx - 34, cy);
  ctx.lineTo(cx + 34, cy);
  ctx.moveTo(cx, cy - 34);
  ctx.lineTo(cx, cy + 34);
  ctx.stroke();

  ctx.restore();

  const vignetteSteps = 20;
  for (let i = 0; i < vignetteSteps; i += 1) {
    ctx.strokeStyle = shade(0, 0.055);
    ctx.lineWidth = 12;
    ctx.beginPath();
    ctx.arc(cx, cy, radius + i * 5, 0, Math.PI * 2);
    ctx.stroke();
  }

  drawText(ctx, "OPTICAL MEDIUM / HAND-REGISTERED CELESTIAL FIELD", 18, 28, 168);
  drawText(ctx, "1543 / 1609 / 1610", 18, height - 24, 150);
  hitRegions.opticalCanvas = regions;
}

function renderInformational(time) {
  const canvas = document.querySelector("#informationalCanvas");
  const { ctx, width, height } = setupCanvas(canvas);
  const regions = [];
  clear(ctx, width, height, 2);

  const opticalRandom = seededRandom(1609);
  const cx = width * 0.52;
  const cy = height * 0.46;
  const radius = Math.min(width, height) * 0.48;
  const scan = (time * 0.052) % height;

  // Background: degraded optical universe, still visible beneath extraction layers.
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.clip();
  clear(ctx, width, height, 5);

  for (let i = 0; i < 520; i += 1) {
    const a = opticalRandom() * Math.PI * 2;
    const r = Math.sqrt(opticalRandom()) * radius * 0.98;
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r;
    const scanDistance = Math.abs(y - scan);
    const erasedByScan = scanDistance < 10 ? 0.25 : 1;
    const flicker = 0.75 + Math.sin(time * 0.004 + i * 1.9) * 0.25;
    const tone = 76 + opticalRandom() * 58;
    const alpha = (0.08 + opticalRandom() * 0.08) * erasedByScan * flicker;
    ctx.fillStyle = shade(tone, alpha);
    ctx.fillRect(x, y, 1.5, 1.5);
    if (opticalRandom() > 0.62) {
      ctx.fillStyle = shade(tone, alpha * 0.34);
      ctx.fillRect(x - 1, y, 3, 1);
      ctx.fillRect(x, y - 1, 1, 3);
    }
  }

  for (let i = 0; i < 1500; i += 1) {
    const t = opticalRandom();
    const x = cx - radius * 1.08 + t * radius * 2.16;
    const band = Math.sin(t * Math.PI * 2.2) * 18;
    const y = cy + band + (opticalRandom() - 0.5) * 84;
    if ((x - cx) ** 2 + (y - cy) ** 2 < radius ** 2) {
      const gridCut = Math.abs((x % 32) - 16) > 14 || Math.abs((y % 32) - 16) > 14;
      const waveBand =
        cy -
        10 +
        Math.sin((x / width) * Math.PI * 9 + time * 0.004) * 28 +
        Math.sin((x / width) * Math.PI * 31 + time * 0.002) * 8;
      const waveCompression = Math.abs(y - waveBand) < 12 ? 0.35 : 1;
      const alpha = (gridCut ? 0.045 : 0.15) * waveCompression;
      ctx.fillStyle = shade(120 + opticalRandom() * 52, alpha);
      ctx.fillRect(x, y, 1, 1);
      if (opticalRandom() > 0.78) {
        ctx.fillRect(x + 1, y, 1, 1);
      }
    }
  }

  ctx.strokeStyle = shade(128, 0.12);
  ctx.beginPath();
  ctx.arc(cx, cy, radius - 0.5, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // Mid layer: structures intrude into the optical field and cut it apart.
  ctx.fillStyle = shade(0, 0.3);
  for (let x = 32; x < width; x += 96) {
    ctx.fillRect(x, 0, 9, height);
  }
  for (let y = 38; y < height; y += 92) {
    ctx.fillRect(0, y, width, 8);
  }

  ctx.strokeStyle = shade(78, 0.58);
  ctx.lineWidth = 1;
  for (let x = 0; x < width; x += 32) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, height);
    ctx.stroke();
  }
  for (let y = 0; y < height; y += 32) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
    ctx.stroke();
  }

  const samplingRandom = seededRandom(2027 + Math.floor(time / 180));
  for (let i = 0; i < 84; i += 1) {
    const x = Math.floor((samplingRandom() * width) / 16) * 16;
    const y = Math.floor((samplingRandom() * height) / 16) * 16;
    const pulse = 0.18 + Math.abs(Math.sin(time * 0.006 + i)) * 0.32;
    drawPixel(ctx, x, y, 3, 150 + samplingRandom() * 70, pulse);
  }

  // Foreground: NASA 5 / 27 / 68 is read as segments, spectrum, and waveform.
  const dataBaseX = width * 0.08;
  const dataBaseY = height * 0.17;
  const dataW = width * 0.78;
  let segmentX = dataBaseX;
  NASA_DATA.composition.forEach((item, index) => {
    const segmentW = dataW * (item.value / 100);
    const jitter = Math.sin(time * 0.004 + index * 1.7) * 3;
    ctx.fillStyle = shade(item.shade, 0.58);
    ctx.fillRect(segmentX, dataBaseY + jitter, segmentW, 3);
    ctx.fillStyle = shade(0, 0.2);
    ctx.fillRect(segmentX, dataBaseY + jitter + 5, segmentW, 6);
    drawText(ctx, `${item.label} ${item.value}%`, segmentX, dataBaseY - 10 + index * 13, 142, 10);
    regions.push({
      x: segmentX,
      y: dataBaseY - 18,
      w: segmentW,
      h: 42,
      label: `SIGNAL\nFREQUENCY\nSAMPLE\nDECODED IMAGE\n${item.label}: ${item.value}%`,
    });
    segmentX += segmentW;
  });

  const waveX = width * 0.08;
  const waveY = height * 0.42;
  const waveW = width * 0.84;
  const waveH = height * 0.26;
  ctx.fillStyle = shade(0, 0.2);
  ctx.fillRect(waveX, waveY, waveW, waveH);
  ctx.strokeStyle = shade(196, 0.66);
  ctx.beginPath();
  for (let i = 0; i < waveW; i += 1) {
    const t = i / waveW;
    const y =
      waveY +
      waveH / 2 +
      Math.sin(t * Math.PI * 9 + time * 0.004) * 28 +
      Math.sin(t * Math.PI * 31 + time * 0.002) * 8;
    if (i === 0) ctx.moveTo(waveX + i, y);
    else ctx.lineTo(waveX + i, y);
  }
  ctx.stroke();

  ctx.strokeStyle = shade(205, 0.18);
  ctx.beginPath();
  ctx.moveTo(waveX, waveY + waveH / 2);
  ctx.lineTo(waveX + waveW, waveY + waveH / 2);
  ctx.stroke();

  const spectrumY = height * 0.75;
  for (let i = 0; i < 64; i += 1) {
    const x = width * 0.09 + i * ((width * 0.82) / 64);
    const h =
      8 +
      Math.abs(Math.sin(i * 0.62 + time * 0.002)) * 42 +
      Math.abs(Math.sin(i * 0.13)) * 24;
    ctx.fillStyle = shade(96 + h * 1.4, 0.62);
    ctx.fillRect(x, spectrumY - h, 3, h);
    if (i % 9 === 0) {
      ctx.fillStyle = shade(0, 0.36);
      ctx.fillRect(x - 3, spectrumY - h - 4, 9, h + 8);
    }
  }

  const blockRandom = seededRandom(6811);
  for (let b = 0; b < 5; b += 1) {
    const bx = width * (0.18 + blockRandom() * 0.62);
    const by = height * (0.22 + blockRandom() * 0.52);
    const cols = 5 + Math.floor(blockRandom() * 5);
    const rows = 3 + Math.floor(blockRandom() * 4);
    ctx.fillStyle = shade(0, 0.34);
    ctx.fillRect(bx - 3, by - 3, cols * 7 + 6, rows * 7 + 6);
    for (let row = 0; row < rows; row += 1) {
      for (let col = 0; col < cols; col += 1) {
        if (blockRandom() > 0.38) {
          const tone = 74 + blockRandom() * 110 + Math.sin(time * 0.006 + row + col) * 16;
          drawPixel(ctx, bx + col * 7, by + row * 7, 4, tone, 0.55);
        }
      }
    }
  }

  ctx.fillStyle = shade(230, 0.16);
  ctx.fillRect(0, scan, width, 2);
  ctx.fillStyle = shade(0, 0.22);
  ctx.fillRect(0, scan + 4, width, 14);
  drawText(ctx, "OPTICAL SIGNAL / DEGRADED BY DATA EXTRACTION", 18, 26, 176);
  drawText(ctx, "VISUAL TRANSLATION / WAVEFORM, SPECTRUM, SEGMENTS", waveX, 26, 148);
  hitRegions.informationalCanvas = regions;
}

function cumulativeYears() {
  let total = 0;
  return exoplanetData.years
    .slice()
    .sort((a, b) => a.disc_year - b.disc_year)
    .map((item) => {
      total += item.count;
      return { year: item.disc_year, total };
    });
}

function dominantMethod() {
  return exoplanetData.methods.slice().sort((a, b) => b.count - a.count)[0] || {
    discoverymethod: "Unknown",
    count: 0,
  };
}

function methodMotion(method, x, y, time, random, influence) {
  const name = method.toLowerCase();
  if (name.includes("transit")) {
    const blink = Math.sin(time * 0.006 + x * 0.03) > 0.58 ? 0.18 : 1;
    return { x, y, alpha: blink * influence };
  }
  if (name.includes("radial")) {
    return { x: x + Math.sin(time * 0.008 + y * 0.07) * 5, y, alpha: influence };
  }
  if (name.includes("imaging")) {
    return { x, y, alpha: random() > 0.82 ? influence : influence * 0.28 };
  }
  if (name.includes("micro")) {
    const twist = Math.sin((x + y) * 0.03 + time * 0.004) * 9;
    return { x: x + twist, y: y - twist * 0.35, alpha: influence };
  }
  return { x, y: y + Math.sin(time * 0.004 + x * 0.02) * 2, alpha: influence * 0.78 };
}

function renderGenerative(time) {
  const canvas = document.querySelector("#generativeCanvas");
  const { ctx, width, height } = setupCanvas(canvas);
  const regions = [];
  clear(ctx, width, height, 0);

  const seed = exoplanetData.confirmedPlanets + topologyVersion * 1009;
  const random = seededRandom(seed);
  const methods = exoplanetData.methods.length ? exoplanetData.methods : staticFallbackData.methods;
  const totalMethodCount = methods.reduce((sum, item) => sum + item.count, 0) || 1;
  const density = Math.min(1200, Math.max(260, Math.round(exoplanetData.confirmedPlanets / 5)));
  const years = cumulativeYears();
  const minYear = years[0]?.year || 1995;
  const maxYear = years.at(-1)?.year || 2025;
  const dominant = dominantMethod();

  for (let i = 0; i < density; i += 1) {
    let methodIndex = 0;
    let selector = random() * totalMethodCount;
    for (let m = 0; m < methods.length; m += 1) {
      selector -= methods[m].count;
      if (selector <= 0) {
        methodIndex = m;
        break;
      }
    }

    const method = methods[methodIndex];
    const yearLayer = years.length ? years[Math.floor(random() * years.length)] : { year: 2025, total: density };
    const depth = (yearLayer.year - minYear) / Math.max(1, maxYear - minYear);
    const clusterX = width * (0.18 + methodIndex / Math.max(1, methods.length - 1) * 0.64);
    const clusterY = height * (0.28 + depth * 0.5);
    const spread = 38 + Math.sqrt(method.count) * 1.9;
    const pull = Math.pow(random(), 2.4);
    let x = clusterX + (random() - 0.5) * spread * pull;
    let y = clusterY + (random() - 0.5) * spread * pull;

    if (pointer.generative.active) {
      x += (pointer.generative.x * width - x) * 0.045;
      y += (pointer.generative.y * height - y) * 0.045;
    }

    const motion = methodMotion(method.discoverymethod, x, y, time, random, 0.5 + depth * 0.48);
    const tone = 54 + depth * 150 + Math.min(42, Math.sqrt(method.count));
    drawPixel(ctx, motion.x, motion.y, pixelSize, tone, motion.alpha);
  }

  for (let i = 0; i < methods.length; i += 1) {
    const x = width * (0.18 + i / Math.max(1, methods.length - 1) * 0.64);
    ctx.strokeStyle = shade(60, 0.45);
    ctx.beginPath();
    ctx.moveTo(x, 38);
    ctx.lineTo(x, height - 38);
    ctx.stroke();
    drawText(ctx, methods[i].discoverymethod.toUpperCase().slice(0, 18), x - 38, height - 18, 136, 10);
  }

  if (Date.now() < recomputeMessageUntil) {
    drawText(ctx, "RECOMPUTING TOPOLOGY FROM CURRENT NASA DATA", 24, 30, 230, 12);
  } else {
    drawText(ctx, `${NASA_DATA.exoplanetArchive.sourceLabel} / ${exoplanetData.status}`, 24, 30, 174, 12);
  }
  drawText(ctx, `CONFIRMED PLANETS: ${exoplanetData.confirmedPlanets}+`, 24, 50, 210, 12);
  drawText(ctx, `DOMINANT METHOD: ${dominant.discoverymethod}`, 24, 70, 174, 12);

  regions.push({
    x: 0,
    y: 0,
    w: width,
    h: height,
    label: `DATA SOURCE: NASA EXOPLANET ARCHIVE\nCONFIRMED PLANETS: ${exoplanetData.confirmedPlanets}+\nDOMINANT METHOD: ${dominant.discoverymethod}\nTOPOLOGY STATE: GENERATED`,
  });
  hitRegions.generativeCanvas = regions;
}

function renderFrame(time) {
  renderOptical(time);
  renderInformational(time);
  renderGenerative(time);
  requestAnimationFrame(renderFrame);
}

function regionFor(canvas, event) {
  const rect = canvas.getBoundingClientRect();
  const x = event.clientX - rect.left;
  const y = event.clientY - rect.top;
  return hitRegions[canvas.id].find((region) => {
    return x >= region.x && x <= region.x + region.w && y >= region.y && y <= region.y + region.h;
  });
}

function setupInteractions() {
  const tooltip = document.querySelector("#tooltip");
  document.querySelector("#opticalCanvas").addEventListener("mousemove", (event) => {
    const rect = event.currentTarget.getBoundingClientRect();
    pointer.optical.active = true;
    pointer.optical.x = (event.clientX - rect.left) / rect.width;
    pointer.optical.y = (event.clientY - rect.top) / rect.height;
    showTooltip(event.currentTarget, event, tooltip);
  });
  document.querySelector("#opticalCanvas").addEventListener("mouseleave", () => {
    pointer.optical.active = false;
    tooltip.style.display = "none";
  });

  document.querySelector("#informationalCanvas").addEventListener("mousemove", (event) => {
    showTooltip(event.currentTarget, event, tooltip);
  });
  document.querySelector("#informationalCanvas").addEventListener("mouseleave", () => {
    tooltip.style.display = "none";
  });

  const generativeCanvas = document.querySelector("#generativeCanvas");
  generativeCanvas.addEventListener("mousemove", (event) => {
    const rect = event.currentTarget.getBoundingClientRect();
    pointer.generative.active = true;
    pointer.generative.x = (event.clientX - rect.left) / rect.width;
    pointer.generative.y = (event.clientY - rect.top) / rect.height;
    showTooltip(event.currentTarget, event, tooltip);
  });
  generativeCanvas.addEventListener("mouseleave", () => {
    pointer.generative.active = false;
    tooltip.style.display = "none";
  });
  generativeCanvas.addEventListener("click", () => {
    topologyVersion += 1;
    recomputeMessageUntil = Date.now() + 1700;
    document.querySelector("#topologyStatus").textContent = "RECOMPUTING TOPOLOGY FROM CURRENT NASA DATA";
    window.setTimeout(() => {
      document.querySelector("#topologyStatus").textContent =
        exoplanetData.status === "CONNECTED"
          ? "TOPOLOGY: GENERATED FROM CURRENT NASA DATA"
          : "TOPOLOGY: GENERATED FROM STATIC FALLBACK DATA";
    }, 1700);
  });
}

function showTooltip(canvas, event, tooltip) {
  const region = regionFor(canvas, event);
  if (!region) {
    tooltip.style.display = "none";
    return;
  }
  tooltip.textContent = region.label;
  tooltip.style.display = "block";
  tooltip.style.left = `${event.clientX + 14}px`;
  tooltip.style.top = `${event.clientY + 14}px`;
}

setupInteractions();
loadExoplanetData();
requestAnimationFrame(renderFrame);
