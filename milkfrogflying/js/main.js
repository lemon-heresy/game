/* =========================================================
   奶娃的纸飞机 · Milk Frog Air
   A self-contained Three.js scene. No build step, no network needed.
   ========================================================= */
(function () {
  "use strict";

  /* ---------------------------------------------------------
     Fallback / small helpers
     --------------------------------------------------------- */
  var fallbackEl = document.getElementById("fallback");

  function showFallback(reason) {
    if (fallbackEl) fallbackEl.classList.remove("hidden");
    if (window.console && reason) console.error("[Milk Frog Air]", reason);
  }

  if (typeof THREE === "undefined") {
    showFallback("Three.js 未能加载");
    return;
  }

  var sceneCanvas = document.getElementById("scene");
  var renderer;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas: sceneCanvas,
      antialias: true,
      alpha: false,
      powerPreference: "high-performance"
    });
  } catch (err) {
    showFallback(err);
    return;
  }

  var TAU = Math.PI * 2;
  var clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };
  var lerp = function (a, b, t) { return a + (b - a) * t; };
  var smoothstep = function (a, b, x) {
    var t = clamp((x - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  };
  var rand = function (a, b) {
    if (b === undefined) { b = a; a = 0; }
    return a + Math.random() * (b - a);
  };
  var pick = function (arr) { return arr[Math.floor(Math.random() * arr.length)]; };
  var damp = function (current, target, lambda, dt) {
    return current + (target - current) * (1 - Math.exp(-lambda * dt));
  };

  var URL_PARAMS = new URLSearchParams(window.location.search);
  var VIEWER = URL_PARAMS.has("viewer");
  if (VIEWER) {
    document.body.classList.add("viewer");
    document.title = "奶娃 · 3D 模型 · Milk Frog Air";
    var viewerUI = document.getElementById("viewerUI");
    if (viewerUI) viewerUI.setAttribute("aria-hidden", "false");
  }

  /* ---------------------------------------------------------
     Renderer / scene / camera
     --------------------------------------------------------- */
  var DPR_CAP = 2;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, DPR_CAP));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.9;
  renderer.setClearColor(0xf6c7a8, 1);

  sceneCanvas.addEventListener("webglcontextlost", function (event) {
    event.preventDefault();
    showFallback("WebGL 上下文丢失");
  });

  var scene = new THREE.Scene();
  var FOG_COLOR = 0xffc19b;
  scene.fog = new THREE.Fog(FOG_COLOR, 90, 335);

  var camera = new THREE.PerspectiveCamera(56.5, window.innerWidth / window.innerHeight, 0.1, 1600);
  camera.position.set(0.95, 8.3, 7.0);

  var sunDir = new THREE.Vector3(-0.46, 0.13, -0.88).normalize();

  /* ---------------------------------------------------------
     Textures (all painted at runtime with 2D canvas)
     --------------------------------------------------------- */
  function makeCanvasTexture(width, height, paint) {
    var c = document.createElement("canvas");
    c.width = width;
    c.height = height;
    var ctx = c.getContext("2d");
    paint(ctx, width, height);
    var tex = new THREE.CanvasTexture(c);
    tex.encoding = THREE.sRGBEncoding;
    tex.anisotropy = 4;
    return tex;
  }

  var glowTex = makeCanvasTexture(128, 128, function (ctx, w, h) {
    var g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(0.22, "rgba(255,255,255,.7)");
    g.addColorStop(0.52, "rgba(255,255,255,.18)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  });

  var shadowTex = makeCanvasTexture(128, 128, function (ctx, w, h) {
    var g = ctx.createRadialGradient(w / 2, h / 2, 2, w / 2, h / 2, w / 2);
    g.addColorStop(0, "rgba(24,16,10,.62)");
    g.addColorStop(0.55, "rgba(24,16,10,.3)");
    g.addColorStop(1, "rgba(24,16,10,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  });

  /* ---------------------------------------------------------
     Sky dome
     --------------------------------------------------------- */
  var skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uTop: { value: new THREE.Color("#1d49b8") },
      uMid: { value: new THREE.Color("#4d8be5") },
      uHorizon: { value: new THREE.Color(FOG_COLOR) },
      uWarm: { value: new THREE.Color("#ff9c78") },
      uSun: { value: new THREE.Color("#fff0c2") },
      uSunDir: { value: sunDir.clone() }
    },
    vertexShader: [
      "varying vec3 vDir;",
      "void main() {",
      "  vDir = normalize(position);",
      "  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);",
      "}"
    ].join("\n"),
    fragmentShader: [
      "varying vec3 vDir;",
      "uniform vec3 uTop;",
      "uniform vec3 uMid;",
      "uniform vec3 uHorizon;",
      "uniform vec3 uWarm;",
      "uniform vec3 uSun;",
      "uniform vec3 uSunDir;",
      "void main() {",
      "  vec3 d = normalize(vDir);",
      "  float h = d.y;",
      "  vec3 col = mix(uHorizon, uMid, smoothstep(0.0, 0.25, h));",
      "  col = mix(col, uTop, smoothstep(0.16, 0.74, h));",
      "  col = mix(col, uWarm, exp(-max(h, 0.0) * 9.0) * 0.4 * smoothstep(0.0, 0.055, h));",
      "  float sd = max(dot(d, normalize(uSunDir)), 0.0);",
      "  float glow = pow(sd, 900.0) * 1.15 + pow(sd, 90.0) * 0.32 + pow(sd, 10.0) * 0.10;",
      "  col += uSun * glow;",
      "  float disc = smoothstep(0.9990, 0.99955, sd);",
      "  col = mix(col, vec3(1.0, 0.965, 0.86), disc);",
      "  gl_FragColor = vec4(col, 1.0);",
      "}"
    ].join("\n")
  });
  var skyMesh = new THREE.Mesh(new THREE.SphereGeometry(700, 48, 24), skyMat);
  skyMesh.frustumCulled = false;
  skyMesh.renderOrder = -100;
  scene.add(skyMesh);

  // A soft daytime moon tucked into the opposite side of the sky.
  var moonTex = makeCanvasTexture(256, 256, function (ctx, w, h) {
    var halo = ctx.createRadialGradient(128, 128, 38, 128, 128, 128);
    halo.addColorStop(0, "rgba(255,244,219,.58)");
    halo.addColorStop(0.34, "rgba(255,236,203,.24)");
    halo.addColorStop(1, "rgba(255,236,203,0)");
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, w, h);

    var disc = ctx.createRadialGradient(106, 99, 5, 128, 128, 74);
    disc.addColorStop(0, "#fff9e9");
    disc.addColorStop(0.55, "#ffe8c3");
    disc.addColorStop(0.86, "#f2cfa0");
    disc.addColorStop(1, "#e5ba8b");
    ctx.beginPath();
    ctx.arc(128, 128, 70, 0, TAU);
    ctx.fillStyle = disc;
    ctx.fill();

    ctx.save();
    ctx.beginPath();
    ctx.arc(128, 128, 70, 0, TAU);
    ctx.clip();
    ctx.fillStyle = "#c5966f";
    var craters = [[99, 108, 18], [148, 96, 12], [154, 139, 21], [112, 154, 14], [83, 137, 9], [143, 160, 8]];
    for (var i = 0; i < craters.length; i++) {
      ctx.globalAlpha = 0.24;
      ctx.beginPath();
      ctx.arc(craters[i][0], craters[i][1], craters[i][2], 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  });
  var moonDir = new THREE.Vector3(0.36, 0.25, -0.9).normalize();
  var moonSprite = new THREE.Sprite(new THREE.SpriteMaterial({
    map: moonTex, transparent: true, depthWrite: false, depthTest: true,
    fog: false, toneMapped: false, opacity: 0.94
  }));
  moonSprite.position.copy(moonDir).multiplyScalar(650);
  moonSprite.scale.set(104, 104, 1);
  skyMesh.add(moonSprite);

  /* ---------------------------------------------------------
     Cloud sea (shader plane) + lights
     --------------------------------------------------------- */
  var seaUniforms = {
    uTime: { value: 0 },
    uDeep: { value: new THREE.Color("#5763ad") },
    uMid: { value: new THREE.Color("#9d88b8") },
    uLight: { value: new THREE.Color("#ffe2ca") },
    uWarm: { value: new THREE.Color("#ffae76") },
    uFog: { value: new THREE.Color(FOG_COLOR) }
  };
  var seaMat = new THREE.ShaderMaterial({
    uniforms: seaUniforms,
    vertexShader: [
      "varying vec2 vUv;",
      "varying vec3 vWorld;",
      "varying float vDepth;",
      "void main() {",
      "  vUv = uv;",
      "  vec4 world = modelMatrix * vec4(position, 1.0);",
      "  vWorld = world.xyz;",
      "  vec4 mv = viewMatrix * world;",
      "  vDepth = -mv.z;",
      "  gl_Position = projectionMatrix * mv;",
      "}"
    ].join("\n"),
    fragmentShader: [
      "uniform float uTime;",
      "uniform vec3 uDeep;",
      "uniform vec3 uMid;",
      "uniform vec3 uLight;",
      "uniform vec3 uWarm;",
      "uniform vec3 uFog;",
      "varying vec2 vUv;",
      "varying vec3 vWorld;",
      "varying float vDepth;",
      "float hash21(vec2 p) {",
      "  p = fract(p * vec2(123.34, 456.21));",
      "  p += dot(p, p + 45.32);",
      "  return fract(p.x * p.y);",
      "}",
      "float vnoise(vec2 p) {",
      "  vec2 i = floor(p);",
      "  vec2 f = fract(p);",
      "  f = f * f * (3.0 - 2.0 * f);",
      "  float a = hash21(i);",
      "  float b = hash21(i + vec2(1.0, 0.0));",
      "  float c = hash21(i + vec2(0.0, 1.0));",
      "  float d = hash21(i + vec2(1.0, 1.0));",
      "  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);",
      "}",
      "float fbm(vec2 p) {",
      "  float v = 0.0;",
      "  float a = 0.5;",
      "  mat2 m = mat2(1.6, 1.2, -1.2, 1.6);",
      "  for (int i = 0; i < 5; i++) {",
      "    v += a * vnoise(p);",
      "    p = m * p + vec2(1.7, 9.2);",
      "    a *= 0.5;",
      "  }",
      "  return v;",
      "}",
      "void main() {",
      "  vec2 p = vWorld.xz * 0.020;",
      "  float t = uTime;",
      "  float n1 = fbm(p * vec2(0.85, 0.55) + vec2(t * 0.015, -t * 0.03) + fbm(p * 0.45 + vec2(5.2, 1.3)) * 0.8);",
      "  float n2 = fbm(p * 2.2 + vec2(-t * 0.02, t * 0.04));",
      "  float billow = smoothstep(0.32, 0.76, n1 + (n2 - 0.5) * 0.3);",
      "  vec3 col = mix(uDeep, uMid, smoothstep(0.22, 0.78, n1));",
      "  col = mix(col, uLight, billow * 0.74);",
      "  col += uWarm * pow(billow, 2.2) * 0.14;",
      "  float fogK = smoothstep(70.0, 330.0, vDepth);",
      "  col = mix(col, uFog, fogK);",
      "  gl_FragColor = vec4(col, 1.0);",
      "}"
    ].join("\n")
  });
  var seaMesh = new THREE.Mesh(new THREE.PlaneGeometry(1800, 2100), seaMat);
  seaMesh.rotation.x = -Math.PI / 2;
  seaMesh.position.set(0, -12, -360);
  seaMesh.renderOrder = -50;
  scene.add(seaMesh);

  scene.add(new THREE.HemisphereLight(0xb0d4ff, 0xffbc94, 0.72));
  var sunLight = new THREE.DirectionalLight(0xffdbb0, 1.08);
  sunLight.position.copy(sunDir).multiplyScalar(80).add(new THREE.Vector3(0, 14, 0));
  scene.add(sunLight);
  var fillLight = new THREE.DirectionalLight(0x9bc7ff, 0.26);
  fillLight.position.set(20, 16, 28);
  scene.add(fillLight);
  var warmRim = new THREE.DirectionalLight(0xffb176, 0.28);
  warmRim.position.set(-30, 10, 18);
  scene.add(warmRim);

  /* ---------------------------------------------------------
     Shared materials / geometries
     --------------------------------------------------------- */
  var MAT = {
    paper: new THREE.MeshStandardMaterial({ color: 0xfff6e6, roughness: 0.9, metalness: 0.0, side: THREE.DoubleSide, flatShading: true }),
    paperLine: new THREE.LineBasicMaterial({ color: 0x6e84b0, transparent: true, opacity: 0.56 }),
    rock: new THREE.MeshStandardMaterial({ color: 0x77719d, roughness: 1.0, flatShading: true }),
    rockWarm: new THREE.MeshStandardMaterial({ color: 0x9980a8, roughness: 1.0, flatShading: true }),
    grass: new THREE.MeshStandardMaterial({ color: 0x53bf87, roughness: 0.96, flatShading: true }),
    grassLight: new THREE.MeshStandardMaterial({ color: 0x74d18e, roughness: 0.96, flatShading: true }),
    trunk: new THREE.MeshStandardMaterial({ color: 0x6c4a32, roughness: 0.95, flatShading: true }),
    leafA: new THREE.MeshStandardMaterial({ color: 0x3fae84, roughness: 0.95, flatShading: true }),
    leafB: new THREE.MeshStandardMaterial({ color: 0x62c787, roughness: 0.95, flatShading: true }),
    leafC: new THREE.MeshStandardMaterial({ color: 0x2e9480, roughness: 0.95, flatShading: true }),
    cloud: new THREE.MeshStandardMaterial({ color: 0xffeadb, roughness: 1.0, metalness: 0.0, emissive: 0xffa785, emissiveIntensity: 0.055 }),
    cloudRose: new THREE.MeshStandardMaterial({ color: 0xffdccf, roughness: 1.0, metalness: 0.0, emissive: 0xff9b7c, emissiveIntensity: 0.065 })
  };

  /* ---------------------------------------------------------
     Paper airplane
     --------------------------------------------------------- */
  function buildPaperPlane() {
    var group = new THREE.Group();

    var N = [0, 0.16, -1.55];
    var C = [0, 0.12, 0.78];
    var L = [-1.18, 0.02, 0.98];
    var R = [1.18, 0.02, 0.98];
    var K = [0, -0.44, 0.88];

    var verts = new Float32Array([
      // left / right wings (top surfaces)
      N[0], N[1], N[2], L[0], L[1], L[2], C[0], C[1], C[2],
      N[0], N[1], N[2], C[0], C[1], C[2], R[0], R[1], R[2],
      // central keel, both faces
      N[0], N[1], N[2], K[0], K[1], K[2], C[0], C[1], C[2],
      N[0], N[1], N[2], C[0], C[1], C[2], K[0], K[1], K[2]
    ]);

    var geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(verts, 3));
    geo.computeVertexNormals();

    var plane = new THREE.Mesh(geo, MAT.paper);
    group.add(plane);

    // crisp fold lines
    var lineVerts = new Float32Array([
      N[0], N[1], N[2], C[0], C[1], C[2],
      C[0], C[1], C[2], L[0], L[1], L[2],
      C[0], C[1], C[2], R[0], R[1], R[2],
      N[0], N[1], N[2], L[0], L[1], L[2],
      N[0], N[1], N[2], R[0], R[1], R[2],
      N[0], N[1], N[2], K[0], K[1], K[2],
      C[0], C[1], C[2], K[0], K[1], K[2]
    ]);
    var lineGeo = new THREE.BufferGeometry();
    lineGeo.setAttribute("position", new THREE.BufferAttribute(lineVerts, 3));
    var lines = new THREE.LineSegments(lineGeo, MAT.paperLine);
    group.add(lines);

    // little folded winglets at the back make the silhouette read as a playful dart
    var wlVerts = new Float32Array([
      L[0], L[1], L[2], L[0] - 0.05, L[1] + 0.25, L[2] + 0.18, L[0] + 0.18, L[1] + 0.02, L[2] - 0.06,
      R[0], R[1], R[2], R[0] + 0.18, R[1] + 0.02, R[2] - 0.06, R[0] + 0.05, R[1] + 0.25, R[2] + 0.18
    ]);
    var wlGeo = new THREE.BufferGeometry();
    wlGeo.setAttribute("position", new THREE.BufferAttribute(wlVerts, 3));
    wlGeo.computeVertexNormals();
    var winglets = new THREE.Mesh(wlGeo, MAT.paper);
    group.add(winglets);

    // soft contact shadow under the frog
    var shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(1.55, 1.35),
      new THREE.MeshBasicMaterial({
        map: shadowTex, color: 0x1d150f, transparent: true, opacity: 0.34,
        depthWrite: false, toneMapped: false
      })
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.set(0, 0.128, 0.15);
    shadow.renderOrder = 1;
    group.add(shadow);

    group.scale.setScalar(1.12);
    return group;
  }

  /* ---------------------------------------------------------
     Pure 3D milk frog.
     The half-width / half-depth profiles below were measured from the front
     and side views of the supplied three-view sheet. The result is a closed,
     volumetric mesh; the eyes, mouth, limbs, hands, feet and toes are all
     real geometry. Nothing here is a billboard or a flat image card.
     --------------------------------------------------------- */
  var MILK_Y0 = 0.466;
  var MILK_Y1 = 1.86;
  var MILK_A = [
    [0.466, 0.001], [0.478, 0.09], [0.49, 0.17], [0.505, 0.24], [0.52, 0.285],
    [0.54, 0.312], [0.57, 0.325], [0.62, 0.333], [0.68, 0.345], [0.73, 0.365],
    [0.78, 0.392], [0.81, 0.403], [0.86, 0.419], [0.90, 0.429], [0.95, 0.435],
    [1.00, 0.438], [1.05, 0.437], [1.10, 0.432], [1.16, 0.425], [1.22, 0.406],
    [1.28, 0.386], [1.34, 0.36], [1.40, 0.33], [1.44, 0.30], [1.48, 0.268],
    [1.52, 0.24], [1.56, 0.225], [1.60, 0.215], [1.64, 0.203], [1.68, 0.193],
    [1.72, 0.181], [1.76, 0.166], [1.80, 0.146], [1.83, 0.115], [1.85, 0.075],
    [1.858, 0.03], [1.86, 0.001]
  ];
  var MILK_B = [
    [0.466, 0.001], [0.472, 0.03], [0.485, 0.08], [0.50, 0.13], [0.52, 0.175],
    [0.54, 0.20], [0.57, 0.22], [0.61, 0.24], [0.65, 0.27], [0.69, 0.298],
    [0.73, 0.325], [0.77, 0.341], [0.81, 0.352], [0.85, 0.359], [0.90, 0.364],
    [0.95, 0.363], [1.00, 0.357], [1.05, 0.345], [1.10, 0.337], [1.16, 0.322],
    [1.20, 0.313], [1.25, 0.288], [1.30, 0.28], [1.35, 0.264], [1.40, 0.248],
    [1.48, 0.233], [1.56, 0.232], [1.64, 0.226], [1.72, 0.192], [1.76, 0.172],
    [1.80, 0.147], [1.835, 0.10], [1.855, 0.04], [1.86, 0.001]
  ];
  var MILK_C = [
    [0.466, 0.0], [0.55, 0.015], [0.68, 0.035], [0.82, 0.05], [0.95, 0.055],
    [1.05, 0.05], [1.18, 0.04], [1.30, 0.03], [1.42, 0.025], [1.55, 0.025],
    [1.70, 0.03], [1.86, 0.035]
  ];

  function milkSample(points, y) {
    if (y <= points[0][0]) return points[0][1];
    for (var i = 1; i < points.length; i++) {
      if (y <= points[i][0]) {
        var t = (y - points[i - 1][0]) / (points[i][0] - points[i - 1][0]);
        return points[i - 1][1] + (points[i][1] - points[i - 1][1]) * t;
      }
    }
    return points[points.length - 1][1];
  }

  function milkFrontZ(x, y) {
    var a = milkSample(MILK_A, y);
    var b = milkSample(MILK_B, y);
    var c = milkSample(MILK_C, y);
    if (a <= 0.0001) return c;
    var t = clamp(x / a, -1, 1);
    return c + b * Math.sqrt(1 - t * t);
  }

  function milkColor(hex) {
    return new THREE.Color(hex).convertSRGBToLinear();
  }

  function milkAddGradient(geometry, pivotY, stops) {
    var pos = geometry.attributes.position;
    var count = pos.count;
    var colors = new Float32Array(count * 3);
    for (var i = 0; i < count; i++) {
      var y = pivotY + pos.getY(i);
      var col = stops[stops.length - 1].color;
      if (y <= stops[0].y) {
        col = stops[0].color;
      } else {
        for (var k = 1; k < stops.length; k++) {
          if (y <= stops[k].y) {
            var s0 = stops[k - 1];
            var s1 = stops[k];
            var t = (y - s0.y) / (s1.y - s0.y);
            col = new THREE.Color(
              s0.color.r + (s1.color.r - s0.color.r) * t,
              s0.color.g + (s1.color.g - s0.color.g) * t,
              s0.color.b + (s1.color.b - s0.color.b) * t
            );
            break;
          }
        }
      }
      colors[i * 3] = col.r;
      colors[i * 3 + 1] = col.g;
      colors[i * 3 + 2] = col.b;
    }
    geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  }

  function milkEllipsoid(rx, ry, rz, pos, rot, material, pivotY, stops) {
    var geo = new THREE.SphereGeometry(1, 20, 14);
    geo.scale(rx, ry, rz);
    if (rot) {
      if (rot.x) geo.rotateX(rot.x);
      if (rot.y) geo.rotateY(rot.y);
      if (rot.z) geo.rotateZ(rot.z);
    }
    geo.translate(pos.x, pos.y, pos.z);
    if (stops) milkAddGradient(geo, pivotY || 0, stops);
    return new THREE.Mesh(geo, material);
  }

  function milkTube(points, radii, material, options) {
    options = options || {};
    var tubular = options.tubular || 32;
    var radial = options.radial || 16;
    var curve = new THREE.CatmullRomCurve3(points, false, "centripetal", 0.5);
    var frames = curve.computeFrenetFrames(tubular, false);
    var positions = [];
    var indices = [];

    function radiusAt(t) {
      var f = t * (radii.length - 1);
      var i = Math.min(radii.length - 2, Math.floor(f));
      var k = clamp(f - i, 0, 1);
      return radii[i] + (radii[i + 1] - radii[i]) * k;
    }

    for (var i = 0; i <= tubular; i++) {
      var t = i / tubular;
      var p = curve.getPointAt(t);
      var n = frames.normals[i];
      var bn = frames.binormals[i];
      var r = radiusAt(t);
      for (var j = 0; j < radial; j++) {
        var ang = (j / radial) * TAU;
        var cosA = Math.cos(ang);
        var sinA = Math.sin(ang);
        positions.push(
          p.x + r * (cosA * n.x + sinA * bn.x),
          p.y + r * (cosA * n.y + sinA * bn.y),
          p.z + r * (cosA * n.z + sinA * bn.z)
        );
      }
    }
    for (var ii = 0; ii < tubular; ii++) {
      for (var jj = 0; jj < radial; jj++) {
        var a = ii * radial + jj;
        var b = (ii + 1) * radial + jj;
        var c = (ii + 1) * radial + (jj + 1) % radial;
        var d = ii * radial + (jj + 1) % radial;
        indices.push(a, b, d, b, c, d);
      }
    }
    var geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(positions), 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    if (options.stops) milkAddGradient(geo, options.pivotY || 0, options.stops);

    var group = new THREE.Group();
    group.add(new THREE.Mesh(geo, material));
    if (options.caps !== false) {
      for (var end = 0; end < 2; end++) {
        var pt = end === 0 ? curve.getPointAt(0) : curve.getPointAt(1);
        var rad = end === 0 ? radii[0] : radii[radii.length - 1];
        var capGeo = new THREE.SphereGeometry(rad, 16, 12);
        capGeo.translate(pt.x, pt.y, pt.z);
        if (options.stops) milkAddGradient(capGeo, options.pivotY || 0, options.stops);
        group.add(new THREE.Mesh(capGeo, material));
      }
    }
    return group;
  }

  function milkBodyTexture() {
    var W = 1024, H = 1024;
    var canvas = document.createElement("canvas");
    canvas.width = W; canvas.height = H;
    var ctx = canvas.getContext("2d");
    var img = ctx.createImageData(W, H);
    var data = img.data;
    var sinPhi = new Float32Array(W);
    var cosPhi = new Float32Array(W);
    for (var px = 0; px < W; px++) {
      var phi = ((px + 0.5) / W - 0.5) * TAU;
      sinPhi[px] = Math.sin(phi);
      cosPhi[px] = Math.cos(phi);
    }
    // Colours in authoring sRGB, sampled to match the reference sheet.
    var creamCenter = [255, 236, 177];
    var creamEdge = [239, 216, 156];
    var c0 = [228, 138, 12];
    var c1 = [247, 168, 22];
    var c2 = [252, 188, 44];
    for (var py = 0; py < H; py++) {
      var v = 1 - (py + 0.5) / H;
      var y = MILK_Y0 + (MILK_Y1 - MILK_Y0) * v;
      var a = milkSample(MILK_A, y);
      var t = clamp((y - MILK_Y0) / (MILK_Y1 - MILK_Y0), 0, 1);
      var baseR, baseG, baseB;
      if (t < 0.55) {
        var k = t / 0.55;
        baseR = c0[0] + (c1[0] - c0[0]) * k;
        baseG = c0[1] + (c1[1] - c0[1]) * k;
        baseB = c0[2] + (c1[2] - c0[2]) * k;
      } else {
        var k2 = (t - 0.55) / 0.45;
        baseR = c1[0] + (c2[0] - c1[0]) * k2;
        baseG = c1[1] + (c2[1] - c1[1]) * k2;
        baseB = c1[2] + (c2[2] - c1[2]) * k2;
      }
      for (var px2 = 0; px2 < W; px2++) {
        var xs = a * sinPhi[px2];
        var q = Math.sqrt(
          Math.pow(xs / 0.392, 2) + Math.pow((y - 1.048) / 0.272, 2)
        );
        var front = smoothstep(-0.1, 0.25, cosPhi[px2]);
        var inside = (1 - smoothstep(0.95, 1.025, q)) * front;
        var creamK = 1 - Math.min(q, 1) * Math.min(q, 1) * 0.8;
        var cr = creamEdge[0] + (creamCenter[0] - creamEdge[0]) * creamK;
        var cg = creamEdge[1] + (creamCenter[1] - creamEdge[1]) * creamK;
        var cb = creamEdge[2] + (creamCenter[2] - creamEdge[2]) * creamK;
        var r = baseR + (cr - baseR) * inside;
        var g = baseG + (cg - baseG) * inside;
        var b = baseB + (cb - baseB) * inside;
        var idx = (py * W + px2) * 4;
        data[idx] = clamp(r, 0, 255);
        data[idx + 1] = clamp(g, 0, 255);
        data[idx + 2] = clamp(b, 0, 255);
        data[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    var tex = new THREE.CanvasTexture(canvas);
    tex.encoding = THREE.sRGBEncoding;
    tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.needsUpdate = true;
    return tex;
  }

  /* ---------------------------------------------------------
     Red cape: a 3D cloth sheet anchored behind the shoulders.
     Base positions are stored so it can billow and flap every frame.
     --------------------------------------------------------- */
  function buildMilkCape() {
    var SEG_S = 20, SEG_V = 32;
    var cols = SEG_S + 1;
    var count = (SEG_S + 1) * (SEG_V + 1);
    var base = new Float32Array(count * 3);
    var positions = new Float32Array(count * 3);
    var colors = new Float32Array(count * 3);
    var sArr = new Float32Array(count);
    var vArr = new Float32Array(count);
    var indices = [];
    var c0 = milkColor("#d83232");
    var c1 = milkColor("#bd1d25");
    var c2 = milkColor("#7f0f18");
    var p = 0;
    for (var iv = 0; iv <= SEG_V; iv++) {
      var v = iv / SEG_V;
      var halfW = 0.23 + 0.33 * Math.pow(v, 0.85);
      for (var is = 0; is <= SEG_S; is++) {
        var s = (is / SEG_S) * 2 - 1;
        var y = 1.545 - v * (1.13 - 0.10 * s * s);
        var x = halfW * s;
        var z = -0.255 - 0.34 * v - 0.055 * Math.sin(Math.PI * v) -
          0.035 * v * Math.sin(s * Math.PI * 3 + v * 2.2);
        base[p * 3] = x;
        base[p * 3 + 1] = y;
        base[p * 3 + 2] = z;
        positions[p * 3] = x;
        positions[p * 3 + 1] = y;
        positions[p * 3 + 2] = z;
        sArr[p] = s;
        vArr[p] = v;
        var c;
        if (v < 0.55) c = c0.clone().lerp(c1, v / 0.55);
        else c = c1.clone().lerp(c2, (v - 0.55) / 0.45);
        colors[p * 3] = c.r;
        colors[p * 3 + 1] = c.g;
        colors[p * 3 + 2] = c.b;
        p++;
      }
    }
    for (var iv2 = 0; iv2 < SEG_V; iv2++) {
      for (var is2 = 0; is2 < SEG_S; is2++) {
        var a = iv2 * cols + is2;
        var b = a + cols;
        var c3 = b + 1;
        var d = a + 1;
        indices.push(a, d, b, d, c3, b);
      }
    }
    var geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    // Matte cloth: Lambert keeps the cape red instead of producing a blown-out
    // white specular highlight when a fold turns toward the sun.
    var mat = new THREE.MeshLambertMaterial({
      vertexColors: true, color: 0xffffff, side: THREE.DoubleSide,
      emissive: milkColor("#200406"), emissiveIntensity: 0.1
    });
    var mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    return { mesh: mesh, geometry: geo, base: base, s: sArr, v: vArr, count: count };
  }

  function updateMilkCape(cape, t) {
    var pos = cape.geometry.attributes.position;
    var base = cape.base;
    var sArr = cape.s;
    var vArr = cape.v;
    var boost = state.boost;
    var wind = 0.035 + boost * 0.2;
    var flutter = 0.03 + boost * 0.1;
    for (var i = 0; i < cape.count; i++) {
      var j = i * 3;
      var v = vArr[i];
      var s = sArr[i];
      var fade = Math.pow(v, 1.25);
      var phase = t * 4.8 + v * 8.5 + s * 2.2;
      var wave = Math.sin(phase) * 0.55 + Math.sin(phase * 1.61 + 1.3) * 0.25;
      var x = base[j] + (
        Math.sin(t * 3.4 + v * 5.5 + s * 1.6) * 0.05 +
        Math.sin(t * 6.1 + v * 10 - s * 3.0) * 0.025 -
        state.roll * 0.32
      ) * fade;
      var y = base[j + 1] + Math.sin(t * 5.2 + v * 7.0 + s * 2.8) * 0.02 * fade;
      var z = base[j + 2] - (wind + wave * flutter) * fade;
      pos.setXYZ(i, x, y, z);
    }
    pos.needsUpdate = true;
    cape.geometry.computeVertexNormals();
  }

  function buildMilkFrog3D() {
    var root = new THREE.Group();
    var bodyGroup = new THREE.Group();
    root.add(bodyGroup);

    var bodyTex = milkBodyTexture();
    var bodyMat = new THREE.MeshStandardMaterial({
      map: bodyTex, roughness: 0.58, metalness: 0.0,
      emissive: new THREE.Color(0x241700), emissiveIntensity: 0.05
    });
    var skinMat = new THREE.MeshStandardMaterial({
      vertexColors: true, roughness: 0.6, metalness: 0.0, color: 0xffffff,
      emissive: new THREE.Color(0x241700), emissiveIntensity: 0.05
    });
    var eyeOuterMat = new THREE.MeshStandardMaterial({ color: milkColor("#cddb86"), roughness: 0.34 });
    var irisMat = new THREE.MeshStandardMaterial({ color: milkColor("#93c464"), roughness: 0.36 });
    var irisRimMat = new THREE.MeshStandardMaterial({ color: milkColor("#517f40"), roughness: 0.45 });
    var pupilMat = new THREE.MeshStandardMaterial({ color: milkColor("#080b07"), roughness: 0.26 });
    var mouthMat = new THREE.MeshStandardMaterial({ color: milkColor("#5a4626"), roughness: 0.8 });
    var collarMat = new THREE.MeshStandardMaterial({ color: milkColor("#bd2028"), roughness: 0.58, metalness: 0.02 });
    var claspMat = new THREE.MeshStandardMaterial({ color: milkColor("#f0c04a"), roughness: 0.35, metalness: 0.35 });

    // --- closed volumetric body: elliptical horizontal sections ---
    var SEG_U = 100, SEG_V = 150;
    var positions = [], uvs = [], normals = [], indices = [];
    for (var iv = 0; iv <= SEG_V; iv++) {
      var y = MILK_Y0 + (MILK_Y1 - MILK_Y0) * (iv / SEG_V);
      var a = milkSample(MILK_A, y);
      var b = milkSample(MILK_B, y);
      var c = milkSample(MILK_C, y);
      var isPole = (iv === 0 || iv === SEG_V);
      if (isPole) { a = 0; b = 0; }
      var h = 0.0025;
      var yh = Math.max(MILK_Y0, y - h);
      var yH = Math.min(MILK_Y1, y + h);
      var da = (milkSample(MILK_A, yH) - milkSample(MILK_A, yh)) / (yH - yh);
      var db = (milkSample(MILK_B, yH) - milkSample(MILK_B, yh)) / (yH - yh);
      var dc = (milkSample(MILK_C, yH) - milkSample(MILK_C, yh)) / (yH - yh);
      for (var iu = 0; iu <= SEG_U; iu++) {
        var u = iu / SEG_U;
        var phi = (u - 0.5) * TAU;
        var sinP = Math.sin(phi);
        var cosP = Math.cos(phi);
        var x = a * sinP;
        var z = c + b * cosP;
        positions.push(x, y, z);
        uvs.push(u, (y - MILK_Y0) / (MILK_Y1 - MILK_Y0));
        if (isPole) {
          normals.push(0, iv === 0 ? -1 : 1, 0);
        } else {
          var tx = a * cosP * TAU;
          var tz = -b * sinP * TAU;
          var ux = da * sinP;
          var uy = 1;
          var uz = dc + db * cosP;
          var nx = -tz * uy;
          var ny = tz * ux - tx * uz;
          var nz = tx * uy;
          var nl = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
          normals.push(nx / nl, ny / nl, nz / nl);
        }
      }
    }
    for (var iv2 = 0; iv2 < SEG_V; iv2++) {
      for (var iu2 = 0; iu2 < SEG_U; iu2++) {
        var A = iv2 * (SEG_U + 1) + iu2;
        var B = A + 1;
        var C = A + (SEG_U + 1);
        var D = C + 1;
        indices.push(A, B, C, B, D, C);
      }
    }
    var bodyGeo = new THREE.BufferGeometry();
    bodyGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(positions), 3));
    bodyGeo.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(uvs), 2));
    bodyGeo.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(normals), 3));
    bodyGeo.setIndex(indices);
    var body = new THREE.Mesh(bodyGeo, bodyMat);
    bodyGroup.add(body);

    // --- eyes: green, bulging discs with a black pupil (no white sclera) ---
    var eyes = [];
    [-1, 1].forEach(function (sign) {
      var eye = new THREE.Group();
      var surfZ = milkFrontZ(sign * 0.112, 1.729);
      var outer = new THREE.Mesh(new THREE.SphereGeometry(0.053, 26, 20), eyeOuterMat);
      outer.scale.set(1, 1.02, 0.74);
      eye.add(outer);
      var iris = new THREE.Mesh(new THREE.SphereGeometry(0.046, 24, 18), irisMat);
      iris.position.z = 0.023;
      iris.scale.set(1, 1.03, 0.35);
      eye.add(iris);
      var rim = new THREE.Mesh(new THREE.TorusGeometry(0.0435, 0.0045, 8, 32), irisRimMat);
      rim.position.z = 0.036;
      rim.scale.set(1, 1.03, 1);
      eye.add(rim);
      var pupil = new THREE.Mesh(new THREE.SphereGeometry(0.03, 20, 16), pupilMat);
      pupil.position.z = 0.03;
      pupil.scale.set(1, 1.06, 0.36);
      eye.add(pupil);
      eye.position.set(sign * 0.112, 1.729, surfZ - 0.006);
      eye.rotation.y = sign * 0.1;
      eye.userData.baseRotY = eye.rotation.y;
      eye.userData.baseRotX = 0;
      bodyGroup.add(eye);
      eyes.push(eye);
    });

    // --- smile: dark tube following the curved face surface ---
    var mouthPts = [];
    for (var mi = 0; mi <= 8; mi++) {
      var mu = mi / 8;
      var mx = -0.072 + 0.144 * mu;
      var my = 1.656 - 0.03 * Math.sin(Math.PI * mu);
      mouthPts.push(new THREE.Vector3(mx, my, milkFrontZ(mx, my) + 0.007));
    }
    var mouthCurve = new THREE.CatmullRomCurve3(mouthPts);
    var mouth = new THREE.Mesh(
      new THREE.TubeGeometry(mouthCurve, 24, 0.0065, 8, false),
      mouthMat
    );
    bodyGroup.add(mouth);

    // --- red cape, neck collar and gold clasp ---
    var cape = buildMilkCape();
    bodyGroup.add(cape.mesh);

    var collarGeo = new THREE.TorusGeometry(0.252, 0.03, 10, 48);
    collarGeo.rotateX(Math.PI / 2);
    var collar = new THREE.Mesh(collarGeo, collarMat);
    collar.position.set(0, 1.575, milkSample(MILK_C, 1.575));
    collar.scale.set(1, 1, 0.95);
    bodyGroup.add(collar);

    var clasp = new THREE.Mesh(new THREE.SphereGeometry(0.043, 16, 12), claspMat);
    clasp.position.set(0, 1.575, milkFrontZ(0, 1.575) + 0.04);
    clasp.scale.set(1, 0.82, 0.45);
    bodyGroup.add(clasp);

    var YELLOW = "#f5ab1e";
    var armStops = [
      { y: 0.74, color: milkColor("#7a6e5b") },
      { y: 0.88, color: milkColor(YELLOW) }
    ];
    var legStops = [
      { y: 0.085, color: milkColor("#8a7457") },
      { y: 0.20, color: milkColor(YELLOW) }
    ];

    // --- arms: curved, tapered 3D limbs with dark mitten hands ---
    var arms = [];
    [-1, 1].forEach(function (sign) {
      var shoulder = new THREE.Vector3(sign * 0.22, 1.44, 0.03);
      var absPts = [
        new THREE.Vector3(sign * 0.22, 1.44, 0.03),
        new THREE.Vector3(sign * 0.315, 1.36, 0.045),
        new THREE.Vector3(sign * 0.375, 1.28, 0.06),
        new THREE.Vector3(sign * 0.425, 1.20, 0.072),
        new THREE.Vector3(sign * 0.465, 1.11, 0.082),
        new THREE.Vector3(sign * 0.492, 1.00, 0.09),
        new THREE.Vector3(sign * 0.5, 0.90, 0.096),
        new THREE.Vector3(sign * 0.49, 0.82, 0.102),
        new THREE.Vector3(sign * 0.48, 0.76, 0.108),
        new THREE.Vector3(sign * 0.468, 0.705, 0.114)
      ];
      var localPts = absPts.map(function (p) { return p.clone().sub(shoulder); });
      var arm = new THREE.Group();
      arm.position.copy(shoulder);
      var baseQ = new THREE.Quaternion();
      arm.add(milkTube(localPts, [0.078, 0.076, 0.073, 0.069, 0.065, 0.062, 0.06, 0.057, 0.053, 0.046],
        skinMat, { tubular: 34, radial: 16, pivotY: shoulder.y, stops: armStops, caps: false }));
      var palm = milkEllipsoid(
        0.05, 0.057, 0.039,
        new THREE.Vector3(sign * 0.468, 0.708, 0.116).sub(shoulder),
        null, skinMat, shoulder.y, armStops
      );
      arm.add(palm);
      for (var f = -1; f <= 1; f++) {
        var finger = milkEllipsoid(
          0.023, 0.036, 0.026,
          new THREE.Vector3(sign * 0.468 + f * 0.03, 0.636, 0.122 - Math.abs(f) * 0.004).sub(shoulder),
          { z: sign * f * 0.2 },
          skinMat, shoulder.y, armStops
        );
        arm.add(finger);
      }
      var thumb = milkEllipsoid(
        0.019, 0.028, 0.022,
        new THREE.Vector3(sign * 0.435, 0.688, 0.098).sub(shoulder),
        { z: -sign * 0.35 },
        skinMat, shoulder.y, armStops
      );
      arm.add(thumb);
      bodyGroup.add(arm);
      arms.push({ group: arm, baseQ: baseQ, sign: sign, phase: sign * 0.8 + 0.6 });
    });

    // --- legs and splayed feet, rigged at the hips for occasional leg poses ---
    var legs = [];
    [-1, 1].forEach(function (sign) {
      var hip = new THREE.Vector3(sign * 0.195, 0.64, 0.015);
      var legPts = [
        new THREE.Vector3(sign * 0.195, 0.64, 0.015),
        new THREE.Vector3(sign * 0.205, 0.55, 0.02),
        new THREE.Vector3(sign * 0.215, 0.46, 0.025),
        new THREE.Vector3(sign * 0.225, 0.37, 0.03),
        new THREE.Vector3(sign * 0.238, 0.28, 0.035),
        new THREE.Vector3(sign * 0.25, 0.19, 0.04),
        new THREE.Vector3(sign * 0.255, 0.12, 0.045),
        new THREE.Vector3(sign * 0.258, 0.10, 0.05),
        new THREE.Vector3(sign * 0.262, 0.06, 0.055)
      ];
      var localLegPts = legPts.map(function (p) { return p.clone().sub(hip); });
      var leg = new THREE.Group();
      leg.position.copy(hip);
      var legBaseQ = new THREE.Quaternion();
      leg.add(milkTube(localLegPts, [0.118, 0.114, 0.104, 0.089, 0.075, 0.063, 0.055, 0.053, 0.048],
        skinMat, { tubular: 32, radial: 16, pivotY: hip.y, stops: legStops, caps: false }));

      var footAbsY = 0.05;
      var foot = new THREE.Group();
      foot.position.set(sign * 0.325 - hip.x, footAbsY - hip.y, 0.09 - hip.z);
      foot.rotation.y = sign * 0.34;
      foot.add(milkEllipsoid(0.13, 0.05, 0.11, new THREE.Vector3(0, 0, 0), null,
        skinMat, footAbsY, legStops));
      for (var t = -1; t <= 1; t++) {
        foot.add(milkEllipsoid(
          0.042, 0.03, 0.072,
          new THREE.Vector3(t * 0.062, 0.004, 0.125 - Math.abs(t) * 0.01),
          { y: t * 0.22 },
          skinMat, footAbsY, legStops
        ));
      }
      leg.add(foot);
      bodyGroup.add(leg);
      legs.push({ group: leg, baseQ: legBaseQ, sign: sign, phase: sign * 0.6 + 1.1 });
    });

    return {
      group: root,
      bodyGroup: bodyGroup,
      body: body,
      eyes: eyes,
      arms: arms,
      legs: legs,
      cape: cape,
      phase: Math.random() * TAU
    };
  }

  /* ---------------------------------------------------------
     Flight rig
     --------------------------------------------------------- */
  var planeGroup = new THREE.Group();
  scene.add(planeGroup);

  var planeMesh = buildPaperPlane();
  planeGroup.add(planeMesh);

  var FROG_BASE_Y = 0.1;
  var FROG_BASE_Z = 0.13;
  var FROG_BASE_YAW = 0.12;
  var frog = buildMilkFrog3D();
  frog.group.position.set(0, FROG_BASE_Y, FROG_BASE_Z);
  frog.group.rotation.y = FROG_BASE_YAW;
  planeGroup.add(frog.group);

  /* ---------------------------------------------------------
     World pools: clouds, floating islands, rings
     --------------------------------------------------------- */
  var cloudBlobGeo = new THREE.SphereGeometry(1, 14, 10);
  var cloudLayout = [
    [0.00, 0.06, 0.00, 1.28, 0.86, 1.02],
    [-0.94, -0.12, 0.07, 0.92, 0.64, 0.86],
    [0.98, -0.1, 0.01, 1.0, 0.68, 0.9],
    [-0.44, 0.3, -0.12, 0.74, 0.6, 0.7],
    [0.48, 0.35, 0.1, 0.8, 0.64, 0.72],
    [1.56, -0.22, -0.04, 0.58, 0.42, 0.6],
    [-1.46, -0.2, 0.04, 0.56, 0.4, 0.58]
  ];

  function makeCloud(warm) {
    var group = new THREE.Group();
    var material = warm ? MAT.cloudRose : MAT.cloud;
    for (var i = 0; i < cloudLayout.length; i++) {
      var d = cloudLayout[i];
      var blob = new THREE.Mesh(cloudBlobGeo, material);
      blob.position.set(
        d[0] + rand(-0.12, 0.12),
        d[1] + rand(-0.08, 0.08),
        d[2] + rand(-0.08, 0.08)
      );
      blob.scale.set(
        d[3] * rand(0.9, 1.08),
        d[4] * rand(0.9, 1.08),
        d[5] * rand(0.9, 1.08)
      );
      group.add(blob);
    }
    // a subtle random tilt so every cloud is different
    group.rotation.z = rand(-0.08, 0.08);
    return group;
  }

  function placeCloud(group, warm, initial) {
    var scale = rand(1.05, 2.35);
    var side = Math.random() < 0.5 ? -1 : 1;
    // Clouds live in generous left / right lanes, so they frame the flight instead
    // of drifting right in front of the camera.
    var xMin = 11 + scale * 4.5;
    var x = side * rand(xMin, 34);
    var y = Math.random() < 0.3 ? rand(12.5, 22) : rand(4.5, 16);
    var z = initial ? rand(-275, 20) : -325 - rand(0, 42);
    group.position.set(x, y, z);
    group.scale.setScalar(scale);
    group.rotation.y = rand(0, TAU);
    group.userData.warm = warm;
  }

  var skyClouds = [];
  for (var ci = 0; ci < 16; ci++) {
    var cg = makeCloud(ci % 4 === 0);
    placeCloud(cg, ci % 4 === 0, true);
    scene.add(cg);
    skyClouds.push(cg);
  }

  var seaClouds = [];
  for (var si = 0; si < 12; si++) {
    var scg = makeCloud(si % 3 === 0);
    scg.position.set(rand(-75, 75), rand(-10.2, -5.8), rand(-300, 25));
    scg.scale.setScalar(rand(3.0, 5.6));
    scg.rotation.y = rand(0, TAU);
    scene.add(scg);
    seaClouds.push(scg);
  }

  // ---------- floating islands ----------
  var islandRockGeo = new THREE.CylinderGeometry(1.55, 0.05, 2.85, 7, 2);
  var islandGrassGeo = new THREE.CylinderGeometry(1.64, 1.5, 0.33, 8, 1);
  var treeTrunkGeo = new THREE.CylinderGeometry(0.05, 0.075, 0.8, 6);
  var treeConeGeo = new THREE.ConeGeometry(0.4, 0.95, 6);
  var treeBlobGeo = new THREE.IcosahedronGeometry(0.38, 1);
  var bushGeo = new THREE.IcosahedronGeometry(0.24, 0);
  var littleRockGeo = new THREE.DodecahedronGeometry(0.3, 0);
  var waterfallGeo = new THREE.CylinderGeometry(0.08, 0.3, 2.85, 8, 1, true);
  var waterfallMat = new THREE.MeshBasicMaterial({
    color: 0xc4efff, transparent: true, opacity: 0.62, depthWrite: false,
    side: THREE.DoubleSide, toneMapped: false
  });
  var mistGeo = new THREE.SphereGeometry(0.36, 10, 7);
  var mistMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.3, depthWrite: false, toneMapped: false });
  var lanternGeo = new THREE.SphereGeometry(0.065, 8, 6);
  var lanternMat = new THREE.MeshBasicMaterial({ color: 0xffe19a, toneMapped: false });

  var leafMats = [MAT.leafA, MAT.leafB, MAT.leafC];

  function addTree(parent, x, z, scale, style) {
    var t = new THREE.Group();
    var trunk = new THREE.Mesh(treeTrunkGeo, MAT.trunk);
    trunk.position.y = 0.4;
    t.add(trunk);

    if (style === 0) {
      // layered pine
      for (var k = 0; k < 3; k++) {
        var cone = new THREE.Mesh(treeConeGeo, leafMats[k % 3]);
        cone.position.y = 0.96 + k * 0.4;
        cone.scale.set(1 - k * 0.16, 1 - k * 0.1, 1 - k * 0.16);
        t.add(cone);
      }
    } else if (style === 1) {
      // round leafy tree
      var blob1 = new THREE.Mesh(treeBlobGeo, leafMats[1]);
      blob1.position.y = 1.12;
      blob1.scale.set(1.2, 1.15, 1.15);
      t.add(blob1);
      var blob2 = new THREE.Mesh(treeBlobGeo, leafMats[0]);
      blob2.position.set(0.28, 1.38, 0.05);
      blob2.scale.set(0.72, 0.72, 0.72);
      t.add(blob2);
      var blob3 = new THREE.Mesh(treeBlobGeo, leafMats[2]);
      blob3.position.set(-0.25, 1.3, -0.08);
      blob3.scale.set(0.6, 0.6, 0.6);
      t.add(blob3);
    } else {
      // slim poplar
      var blobA = new THREE.Mesh(treeBlobGeo, leafMats[2]);
      blobA.position.y = 1.05;
      blobA.scale.set(0.75, 1.55, 0.75);
      t.add(blobA);
      var blobB = new THREE.Mesh(treeBlobGeo, leafMats[0]);
      blobB.position.set(0.12, 1.62, 0.02);
      blobB.scale.set(0.55, 0.7, 0.55);
      t.add(blobB);
    }
    t.position.set(x, 0.2, z);
    t.scale.setScalar(scale);
    parent.add(t);
  }

  function buildIsland(variant) {
    var group = new THREE.Group();

    var rock = new THREE.Mesh(islandRockGeo, variant % 3 === 0 ? MAT.rockWarm : MAT.rock);
    rock.position.y = -1.4;
    rock.rotation.y = rand(0, TAU);
    group.add(rock);

    var grass = new THREE.Mesh(islandGrassGeo, variant % 2 === 0 ? MAT.grass : MAT.grassLight);
    grass.position.y = 0.06;
    group.add(grass);

    // trees
    var treeCount = 2 + (variant % 3);
    for (var i = 0; i < treeCount; i++) {
      var ang = (i / treeCount) * TAU + rand(-0.6, 0.6);
      var rad = rand(0.45, 1.05);
      addTree(group, Math.cos(ang) * rad, Math.sin(ang) * rad, rand(0.7, 1.08), (variant + i) % 3);
    }

    // bushes
    for (var b = 0; b < 2; b++) {
      var bush = new THREE.Mesh(bushGeo, leafMats[(variant + b) % 3]);
      var ba = rand(0, TAU);
      var br = rand(0.7, 1.25);
      bush.position.set(Math.cos(ba) * br, 0.34, Math.sin(ba) * br);
      bush.scale.set(1.15, 0.8, 1.15);
      group.add(bush);
    }

    // little floating shards around the island
    var shardCount = 2 + (variant % 2);
    for (var s = 0; s < shardCount; s++) {
      var shard = new THREE.Mesh(littleRockGeo, MAT.rock);
      shard.position.set(rand(-2.5, 2.5), rand(-1.6, 0.25), rand(-1.8, 1.8));
      shard.scale.set(rand(0.5, 1.15), rand(0.5, 1.25), rand(0.5, 1.1));
      shard.rotation.set(rand(0, TAU), rand(0, TAU), rand(0, TAU));
      group.add(shard);
    }

    // tiny warm lanterns peeking through the grass
    for (var l = 0; l < 3; l++) {
      var la = rand(0, TAU);
      var lr = rand(0.55, 1.2);
      var lantern = new THREE.Mesh(lanternGeo, lanternMat);
      lantern.position.set(Math.cos(la) * lr, 0.34, Math.sin(la) * lr);
      group.add(lantern);
    }

    // a little waterfall spilling off the edge of some islands
    if (variant % 3 === 0) {
      var fall = new THREE.Mesh(waterfallGeo, waterfallMat);
      fall.position.set(1.05, -1.28, 0.72);
      fall.rotation.z = 0.05;
      group.add(fall);
      var mist = new THREE.Mesh(mistGeo, mistMat);
      mist.position.set(1.05, -2.62, 0.72);
      mist.scale.set(1.35, 0.52, 1.05);
      group.add(mist);
    }

    return group;
  }

  function placeIsland(group, initial, xSide) {
    var side = xSide !== undefined ? xSide : (Math.random() < 0.5 ? -1 : 1);
    var x = side * rand(15.8, 38);
    var y = rand(-1.6, 8.9);
    var z;
    if (initial) {
      // Put half of the first islands fairly close so the sky feels inhabited right away.
      z = Math.random() < 0.55 ? -16 - rand(0, 110) : -130 - rand(0, 155);
    } else {
      z = -335 - rand(0, 42);
    }
    // keep a relatively clear corridor in the middle of the screen
    if (Math.abs(x) < 16) x = side * 16;
    group.position.set(x, y, z);
    group.scale.setScalar(rand(1.1, 2.05));
    group.rotation.y = rand(0, TAU);
  }

  var islands = [];
  for (var ii = 0; ii < 17; ii++) {
    var island = buildIsland(ii);
    if (ii < 4) {
      // staged opening islands on both sides of the flight lane
      var heroSide = ii % 2 === 0 ? -1 : 1;
      island.position.set(
        heroSide * rand(17.5, 24),
        [2.4, 6.4, 4.0, 7.2][ii],
        -22 - ii * 18 - rand(0, 5)
      );
      island.scale.setScalar(rand(1.35, 1.72));
      island.rotation.y = rand(0, TAU);
    } else {
      placeIsland(island, true);
    }
    scene.add(island);
    islands.push(island);
  }

  // ---------- collectible rings ----------
  var ringGeo = new THREE.TorusGeometry(1.78, 0.115, 14, 64);
  var ringGlowGeo = new THREE.TorusGeometry(1.78, 0.27, 10, 44);
  var ringMat = new THREE.MeshStandardMaterial({
    color: 0xffa724, emissive: 0xff6a00, emissiveIntensity: 0.48, roughness: 0.36, metalness: 0.28
  });
  var ringGlowMat = new THREE.MeshBasicMaterial({
    color: 0xff952b, transparent: true, opacity: 0.085, blending: THREE.AdditiveBlending,
    depthWrite: false, toneMapped: false
  });
  var ringSpriteMat = new THREE.SpriteMaterial({
    map: glowTex, color: 0xffa034, transparent: true, opacity: 0.16,
    blending: THREE.AdditiveBlending, depthWrite: false, depthTest: true, toneMapped: false
  });

  var RING_POOL_SIZE = 9;
  var RING_GAP = 31;
  var rings = [];
  var nextRingZ = -27;
  var ringSeq = 0;

  function ringSpot(seq) {
    if (seq === 0) return { x: 0, y: 7.05 };
    if (seq === 1) return { x: 0.85, y: 7.35 };
    if (seq === 2) return { x: -0.55, y: 6.75 };
    var x = Math.sin(seq * 0.73 + 0.2) * 2.9 + Math.sin(seq * 0.31 + 1.4) * 1.25;
    var y = 7.05 + Math.sin(seq * 0.57 + 0.6) * 1.55 + Math.sin(seq * 0.23 + 2.0) * 0.45;
    return { x: clamp(x, -4.9, 4.9), y: clamp(y, 4.9, 9.8) };
  }

  function createRing() {
    var group = new THREE.Group();
    var glow = new THREE.Mesh(ringGlowGeo, ringGlowMat);
    var main = new THREE.Mesh(ringGeo, ringMat);
    var sprite = new THREE.Sprite(ringSpriteMat);
    sprite.scale.set(7.2, 7.2, 1);
    group.add(glow);
    group.add(main);
    group.add(sprite);
    scene.add(group);
    return {
      group: group, glow: glow, main: main, sprite: sprite,
      baseX: 0, baseY: 7, phase: rand(0, TAU), collected: false, collectT: 0
    };
  }

  function placeRing(ring, z) {
    var spot = ringSpot(ringSeq);
    ringSeq++;
    ring.baseX = spot.x;
    ring.baseY = spot.y;
    ring.phase = rand(0, TAU);
    ring.collected = false;
    ring.collectT = 0;
    ring.group.visible = true;
    ring.group.position.set(spot.x, spot.y, z);
    ring.group.rotation.set(0, 0, rand(0, TAU));
    ring.group.scale.setScalar(1);
  }

  for (var ri = 0; ri < RING_POOL_SIZE; ri++) {
    var ring = createRing();
    placeRing(ring, nextRingZ);
    nextRingZ -= RING_GAP + rand(-2, 3);
    rings.push(ring);
  }

  /* ---------------------------------------------------------
     Particles: ambient dust, collect bursts, speed streaks
     --------------------------------------------------------- */
  var DUST_COUNT = 260;
  var dustGeo = new THREE.BufferGeometry();
  var dustPositions = new Float32Array(DUST_COUNT * 3);
  var dustColors = new Float32Array(DUST_COUNT * 3);
  var dustData = [];
  var dustPalette = [
    new THREE.Color(0xffe4a6), new THREE.Color(0xfff8e8), new THREE.Color(0xffc56f),
    new THREE.Color(0xa4e4ff), new THREE.Color(0xfff1c9)
  ];
  for (var di = 0; di < DUST_COUNT; di++) {
    var dcol = pick(dustPalette).clone().multiplyScalar(rand(0.65, 1.0));
    dustColors[di * 3] = dcol.r;
    dustColors[di * 3 + 1] = dcol.g;
    dustColors[di * 3 + 2] = dcol.b;
    var d = {
      x: rand(-28, 28), y: rand(-4, 22), z: rand(-125, 18),
      sf: rand(0.75, 1.22), drift: rand(0, TAU), driftSpeed: rand(0.2, 0.9),
      baseX: 0, baseY: 0
    };
    d.baseX = d.x;
    d.baseY = d.y;
    dustData.push(d);
  }
  dustGeo.setAttribute("position", new THREE.BufferAttribute(dustPositions, 3));
  dustGeo.setAttribute("color", new THREE.BufferAttribute(dustColors, 3));
  var dustMat = new THREE.PointsMaterial({
    size: 0.17, map: glowTex, vertexColors: true, transparent: true, opacity: 0.9,
    blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true, toneMapped: false
  });
  var dustPoints = new THREE.Points(dustGeo, dustMat);
  dustPoints.frustumCulled = false;
  scene.add(dustPoints);

  // sparkle bursts on ring collection
  var BURST_COUNT = 150;
  var burstGeo = new THREE.BufferGeometry();
  var burstPositions = new Float32Array(BURST_COUNT * 3);
  var burstColors = new Float32Array(BURST_COUNT * 3);
  var burstData = [];
  for (var bi = 0; bi < BURST_COUNT; bi++) {
    burstPositions[bi * 3 + 1] = -999;
    burstData.push({ life: 0, maxLife: 1, vx: 0, vy: 0, vz: 0, r: 1, g: 0.8, b: 0.4 });
  }
  burstGeo.setAttribute("position", new THREE.BufferAttribute(burstPositions, 3));
  burstGeo.setAttribute("color", new THREE.BufferAttribute(burstColors, 3));
  var burstMat = new THREE.PointsMaterial({
    size: 0.46, map: glowTex, vertexColors: true, transparent: true, opacity: 0.95,
    blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true, toneMapped: false
  });
  var burstPoints = new THREE.Points(burstGeo, burstMat);
  burstPoints.frustumCulled = false;
  scene.add(burstPoints);
  var burstCursor = 0;

  function spawnBurst(x, y, z, count) {
    for (var i = 0; i < count; i++) {
      var idx = burstCursor;
      burstCursor = (burstCursor + 1) % BURST_COUNT;
      var p = burstData[idx];
      var theta = rand(0, TAU);
      var phi = Math.acos(rand(-1, 1));
      var speed = rand(2.5, 9.5);
      p.vx = Math.sin(phi) * Math.cos(theta) * speed;
      p.vy = Math.cos(phi) * speed * 0.9 + rand(0.5, 2.0);
      p.vz = Math.sin(phi) * Math.sin(theta) * speed + 1.5;
      p.life = rand(0.55, 1.15);
      p.maxLife = p.life;
      var c = Math.random() < 0.2 ? new THREE.Color(0xa7e8ff) : (Math.random() < 0.5 ? new THREE.Color(0xffe39a) : new THREE.Color(0xffffff));
      p.r = c.r; p.g = c.g; p.b = c.b;
      burstPositions[idx * 3] = x + rand(-0.25, 0.25);
      burstPositions[idx * 3 + 1] = y + rand(-0.25, 0.25);
      burstPositions[idx * 3 + 2] = z + rand(-0.2, 0.2);
    }
  }

  // thin speed streaks
  var STREAK_COUNT = 64;
  var streakGeo = new THREE.BufferGeometry();
  var streakPositions = new Float32Array(STREAK_COUNT * 2 * 3);
  var streakData = [];
  for (var sti = 0; sti < STREAK_COUNT; sti++) {
    streakData.push({
      x: rand(-20, 20), y: rand(1.5, 22), z: rand(-110, 20),
      len: rand(1.4, 4.2), sf: rand(1.12, 1.55)
    });
  }
  streakGeo.setAttribute("position", new THREE.BufferAttribute(streakPositions, 3));
  var streakMat = new THREE.LineBasicMaterial({
    color: 0xfff1dd, transparent: true, opacity: 0.08, blending: THREE.AdditiveBlending,
    depthWrite: false, toneMapped: false
  });
  var streaks = new THREE.LineSegments(streakGeo, streakMat);
  streaks.frustumCulled = false;
  scene.add(streaks);

  /* ---------------------------------------------------------
     HUD / DOM
     --------------------------------------------------------- */
  var introEl = document.getElementById("intro");
  var ringCountEl = document.getElementById("ringCount");
  var distanceEl = document.getElementById("distance");
  var toastEl = document.getElementById("toast");
  var boostBtn = document.getElementById("boostBtn");
  var fullBtn = document.getElementById("fullBtn");
  var vignetteEl = document.getElementById("vignette");
  var ringStatEl = ringCountEl.parentElement;

  var introHidden = false;
  var introTimer = window.setTimeout(hideIntro, 4400);
  function hideIntro() {
    if (introHidden) return;
    introHidden = true;
    window.clearTimeout(introTimer);
    introEl.classList.add("is-hidden");
    window.setTimeout(function () {
      if (introHidden) introEl.style.display = "none";
    }, 1200);
  }
  function noteInteraction() {
    if (introHidden) return;
    window.clearTimeout(introTimer);
    introTimer = window.setTimeout(hideIntro, 900);
  }

  var toastTimer = 0;
  function showToast(text) {
    toastEl.textContent = text;
    toastEl.classList.remove("show");
    // force a reflow so the pop-in transition can replay
    void toastEl.offsetWidth;
    toastEl.classList.add("show");
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(function () { toastEl.classList.remove("show"); }, 1500);
  }

  function updateRingHud(pop) {
    ringCountEl.textContent = String(state.rings);
    if (pop) {
      ringStatEl.classList.remove("pop");
      void ringStatEl.offsetWidth;
      ringStatEl.classList.add("pop");
    }
  }

  /* ---------------------------------------------------------
     Input
     --------------------------------------------------------- */
  var input = {
    mouseX: 0, mouseY: 0,
    keyLeft: false, keyRight: false, keyUp: false, keyDown: false,
    keyBoost: false,
    mouseBoost: false, buttonBoost: false,
    touchId: null, touchStartX: 0, touchStartY: 0, touchX: 0, touchY: 0
  };

  function anyBoost() {
    return input.keyBoost || input.mouseBoost || input.buttonBoost;
  }

  function setKey(code, down) {
    var handled = true;
    switch (code) {
      case "KeyA": case "ArrowLeft": input.keyLeft = down; break;
      case "KeyD": case "ArrowRight": input.keyRight = down; break;
      case "KeyW": case "ArrowUp": input.keyUp = down; break;
      case "KeyS": case "ArrowDown": input.keyDown = down; break;
      case "Space": case "ShiftLeft": case "ShiftRight": input.keyBoost = down; break;
      default: handled = false;
    }
    return handled;
  }

  function clearKeyboard() {
    input.keyLeft = input.keyRight = input.keyUp = input.keyDown = input.keyBoost = false;
  }

  window.addEventListener("keydown", function (e) {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    // Let a focused button handle Space / Enter itself (buttons are blurred after pointer clicks).
    if (e.target && e.target.tagName === "BUTTON" && (e.code === "Space" || e.code === "Enter")) return;
    var handled = setKey(e.code, true);
    if (handled) {
      e.preventDefault();
      noteInteraction();
    }
  });

  window.addEventListener("keyup", function (e) {
    var handled = setKey(e.code, false);
    if (handled) e.preventDefault();
  });

  window.addEventListener("blur", function () {
    clearKeyboard();
    input.mouseX = 0;
    input.mouseY = 0;
    input.mouseBoost = false;
    input.buttonBoost = false;
    input.touchId = null;
    input.touchX = 0;
    input.touchY = 0;
    boostBtn.classList.remove("is-boosting");
  });

  window.addEventListener("pointermove", function (e) {
    if (e.pointerType === "touch") {
      if (input.touchId === e.pointerId) {
        var vw = window.innerWidth || 1;
        var vh = window.innerHeight || 1;
        input.touchX = clamp((e.clientX - input.touchStartX) / (vw * 0.20), -1, 1);
        input.touchY = clamp(-(e.clientY - input.touchStartY) / (vh * 0.22), -1, 1);
        e.preventDefault();
      }
      return;
    }
    // Hovering / pressing a UI button should not dive the plane toward that corner.
    if (e.target && e.target.closest && e.target.closest("button, .icon-btn")) {
      input.mouseX = 0;
      input.mouseY = 0;
      return;
    }
    var vw2 = window.innerWidth || 1;
    var vh2 = window.innerHeight || 1;
    input.mouseX = clamp((e.clientX - vw2 / 2) / (vw2 * 0.31), -1.2, 1.2);
    input.mouseY = clamp(-(e.clientY - vh2 / 2) / (vh2 * 0.29), -1.2, 1.2);
  }, { passive: false });

  sceneCanvas.addEventListener("pointerdown", function (e) {
    noteInteraction();
    if (e.pointerType === "touch") {
      if (input.touchId === null) {
        input.touchId = e.pointerId;
        input.touchStartX = e.clientX;
        input.touchStartY = e.clientY;
        input.touchX = 0;
        input.touchY = 0;
      }
      e.preventDefault();
    } else if (e.button === 0) {
      input.mouseBoost = true;
    }
  }, { passive: false });

  window.addEventListener("pointerup", function (e) {
    if (e.pointerType === "touch") {
      if (input.touchId === e.pointerId) {
        input.touchId = null;
        input.touchX = 0;
        input.touchY = 0;
      }
    } else if (input.mouseBoost) {
      input.mouseBoost = false;
    }
  });

  window.addEventListener("pointercancel", function (e) {
    if (e.pointerType === "touch" && input.touchId === e.pointerId) {
      input.touchId = null;
      input.touchX = 0;
      input.touchY = 0;
    } else if (e.pointerType !== "touch") {
      input.mouseBoost = false;
    }
  });

  document.documentElement.addEventListener("mouseleave", function () {
    input.mouseX = 0;
    input.mouseY = 0;
  });

  // Boost button: press and hold
  function endButtonBoost() {
    input.buttonBoost = false;
    boostBtn.classList.remove("is-boosting");
  }
  boostBtn.addEventListener("pointerdown", function (e) {
    e.preventDefault();
    noteInteraction();
    input.buttonBoost = true;
    boostBtn.classList.add("is-boosting");
    try { boostBtn.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
  });
  boostBtn.addEventListener("pointerup", endButtonBoost);
  boostBtn.addEventListener("pointercancel", endButtonBoost);
  boostBtn.addEventListener("lostpointercapture", endButtonBoost);
  boostBtn.addEventListener("contextmenu", function (e) { e.preventDefault(); });
  boostBtn.addEventListener("keydown", function (e) {
    if (e.code !== "Space" && e.code !== "Enter") return;
    e.preventDefault();
    if (e.repeat) return;
    noteInteraction();
    input.buttonBoost = true;
    boostBtn.classList.add("is-boosting");
  });
  boostBtn.addEventListener("keyup", function (e) {
    if (e.code !== "Space" && e.code !== "Enter") return;
    e.preventDefault();
    endButtonBoost();
  });
  boostBtn.addEventListener("pointerup", function () {
    window.setTimeout(function () {
      if (document.activeElement === boostBtn) boostBtn.blur();
    }, 0);
  });

  // Fullscreen
  function syncFullButton() {
    var full = !!document.fullscreenElement;
    fullBtn.classList.toggle("is-full", full);
    fullBtn.title = full ? "退出全屏" : "全屏";
    fullBtn.setAttribute("aria-label", full ? "退出全屏" : "进入全屏");
  }
  fullBtn.addEventListener("click", function () {
    var root = document.documentElement;
    try {
      if (!document.fullscreenElement) {
        var req = root.requestFullscreen || root.webkitRequestFullscreen;
        if (req) {
          var p = req.call(root);
          if (p && p.catch) p.catch(function () { /* ignore */ });
        }
      } else {
        var exit = document.exitFullscreen || document.webkitExitFullscreen;
        if (exit) {
          var p2 = exit.call(document);
          if (p2 && p2.catch) p2.catch(function () { /* ignore */ });
        }
      }
    } catch (err) { /* ignore */ }
  });
  document.addEventListener("fullscreenchange", syncFullButton);
  document.addEventListener("webkitfullscreenchange", syncFullButton);
  fullBtn.addEventListener("pointerup", function () {
    window.setTimeout(function () {
      if (document.activeElement === fullBtn) fullBtn.blur();
    }, 0);
  });

  /* ---------------------------------------------------------
     Flight state
     --------------------------------------------------------- */
  var BASE_Y = 6.1;
  var state = {
    x: 0, y: BASE_Y, vx: 0, vy: 0,
    inputX: 0, inputY: 0,
    roll: 0, pitch: 0, yaw: 0,
    boost: 0, speed: 24,
    elapsed: 0, rings: 0, odometer: 0
  };

  var charCenterY = 0.98;

  /* ---------------------------------------------------------
     Audio-ish tick? (kept silent; no autoplay issues)
     --------------------------------------------------------- */

  /* ---------------------------------------------------------
     World updates
     --------------------------------------------------------- */
  function updateWorld(dt, speed) {
    var t = state.elapsed;

    // sky clouds
    for (var i = 0; i < skyClouds.length; i++) {
      var c = skyClouds[i];
      c.position.z += speed * dt;
      if (c.position.z > 46) {
        placeCloud(c, c.userData.warm, false);
      }
    }

    // clouds in the sea layer drift slowly for depth
    for (var s = 0; s < seaClouds.length; s++) {
      var sc = seaClouds[s];
      sc.position.z += speed * 0.34 * dt;
      if (sc.position.z > 50) {
        sc.position.set(rand(-75, 75), rand(-10.2, -5.5), -380 - rand(0, 40));
        sc.scale.setScalar(rand(3.0, 6.0));
        sc.rotation.y = rand(0, TAU);
      }
    }

    // islands
    for (var k = 0; k < islands.length; k++) {
      var isl = islands[k];
      isl.position.z += speed * dt;
      if (isl.position.z > 46) {
        placeIsland(isl, false);
      }
    }

    // rings
    for (var r = 0; r < rings.length; r++) {
      var ring = rings[r];
      ring.group.position.z += speed * dt;

      if (ring.collected) {
        ring.collectT += dt;
        var kk = clamp(ring.collectT / 0.18, 0, 1);
        ring.group.scale.setScalar(1 + kk * 0.08);
        if (kk >= 1) {
          placeRing(ring, nextRingZ);
          nextRingZ -= RING_GAP + rand(-2.5, 3.5);
        }
        continue;
      }

      // gentle breathing pulse and float
      var pulse = 1 + Math.sin(t * 2.9 + ring.phase) * 0.025;
      ring.group.scale.setScalar(pulse);
      ring.group.position.x = ring.baseX;
      ring.group.position.y = ring.baseY + Math.sin(t * 2.1 + ring.phase) * 0.075;
      ring.group.rotation.z = t * 0.22 + ring.phase;

      // collision with the frog + airplane
      if (ring.group.position.z > -1.1 && ring.group.position.z < 0.6) {
        var dx = Math.abs(ring.group.position.x - state.x);
        var dy = Math.abs(ring.group.position.y - (state.y + charCenterY));
        if (dx < 1.5 && dy < 1.45) {
          ring.collected = true;
          ring.collectT = 0;
          // The burst and toast are the reward; do not leave a giant torus
          // drifting right in front of the camera as the ring flies past.
          ring.group.visible = false;
          state.rings++;
          spawnBurst(ring.group.position.x, ring.group.position.y, ring.group.position.z, 34);
          updateRingHud(true);
          showToast("✦ 光环 +1  ·  已收集 " + state.rings);
        }
      }

      // Once a missed ring has slipped past the frog it can get huge right next
      // to the camera; hide it until it is recycled far ahead.
      if (!ring.collected && ring.group.position.z > 0.6) {
        ring.group.visible = false;
      }

      if (ring.group.position.z > 38) {
        placeRing(ring, nextRingZ);
        nextRingZ -= RING_GAP + rand(-2.5, 3.5);
      }
    }

    // ambient dust
    for (var d = 0; d < DUST_COUNT; d++) {
      var dp = dustData[d];
      dp.z += speed * dp.sf * dt;
      if (dp.z > 22) {
        dp.z = -128 - rand(0, 25);
        dp.x = rand(-28, 28);
        dp.y = rand(-4, 22);
        dp.baseX = dp.x;
        dp.baseY = dp.y;
        dp.sf = rand(0.75, 1.22);
      }
      dustPositions[d * 3] = dp.x + Math.sin(t * dp.driftSpeed + dp.drift) * 0.9;
      dustPositions[d * 3 + 1] = dp.y + Math.cos(t * dp.driftSpeed * 0.7 + dp.drift) * 0.5;
      dustPositions[d * 3 + 2] = dp.z;
    }
    dustGeo.attributes.position.needsUpdate = true;

    // speed streaks
    var lenFactor = 0.8 + state.boost * 1.8;
    for (var st = 0; st < STREAK_COUNT; st++) {
      var sd = streakData[st];
      sd.z += speed * sd.sf * dt;
      if (sd.z > 22) {
        sd.z = -112 - rand(0, 24);
        sd.x = rand(-20, 20);
        sd.y = rand(1.5, 22);
        sd.len = rand(1.4, 4.2);
        sd.sf = rand(1.12, 1.55);
      }
      var base = st * 6;
      streakPositions[base] = sd.x;
      streakPositions[base + 1] = sd.y;
      streakPositions[base + 2] = sd.z;
      streakPositions[base + 3] = sd.x;
      streakPositions[base + 4] = sd.y;
      streakPositions[base + 5] = sd.z + sd.len * lenFactor;
    }
    streakGeo.attributes.position.needsUpdate = true;
    streakMat.opacity = 0.07 + 0.25 * state.boost;

    // burst particles
    for (var b = 0; b < BURST_COUNT; b++) {
      var bp = burstData[b];
      if (bp.life <= 0) {
        burstColors[b * 3] = 0;
        burstColors[b * 3 + 1] = 0;
        burstColors[b * 3 + 2] = 0;
        continue;
      }
      bp.life -= dt;
      if (bp.life <= 0) {
        burstPositions[b * 3 + 1] = -999;
        burstColors[b * 3] = burstColors[b * 3 + 1] = burstColors[b * 3 + 2] = 0;
        continue;
      }
      bp.vx *= Math.exp(-1.8 * dt);
      bp.vy *= Math.exp(-1.8 * dt);
      bp.vz *= Math.exp(-1.8 * dt);
      bp.vy += 1.2 * dt;
      burstPositions[b * 3] += bp.vx * dt;
      burstPositions[b * 3 + 1] += bp.vy * dt;
      burstPositions[b * 3 + 2] += bp.vz * dt + speed * 0.15 * dt;
      var fade = clamp(bp.life / bp.maxLife, 0, 1);
      var bright = Math.pow(fade, 0.6);
      burstColors[b * 3] = bp.r * bright;
      burstColors[b * 3 + 1] = bp.g * bright;
      burstColors[b * 3 + 2] = bp.b * bright;
    }
    burstGeo.attributes.position.needsUpdate = true;
    burstGeo.attributes.color.needsUpdate = true;
  }

  /* ---------------------------------------------------------
     Flight / rig / camera update
     --------------------------------------------------------- */
  function updateFlight(dt) {
    var targetX, targetY;
    var keyX = (input.keyRight ? 1 : 0) - (input.keyLeft ? 1 : 0);
    var keyY = (input.keyUp ? 1 : 0) - (input.keyDown ? 1 : 0);
    if (input.touchId !== null) {
      targetX = input.touchX;
      targetY = input.touchY;
    } else if (keyX !== 0 || keyY !== 0) {
      // keyboard steering owns the controls while a direction key is held
      targetX = keyX;
      targetY = keyY;
    } else {
      targetX = clamp(input.mouseX, -1.2, 1.2);
      targetY = clamp(input.mouseY, -1.2, 1.2);
    }

    state.inputX = damp(state.inputX, targetX, 6.0, dt);
    state.inputY = damp(state.inputY, targetY, 6.0, dt);
    state.boost = damp(state.boost, anyBoost() ? 1 : 0, 4.0, dt);

    var targetPosX = state.inputX * 7.1;
    var targetPosY = clamp(BASE_Y + state.inputY * 4.25, 1.9, 11.4);

    // soft spring-damper approach so steering feels weighty but responsive
    state.vx += ((targetPosX - state.x) * 7.2 - state.vx * 4.2) * dt;
    state.x += state.vx * dt;
    state.vy += ((targetPosY - state.y) * 7.5 - state.vy * 4.4) * dt;
    state.y += state.vy * dt;

    if (state.x < -8.8) { state.x = -8.8; state.vx *= -0.25; }
    if (state.x > 8.8) { state.x = 8.8; state.vx *= -0.25; }
    if (state.y < 1.7) { state.y = 1.7; state.vy *= -0.25; }
    if (state.y > 11.7) { state.y = 11.7; state.vy *= -0.25; }

    var rollTarget = clamp(-state.vx * 0.068, -0.42, 0.42) * (1 - 0.2 * state.boost);
    var yawTarget = clamp(-state.vx * 0.03, -0.22, 0.22);
    var pitchTarget = clamp(state.vy * 0.03, -0.22, 0.22) + state.boost * 0.018;
    state.roll = damp(state.roll, rollTarget, 4.8, dt);
    state.yaw = damp(state.yaw, yawTarget, 4.3, dt);
    state.pitch = damp(state.pitch, pitchTarget, 4.3, dt);

    var baseSpeed = 24 + Math.min(10, state.elapsed * 0.12);
    state.speed = baseSpeed * (1 + 0.62 * state.boost);
    state.odometer += state.speed * dt * 0.002; // km
  }

  var blinkState = { next: rand(2.8, 5.2), start: -10, active: false };

  /* ---------------------------------------------------------
     Occasional 3D poses during the flight (wave, cheer, reach,
     look around, kick) with smooth blend-in and blend-out.
     --------------------------------------------------------- */
  var FROG_POSES = [
    { id: "wave", duration: 2.3 },
    { id: "cheer", duration: 2.0 },
    { id: "reach", duration: 2.2 },
    { id: "look", duration: 2.4 },
    { id: "kick", duration: 2.4 }
  ];
  var poseState = {
    active: null,
    start: 0,
    nextAt: rand(5.5, 8.5),
    lastId: null,
    dir: 1
  };

  function startFrogPose(def, t) {
    poseState.active = def;
    poseState.start = t;
    poseState.lastId = def.id;
    poseState.dir = Math.random() < 0.5 ? -1 : 1;
  }

  function forceFrogPose(id) {
    for (var i = 0; i < FROG_POSES.length; i++) {
      if (FROG_POSES[i].id === id) {
        startFrogPose(FROG_POSES[i], state.elapsed);
        return true;
      }
    }
    return false;
  }

  function updateFrogPoseState(t) {
    if (poseState.active) {
      var age = t - poseState.start;
      if (age >= poseState.active.duration) {
        poseState.active = null;
        poseState.nextAt = t + rand(5.5, 10.5);
      } else {
        var fadeIn = smoothstep(0, 0.35, age);
        var fadeOut = 1 - smoothstep(poseState.active.duration - 0.4, poseState.active.duration, age);
        return { pose: poseState.active, weight: fadeIn * fadeOut, age: age, dir: poseState.dir };
      }
    }
    if (t >= poseState.nextAt) {
      if (state.boost > 0.65) {
        poseState.nextAt = t + 1.2;
      } else {
        var pool = [];
        for (var p = 0; p < FROG_POSES.length; p++) {
          if (FROG_POSES[p].id !== poseState.lastId) pool.push(FROG_POSES[p]);
        }
        startFrogPose(pick(pool), t);
        return { pose: poseState.active, weight: 0, age: 0, dir: poseState.dir };
      }
    }
    return { pose: null, weight: 0, age: 0, dir: 1 };
  }

  function getFrogPoseOffsets(info) {
    var out = {
      armZ: [0, 0], armX: [0, 0],
      legX: [0, 0], legZ: [0, 0],
      bodyYaw: 0, bodyPitch: 0, bodyRoll: 0,
      eyeYaw: 0, eyePitch: 0, lift: 0
    };
    if (!info.pose) return out;
    var age = info.age;
    var dir = info.dir;
    switch (info.pose.id) {
      case "wave": {
        var idx = dir > 0 ? 1 : 0;
        out.armZ[idx] = dir * (2.02 + Math.sin(age * 9.0) * 0.16);
        out.armX[idx] = -0.14;
        out.bodyRoll = -dir * 0.06;
        out.eyeYaw = dir * 0.06;
        out.lift = 0.015;
        break;
      }
      case "cheer": {
        var b = Math.sin(age * 6.5);
        out.armZ[0] = -(2.22 + b * 0.1);
        out.armZ[1] = 2.22 + b * 0.1;
        out.armX[0] = out.armX[1] = -0.16;
        out.bodyPitch = -0.025;
        out.lift = 0.02 + Math.max(0, b) * 0.025;
        break;
      }
      case "reach": {
        var r = Math.sin(age * 3.8) * 0.05;
        out.armX[0] = out.armX[1] = -1.02 + r;
        out.armZ[0] = -0.5;
        out.armZ[1] = 0.5;
        out.bodyPitch = 0.04;
        out.lift = -0.015;
        break;
      }
      case "look": {
        out.bodyYaw = dir * 0.34;
        out.bodyRoll = dir * 0.035;
        out.eyeYaw = dir * 0.26;
        break;
      }
      case "kick": {
        var k = Math.sin(age * 6.8);
        out.armZ[0] = -1.05;
        out.armZ[1] = 1.05;
        out.armX[0] = out.armX[1] = -0.12;
        out.legX[0] = -0.5 + k * 0.28;
        out.legX[1] = -0.25 - k * 0.24;
        out.bodyRoll = k * 0.025;
        out.bodyPitch = 0.015;
        out.lift = 0.012;
        break;
      }
    }
    return out;
  }

  /* The boost pose: the standing frog lies prone on the paper plane,
     head toward the nose, arms stretched forward and legs trailing. */
  var SUPERMAN_QUAT = new THREE.Quaternion()
    .setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI)
    .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2 - 0.4));
  var SUPERMAN_Y = 0.36;
  var SUPERMAN_Z = 0.86;
  var SUPERMAN_ARM_Z = 2.6;
  var SUPERMAN_ARM_X = 0.12;
  var SUPERMAN_LEG_TUCK = 0.1;

  function updateRig(dt) {
    var t = state.elapsed;

    // occasional pose (smoothly blended over the regular flight animation)
    var pInfo = updateFrogPoseState(t);
    var pW = pInfo.weight;
    var pO = getFrogPoseOffsets(pInfo);
    // How far into the prone "superman" boost pose we are.
    var boostPose = smoothstep(0.08, 0.65, state.boost);
    var poseBlend = pW * (1 - boostPose);

    // airplane group
    var bob = Math.sin(t * 2.2) * 0.06 + Math.sin(t * 3.1 + 0.7) * 0.02;
    planeGroup.position.set(state.x, state.y + bob, 0);
    planeGroup.rotation.set(
      state.pitch + Math.sin(t * 1.9) * 0.012,
      state.yaw + Math.sin(t * 1.2) * 0.018,
      state.roll + Math.sin(t * 2.4) * 0.022
    );

    // frog squash stretch and bounce
    var f = frog;
    var breathe = Math.sin(t * 2.75 + f.phase) * 0.5 + 0.5;
    var standY = FROG_BASE_Y + Math.sin(t * 2.8 + 0.8) * 0.03 - state.boost * 0.025 + pO.lift * poseBlend;
    var hopArc = Math.sin(boostPose * Math.PI) * 0.2;
    f.group.position.y = lerp(standY, SUPERMAN_Y, boostPose) + hopArc +
      Math.sin(t * 2.8 + 2.0) * 0.012 * boostPose;
    f.group.position.z = lerp(FROG_BASE_Z, SUPERMAN_Z, boostPose);
    f.group.rotation.y = FROG_BASE_YAW + Math.sin(t * 0.9) * 0.035 + state.inputX * 0.055 + pO.bodyYaw * poseBlend;
    f.group.rotation.x = Math.sin(t * 1.7 + 0.3) * 0.022 + state.boost * 0.1 - state.inputY * 0.02 + pO.bodyPitch * poseBlend;
    f.group.rotation.z = Math.sin(t * 1.45) * 0.032 - state.inputX * 0.1 + pO.bodyRoll * poseBlend;
    // blend the whole volume from standing into the prone superman orientation
    if (boostPose > 0.0001) {
      f.group.quaternion.slerp(SUPERMAN_QUAT, boostPose);
    }
    f.group.scale.set(
      1 + breathe * 0.008 + state.boost * 0.012,
      1 - breathe * 0.008 - state.boost * 0.015,
      1 + breathe * 0.006
    );

    // arms swing gently, wave hello during the title, and tuck in a little while boosting
    var greeting = 1 - smoothstep(0.2, 4.3, t);
    for (var i = 0; i < f.arms.length; i++) {
      var arm = f.arms[i];
      arm.group.quaternion.copy(arm.baseQ);
      var wave = greeting * Math.sin(t * 4.6 + i * 0.7) * (i === 1 ? 0.2 : 0.1);
      arm.group.rotateZ(
        Math.sin(t * 2.2 + arm.phase) * 0.085 + wave -
        state.boost * 0.15 * (i === 0 ? 1 : -1) - state.inputY * 0.05 +
        pO.armZ[i] * poseBlend +
        (i === 0 ? -SUPERMAN_ARM_Z : SUPERMAN_ARM_Z) * boostPose
      );
      arm.group.rotateX(
        Math.sin(t * 1.7 + arm.phase * 1.7) * -0.05 - state.boost * 0.08 +
        pO.armX[i] * poseBlend + SUPERMAN_ARM_X * boostPose
      );
    }

    // legs follow the current pose (they stay planted on the plane otherwise)
    for (var j = 0; j < f.legs.length; j++) {
      var leg = f.legs[j];
      leg.group.quaternion.copy(leg.baseQ);
      leg.group.rotateX(pO.legX[j] * poseBlend);
      leg.group.rotateZ(pO.legZ[j] * poseBlend - leg.sign * SUPERMAN_LEG_TUCK * boostPose);
    }

    // look-around pose: rotate both eyes in their sockets
    for (var e = 0; e < f.eyes.length; e++) {
      var eye = f.eyes[e];
      eye.rotation.y = eye.userData.baseRotY + pO.eyeYaw * poseBlend;
      eye.rotation.x = eye.userData.baseRotX + pO.eyePitch * poseBlend;
    }

    // cloth cape flutters in the wind and streams harder while boosting
    if (f.cape) updateMilkCape(f.cape, t);

    // blink
    if (blinkState.active) {
      var k = (t - blinkState.start) / 0.16;
      if (k >= 1) {
        blinkState.active = false;
        blinkState.next = t + rand(2.5, 5.8);
        f.eyes.forEach(function (eye) { eye.scale.y = 1; });
      } else {
        var blink = k < 0.45
          ? 1 - (k / 0.45) * 0.86
          : 0.14 + ((k - 0.45) / 0.55) * 0.86;
        f.eyes.forEach(function (eye) { eye.scale.y = blink; });
      }
    } else if (t >= blinkState.next) {
      blinkState.active = true;
      blinkState.start = t;
    }
  }

  var camPos = new THREE.Vector3(0.95, 8.3, 7.0);
  var camLook = new THREE.Vector3(0.22, 7.18, -6.5);
  var camInited = false;

  function updateCamera(dt) {
    var t = state.elapsed;
    // On narrow/portrait viewports, pull the whole camera rig back so the scene
    // keeps a comfortable horizontal framing instead of filling the screen.
    var aspect = (window.innerWidth || 1) / (window.innerHeight || 1);
    var fit = aspect < 1.05 ? clamp(1.05 / aspect, 1, 2.05) : 1;

    var lookAheadX = state.inputX * 1.1;
    var lookAheadY = state.inputY * 0.38;
    var introEase = 1 - smoothstep(0.1, 4.6, t);
    // While boosting, swing the chase camera to a rear three-quarter view so
    // the prone superman pose reads clearly; it eases back on release.
    var heroK = smoothstep(0.12, 0.82, state.boost);

    var desired = {
      x: state.x + (0.9 + heroK * 2.7) * fit,
      y: state.y + (2.2 + introEase * 0.26 - state.boost * 0.08 + heroK * 0.12) * fit + Math.sin(t * 1.15 + 0.4) * 0.02,
      z: (7.0 + introEase * 1.35 - state.boost * 0.34 - heroK * 1.5) * fit
    };
    var look = {
      x: state.x + (0.22 + lookAheadX + heroK * 0.15) * fit,
      y: state.y + (1.08 + lookAheadY - state.boost * 0.3 - heroK * 0.1) * fit,
      z: (-6.5 + heroK * 6.6) * fit
    };

    if (!camInited) {
      camPos.set(desired.x, desired.y, desired.z);
      camLook.set(look.x, look.y, look.z);
      camInited = true;
    } else {
      var kp = 1 - Math.exp(-dt * 3.4);
      var kl = 1 - Math.exp(-dt * 3.9);
      camPos.x += (desired.x - camPos.x) * kp;
      camPos.y += (desired.y - camPos.y) * kp;
      camPos.z += (desired.z - camPos.z) * kp;
      camLook.x += (look.x - camLook.x) * kl;
      camLook.y += (look.y - camLook.y) * kl;
      camLook.z += (look.z - camLook.z) * kl;
    }

    camera.position.copy(camPos);
    camera.lookAt(camLook);
    camera.rotateZ(state.roll * 0.14 + Math.sin(t * 0.9) * 0.004);

    var targetFov = 56.5 + state.boost * 9.5;
    if (Math.abs(camera.fov - targetFov) > 0.01) {
      camera.fov = damp(camera.fov, targetFov, 4.5, dt);
      camera.updateProjectionMatrix();
    }

    skyMesh.position.copy(camera.position);
  }

  /* ---------------------------------------------------------
     3D model viewer (index.html?viewer=1)
     --------------------------------------------------------- */
  var viewer = {
    angle: 0.32,
    radius: 4.35,
    spin: true,
    dragging: false,
    lastX: 0,
    pointerId: null,
    center: new THREE.Vector3(0, 0.98, 0.12),
    prepared: false
  };
  var viewerSpinBtn = document.getElementById("viewerSpin");
  var viewerViewButtons = Array.prototype.slice.call(document.querySelectorAll("[data-view]"));

  function refreshViewerButtons(activeView) {
    viewerViewButtons.forEach(function (b) {
      b.classList.toggle("is-active", b.getAttribute("data-view") === activeView);
    });
    if (viewerSpinBtn) {
      viewerSpinBtn.classList.toggle("is-active", viewer.spin);
      viewerSpinBtn.setAttribute("aria-pressed", viewer.spin ? "true" : "false");
    }
  }

  function prepareViewerScene() {
    if (viewer.prepared) return;
    viewer.prepared = true;
    planeMesh.visible = false;
    for (var i = 0; i < skyClouds.length; i++) skyClouds[i].visible = false;
    for (var j = 0; j < seaClouds.length; j++) seaClouds[j].visible = false;
    for (var k = 0; k < islands.length; k++) islands[k].visible = false;
    for (var r = 0; r < rings.length; r++) rings[r].group.visible = false;
    dustPoints.visible = false;
    streaks.visible = false;
    frog.group.position.set(0, FROG_BASE_Y, FROG_BASE_Z);
    frog.group.rotation.set(0, 0, 0);

    if (viewerSpinBtn) {
      viewerSpinBtn.addEventListener("click", function () {
        viewer.spin = !viewer.spin;
        refreshViewerButtons(null);
      });
    }
    var viewAngles = { front: 0, side: -Math.PI / 2, back: Math.PI };
    viewerViewButtons.forEach(function (btn) {
      btn.addEventListener("click", function () {
        var name = btn.getAttribute("data-view");
        viewer.angle = viewAngles[name] || 0;
        viewer.spin = false;
        refreshViewerButtons(name);
      });
    });
    refreshViewerButtons(null);

    // drag to orbit, wheel to zoom
    sceneCanvas.addEventListener("pointerdown", function (e) {
      if (e.pointerType !== "touch" && e.button !== 0) return;
      viewer.dragging = true;
      viewer.pointerId = e.pointerId;
      viewer.lastX = e.clientX;
      viewer.spin = false;
      refreshViewerButtons(null);
    }, true);
    window.addEventListener("pointermove", function (e) {
      if (!viewer.dragging || (viewer.pointerId !== null && e.pointerId !== viewer.pointerId)) return;
      var dx = e.clientX - viewer.lastX;
      viewer.lastX = e.clientX;
      viewer.angle -= dx * 0.008;
      e.preventDefault();
    }, { passive: false });
    function endViewerDrag(e) {
      if (viewer.dragging && (viewer.pointerId === null || e.pointerId === viewer.pointerId)) {
        viewer.dragging = false;
        viewer.pointerId = null;
      }
    }
    window.addEventListener("pointerup", endViewerDrag);
    window.addEventListener("pointercancel", endViewerDrag);
    sceneCanvas.addEventListener("wheel", function (e) {
      e.preventDefault();
      viewer.radius = clamp(viewer.radius + e.deltaY * 0.0018, 3.2, 6.5);
    }, { passive: false });
  }

  function updateViewer(dt) {
    if (viewer.spin && !viewer.dragging) {
      viewer.angle += dt * 0.55;
      if (viewer.angle > TAU) viewer.angle -= TAU;
    }
    var aspect = (window.innerWidth || 1) / (window.innerHeight || 1);
    var fit = aspect < 0.6 ? 0.6 / aspect : 1;
    var r = viewer.radius * fit;
    camera.position.set(
      viewer.center.x + Math.sin(viewer.angle) * r,
      viewer.center.y + 0.35,
      viewer.center.z + Math.cos(viewer.angle) * r
    );
    camera.lookAt(viewer.center.x, viewer.center.y - 0.03, viewer.center.z);
    if (Math.abs(camera.fov - 34) > 0.01) {
      camera.fov = 34;
      camera.updateProjectionMatrix();
    }
    skyMesh.position.copy(camera.position);
  }

  /* ---------------------------------------------------------
     HUD updates
     --------------------------------------------------------- */
  var distanceAccum = 0;
  var lastVignetteBoost = -1;
  function updateHud(dt) {
    if (Math.abs(state.boost - lastVignetteBoost) > 0.008) {
      lastVignetteBoost = state.boost;
      vignetteEl.style.setProperty("--boost", state.boost.toFixed(3));
    }
    distanceAccum += dt;
    if (distanceAccum > 0.12) {
      distanceAccum = 0;
      distanceEl.textContent = state.odometer.toFixed(2);
    }
    boostBtn.classList.toggle("is-boosting", anyBoost());
  }

  /* ---------------------------------------------------------
     Resize / frame loop
     --------------------------------------------------------- */
  function resize() {
    var w = window.innerWidth || 1;
    var h = window.innerHeight || 1;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, DPR_CAP));
    renderer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  window.addEventListener("resize", resize);
  window.addEventListener("orientationchange", function () {
    window.setTimeout(resize, 120);
  });

  var lastNow = performance.now();
  function frame(now) {
    window.requestAnimationFrame(frame);
    var dt = (now - lastNow) / 1000;
    lastNow = now;
    if (dt > 0.05) dt = 0.05;
    if (dt <= 0) return;

    state.elapsed += dt;

    if (VIEWER) {
      prepareViewerScene();
      updateViewer(dt);
      seaUniforms.uTime.value = state.elapsed;
      renderer.render(scene, camera);
      return;
    }

    updateFlight(dt);
    updateRig(dt);
    updateCamera(dt);
    updateWorld(dt, state.speed);
    updateHud(dt);
    seaUniforms.uTime.value = state.elapsed;

    renderer.render(scene, camera);
  }

  // Debug API — only when requested with ?debug
  if (new URLSearchParams(window.location.search).has("debug")) {
    window.__milkfrog = {
      state: state,
      input: input,
      camera: camera,
      scene: scene,
      planeGroup: planeGroup,
      frog: frog,
      rings: rings,
      viewer: VIEWER ? viewer : null,
      poseState: poseState,
      pose: forceFrogPose,
      hideIntro: hideIntro
    };
  }

  // Boot: width/height first, then start rendering.
  resize();
  syncFullButton();
  window.requestAnimationFrame(frame);
})();
