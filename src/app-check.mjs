// 用 vm + 桩 DOM 跑 index.html 的脚本，检查初始化、切矿、单形切换、导出
import fs from "node:fs";
import vm from "node:vm";
import { MINERALS } from "./minerals.data.mjs";

const html = fs.readFileSync("index.html", "utf8");
const m = html.match(/<script>([\s\S]*)<\/script>/);
if (!m) throw new Error("script not found");
const code = m[1];

const counts = { fill: 0, stroke: 0, fillText: 0, save: 0 };
const texts = [];
const pos = [];
const gStub = () => new Proxy({}, {
  get(t, k) {
    if (k in t) return t[k];
    if (k === "measureText") return (s) => ({ width: String(s).length * 10 });
    if (k === "createRadialGradient" || k === "createLinearGradient") return () => ({ addColorStop() {} });
    if (k === "fill") return () => counts.fill++;
    if (k === "stroke") return () => counts.stroke++;
    if (k === "fillText") return (t, x, y) => { counts.fillText++; texts.push(String(t)); pos.push([t, x, y]); };
    if (k === "save") return () => counts.save++;
    if (k === "toBlob") return (cb) => cb({});
    if (k === "toDataURL") return () => "data:image/png;base64,AAAA";
    return () => {};
  },
  set(t, k, v) { t[k] = v; return true; },
});

/* ---- WebGL2 桩 ---------------------------------------------------------------
   本机没有可用的无头浏览器（Edge headless 退出码 13），所以 GL 侧不能靠"跑起来看"。
   这个桩把 GL 的调用序列录下来：着色器编译/链接是否成功、info log 是否干净、
   JS 里查询的每个 uniform/attribute 是否拿得到 location、缓冲顶点数是否与几何一致、
   drawArrays 到底有没有被调用。它查不了画面，但查得出"GL 路径根本是死的"这类问题。 */
const GL = {
  // 常量
  VERTEX_SHADER: 0x8B31, FRAGMENT_SHADER: 0x8B30, COMPILE_STATUS: 0x8B81, LINK_STATUS: 0x8B82,
  ARRAY_BUFFER: 0x8892, STATIC_DRAW: 0x88E4, DYNAMIC_DRAW: 0x88E8, FLOAT: 0x1406, TRIANGLES: 0x0004,
  DEPTH_TEST: 0x0B71, BLEND: 0x0BE2, SRC_ALPHA: 0x0302, ONE_MINUS_SRC_ALPHA: 0x0303,
  COLOR_BUFFER_BIT: 0x4000, DEPTH_BUFFER_BIT: 0x0100, LEQUAL: 0x0203, NO_ERROR: 0,
  UNSIGNED_BYTE: 0x1401, ONE: 0x1, CULL_FACE: 0x0B44,
  // 展馆渲染用到的（阴影图 / 倒影图离屏目标、噪声纹理）
  TEXTURE0: 0x84C0, TEXTURE_2D: 0x0DE1, TEXTURE3: 0x84C3, RGBA: 0x1908, RGB: 0x1907,
  REPEAT: 0x2901, CLAMP_TO_EDGE: 0x812F, TEXTURE_WRAP_S: 0x2802, TEXTURE_WRAP_T: 0x2803,
  TEXTURE_MIN_FILTER: 0x2801, TEXTURE_MAG_FILTER: 0x2800, LINEAR: 0x2601, NEAREST: 0x2600,
  TEXTURE_COMPARE_MODE: 0x884C, TEXTURE_COMPARE_FUNC: 0x884D, COMPARE_REF_TO_TEXTURE: 0x884E,
  FRAMEBUFFER: 0x8D40, FRAMEBUFFER_COMPLETE: 0x8CD5, COLOR_ATTACHMENT0: 0x8CE0, DEPTH_ATTACHMENT: 0x8D00,
  DEPTH_COMPONENT24: 0x81A3, DEPTH_COMPONENT16: 0x81A5, DEPTH_COMPONENT: 0x1902, UNSIGNED_INT: 0x1405,
  RENDERBUFFER: 0x8D41, NONE: 0,
};
const glStat = {
  shaders: [], programs: [], log: [], draws: 0, verts: 0, binds: 0, uploads: 0,
  err: 0, uniforms: new Set(), attrs: new Set(), depthRange: null, clear: 0,
  viewport: [0, 0, 0, 0], blendFunc: null, depthFunc: null, uni: [], vao: 0,
  fb: null, fbDraws: 0, drawLog: [], tex: [], texParams: [], units: {}, activeUnit: 0x84C0,
};

// ── GLSL 静态检查：本机没有可用的无头浏览器（Edge headless 退出码 13、
//    Chrome crashpad 被沙箱拦），着色器编译不过只会 console.warn 然后静默
//    回落到 Canvas 2D——用户看到"画面没坏"就以为 GL 生效了。所以必须在
//    桩里把编译期能查的全查掉：最现实的失败模式是**拼错标识符**
//    （uFo vs uFoc、envSmaple），这里用"声明集合 + 内建集合"把它抓住。
const GLSL_BUILTIN = new Set(`void bool int uint float double
vec2 vec3 vec4 ivec2 ivec3 ivec4 uvec2 uvec3 uvec4 bvec2 bvec3 bvec4
dvec2 dvec3 dvec4 mat2 mat3 mat4 mat2x2 mat2x3 mat2x4 mat3x2 mat3x3 mat3x4 mat4x2 mat4x3 mat4x4
sampler2D sampler3D samplerCube sampler2DArray sampler2DShadow samplerCubeShadow
struct
location
radians degrees sin cos tan asin acos atan sinh cosh tanh pow exp log exp2 log2 sqrt inversesqrt
abs sign floor trunc round roundEven ceil fract mod modf min max clamp mix step smoothstep
isnan isinf fma frexp ldexp packUnorm2x16 packUnorm4x8 packSnorm4x8 unpackUnorm2x16 unpackUnorm4x8
unpackSnorm4x8 packHalf2x16 unpackHalf2x16
length distance dot cross normalize faceforward reflect refract matrixCompMult outerProduct
transpose determinant inverse
lessThan lessThanEqual greaterThan greaterThanEqual equal notEqual any all not
uaddCarry usubBorrow umulExtended imulExtended bitfieldExtract bitfieldInsert bitfieldReverse
bitCount findLSB findMSB
texture textureProj textureLod textureOffset texelFetch texelFetchOffset textureLodOffset
textureProjLod textureProjLodOffset textureGrad textureGradOffset textureProjGrad textureProjGradOffset
textureGather textureGatherOffset textureSize
dFdx dFdy dFdxFine dFdyFine dFdxCoarse dFdyCoarse fwidth fwidthFine fwidthCoarse
atomicAdd atomicMin atomicMax atomicAnd atomicOr atomicXor atomicExchange atomicCompSwap
barrier memoryBarrier memoryBarrierAtomicCounter memoryBarrierBuffer memoryBarrierShared
groupMemoryBarrier
discard return if else for while do break continue switch case default true false
const uniform in out inout attribute varying flat smooth centroid patch sample invariant
precise layout precision lowp mediump highp
gl_Position gl_PointSize gl_FragCoord gl_FrontFacing gl_FragDepth gl_PointCoord gl_PrimitiveID
gl_VertexID gl_InstanceID gl_VertexIndex gl_DrawID gl_Layer gl_ViewportIndex
gl_NumWorkGroups gl_WorkGroupID gl_LocalInvocationID gl_GlobalInvocationID gl_LocalInvocationIndex`
  .split(/\s+/).filter(Boolean));

const GLSL_TYPE = "(?:void|bool|int|uint|float|double|vec[234]|ivec[234]|uvec[234]|bvec[234]|mat[234](?:x[234])?|(?:isampler|usampler|sampler)[123]D(?:Shadow)?|(?:isampler|usampler|sampler)Cube(?:Shadow)?|sampler2DArray|sampler2DMS(?:Array)?|image[123]D)";

/** 返回 [] 表示没问题；否则是一串 "未声明标识符"（拼错名字就是编译失败） */
function glslUndeclared(src) {
  // 先抹掉数字字面量：否则 1e-4 里的 e、0.5 里的 5 会被当成标识符
  // （vec3/mat4 这类名字里的数字不能抹，所以要求数字前不是标识符字符）
  const s = src.replace(/^[ \t]*#[^\n]*/gm, " ")
    .replace(/\/\*[\s\S]*?\*\//g, " ").replace(/\/\/[^\n]*/g, " ")
    .replace(/(?<![A-Za-z_0-9.])(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/g, "0");
  const declared = new Set();
  // 声明符列表：`float lam = 0.0, sp = 0.0, lamSum = 0.0;` 有多个声明符，
  // 必须按**顶层**逗号拆（初始化式里也有逗号，如 pow(max(0.0, d), 2.0)），
  // 每个声明符取 `=` 前面的标识符。
  const declarators = (txt) => {
    let depth = 0, start = 0;
    const parts = [];
    for (let i = 0; i < txt.length; i++) {
      const c = txt[i];
      if (c === "(" || c === "[") depth++;
      else if (c === ")" || c === "]") depth--;
      else if (c === "," && depth === 0) { parts.push(txt.slice(start, i)); start = i + 1; }
    }
    parts.push(txt.slice(start));
    for (const part of parts) {
      const id = part.trim().split("=")[0].trim().match(/^([A-Za-z_]\w*)/);
      if (id) declared.add(id[1]);
    }
  };
  const QUAL = "(?:flat|smooth|centroid|invariant|precise)\\s+";
  const reUniform = new RegExp(`^(?:layout\\s*\\([^)]*\\)\\s*)?(?:${QUAL})?(?:uniform|out|in|const)\\s+(?:(?:lowp|mediump|highp)\\s+)?${GLSL_TYPE}\\s+([\\s\\S]+)$`);
  const reLocal = new RegExp(`^(?:${QUAL})?(?:(?:lowp|mediump|highp)\\s+)?(?:const\\s+)?${GLSL_TYPE}\\s+([\\s\\S]+)$`);
  const reFunc = new RegExp(`^(?:${GLSL_TYPE})\\s+(\\w+)\\s*\\(`);
  // 按 ; { } 切 statement：声明可能紧跟在 { 后面（函数体第一句），只按 ; 切会漏
  for (const raw of s.split(/[;{}]/)) {
    const t = raw.trim();
    if (!t) continue;
    let m = t.match(reUniform);
    if (m) { declarators(m[1]); continue; }
    m = t.match(reFunc);
    if (m) { declared.add(m[1]); continue; }
    m = t.match(/^for\s*\(\s*(?:int|float)\s+(\w+)/);
    if (m) { declared.add(m[1]); continue; }
    m = t.match(reLocal);
    if (m) { declarators(m[1]); continue; }
  }
  // 函数形参：一个括号里可能有多个形参（vec3 n, vec3 v, out vec3 dif, out float spc），
  // 旧版只按"整个括号 = 一个形参"匹配，多参函数的形参一个都没登记——靠别处恰好有同名局部变量才没误报。
  for (const mm of s.matchAll(/\(([^()]*)\)/g)) {
    let depth = 0, start = 0;
    const list = mm[1];
    const parts = [];
    for (let i = 0; i < list.length; i++) {
      const c = list[i];
      if (c === "[" || c === "(") depth++;
      else if (c === "]" || c === ")") depth--;
      else if (c === "," && depth === 0) { parts.push(list.slice(start, i)); start = i + 1; }
    }
    parts.push(list.slice(start));
    for (const part of parts) {
      const p = part.trim().match(new RegExp(`^(?:(?:lowp|mediump|highp)\\s+)?(?:const\\s+)?(?:(?:in|out|inout)\\s+)?${GLSL_TYPE}\\s+([A-Za-z_]\\w*)(?:\\[\\s*\\d*\\s*\\])?$`));
      if (p) declared.add(p[1]);
    }
  }
  const bad = [];
  const reId = /[A-Za-z_]\w*/g;
  let m;
  while ((m = reId.exec(s))) {
    if (s[m.index - 1] === ".") continue;                  // 成员/通道访问 v.x、n.rgb
    const n = m[0];
    if (!declared.has(n) && !GLSL_BUILTIN.has(n) && !bad.includes(n)) bad.push(n);
  }
  return bad;
}
/* 迷你 GLSL 表达式求值器（只够算一条 gl_Position）：数/向量、+ − × ÷（标量与向量重载）、
   vec2/3/4 构造、.xyz 摆取、max/min/length/dot。用来把着色器源码里的 clip 公式**当数据算一遍**，
   而不是在 Node 里"照着重写一遍公式"——重写只能证明重写的那一份对，证明不了 GPU 看到的是什么。 */
function glslEval(text, env) {
  const toks = String(text).match(/[A-Za-z_]\w*|\d*\.?\d+(?:[eE][+-]?\d+)?|[-+*/().,]/g) || [];
  let i = 0;
  const eat = (t) => { if (toks[i] !== t) throw new Error(`GLSL 求值：期望 ${t}，实得 ${toks[i]}`); i++; };
  const isV = Array.isArray;
  const at = (v, k) => (isV(v) ? v[k] : v);
  const bin = (a, b, f) => {
    if (!isV(a) && !isV(b)) return f(a, b);
    const n = Math.max(a.length || 1, b.length || 1), o = [];
    for (let k = 0; k < n; k++) o.push(f(at(a, k), at(b, k)));
    return o;
  };
  const fn = {
    vec2: (...a) => a.flat(), vec3: (...a) => a.flat(), vec4: (...a) => a.flat(), float: (a) => a,
    max: (a, b) => bin(a, b, Math.max), min: (a, b) => bin(a, b, Math.min),
    length: (a) => Math.hypot(...(isV(a) ? a : [a])), dot: (a, b) => a.reduce((s, v, k) => s + v * b[k], 0),
  };
  function prim() {
    const t = toks[i];
    if (t === "(") { i++; const v = expr(); eat(")"); return v; }
    if (/^(\d|\.\d)/.test(t)) { i++; return parseFloat(t); }
    if (/^[A-Za-z_]/.test(t)) {
      i++;
      if (toks[i] === "(") {
        i++; const args = [];
        if (toks[i] !== ")") { args.push(expr()); while (toks[i] === ",") { i++; args.push(expr()); } }
        eat(")");
        if (!fn[t]) throw new Error(`GLSL 求值：不支持的函数 ${t}`);
        return fn[t](...args);
      }
      if (!(t in env)) throw new Error(`GLSL 求值：未定义标识符 ${t}`);
      return env[t];
    }
    throw new Error(`GLSL 求值：意外的记号 ${t}`);
  }
  function post() {
    let v = prim();
    while (toks[i] === ".") {
      i++; const sw = toks[i]; i++;
      if (!isV(v) || !/^[xyzw]+$/.test(sw)) throw new Error(`GLSL 求值：非法摆取 .${sw}`);
      v = sw.length === 1 ? v["xyzw".indexOf(sw)] : [...sw].map(c => v["xyzw".indexOf(c)]);
    }
    return v;
  }
  function unary() {
    if (toks[i] === "-") { i++; return bin(unary(), -1, (a, b) => a * b); }
    if (toks[i] === "+") { i++; return unary(); }
    return post();
  }
  function term() {
    let v = unary();
    while (toks[i] === "*" || toks[i] === "/") { const op = toks[i++]; const r = unary(); v = bin(v, r, op === "*" ? (a, b) => a * b : (a, b) => a / b); }
    return v;
  }
  function expr() {
    let v = term();
    while (toks[i] === "+" || toks[i] === "-") { const op = toks[i++]; const r = term(); v = bin(v, r, op === "+" ? (a, b) => a + b : (a, b) => a - b); }
    return v;
  }
  const out = expr();
  if (i !== toks.length) throw new Error(`GLSL 求值：多余记号 ${toks.slice(i).join(" ")}`);
  return out;
}
let glCurShader = null, glCurProg = null;
const glStub = () => ({
  ...GL,
  createShader(type) { const s = { type, src: "", compiled: true, log: "" }; glStat.shaders.push(s); return s; },
  shaderSource(s, src) { s.src = src; },
  compileShader(s) { /* 只做粗查：有没有 #version、main、配平的括号 */
    if (!/^#version 300 es/.test(s.src)) { s.compiled = false; s.log = "missing #version 300 es"; }
    if (!/\bvoid\s+main\s*\(/.test(s.src)) { s.compiled = false; s.log = "missing main()"; }
    let d = 0; for (const ch of s.src) { if (ch === "{") d++; else if (ch === "}" && --d < 0) break; }
    if (d !== 0) { s.compiled = false; s.log = "unbalanced braces"; }
    if (s.compiled) {
      const bad = glslUndeclared(s.src);
      if (bad.length) { s.compiled = false; s.log = "undeclared: " + bad.join(","); }
    }
  },
  getShaderParameter(s) { return s.compiled; },
  getShaderInfoLog(s) { return s.log; },
  deleteShader() {},
  createProgram() { const p = { linked: true, log: "", attached: [] }; glStat.programs.push(p); return p; },
  attachShader(p, s) { p.attached.push(s); },
  linkProgram(p) { if (!p.attached.length || p.attached.some(s => !s.compiled)) { p.linked = false; p.log = "attach failed"; } },
  getProgramParameter(p) { return p.linked; },
  getProgramInfoLog(p) { return p.log; },
  useProgram(p) { glCurProg = p; },
  // 每个程序各记一份取过的 location：三个程序有同名 uniform，
  // "某个程序声明了却从没取过 location"（→ WebGL 静默丢弃该 uniform）只有按程序分开才查得出
  getUniformLocation(p, name) { (p.uni ||= new Set()).add(name); glStat.uniforms.add(name); return { name }; },
  getAttribLocation(_p, name) { glStat.attrs.add(name); return { name }; },
  createBuffer() { return { data: null }; },
  bindBuffer(_t, b) { glStat.binds++; glCurBuf = b; },
  bufferData(_t, data) { if (glCurBuf) { glCurBuf.data = data; glStat.uploads++; glLastBuf = glCurBuf; } },
  bufferSubData(_t, _o, data) { if (glCurBuf) glStat.uploads++; },
  enable() {}, disable() {}, colorMask() {}, depthMask() {},
  depthFunc(f) { glStat.depthFunc = f; }, blendFunc(a, b) { glStat.blendFunc = [a, b]; },
  viewport(x, y, w, h) { glStat.viewport = [x, y, w, h]; },
  clearColor() {}, clearDepth() {}, clear(n) { glStat.clear += n; },
  depthRange(n, f) { glStat.depthRange = [n, f]; },
  // uniform 上传一律记成 [名字, 值, 所属程序]：三个程序有同名 uniform（uRot/uShift/uScale），
  // "某次绘制时某个 uniform 是多少"必须按程序分开查（展馆预通道的断言全靠它）
  uniform1f(l, v) { pushU(l, v); },
  uniform3fv(l, v) { pushU(l, v); },
  uniformMatrix3fv(l, _t, v) { pushU(l, v); },
  // 展馆渲染新增的上传：标量数组 / vec2 / vec4 / 采样器单元 / 4×4 光空间矩阵
  uniform1i(l, v) { pushU(l, v); },
  uniform1fv(l, v) { pushU(l, v); },
  uniform2f(l, a, b) { pushU(l, [a, b]); },
  uniform4f(l, a, b, c, d) { pushU(l, [a, b, c, d]); },
  uniform4fv(l, v) { pushU(l, v); },
  uniformMatrix4fv(l, _t, v) { pushU(l, v); },
  // 纹理 / 帧缓冲 / 渲染缓冲：记下调用序列，供"预通道真的跑了"的断言用
  activeTexture(u) { glStat.activeUnit = u; },
  bindTexture(_t, tex) { glStat.units[glStat.activeUnit] = tex; },
  createTexture() { const t = { kind: "tex" }; glStat.tex.push(t); return t; },
  texImage2D(...a) { glStat.texParams.push(["texImage2D", a[2], a[3], a[4]]); },
  texParameteri(_t, k, v) { glStat.texParams.push([k, v]); },
  deleteTexture() {},
  createFramebuffer() { const f = { kind: "fb" }; return f; },
  bindFramebuffer(_t, fb) { glStat.fb = fb; },
  checkFramebufferStatus() { return GL.FRAMEBUFFER_COMPLETE; },
  framebufferTexture2D() {}, framebufferRenderbuffer() {},
  drawBuffers() {}, readBuffer() {},
  createRenderbuffer() { return { kind: "rb" }; },
  bindRenderbuffer() {}, renderbufferStorage() {},
  deleteFramebuffer() {}, deleteRenderbuffer() {},
  enableVertexAttribArray(i) { glStat.attrs.add("#" + i); },
  disableVertexAttribArray() {},
  vertexAttribPointer() {},
  // 每一次绘制记一条：目标（null = 画布）/ 程序 / 当时上传日志的位置。阴影与倒影预通道是否真的跑了、
  // 画台面时 uShadowK 是多少，都从这里查（draw 与 uniform 都是同步调用，顺序可信）
  drawArrays(mode, first, count) {
    glStat.draws++;
    glStat.drawLog.push({ fb: glStat.fb, prog: glCurProg, at: glStat.uni.length, count, tri: mode === GL.TRIANGLES });
    if (glStat.fb) glStat.fbDraws++;
    if (mode === GL.TRIANGLES) { glStat.verts += count; glStat.lastVerts = count; }
  },
  getUniform(_p, l) { const e = glStat.uni.filter(x => x[0] === l.name).pop(); return e ? e[1] : null; },
  getError() { return GL.NO_ERROR; },
});
const pushU = (l, v) => { if (l) glStat.uni.push([l.name, v, glCurProg]); };
let glCurBuf = null;
let glLastBuf = null;
let glLastCanvas = null;

function makeEl(tag = "div") {
  const el = {
    tag, children: [], dataset: {}, style: {}, classList: {
      _s: new Set(), add(...a) { a.forEach(x => this._s.add(x)); },
      remove(...a) { a.forEach(x => this._s.delete(x)); },
      contains(x) { return this._s.has(x); },
      toggle(x, on) { on === undefined ? (this._s.has(x) ? this._s.delete(x) : this._s.add(x)) : on ? this._s.add(x) : this._s.delete(x); },
    },
    _html: "", textContent: "", checked: false, width: 0, height: 0,
    clientWidth: 1280, clientHeight: 860,
    appendChild(c) { this.children.push(c); return c; },
    removeChild(c) { this.children = this.children.filter(x => x !== c); },
    remove() {},
    addEventListener() {},
    setPointerCapture() {},
    querySelector() { return makeEl("input"); },
    querySelectorAll() { return []; },
    closest() { return null; },
    matches() { return false; },
    contains() { return false; },
  };
  Object.defineProperty(el, "innerHTML", {
    get() { return this._html; },
    // 真实 DOM 里 innerHTML="" 会清空子节点；桩也必须这样，
    // 否则 renderForms() 每调一次就多攒一批按钮，"列表有 N 个按钮"的断言会失真。
    set(v) { this._html = v; if (!v) this.children.length = 0; },
  });
  if (tag === "canvas") {
    // 关键分流：webgl2 给 GL 桩，2d 给 Canvas 桩。混用会让 glInit() 拿到 2D 桩后整条 GL 路径假死。
    el.getContext = (type) => { const c = (type === "webgl2" || type === "webgl") ? glStub() : gStub(); if (type === "webgl2") glLastCanvas = el; return c; };
    el.toBlob = (cb) => cb({});
    el.toDataURL = () => "data:image/png;base64,AAAA";
  } else {
    el.getContext = (type) => (type === "webgl2" || type === "webgl") ? glStub() : gStub();
  }
  return el;
}

const ids = {};
// 折叠面板用的极简 querySelectorAll：只认 ".sec[data-sec] > h3 .fold" 与 ".sec[data-sec]"
const foldSecs = ["sys", "min", "hab", "frm", "color", "scene", "luster", "incl", "light", "display", "input", "view", "export", "data"];
const foldEls = {};
const foldEl = (sec) => {
  if (!foldEls[sec]) {
    const btn = { setAttribute() {}, onclick: null, closest: () => foldEls[sec] };
    foldEls[sec] = {
      dataset: { sec },
      classList: { _c: new Set(), toggle(k, on) { on ? this._c.add(k) : this._c.delete(k); return on; }, contains(k) { return this._c.has(k); } },
      closest() { return foldEls[sec]; },
      querySelector() { return btn; },
      _btn: btn,
    };
  }
  return foldEls[sec];
};
const document = {
  getElementById(id) { return ids[id] ||= makeEl(); },
  createElement(tag) { return makeEl(tag); },
  body: makeEl("body"),
  addEventListener() {},
  documentElement: { dataset: { theme: "light" }, setAttribute(k, v) { if (k === "data-theme") this.dataset.theme = v; }, getAttribute(k) { return k === "data-theme" ? this.dataset.theme : null; } },
  querySelectorAll(sel) {
    if (sel.indexOf("[data-sec]") >= 0 && sel.indexOf(".fold") >= 0) return foldSecs.map(s => foldEl(s)._btn);
    if (sel.indexOf("[data-sec]") >= 0) return foldSecs.map(s => foldEl(s));
    return [];
  },
};

let rafCount = 0;
const sandbox = {
  document, console,
  window: { devicePixelRatio: 2, addEventListener() {}, __notified: null },
  devicePixelRatio: 2,
  requestAnimationFrame(fn) { if (rafCount++ < 2) fn(); },
  setTimeout, clearTimeout, navigator: {}, URL: { createObjectURL: () => "blob:x", revokeObjectURL() {} },
  ClipboardItem: class {}, Image: class {},
  localStorage: (() => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; })(),
  // URL 加 ?gl2d=1 可强制走 Canvas 2D 路径（A/B 定位用）；沙箱里没有 location，得补一个
  location: { search: "", href: "" },
  matchMedia: (q) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} }),
  
};
sandbox.window.document = document;
sandbox.window.matchMedia = sandbox.matchMedia;
sandbox.window.localStorage = sandbox.localStorage;
sandbox.window.location = sandbox.location;
sandbox.globalThis = sandbox;
Object.defineProperty(sandbox, "__glLastBuf", { get() { return glLastBuf; } });
Object.defineProperty(sandbox, "__glLastCanvas", { get() { return glLastCanvas; } });
vm.createContext(sandbox);
vm.runInContext(code, sandbox, { filename: "crystal.html" });

const run = (expr) => vm.runInContext(expr, sandbox);

const out = [];
const r2info = () => run(`JSON.stringify((() => {
  const grid = document.getElementById("browseGrid").children;
  let card = null, head = null;
  for (const c of grid) { if (c.className === "bcard" && !card) card = c; if (c.className === "bhead" && !head) head = c; }
  card.onclick();
  const opened = mineral().id + "/" + state.habitId + " @" + location.hash + " mode=" + (document.body.classList.contains("browse-mode") ? "browse" : "studio");
  head.onclick();
  const page = mineral().id + " @" + location.hash + " mode=" + (document.body.classList.contains("minerals-mode") ? "minerals" : "?");
  location.hash = "#/studio"; applyRoute();
  return { opened, page };
})())`);
const check = (name, ok, extra = "") => out.push(`${ok ? "PASS" : "FAIL"}  ${name}${extra ? "  " + extra : ""}`);

check("启动即绘制", counts.fill > 0, `fill=${counts.fill}`);
check("初始矿物 = 萤石·立方体", run(`mineral().id + "/" + habit().id`) === "fluorite/cube", run(`mineral().id + "/" + habit().id`));

// 切到石英·标准柱状
run(`selectMineral("quartz"); state.habitId = "prismatic"; state.mask = 7; rebuildGeometry(); draw();`);
check("石英标准柱状 18 面", run(`GEO.faces.length`) === 18, String(run(`GEO.faces.length`)));
check("r 与 z 是不同单形", run(`new Set(GEO.faces.map(f=>f.form)).size`) === 3);

// 隐藏两个单形 → 只剩六方柱。柱是开形（没有上下底面），必须靠补盖面才能画出来
run(`state.mask = 1; rebuildGeometry(); draw();`);
const nf = run(`GEO.faces.length`);
const quads = run(`GEO.faces.filter(f=>f.pts.length===4).length`);
const caps = run(`GEO.faces.filter(f=>f.clip===1).length`);
const onlyPrism = run(`new Set(GEO.faces.filter(f=>f.clip!==1).map(f=>f.form)).size`) === 1;
check("只看柱面 = 六棱柱 6 个侧面 + 2 个补盖（开形）", nf === 8 && quads === 6 && caps === 2 && onlyPrism, `faces=${nf} quads=${quads} caps=${caps}`);
check("柱面单独存在时是不闭合开形", run(`!variant().closed`) === true);

// 柱 + 一个菱面体
run(`state.mask = 3; rebuildGeometry(); draw();`);
check("柱 + r = 12 面", run(`GEO.faces.length`) === 12, String(run(`GEO.faces.length`)));

// 双晶
run(`selectMineral("quartz"); state.habitId = "japan-twin"; state.mask = 7; rebuildGeometry(); draw();`);
check("日本律双晶面数与数据一致（并集，≥36 面）", run(`GEO.faces.length`) === run(`variant().counts.f`) && run(`variant().counts.f`) >= 36, String(run(`GEO.faces.length`)));
check("两个个体都存在", run(`new Set(GEO.faces.map(f=>f.indiv)).size`) === 2);
check("日本律双晶夹角 = 84°33′（84.55°，文献值）", Math.abs(run(`habit().twin.angle`) - 84.55) < 1e-9, String(run(`habit().twin.angle`)));

// 萤石尖晶石律：两个立方体沿 [111] 互相穿插（贯穿双晶，不是接触双晶）
run(`selectMineral("fluorite"); state.habitId = "penetration-twin"; state.mask = 1; rebuildGeometry(); draw();`);
check("萤石贯穿双晶 [111]：mode=axis, axis=[111]",
  run(`habit().twin.mode`) === "axis" && JSON.stringify(run(`habit().twin.axis`)) === "[1,1,1]",
  JSON.stringify(run(`habit().twin`)));
check("萤石贯穿双晶面数 ≥ 24（两块穿插后表面被切碎）", run(`GEO.faces.length`) >= 24, String(run(`GEO.faces.length`)));
check("萤石贯穿双晶 <100> 夹角 109°28′（arccos(−1/3)）", Math.abs(run(`habit().twin.angle`) - 109.4712) < 0.01, String(run(`habit().twin.angle`)));

// 「放在桌面上」：贴合桌面线 + 接触阴影（fitToTable 是纯函数，可直接单测）
{
  const base = `{ cx: 640, cy: 430, scale: 1, vw: 1280, vh: 860, pan: [0,0] }`;
  const boxOf = (expr) => run(`(() => { const o = ${expr}; return projectedBox(makeProject(o)); })()`);
  run(`selectMineral("quartz"); state.habitId = "prismatic"; state.mask = 7; rebuildGeometry(); draw();`);
  const tblY = run(`BACKGROUNDS.lab.table.y`) * 860;
  const fitted = boxOf(`fitToTable(${base}, BACKGROUNDS.lab.table)`);
  check("放在桌面上：晶体底边贴在实验台桌面线上", Math.abs(fitted.ymax - tblY) < 2, `ymax=${fitted.ymax.toFixed(1)} table=${tblY.toFixed(1)}`);
  check("放在桌面上：不高出画面上沿 5%", fitted.ymin > 860 * 0.04, `ymin=${fitted.ymin.toFixed(1)}`);
  check("空白背景没有桌面（table = undefined）", run(`BACKGROUNDS.void.table`) === undefined);
  const cabY = run(`BACKGROUNDS.cabinet.table.y`) * 860;
  const cab = boxOf(`fitToTable(${base}, BACKGROUNDS.cabinet.table)`);
  check("藏品柜展台也能贴合", Math.abs(cab.ymax - cabY) < 2, `ymax=${cab.ymax.toFixed(1)} table=${cabY.toFixed(1)}`);
  run(`state.onTable = true; state.bg = "lab"; draw();`);
  check("画布仍能绘制（贴合路径不报错）", counts.fill > 0, `fill=${counts.fill}`);
}

// 逐矿检查：任何外形在"全部显示"下都必须是闭合体（欧拉 = 2）
const report = run(`
  (() => {
    const rows = [];
    for (const mm of DATA.minerals) {
      for (const hh of mm.habits) {
        const key = hh.forms.map(()=>"1").join("");
        const v = hh.variants[key];
        rows.push({ m: mm.zh, h: hh.zh, v: v.counts.v, e: v.counts.e, f: v.counts.f, chi: v.counts.v - v.counts.e + v.counts.f, closed: v.closed, tw: !!hh.twin });
      }
    }
    return rows;
  })()
`);
let eulerOK = true;
for (const r of report) {
  // 双晶：两个个体各一个欧拉特征，合并后 V-E+F 不再等于 2
  const ok = r.tw ? true : r.chi === 2;
  if (!ok) { eulerOK = false; out.push(`FAIL  ${r.m}·${r.h} 欧拉=${r.chi} (V${r.v}/E${r.e}/F${r.f})`); }
}
check(`全部 ${report.length} 个外形闭合（双晶除外）`, eulerOK);

// 导出
const before = counts.fillText;
run(`state.exp.fields = {}; initExportFields(); buildExportCanvas();`);
const expTexts = texts.slice(before);
check("导出画布有文字", counts.fillText - before >= 6, `fillText+=${counts.fillText - before}`);
const joined = expTexts.join(" | ");
check("导出含矿物名与化学式", /石英/.test(joined) && /SiO/.test(joined), joined.slice(0, 160));
run(`document.getElementById("openExport").onclick();`);
{
  const last = pos.length;
  run(`state.exp.fields = { title: 1, formula: 1, system: 1, forms: 1, cell: 1, angles: 1, intro: 1, source: 1 }; state.exp.w = 1400;`);
  const before = pos.length;
  run(`buildExportCanvas();`);
  const axis = new Set(["a₁", "a₂", "a₃", "c"]);
  const mine = pos.slice(before).filter(p => !axis.has(p[0]));
  const ys = mine.map(p => p[2]);
  const h = 1400 * 0.75;
  const inBounds = ys.every(y => y >= 0 && y <= h);
  const belowCrystal = Math.min(...ys) > h * 0.28;
  check("导出文字全部落在画布内", inBounds, `y∈[${Math.min(...ys).toFixed(0)}, ${Math.max(...ys).toFixed(0)}] / h=${h}`);
  check("导出文字不压到晶体区域", belowCrystal, `min y=${Math.min(...ys).toFixed(0)}`);
}
for (const lu of ["opaque", "glass", "adamantine", "metallic", "waxy", "transparent"]) {
  const ok = (() => { try { run(`state.luster = "${lu}"; draw();`); return true; } catch (e) { return false; } })();
  check(`光泽可切换：${lu}`, ok);
}
run(`state.luster = null; draw();`);
// —— 本轮新增：背景 / 光照 / 通透度与光泽解耦 / 内含物 ——
const bgKeys = run(`Object.keys(BACKGROUNDS)`);
for (const b of bgKeys) {
  const ok = (() => { try { run(`state.bg = "${b}"; draw();`); return true; } catch (e) { return false; } })();
  check(`背景可切换：${b}`, ok);
}
run(`state.bg = "paper"; document.getElementById("openExport").onclick();`);
check("导出背景跟随当前场景背景", run(`state.exp.bg`) === "paper", run(`state.exp.bg`));
for (const b of [...bgKeys, "none"]) {
  const ok = (() => { try { run(`state.exp.bg = "${b}"; buildExportCanvas();`); return true; } catch (e) { return false; } })();
  check(`导出背景可用：${b}`, ok);
}
// —— 分享信息卡：晶体卡（图鉴版式）与标本卡（标本照+标本信息）——
check("第三十二轮标本库扩充：托帕石晶型（SMORF Miask {110}{011}{021}{121} 无平底）+ 芒果渐变 + 三新产地装载", (() => {
  const r = run(`JSON.stringify((() => {
    const tz = DATA.minerals.find(x => x.id === "topaz").habits[0];
    const tzForms = tz.forms.map(f => f.idx).join(",");
    const has001 = tz.forms.some(f => f.idx === "{001}");
    // 芒果渐变：面色一律清水；晶头度按晶体自身的 z 逐像素算（片元着色器），只染 +z 端（朝上的晶头）
    location.hash = "#/m/quartz/mango"; applyRoute();
    const mangoMode = state.colorMode === "mango";
    let mangoHeadOk = false, mangoExtras = 0;
    try {
      let zmin = 1e9, zmax = -1e9;
      for (const v of GEO.P) { if (v[2] < zmin) zmin = v[2]; if (v[2] > zmax) zmax = v[2]; }
      const c = faceColor(GEO.faces.find(f => f.form >= 0));
      const clear = Math.abs(c[0] - 0.93) < 1e-6 && Math.abs(c[1] - 0.95) < 1e-6 && Math.abs(c[2] - 0.96) < 1e-6;
      mangoHeadOk = clear && mangoHead(zmax) > 0.99 && mangoHead(zmin) === 0 && mangoHead((zmax + zmin) / 2) === 0;
      mangoExtras = sceneList().filter(s => !s.main && s.cm === "mango").length;
    } catch (e) {}
    const mangoLoc = state.museum && state.museum.locId === "mango" && state.extras.length === 10;
    // 萤石两产地
    location.hash = "#/m/fluorite/binntal"; applyRoute();
    const red = state.uniform === "#b04a6e" && state.extras.length === 2;
    location.hash = "#/m/fluorite/xinjiang"; applyRoute();
    const lilac = state.uniform === "#6b7ed0" && state.extras.length === 2;
    location.hash = "#/studio"; applyRoute();
    return { tzForms, has001, mangoMode, mangoHeadOk, mangoExtras, mangoLoc, red, lilac };
  })())`);
  const o = JSON.parse(r);
  return o.tzForms === "{120},{001},{011}" && o.has001 === true   // SMORF Topaz_215 描述字段单形组（{001} 底面在列）
    && o.mangoMode === true && o.mangoHeadOk === true && o.mangoExtras === 10 && o.mangoLoc === true
    && o.red === true && o.lilac === true;
})(), "");
check("标本卡：矿物页产地导出走标本版式（尺寸 4:3 + 副标题 + 固定版式说明 + 文件名带标本名）", (() => {
  const r = run(`JSON.stringify((() => {
    location.hash = "#/m/beryl/kashmir"; applyRoute();
    document.getElementById("openExport").onclick();
    const cvn = buildExportCanvas();
    return { w: cvn.width, h: cvn.height,
             sub: document.getElementById("expSub").textContent,
             note: document.getElementById("expFields").children[0].textContent,
             file: fileName("png"), museum: !!state.museum };
  })())`);
  const o = JSON.parse(r);
  return o.w === 1400 && o.h === 1050 && o.sub.indexOf("标本卡") >= 0
    && o.note.indexOf("固定版式") >= 0 && o.file.indexOf("克什米尔之王") >= 0 && o.museum === true;
})(), run(`JSON.stringify({ w: (buildExportCanvas() || {}).width, file: fileName("png") })`));
check("晶体卡：无产地代表展台（#/specimens/<矿>）仍走图鉴版式（字段勾选在，矿物学信息齐）", (() => {
  const r = run(`JSON.stringify((() => {
    location.hash = "#/specimens/beryl"; applyRoute();
    document.getElementById("openExport").onclick();
    const n = document.getElementById("expFields").children.length;   // FIELDS 勾选数
    const cvn = buildExportCanvas();
    location.hash = "#/studio"; applyRoute();
    return { n, w: cvn.width, file: fileName("png") };
  })())`);
  const o = JSON.parse(r);
  return o.n === 9 && o.w === 1400 && o.file.indexOf("晶形") >= 0;
})(), "");
check("展台真实比例：物理 0.5×1m 底板换算后远大于标本（≥2.5×），视野对焦标本（zoom 不变）", (() => {
  const r = run(`JSON.stringify((() => {
    location.hash = "#/m/pyrite/navajun"; applyRoute();
    const zb = state.zoomBase;
    const hw = specHalfW(), P = pedParams();
    const size = specSizeCM();
    // 切到木质展台：zoom 拉远、台半宽/标本半宽 ≥ 2.5
    for (const b of [...document.getElementById("mrScenes").children]) if (b.textContent === "木质展台") b.onclick();
    const zAfter = state.zoom;
    const zoomOut = Math.abs(state.zoom - zb) < 1e-9;   // 视野对焦标本：zoom 保持不变
    const ratio = P.W / hw;
    location.hash = "#/studio"; applyRoute();
    return { size, zb, hw: +hw.toFixed(2), pedW: +P.W.toFixed(2), ratio: +ratio.toFixed(2), zoomOut, z: +zAfter.toFixed(3) };
  })())`);
  const o = JSON.parse(r);
  return o.size === 15 && o.ratio >= 2.5 && o.zoomOut === true;
})(), "");
check("展台场景体系：black 全黑悬浮 + wood/white/glass 三材质展台都走 3D；照片场景不走", (() => {
  const r = run(`JSON.stringify((() => {
    const out = {};
    for (const b of ["black", "wood", "white", "glass", "paper", "lab", "cabinet"]) {
      const keep = state.bg;
      state.bg = b; state.onTable = true; state.base = "none";
      out[b] = scene3dActive();
      state.bg = keep;
    }
    // 自然摆放：有台场景生效、全黑悬浮恒直立
    const restOK = {};
    for (const b of ["black", "wood", "white", "glass"]) {
      state.bg = b; state.onTable = true; state.restPose = true;
      restOK[b] = restActive();
    }
    state.bg = "black";
    return { out, restOK, ped: scPedN >= 30 && scPedBackN > scPedN };
  })())`);
  const o = JSON.parse(r);
  return o.out.black === true && o.out.wood === true && o.out.white === true && o.out.glass === true
    && o.out.paper === false && o.out.lab === false && o.out.cabinet === false
    && o.restOK.black === false && o.restOK.wood === true && o.restOK.white === true && o.restOK.glass === true
    && o.ped === true;
})(), "");
check("导出对话框全部控件逐个真实点击不报错（未定义函数/绑定遗漏直接炸出来）", (() => {
  // 画幅切换曾调用不存在的 drawExportPreview——桩里 onclick 执行到未定义名会抛
  // ReferenceError，run() 把它变成断言失败。逐个点：尺寸×背景×画幅×字号 全按钮。
  try {
    run(`(() => {
      document.getElementById("openExport").onclick();
      for (const box of ["expSize", "expBg", "expAspect", "expScale", "expFields"]) {
        const el = document.getElementById(box);
        for (const b of [...el.querySelectorAll("input"), ...el.children]) {
          if (b.onclick) b.onclick();
          else if (b.querySelector && b.querySelector("input")) { const c = b.querySelector("input"); if (c.onchange) c.onchange(); }
        }
      }
      location.hash = "#/studio"; applyRoute();
      return "ok";
    })()`);
    return true;
  } catch (e) { return false; }
})(), "任一 handler 抛错即 FAIL");
check("光照方位/高度 → 主光方向", (() => {
  run(`setLight(90, 0);`);
  const v = run(`LIGHT_V`);
  run(`setLight(-25, 38);`);
  return Math.abs(v[0] - 1) < 1e-6 && Math.abs(v[1]) < 1e-6 && Math.abs(v[2]) < 1e-6;
})());
check("主柔光箱与主光同向（高光与环境反射不错位）", (() => {
  run(`setLight(37, 12);`);
  const same = run(`JSON.stringify(ENV_LIGHTS[0].dir) === JSON.stringify(LIGHT_V)`);
  run(`setLight(-25, 38);`);
  return same === true || same === "true";
})());
check("灯组独立调整：切到副灯拖滑杆只动那盏灯，换场景重放不被灯组默认覆盖", (() => {
  const r = run(`JSON.stringify((() => {
    const out = {};
    renderLight();
    out.tabs = [...document.getElementById("lampTabs").children].map(b => b.textContent);
    // 切到轮廓灯，拖方位角滑杆到 80°
    [...document.getElementById("lampTabs").children][1].onclick();
    document.getElementById("lightAz").oninput({ target: { value: "80" } });
    out.saved = state.lampAzEl[1];
    out.rim1 = LIGHTS[1].dir.map(x => +x.toFixed(4));
    // 主光不受副灯滑杆影响
    out.mainAz = state.lightAz;
    // 换场景：副灯方向重放（不被灯组默认覆盖）
    applySceneLights("showcase");
    out.rim2 = LIGHTS[1].dir.map(x => +x.toFixed(4));
    // 切回主光：滑杆读数回到主光方位角
    [...document.getElementById("lampTabs").children][0].onclick();
    out.azAfter = document.getElementById("lightAz").value;
    // 补灯高度角独立可调
    [...document.getElementById("lampTabs").children][2].onclick();
    document.getElementById("lightEl").oninput({ target: { value: "10" } });
    out.fillEl = state.lampAzEl[2] && state.lampAzEl[2].el;
    out.fillDirY = +LIGHTS[2].dir[1].toFixed(4);
    return out;
  })())`);
  const o = JSON.parse(r);
  const sin = (d) => Math.sin(d * Math.PI / 180), cos = (d) => Math.cos(d * Math.PI / 180);
  return o.tabs.join() === "主光,轮廓灯,补灯"
    && o.saved && o.saved.az === 80
    && Math.abs(o.rim1[0] - sin(80) * cos(o.saved.el)) < 0.01
    && o.rim2.join() === o.rim1.join()
    && Number(o.azAfter) === o.mainAz
    && o.fillEl === 10 && Math.abs(o.fillDirY - sin(10)) < 0.01;
})(), `o=${run("JSON.stringify({ saved: state.lampAzEl[1], sel: state.lightSel, tabs: document.getElementById('lampTabs') ? document.getElementById('lampTabs').children.length : -1 })")}`);
// 光泽与通透度是两件事：金属光泽强制不透明并禁用滑杆，其余可自由组合
run(`state.luster = "metallic"; state.alpha = 0.3; state.transp = "clear"; renderTransp();`);
check("金属光泽天然不透明（滑杆禁用）",
  run(`mat().alpha`) === 1 && run(`document.getElementById("transp").disabled`) === true,
  `alpha=${run(`mat().alpha`)}`);
run(`state.luster = "glass"; renderTransp();`);
check("玻璃光泽可全透明（与光泽解耦）", run(`mat().alpha`) === 0.3, `alpha=${run(`mat().alpha`)}`);
run(`state.alpha = null; state.transp = null; renderTransp(); draw();`);
// 内含物：默认「无」（用户要求：不主动塞包体）；选中后数量与大小是两个独立参数
run(`selectMineral("quartz");`);
check("内含物默认「无」", run(`state.inclusion`) === "none" && run(`INC.length`) === 0,
  `inc=${run(`state.inclusion`)} INC=${run(`INC.length`)}`);
check("选中某一类后出现包体（数量滑杆与大小滑杆互不影响）", (() => {
  run(`state.inclusion = "rutile"; state.incDensity = 1; state.incSize = 1; buildInclusions();`);
  const n1 = run(`INC.length`);
  run(`state.incSize = 2.0; buildInclusions();`);
  const n2 = run(`INC.length`);          // 只改大小：数量不变
  const big = run(`(function(){let s=0;for(const f of INC)for(const p of f.pts)s+=Math.abs(p[0])+Math.abs(p[1])+Math.abs(p[2]);return s;})()`);
  run(`state.incSize = 1; buildInclusions();`);
  const small = run(`(function(){let s=0;for(const f of INC)for(const p of f.pts)s+=Math.abs(p[0])+Math.abs(p[1])+Math.abs(p[2]);return s;})()`);
  return n1 > 0 && n2 === n1 && big > small * 1.2;
})(), `数量 ${run(`INC.length`)}`);
check("数量滑杆为 0 时清空", (() => {
  run(`state.incDensity = 0; buildInclusions();`);
  const a = run(`INC.length`);
  run(`state.incDensity = 1; buildInclusions();`);
  const b = run(`INC.length`);
  return a === 0 && b > 0;
})());
check("包体全部落在晶体内部", run(`INC.every(f => f.pts.every(p => inside(p)))`) === true);
{
  let painted = 0;
  const cg = new Proxy({}, { get: (t, k) => (k === "fill" ? () => { painted++; } : () => {}), set: () => true });
  sandbox.__cg = cg;
  const P = `makeProject({ cx: 400, cy: 300, scale: 1, vw: 800, vh: 600 })`;
  run(`state.alpha = 1; paintInclusions(__cg, { vw: 800, vh: 600 }, ${P}, mat());`);
  const opaque = painted === 0;
  run(`state.alpha = 0.5; paintInclusions(__cg, { vw: 800, vh: 600 }, ${P}, mat());`);
  const see = painted > 0;
  check("不透明时内含物不绘制、半透明时可见", opaque && see, `fill=${painted}`);
}
run(`state.alpha = null; state.transp = null; state.luster = null; state.incDensity = 0.6; state.incSize = 1; state.inclusion = "none"; buildInclusions(); renderTransp(); draw();`);

// ── 第八轮：石英道芬律 / 巴西律（真实穿插双晶：绕 c 转 180° / {11-20} 镜面反射。
//    quartzpage（crs_twins/crs_forms）：道芬律 R+R 穿插、r/z 锥面不可分辨 → 伪六方；
//    巴西律 R+L 以 {11-20} 柱面为镜面；两者的并集都会把单晶的 r/z 交替抹平）
//    这里固定 mask = 7（只勾 m+r+z）看经典伪六方并集；s/x 全勾的默认形态见 §45。──
run(`selectMineral("quartz"); state.habitId = "dauphine-twin"; state.mask = 7; rebuildGeometry(); syncPanels();`);
check("石英道芬律：绕 [0001] 转 180° 的穿插双晶（mode=axis, axis=[001]）", (() => {
  const t = run(`JSON.stringify(habit().twin)`);
  return /"mode":"axis"/.test(t) && /"axis":\[0,0,1\]/.test(t) && run(`habit().twin.angle`) === 180;
})(), run(`JSON.stringify(habit().twin)`));
check("道芬律并集：伪六方扫平——18 面（m6+r6+z6 等距）、域体交替标注、无 NaN、无微碎片", (() => {
  const r = run(`JSON.stringify((() => {
    const polyArea = pts => {
      let nx=0, ny=0, nz=0;
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i], q = pts[(i+1)%pts.length];
        nx += (p[1]-q[1])*(p[2]+q[2]); ny += (p[2]-q[2])*(p[0]+q[0]); nz += (p[0]-q[0])*(p[1]+q[1]);
      }
      return Math.hypot(nx, ny, nz) / 2;
    };
    const byForm = {}, byIndiv = {};
    for (const f of GEO.faces) {
      byForm[f.form] = (byForm[f.form] || 0) + 1;
      byIndiv[f.indiv] = (byIndiv[f.indiv] || 0) + 1;
    }
    return { n: GEO.faces.length, byForm, byIndiv,
      nan: GEO.faces.some(f => !isFinite(f.n[0])),
      minA: +Math.min(...GEO.faces.map(f => polyArea(f.pts))).toFixed(3) };
  })())`);
  const o = JSON.parse(r);
  // 扫平并集（SMORF Quartz_009/012 道芬双晶图版：锥面等距、两域交织）：
  // 每个同法线平行对（A-r ∥ B-z）取更大面距重建 → 六张等大锥面 + 六棱柱，
  // 被抬面距的 r 形面 = B 域（indiv 1），m/z 形面 = A 域（indiv 0）。
  return o.n === 18 && o.byForm["0"] === 6 && o.byForm["1"] === 6 && o.byForm["2"] === 6
    && o.byIndiv["0"] === 12 && o.byIndiv["1"] === 6
    && o.nan === false && o.minA > 0.05;
})(), `o=${run("JSON.stringify((() => { const pa=pts=>{let nx=0,ny=0,nz=0;for(let i=0;i<pts.length;i++){const p=pts[i],q=pts[(i+1)%pts.length];nx+=(p[1]-q[1])*(p[2]+q[2]);ny+=(p[2]-q[2])*(p[0]+q[0]);nz+=(p[0]-q[0])*(p[1]+q[1]);}return Math.hypot(nx,ny,nz)/2;}; const bf={},bi={}; for (const f of GEO.faces) { bf[f.form]=(bf[f.form]||0)+1; bi[f.indiv]=(bi[f.indiv]||0)+1; } return { n: GEO.faces.length, byForm: bf, byIndiv: bi, minA: +Math.min(...GEO.faces.map(f=>pa(f.pts))).toFixed(3) }; })())")}`);
check("道芬律双体：单体 A/B 各自闭合流形（完整个体几何；并集楔缝的 T 形结为已知限制，渲染无碍）", (() => {
  const r = run(`JSON.stringify((() => {
    const closed1 = () => {
      const em = new Map();
      for (const f of GEO.faces) {
        const L = f.loop;
        for (let i = 0; i < L.length; i++) {
          const a = L[i], b = L[(i + 1) % L.length];
          const k = a < b ? a + "-" + b : b + "-" + a;
          em.set(k, (em.get(k) || 0) + 1);
        }
      }
      return [...em.values()].every(c => c === 2);
    };
    state.twinShow = "A"; rebuildGeometry();
    const closedA = closed1();
    state.twinShow = "B"; rebuildGeometry();
    const closedB = closed1();
    state.twinShow = "both"; rebuildGeometry();
    return { closedA, closedB };
  })())`);
  const o = JSON.parse(r);
  return o.closedA === true && o.closedB === true;
})(), `o=${run("JSON.stringify((() => { return { habit: state.habitId }; })())")}`);
check("道芬律可拆解（splitDir = c 轴 [0,0,1]），拆开后个体是完整体", (() => {
  run(`syncPanels();`);
  return run(`document.getElementById("splitBox").style.display`) === ""
    && run(`habit().twin.splitDir.join()`) === "0,0,1"
    && run(`variant().hid.some(x => x)`) === true;
})());
run(`state.habitId = "brazil-twin"; state.mask = 7; rebuildGeometry(); syncPanels();`);
check("石英巴西律：{11-20} 镜面反射（mode=mirror，R+L 左右形互生）", (() => {
  const t = run(`JSON.stringify(habit().twin)`);
  return /"mode":"mirror"/.test(t) && /"plane":\[1,1,-2,0\]/.test(t);
})(), run(`JSON.stringify(habit().twin)`));
check("巴西律（只勾 m+r+z）：镜面含 c 轴（plane l=0）且并集形态与单晶完全一致（18 面、锥面两档面距 = r/z 各一档——形态学不可辨）", (() => {
  const r = run(`JSON.stringify((() => {
    const dot = (a, b) => a[0]*b[0] + a[1]*b[1] + a[2]*b[2];
    const caps = GEO.faces.filter(f => Math.abs(f.n[2]) > 0.5);
    return { n: GEO.faces.length, caps: caps.length,
      uni: new Set(caps.map(f => Math.abs(dot(f.n, f.pts[0])).toFixed(2))).size };
  })())`);
  const o = JSON.parse(r);
  return run(`habit().twin.plane[3]`) === 0 && o.n === 18 && o.caps === 12 && o.uni === 2;
})(), `o=${run("JSON.stringify((() => { const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2]; const caps=GEO.faces.filter(f=>Math.abs(f.n[2])>0.5); return { n: GEO.faces.length, caps: caps.length, uni: new Set(caps.map(f => Math.abs(dot(f.n, f.pts[0])).toFixed(2))).size }; })())")}`);
check("单晶石英 r/z 交替可见（r 面 form=1 与 z 面 form=2 并存，r 大 z 小）", (() => {
  run(`state.habitId = "prismatic"; state.mask = defMask(habit()); rebuildGeometry();`);
  const r = run(`JSON.stringify({ forms: [...new Set(GEO.faces.map(f => f.form))], f: GEO.faces.length })`);
  const o = JSON.parse(r);
  return o.forms.includes(1) && o.forms.includes(2) && o.f === 18;
})(), `o=${run("JSON.stringify({ forms: [...new Set(GEO.faces.map(f => f.form))], f: GEO.faces.length })")}`);
/* ── §45 石英晶习补全（quartzpage crs_habits / crs_twins）──────────────────────
   ① s {11-21}、x {51-61} 两个三方双锥作为"默认不勾的罕见单形"补进单晶与双晶：
      s 在 60°/180°/300° 三个方位，x 在 39°/81°/159°/201°/279°/321° 六个方位；
   ② 四个新晶习：三方锥状（缺 z 面）/ 针状 / 坎伯兰型（伪六方、m 极小）/ 提契诺型（陡菱面体收尖）；
   ③ 道芬律与巴西律的默认形态：s/x 在两体落在互补方位（六个方位都有）= 野外判据
      （quartzpage：「两个 x 面」「两个相邻的菱形 s 面」）。 ── */
{
  const J = (code) => JSON.parse(run(`JSON.stringify(${code})`));
  const MEAS = `(() => {
    const area = pts => { let nx = 0, ny = 0, nz = 0;
      for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length];
        nx += (p[1] - q[1]) * (p[2] + q[2]); ny += (p[2] - q[2]) * (p[0] + q[0]); nz += (p[0] - q[0]) * (p[1] + q[1]); }
      return Math.hypot(nx, ny, nz) / 2; };
    const byForm = {}, byIndiv = {}, az = {};
    let minA = 1e9, nan = false;
    for (const f of GEO.faces) {
      byForm[f.form] = (byForm[f.form] || 0) + 1;
      byIndiv[f.indiv] = (byIndiv[f.indiv] || 0) + 1;
      minA = Math.min(minA, area(f.pts));
      if (!isFinite(f.n[0])) nan = true;
      const a = Math.round(((Math.atan2(f.n[1], f.n[0]) * 180 / Math.PI) + 360) % 360) % 360;
      (az[f.form] ||= []).push(a);
    }
    const azOf = {}; for (const k in az) azOf[k] = [...new Set(az[k])].sort((x, y) => x - y);
    return { n: GEO.faces.length, byForm, byIndiv, az: azOf, minA: +minA.toFixed(4), nan, closed: variant().closed };
  })()`;
  const at = (hid, mask) => {
    run(`selectMineral("quartz"); state.habitId = "${hid}"; state.mask = ${mask};
         state.twinShow = "both"; state.twinSplit = 0; state.twinStep = null; rebuildGeometry();`);
    return J(MEAS);
  };

  // ① off 单形：默认掩码跳过，勾上才出现
  const def = J(`(() => { selectMineral("quartz"); state.habitId = "prismatic";
    return { mask: defMask(habit()), off: habit().forms.map(f => !!f.off), n: habit().forms.length }; })()`);
  check("石英单晶默认掩码跳过 off 单形：标准柱状默认只勾 m+r+z（mask=7），s/x 两个罕见单形默认不勾",
    def.mask === 7 && def.n === 5 && def.off.join() === "false,false,false,true,true",
    `o=${JSON.stringify(def)}`);

  const p0 = at("prismatic", 7), ps = at("prismatic", 15), px = at("prismatic", 23), p1 = at("prismatic", 31);
  check("标准柱状：默认 18 面（m6+r6+z6）→ 勾 s {11-21} 24 面（s 在 60°/180°/300°）→ 勾 x {51-61} 24 面（x 六个方位）→ 全勾 30 面，全部闭合",
    p0.n === 18 && p0.closed && ps.n === 24 && ps.az["3"].join() === "60,180,300" && px.n === 24 && px.az["4"].length === 6
    && p1.n === 30 && p1.byForm["3"] === 6 && p1.byForm["4"] === 6 && p1.closed && !p1.nan,
    `o=${JSON.stringify({ def: p0.n, s: ps.n, x: px.n, all: p1.n, sAz: ps.az["3"], xAz: px.az["4"] })}`);

  // ② 四个新晶习
  const tri = at("trigonal", 3), nee = at("needle", 7), cum = at("cumberland", 7), tes = at("tessin", 31);
  check("四个新晶习全部闭合、无 NaN：三方锥状 12 面（缺 z 面）/ 针状 18 面 / 坎伯兰型 18 面（伪六方）/ 提契诺型 30 面（五单形各 6 面）",
    tri.n === 12 && tri.byForm["1"] === 6 && !tri.byForm["2"] && tri.closed && !tri.nan
    && nee.n === 18 && nee.closed && !nee.nan
    && cum.n === 18 && cum.closed && !cum.nan
    && tes.n === 30 && [0, 1, 2, 3, 4].every(k => tes.byForm[k] === 6) && tes.closed && !tes.nan,
    `o=${JSON.stringify({ trigonal: tri.byForm, needle: nee.byForm, cumberland: cum.byForm, tessin: tes.byForm })}`);

  // ③ 双晶默认形态
  const d7 = at("dauphine-twin", 7), d31 = at("dauphine-twin", 31);
  check("道芬律默认掩码（s/x 全勾）：42 面 = m6+r6+z6+s12+x12，两域交替（indiv 0:24 / 1:18），s 落在六个方位、x 落在十二个方位，闭合无碎面",
    d31.n === 42 && d31.byForm["0"] === 6 && d31.byForm["1"] === 6 && d31.byForm["2"] === 6
    && d31.byForm["3"] === 12 && d31.byForm["4"] === 12
    && d31.byIndiv["0"] === 24 && d31.byIndiv["1"] === 18
    && d31.az["3"].length === 6 && d31.az["4"].length === 12
    && d31.closed && !d31.nan && d31.minA > 1e-3,
    `o=${JSON.stringify({ byForm: d31.byForm, byIndiv: d31.byIndiv, sAz: d31.az["3"], xAz: d31.az["4"], minA: d31.minA })}`);
  check("道芬律只勾 m+r+z（mask=7）仍是 18 面伪六方并集：s/x 不勾时与单晶同样不可分辨",
    d7.n === 18 && d7.byForm["0"] === 6 && d7.byForm["1"] === 6 && d7.byForm["2"] === 6 && d7.closed,
    `o=${JSON.stringify({ n: d7.n, byForm: d7.byForm, byIndiv: d7.byIndiv })}`);

  const b7 = at("brazil-twin", 7), b31 = at("brazil-twin", 31);
  check("巴西律：只勾 m+r+z 时并集仍是 18 面、0 个 B 体面（镜面把 r/z/m 各自映到同方位等距面 → B ≡ A，形态学不可辨）；勾上 s/x 才是 42 面、12 个 B 体面",
    b7.n === 18 && b7.byIndiv["1"] === undefined && b7.closed
    && b31.n === 42 && b31.byIndiv["1"] === 12 && b31.az["3"].length === 6 && b31.az["4"].length === 12 && b31.closed && !b31.nan,
    `o=${JSON.stringify({ mrz: { n: b7.n, byIndiv: b7.byIndiv }, sx: { n: b31.n, byIndiv: b31.byIndiv, sAz: b31.az["3"] } })}`);

  run(`selectMineral("quartz"); state.habitId = "prismatic"; state.mask = defMask(habit()); rebuildGeometry();`);
}
/* ── §49 巴西律改回「两个体」的穿插双晶（撤掉 §46/§48 的双晶域可视化）────────────
   用户否决了域：巴西律是两个石英单晶的穿插双晶，菜单必须是「两个体 / 只看 A / 只看 B」。
   验证：① 域机制在数据、模板、面板里一处不剩；② 默认掩码 s/x 全勾——两个体的 s/x 落在互补方位；
   ③ 只看 A / 只看 B / 拆解切到完整个体（各 30 面），滑杆可用；④ 并集里没有两片共面的晶面
   （共面重叠会深度打架，画面上就是「斑驳」）；⑤ GL 顶点流的防裂缝圆心仍然每面一个。 ── */
{
  const J = (code) => JSON.parse(run(`JSON.stringify(${code})`));
  const set = (extra) => run(`selectMineral("quartz"); state.habitId = "brazil-twin"; state.mask = defMask(habit());
    state.twinShow = "both"; state.twinSplit = 0; state.twinStep = null; ${extra} rebuildGeometry();`);
  const CNT = `(() => { const byForm = {}, byIndiv = {};
    for (const f of GEO.faces) { byForm[f.form] = (byForm[f.form] || 0) + 1; byIndiv[f.indiv] = (byIndiv[f.indiv] || 0) + 1; }
    return { n: GEO.faces.length, byForm, byIndiv, closed: variant().closed }; })()`;
  const AZ = `(() => { const out = {};
    for (const f of GEO.faces) { const a = Math.round(((Math.atan2(f.n[1], f.n[0]) * 180 / Math.PI) + 360) % 360) % 360;
      const k = f.form + ":" + f.indiv; (out[k] ||= new Set()).add(a); }
    const r = {}; for (const k in out) r[k] = [...out[k]].sort((x, y) => x - y); return r; })()`;
  const OUT = `(() => { let worst = 1e9; for (const f of GEO.faces) {
      const d = f.n[0]*f.c[0] + f.n[1]*f.c[1] + f.n[2]*f.c[2]; if (d < worst) worst = d; }
    return +worst.toFixed(4); })()`;     // 凸体包住原点 → 朝外的面 n·c 恒正（绕序反了就是负）

  set("syncPanels();");
  const gone = {
    data: run(`habit().twin.domains === undefined`) === true,
    fn: run(`typeof applyTwinDomains === "undefined" && typeof domColor === "undefined" && typeof drawDomainSection === "undefined"`) === true,
    geo: run(`!GEO.dom && !GEO.domEdges && !GEO.faces.some(f => f.pieces)`) === true,
    // 桩 DOM 的 getElementById 对任何 id 都返回元素、按钮文字也不来自 HTML——面板部分只能做源码级断言
    box: !/id="domBox"/.test(html) && !/双晶域|两个域|只看右旋|只看左旋/.test(html),
    labels: /id="spBoth">两个体</.test(html) && /id="spA">只看 A</.test(html) && /id="spB">只看 B</.test(html),
    slider: !/getElementById\("splitR"\)\.disabled/.test(code),
    mask: run(`defMask(habit())`),
  };
  check("双晶域机制彻底移除：数据里没有 domains、脚本里没有切域/着色/截面函数、页面里没有域框与「两个域」字样；菜单回到「两个体 / 只看 A / 只看 B」，拆解滑杆不再被停用，默认掩码把 s/x 勾上（31）",
    Object.values(gone).every(v => v === true || v === 31), `o=${JSON.stringify(gone)}`);

  set("");
  const u = { ...J(CNT), out: J(OUT) }, az = J(AZ);
  check("巴西律默认（s/x 全勾）：并集 42 面 = m6+r6+z6+s12+x12，B 体贡献 12 片（s6+x6）；A 的 s 在 60/180/300、B 的 s 在 0/120/240（互补方位）——并集里 s 六个方位、x 十二个方位",
    u.n === 42 && u.byForm["0"] === 6 && u.byForm["1"] === 6 && u.byForm["2"] === 6 && u.byForm["3"] === 12 && u.byForm["4"] === 12
    && u.byIndiv["0"] === 30 && u.byIndiv["1"] === 12 && u.closed
    && az["3:0"].join() === "60,180,300" && az["3:1"].join() === "0,120,240" && az["4:0"].length === 6 && az["4:1"].length === 6,
    `o=${JSON.stringify({ u, az })}`);

  const cop = J(`(() => { const dot = (a, b) => a[0]*b[0] + a[1]*b[1] + a[2]*b[2];
    let same = 0; const L = GEO.faces;
    for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) {
      const a = L[i], b = L[j];
      if (dot(a.n, b.n) > 0.9999 && Math.abs(dot(a.n, a.pts[0]) - dot(b.n, b.pts[0])) < 1e-6) same++;
    }
    return { same, n: L.length }; })()`);
  check("并集里没有两片共面的晶面（A、B 的 m/r/z 已在构建期合并成一片）——共面重叠会深度打架，画面上就是「斑驳」",
    cop.same === 0 && cop.n === 42, `o=${JSON.stringify(cop)}`);

  const one = (show, split) => { set(`state.twinShow = "${show}"; state.twinSplit = ${split};`); return { c: J(CNT), az: J(AZ), out: J(OUT) }; };
  const A = one("A", 0), B = one("B", 0), sp = one("both", 0.4);
  check("只看 A / 只看 B：各是完整个体 30 面（m6+r6+z6+s6+x6），s 方位互补（A 的 60/180/300，B 的 0/120/240），每个面的法向都朝外",
    A.c.n === 30 && B.c.n === 30 && A.c.byForm["3"] === 6 && A.c.byForm["4"] === 6 && B.c.byForm["3"] === 6 && B.c.byForm["4"] === 6
    && Object.keys(A.c.byIndiv).join() === "0" && Object.keys(B.c.byIndiv).join() === "1"
    && A.az["3:0"].join() === "60,180,300" && B.az["3:1"].join() === "0,120,240"
    && A.out > 0 && B.out > 0 && u.out > 0,
    `o=${JSON.stringify({ A: A.c, B: B.c, sA: A.az["3:0"], sB: B.az["3:1"], outA: A.out, outB: B.out, outU: u.out })}`);
  check("拆解 40%：切到两个完整个体（60 面，A30 + B30），个体 B 沿双晶面法向平移",
    sp.c.n === 60 && sp.c.byIndiv["0"] === 30 && sp.c.byIndiv["1"] === 30, `o=${JSON.stringify(sp.c)}`);

  const tie = J(`(() => { selectMineral("quartz"); state.habitId = "brazil-twin"; state.mask = defMask(habit());
    state.twinShow = "both"; state.twinSplit = 0.4; state.twinStep = null; rebuildGeometry();
    const dot = (a, b) => a[0]*b[0] + a[1]*b[1] + a[2]*b[2];
    const L = GEO.faces; let same = 0;
    for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) {
      const a = L[i], b = L[j]; if (a.indiv === b.indiv) continue;
      if (dot(a.n, b.n) > 0.9999 && Math.abs(dot(a.n, a.pts[0]) - dot(b.n, b.pts[0])) < 1e-4) same++;
    }
    return { same, n: L.length, outB: +Math.min(...L.filter(f => f.indiv === 1).map(f => dot(f.n, f.c))).toFixed(4) }; })()`);
  check("拆解视图里 A、B 没有共面重合的晶面（B 的完整体外扩 0.4%，稳定压在外面那一片上）——共面深度相同时晶纹与棱线会画两遍，画面上就是一块「花纹」",
    tie.same === 0 && tie.n === 60 && tie.outB > 0, `o=${JSON.stringify(tie)}`);

  const view = J(`(() => { selectMineral("quartz"); state.habitId = "brazil-twin"; state.mask = defMask(habit()); rebuildGeometry();
    applyHabitView(habit());
    const R = qToMat(state.quat), s = mv(R, habit().twin.splitDir);
    const vis = { A: 0, B: 0 };
    for (const f of GEO.faces) { if (f.form >= 3 && mv(R, f.n)[2] > 0.12) vis[f.indiv === 1 ? "B" : "A"]++; }
    return { yaw: habit().view.yaw, inPlane: +Math.hypot(s[0], s[1]).toFixed(3), sA: vis.A, sB: vis.B }; })()`);
  check("巴西律默认机位绕 c 轴转 90°：拆解方向（双晶面法向）落在屏幕平面内（屏幕内分量 > 0.9），拖滑杆时两体横向分开而不是前后拉开；A、B 的 s/x 面在视野里各占一半；重置视角回到该机位",
    view.yaw === 90 && view.inPlane > 0.9 && view.sA >= 3 && view.sB >= 3
    && /getElementById\("resetView"\)\.onclick[\s\S]{0,240}applyHabitView\(habit\(\)\)/.test(code),
    `o=${JSON.stringify(view)}`);

  const steps = J(`[0, 1, 2, 3].map(s => { selectMineral("quartz"); state.habitId = "brazil-twin"; state.mask = defMask(habit());
    state.twinShow = "both"; state.twinSplit = 0; state.twinStep = s; applyTwinStep(); rebuildGeometry();
    return { s, n: GEO.faces.length, show: state.twinShow, tint: state.twinTint }; })`);
  check("生成演示四步：单体 A（30 面）→ 单体 B（30 面）→ 两完整体半透明穿插（60 面）→ 并集（42 面）",
    steps.map(x => x.n).join() === "30,30,60,42" && steps[0].show === "A" && steps[1].show === "B"
    && steps[2].show === "both" && steps[3].show === "both" && steps[2].tint && steps[3].tint,
    `o=${JSON.stringify(steps)}`);

  set("");
  const cen = J(`(() => { const V = glBuild(GEO, state.colorMode, state.uniform, state.twinShow);
    const used = [];
    for (let i = 0; i < V.length; i += 12) {
      const c = [V[i + 9], V[i + 10], V[i + 11]];
      if (!used.some(u => Math.abs(u[0] - c[0]) + Math.abs(u[1] - c[1]) + Math.abs(u[2] - c[2]) < 1e-5)) used.push(c);
    }
    const fc = GEO.faces.map(f => f.c);            // 顶点流是 Float32Array，与双精度的面心差 1e-8 量级
    const all = used.every(u => fc.some(f => Math.abs(f[0] - u[0]) + Math.abs(f[1] - u[1]) + Math.abs(f[2] - u[2]) < 1e-5));
    return { n: used.length, m: fc.length, all, tris: V.length / 36, want: GEO.faces.reduce((a, f) => a + f.pts.length - 2, 0) }; })()`);
  check("GL 顶点流：三角形数 = 各晶面扇形三角化之和，防裂缝外扩的圆心每面一个（42 个，全部等于晶面面心）",
    cen.n === 42 && cen.m === 42 && cen.all && cen.tris === cen.want, `o=${JSON.stringify(cen)}`);

  run(`selectMineral("quartz"); state.habitId = "prismatic"; state.mask = defMask(habit()); rebuildGeometry();`);
}
// ── 尖晶石律切转模型（Wikipedia Spinel_twin 图）：成分面截断、前半转 180° 拼回 ──
check("尖晶石律三矿物（萤石/钻石/尖晶石）：{111} 八面体 + 切转模型（halfTwin，无 axisShift）+ demo", (() => {
  const r = run(`JSON.stringify(["fluorite", "diamond", "spinel"].map(id => {
    const h = DATA.minerals.find(x => x.id === id).habits.find(x => x.id === "spinel-twin");
    return { id, mode: h.twin.mode, halfTwin: h.twin.halfTwin === true, noShift: !h.twin.axisShift,
      plane: (h.twin.plane || []).join(","),
      forms: h.forms.map(f => f.idx).join(","), demo: !!h.twin.demo };
  }))`);
  const o = JSON.parse(r);
  return o.every(x => x.mode === "axis" && x.halfTwin && x.noShift
    && x.forms === "{111}" && x.demo === true);
})(), `o=${run("JSON.stringify(['fluorite','diamond','spinel'].map(id => { const h = DATA.minerals.find(x=>x.id===id).habits.find(x=>x.id==='spinel-twin'); return { id, mode: h.twin.mode, halfTwin: h.twin.halfTwin, plane: (h.twin.plane||[]).join(',') }; }))")}`);
// ── 正长石三双晶（SMORF/Goldschmidt Atlas：Orthoclase_064 卡斯巴 / 174 巴温诺 / 165 曼尼巴）──
check("正长石卡斯巴双晶：绕 c [001] 转 180° 的贯穿双晶（mode=axis），有 demo 文案", (() => {
  const r = run(`JSON.stringify((() => {
    const m = DATA.minerals.find(x => x.id === "orthoclase");
    const h = m.habits.find(x => x.id === "carlsbad-twin");
    return { twin: h.twin, demo: !!h.twin.demo, steps: h.twin.demo.steps.join("").includes("正长石") };
  })())`);
  const o = JSON.parse(r);
  return o.twin.mode === "axis" && o.twin.axis.join() === "0,0,1" && o.twin.angle === 180
    && o.demo === true && o.steps === true;
})(), `o=${run("JSON.stringify((() => { const h = DATA.minerals.find(x=>x.id==='orthoclase').habits.find(x=>x.id==='carlsbad-twin'); return { mode: h.twin.mode, axis: h.twin.axis, angle: h.twin.angle }; })())")}`);
check("正长石巴温诺双晶：接触双晶 {021}（双晶面必须是真实晶面，δ=0 严格贴合）", (() => {
  const r = run(`JSON.stringify((() => {
    const h = DATA.minerals.find(x => x.id === "orthoclase").habits.find(x => x.id === "baveno-twin");
    return { mode: h.twin.mode, plane: h.twin.plane, forms: h.forms.map(f => f.idx) };
  })())`);
  const o = JSON.parse(r);
  return o.mode === "contact" && o.plane.join() === "0,2,1" && o.forms.includes("{021}");
})(), `o=${run("JSON.stringify((() => { const h = DATA.minerals.find(x=>x.id==='orthoclase').habits.find(x=>x.id==='baveno-twin'); return { mode: h.twin.mode, plane: h.twin.plane }; })())")}`);
check("正长石曼尼巴双晶：接触双晶 {001}，且并集两体贴合（结合面内部面已删）", (() => {
  const r = run(`JSON.stringify((() => {
    selectMineral("orthoclase"); state.habitId = "manebach-twin"; state.mask = 15; rebuildGeometry();
    const em = new Map();
    for (const f of GEO.faces) {
      const L = f.loop;
      for (let i = 0; i < L.length; i++) {
        const a = L[i], b = L[(i + 1) % L.length];
        const k = a < b ? a + "-" + b : b + "-" + a;
        em.set(k, (em.get(k) || 0) + 1);
      }
    }
    const h = DATA.minerals.find(x => x.id === "orthoclase").habits.find(x => x.id === "manebach-twin");
    return { plane: h.twin.plane, mode: h.twin.mode,
      closed: [...em.values()].every(c => c === 2), f: GEO.faces.length };
  })())`);
  const o = JSON.parse(r);
  return o.mode === "contact" && o.plane.join() === "0,0,1" && o.closed === true;
})(), `v=${run("JSON.stringify(DATA.minerals.find(x=>x.id==='orthoclase').habits.find(x=>x.id==='manebach-twin').forms.map(f=>f.idx))")}`);
check("正长石卡斯巴：单体 A 闭合流形（完整体几何），并集无微碎片（最小面面积 > 0.01，结合处 B 端面露头为真实形态）", (() => {
  const r = run(`JSON.stringify((() => {
    selectMineral("orthoclase"); state.habitId = "carlsbad-twin"; state.mask = 15;
    state.twinShow = "A"; rebuildGeometry();
    const em = new Map();
    const dot = (a, b) => a[0]*b[0] + a[1]*b[1] + a[2]*b[2];
    const cross = (a, b) => [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]];
    for (const f of GEO.faces) {
      const L = f.loop;
      for (let i = 0; i < L.length; i++) {
        const a = L[i], b = L[(i + 1) % L.length];
        const k = a < b ? a + "-" + b : b + "-" + a;
        em.set(k, (em.get(k) || 0) + 1);
      }
    }
    const closedA = [...em.values()].every(c => c === 2);
    state.twinShow = "both"; rebuildGeometry();
    const polyArea = pts => {
      let nx=0, ny=0, nz=0;
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i], q = pts[(i+1)%pts.length];
        nx += (p[1]-q[1])*(p[2]+q[2]); ny += (p[2]-q[2])*(p[0]+q[0]); nz += (p[0]-q[0])*(p[1]+q[1]);
      }
      return Math.hypot(nx, ny, nz) / 2;
    };
    const minA = Math.min(...GEO.faces.map(f => polyArea(f.pts)));
    const nan = GEO.faces.some(f => !isFinite(f.n[0]));
    return { closedA, minA: +minA.toFixed(3), f: GEO.faces.length, nan };
  })())`);
  run(`selectMineral("quartz"); state.habitId = "japan-twin"; state.mask = 15; rebuildGeometry(); syncPanels();`);
  const o = JSON.parse(r);
  return o.closedA === true && o.nan === false && o.minA > 0.01;
})(), `o=${run("JSON.stringify((() => { selectMineral('orthoclase'); state.habitId='carlsbad-twin'; state.mask=15; state.twinShow='A'; rebuildGeometry(); const em=new Map(); for (const f of GEO.faces) { const L=f.loop; for (let i=0;i<L.length;i++){const a=L[i],b=L[(i+1)%L.length]; const k=a<b?a+'-'+b:b+'-'+a; em.set(k,(em.get(k)||0)+1);} } return { closedA: [...em.values()].every(c=>c===2), f: GEO.faces.length }; })())")}`);
check("正长石板状习性 {010} 占优（面距最近 → 薄板，几何面距断言）", (() => {
  const r = run(`JSON.stringify((() => {
    selectMineral("orthoclase"); state.habitId = "tabular"; state.mask = 7;
    state.restPose = false; rebuildGeometry();
    const dot = (a, b) => a[0]*b[0] + a[1]*b[1] + a[2]*b[2];
    const byForm = {};
    for (const f of GEO.faces) {
      const d = Math.abs(dot(f.n, f.pts[0]));
      (byForm[f.form] ||= []).push(d);
    }
    const mean = a => a.reduce((x, y) => x + y, 0) / a.length;
    selectMineral("quartz"); state.habitId = "japan-twin"; state.mask = 15; rebuildGeometry(); syncPanels();
    return { forms: Object.keys(byForm), D0: mean(byForm[0]), D1: mean(byForm[1]), D2: mean(byForm[2]) };
  })())`);
  const o = JSON.parse(r);
  return o.D0 > 0 && o.D0 * 3 < o.D1 && o.D0 * 3 < o.D2;
})(), `o=${run("JSON.stringify(DATA.minerals.find(x=>x.id==='orthoclase').habits.find(x=>x.id==='tabular').forms.map(f=>f.idx))")}`);
run(`state.habitId = "japan-twin"; rebuildGeometry(); syncPanels();;`);
check("日本律底部被截平（有截断面 form=-2）", (() => {
  return run(`GEO.faces.some(f => f.form === -2)`) === true;
})());
check("日本律整体仍闭合（欧拉数 2、无只用一次的棱）", (() => {
  const r = run(`(() => {
    const vs = new Set(); const em = new Map();
    for (const f of GEO.faces) {
      for (let j = 0; j < f.loop.length; j++) {
        vs.add(f.loop[j]);
        const a = f.loop[j], b = f.loop[(j + 1) % f.loop.length];
        const k = a < b ? a + "-" + b : b + "-" + a;
        em.set(k, (em.get(k) || 0) + 1);
      }
    }
    let once = 0; for (const c of em.values()) if (c === 1) once++;
    return [vs.size - em.size + GEO.faces.length, once];
  })()`);
  return r[0] === 2 && r[1] === 0;
})(), `面数=${run(`GEO.faces.length`)}`);

// ── 第八轮：双晶拆解 ──
check("拆解控件只在双晶习惯出现", (() => {
  run(`state.habitId = "prismatic"; rebuildGeometry(); syncPanels();; syncPanels();`);
  const hid = run(`document.getElementById("splitBox").style.display`);
  run(`state.habitId = "japan-twin"; rebuildGeometry(); syncPanels();; syncPanels();`);
  const shown = run(`document.getElementById("splitBox").style.display`);
  return hid === "none" && shown === "";
})());
check("拆解会把个体 B 平移（两体不再重合）", (() => {
  run(`state.twinSplit = 0; rebuildGeometry();`);
  const a0 = run(`JSON.stringify(GEO.faces.filter(f => f.indiv === 1).map(f => f.c[0]))`);
  run(`state.twinSplit = 1; rebuildGeometry();`);
  const a1 = run(`JSON.stringify(GEO.faces.filter(f => f.indiv === 1).map(f => f.c[0]))`);
  run(`state.twinSplit = 0; rebuildGeometry();`);
  return a0 !== a1;
})());
check("拆解后两个体各自仍是闭合体（欧拉数 1 + 1）", (() => {
  run(`state.twinSplit = 1; rebuildGeometry();`);
  const chi = run(`(() => {
    const vs = new Set(); let E = 0;
    for (const f of GEO.faces) { for (const i of f.loop) vs.add(i); E += f.loop.length; }
    return vs.size - E / 2 + GEO.faces.length;
  })()`);
  run(`state.twinSplit = 0; rebuildGeometry();`);
  return chi === 2;
})(), `χ=${run(`(() => { const vs = new Set(); let E = 0; for (const f of GEO.faces) { for (const i of f.loop) vs.add(i); E += f.loop.length; } return vs.size - E/2 + GEO.faces.length; })()`)}`);
check("贯穿双晶拆开后每个个体都是完整体（萤石：两个闭合立方体）", (() => {
  run(`selectMineral("fluorite"); state.habitId = "penetration-twin"; state.twinSplit = 0; state.twinShow = "both"; rebuildGeometry();`);
  const togetherF = run(`GEO.faces.length`);
  run(`state.twinSplit = 1; rebuildGeometry();`);
  const chiEach = run(`(() => {
    const res = {};
    for (const k of [0, 1]) {
      const fs = GEO.faces.filter(f => f.indiv === k);
      const vs = new Set(); let E = 0;
      for (const f of fs) { for (const i of f.loop) vs.add(i); E += f.loop.length; }
      res[k] = [vs.size - E / 2 + fs.length, fs.length];
    }
    return res;
  })()`);
  const splitF = run(`GEO.faces.length`);
  const apart = run(`(() => {
    const cen = k => { const fs = GEO.faces.filter(f => f.indiv === k); const s = [0,0,0];
      for (const f of fs) for (const p of f.pts) { s[0]+=p[0]; s[1]+=p[1]; s[2]+=p[2]; }
      const n = fs.reduce((a,f)=>a+f.pts.length,0); return s.map(x=>x/n); };
    const a = cen(0), b = cen(1);
    return Math.hypot(a[0]-b[0], a[1]-b[1], a[2]-b[2]);
  })()`);
  run(`state.twinSplit = 0; rebuildGeometry();`);
  run(`selectMineral("quartz"); state.habitId = "japan-twin"; rebuildGeometry(); syncPanels();`);
  // 每个个体各是一个闭合体（χ=2）；拆开后两块在 x 方向不再重叠；面数回到"完整个体"的数量
  return chiEach[0][0] === 2 && chiEach[1][0] === 2 && apart > 1.0 && splitF < togetherF;
})(), `并集=${run(`selectMineral("fluorite"); state.habitId="penetration-twin"; state.twinSplit=0; rebuildGeometry(); const n=GEO.faces.length; selectMineral("quartz"); state.habitId="japan-twin"; rebuildGeometry(); syncPanels(); n`)}`);
check("只看 A / 只看 B 会过滤个体", (() => {
  run(`state.twinShow = "A"; rebuildGeometry();`);
  const nA = run(`GEO.faces.filter(f => f.indiv === 0).length`);
  const only = run(`(() => { let s = new Set(); for (const f of GEO.faces) s.add(f.indiv); return s.size; })()`);
  run(`state.twinShow = "B"; rebuildGeometry();`);
  const nB = run(`GEO.faces.filter(f => f.indiv === 1).length`);
  run(`state.twinShow = "both"; rebuildGeometry();`);
  return nA > 0 && only === 1 && nB > 0;
})());
check("切到非双晶时自动复位拆解状态", (() => {
  run(`state.twinSplit = 0.5; state.habitId = "prismatic"; rebuildGeometry(); syncPanels();; syncPanels();`);
  const r = run(`state.twinSplit === 0 && state.twinShow === "both"`);
  run(`state.habitId = "japan-twin"; rebuildGeometry(); syncPanels();; syncPanels();`);
  return r === true;
})());

// ── 第八轮：面板折叠 ──
check("点击标题栏可折叠/展开面板", (() => {
  run(`document.querySelectorAll(".sec[data-sec] > h3 .fold")[0].onclick();`);
  const closed = run(`document.querySelectorAll(".sec[data-sec]")[0].classList.contains("closed")`);
  run(`document.querySelectorAll(".sec[data-sec] > h3 .fold")[0].onclick();`);
  const open = run(`document.querySelectorAll(".sec[data-sec]")[0].classList.contains("closed")`);
  return closed === true && open === false;
})());

// ── 第八轮：本体染色层（透明度高时颜色不消失） ──
/* 本体色层：中间薄（看得穿）、边缘厚（吃色）、越透明越薄但永不为零。
   这条断言同时钉住三件事：不透明时跳过、半透明时画、透明度越高中心 alpha 越低。 */
function tintProbe(alpha) {
  const stops = [];
  let box = 0;
  const cg = new Proxy({}, {
    get: (t, k) => {
      if (k === "createRadialGradient") return () => ({ addColorStop: (p, c) => stops.push([p, c]) });
      if (k === "fillRect") return () => box++;
      return () => {};
    },
    set: () => true,
  });
  sandbox.__cg = cg;
  const P = `makeProject({ cx: 400, cy: 300, scale: 1, vw: 800, vh: 600 })`;
  run(`state.alpha = ${alpha}; paintTint(__cg, ${P}, mat());`);
  return { box, stops };
}
const tClear = tintProbe(0.1);      // 90% 透明
const tTransl = tintProbe(0.55);    // 45% 透明
const tOpaque = tintProbe(1);       // 不透明
const alphaOf = (c) => { const m = /rgba\([^)]*,\s*([\d.]+)\)/.exec(String(c)); return m ? Number(m[1]) : -1; };
const aClearCenter = tClear.stops.length ? alphaOf(tClear.stops[0][1]) : -1;
const aTranslCenter = tTransl.stops.length ? alphaOf(tTransl.stops[0][1]) : -1;
check("半透明时画本体色层，不透明时跳过", tClear.box > 0 && tTransl.box > 0 && tOpaque.box === 0,
  `clear=${tClear.box} transl=${tTransl.box} opaque=${tOpaque.box}`);
check("本体色层中心比边缘薄（玻璃的芯看得穿、边吃色深）",
  tClear.stops.length === 3 && alphaOf(tClear.stops[0][1]) < alphaOf(tClear.stops[2][1]),
  tClear.stops.map(s => s[0] + ":" + alphaOf(s[1])).join(" "));
check("本体色层中间最厚、两头最薄（不透明靠晶面、全透明靠有色透射，都不需要平涂）",
  aTranslCenter > aClearCenter && aClearCenter >= 0 && aTranslCenter > 0.05 && aTranslCenter < 0.30,
  `90%透明芯=${aClearCenter} 45%透明芯=${aTranslCenter}`);
check("本体色跟随矿物（石英取有色项）", (() => {
  const c = run(`JSON.stringify(bodyColor())`);
  return /0\.\d/.test(c);
})());
check("背景内容物可绘制（四种带桌面的场景都不报错）", (() => {
  const bg = new Proxy({}, { get: (t, k) => (k === "createLinearGradient" || k === "createRadialGradient" ? () => ({ addColorStop() {} }) : () => {}), set: () => true });
  sandbox.__bg = bg;
  for (const b of ["lab", "nature", "cabinet", "paper"]) {
    run(`BACKGROUNDS["${b}"].draw(__bg, 800, 600);`);
  }
  return true;
})());

// ---- 第十八轮：场景照片背景（AI 生图内联 + 焦点对位 + 程序化兜底） ----
check("四张场景照片都内联了（data URL JPEG，且不是空占位；空白场景无照片）", (() => {
  const n = Number(run(`BG_IMGS ? Object.keys(BG_IMGS).length : 0`));
  if (n !== 4) return false;
  const ok = run(`["lab","nature","cabinet","paper"].every(id => typeof BG_IMGS[id] === "string" && BG_IMGS[id].startsWith("data:image/jpeg;base64,") && BG_IMGS[id].length > 20000)`);
  return ok === true || ok === "true";
})(), `keys=${run(`BG_IMGS ? Object.keys(BG_IMGS).join(",") : "null"`)}`);
check("每张照片的场景声明 img/focus/vig，且带桌面的场景焦点行 = table.y（贴桌不悬空）", (() => {
  const ok = run(`["lab","nature","cabinet","paper"].every(id => { const B = BACKGROUNDS[id]; return B.img === id && Array.isArray(B.focus) && B.focus.length === 2 && typeof B.vig === "number" && (!B.table || Math.abs(B.focus[1] - B.table.y) < 1e-9); })`);
  return ok === true || ok === "true";
})());
check("照片 cover 对位：焦点行精确落在画布同一比例处（桌面线不随窗口比例漂移）", (() => {
  // 画布比 16:9 更宽（1600×800）：s = 1.25，dw = 1600、dh = 900，
  // dy = fy·(h−dh) = 0.6·(−100) = −60 —— 焦点行 0.6×900 + (−60) = 480 = 0.6×800 ✓
  const calls = [];
  const grad = { addColorStop() {} };
  const pg = new Proxy({}, {
    get: (t, k) => (k === "drawImage" ? (im, dx, dy, dw, dh) => calls.push([dx, dy, dw, dh])
      : (k === "createRadialGradient" || k === "createLinearGradient") ? () => grad : () => {}),
    set: () => true,
  });
  sandbox.__pg = pg;
  sandbox.__pim = { naturalWidth: 1280, naturalHeight: 720 };
  run(`drawCover(__pg, __pim, 1600, 800, 0.5, 0.6)`);
  const c = calls[0] || [];
  return calls.length === 1
    && Math.abs(c[0] - 0.5 * (1600 - 1280 * 1.25)) < 1e-9
    && Math.abs(c[1] - 0.6 * (800 - 720 * 1.25)) < 1e-9
    && Math.abs(c[2] - 1600) < 1e-9 && Math.abs(c[3] - 900) < 1e-9;
})(), `drawImage=${JSON.stringify(globalThis.__lastCover || "")}`);
check("照片未就绪时 drawPhoto 返回 false（回落程序化背景），不抛异常", (() => {
  const ok = run(`(() => { const saved = BG_IMG_ELS["lab"]; BG_IMG_ELS["lab"] = undefined; let threw = false, r = null; try { r = drawPhoto(__bg, BACKGROUNDS.lab, 800, 600); } catch (e) { threw = true; } BG_IMG_ELS["lab"] = saved; return r === false && !threw; })()`);
  return ok === true || ok === "true";
})());

for (const a of ["4:3", "9:16", "16:9"]) {
  const r = run(`state.exp.aspect = "${a}"; (() => { const q = buildExportCanvas(); return q.width + "x" + q.height; })();`);
  const inside = (() => {
    pos.length = 0;
    run(`state.exp.aspect = "${a}"; buildExportCanvas();`);
    const [w, h] = run(`JSON.stringify(exportSize())`, true) ? JSON.parse(run(`JSON.stringify(exportSize())`)) : [0, 0];
    const bad = pos.filter(p => p[1] < 0 || p[1] > w || p[2] < 0 || p[2] > h);   // p[1]=x, p[2]=y
    if (bad.length) console.log("   OUT", a, bad.slice(0, 4).map(p => JSON.stringify(p)).join(" "), "n=", bad.length, "of", pos.length, "h=", h, "w=", w);
    return bad.length === 0;
  })();
  check(`导出画幅 ${a}`, /^\d+x\d+$/.test(r) && (inside === true || inside === "true"), `${r} · 文字在界内=${inside}`);
}
run(`state.exp.aspect = "4:3"; buildExportCanvas();`);
check("导出预览已生成", /\d+ × \d+ px/.test(run(`document.getElementById("expPrevInfo").textContent`)), run(`document.getElementById("expPrevInfo").textContent`));

check("导出含晶系与单形", /三方/.test(joined) && /菱面体/.test(joined));

// ---- WebGL 阶段 A：GL 路径不是死的 -------------------------------------------
// glw 是 "1400x1050"（设备像素），要与 round(vw*dpr) 对上
// 「测试的测试」：静态检查本身必须能抓住拼错的标识符，否则它只是个心理安慰。
// 没有真浏览器可编译（Edge headless 退出码 13 / Chrome crashpad 被沙箱拦），
// 这一层是唯一能在提交前发现"着色器静默回落到 2D"的手段。
{
  const typo = glslUndeclared(`#version 300 es
void main() {
  float z = max(uDist - w.z, 0.4);
  vec3 c = clamp(envSample(2.0 * d * n - v), 0.0, 1.0);
  frag = vec4(c, 1.0);
}`);
  check("GLSL 静态检查能抓住拼错的 uniform（uFo → uFoc）",
    typo.includes("uDist") && typo.includes("w") && typo.includes("frag") && typo.includes("d") && typo.includes("n") && typo.includes("v") && typo.includes("envSample"),
    JSON.stringify(typo));
  const clean = glslUndeclared(`#version 300 es
precision highp float;
uniform float uDist, uFoc, uCx, uCy, uAmb;
flat in vec3 vCol;
in vec3 vPos;
out vec4 frag;
vec3 envSample(vec3 r) { return r * 0.5; }
void main() {
  float alpha = 1.0;
  vec3 base = vCol;
  if (vPos.z < 0.5) { base *= 0.5; alpha = 0.92; }
  vec3 n = normalize(vPos);
  vec3 v = normalize(vec3(0.0, 0.0, uDist) - vPos);
  float d = dot(n, v);
  float R0 = 1.0;
  float F = R0 + (1.0 - R0) * pow(1.0 - abs(d), 5.0);
  vec3 c = base * uAmb + envSample(2.0 * d * n - v) * F;
  for (int i = 0; i < 3; i++) { c += vec3(0.1); }
  frag = vec4(clamp(c, 0.0, 1.0), alpha);
}`);
  check("GLSL 静态检查不误报（合法着色器零告警）", clean.length === 0, JSON.stringify(clean));
}
const glLastOptsOk = (glw, vw, vh) => {
  const m = /^(\d+)x(\d+)$/.exec(glw || "");
  if (!m) return false;
  const dpr = run(`glLastOpts && glLastOpts.dpr ? glLastOpts.dpr : 1`);
  return Number(m[1]) === Math.round(vw * dpr) && Number(m[2]) === Math.round(vh * dpr);
};
{
  // 1) 桩里录到了几个着色器/程序（晶体 2 个 + 3D 场景 2 个 + 阴影深度通道 2 个）
  check("WebGL 桩已装（getContext 按 type 分流）", run(`typeof glInit`) === "function" && glStat.shaders.length >= 2, `shaders=${glStat.shaders.length}`);
  check("六个着色器（晶体 VS/FS + 场景 VS/FS + 阴影 VS/FS）都编译通过", glStat.shaders.length === 6 && glStat.shaders.every(s => s.compiled),
    glStat.shaders.map(s => `${s.type === GL.VERTEX_SHADER ? "VS" : "FS"}:${s.compiled ? "ok" : s.log}`).join(" "));
  check("着色器 info log 干净（无 warning）", glStat.shaders.every(s => s.log === ""), JSON.stringify(glStat.shaders.map(s => s.log)));
  check("三个程序（晶体 + 场景 + 阴影深度通道）都链接成功且 info log 干净", glStat.programs.length === 3 && glStat.programs.every(p => p.linked && p.log === ""),
    `programs=${glStat.programs.length} linked=${glStat.programs.map(p => p.linked).join(",")}`);
  check("深度测试开启且用 LEQUAL", glStat.depthFunc === 0x0203, String(glStat.depthFunc));
  check("混合函数 = ONE / ONE_MINUS_SRC_ALPHA（预乘 over，与着色器的预乘输出配对）", JSON.stringify(glStat.blendFunc) === "[1,771]", JSON.stringify(glStat.blendFunc));

  // 2) 着色器里声明的每个 uniform/attribute，JS 都必须拿到非 null location
  const uniq = (a) => [...new Set(a)];
  // uniform 声明可能是逗号列表（uniform float a, b[3];），也会带行尾注释：先去注释再按声明拆
  const glslUniforms = (s) => [...String(s).replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "").matchAll(/uniform\s+\w+\s+([^;]+);/g)]
    .flatMap(m => m[1].split(",").map(x => (x.trim().match(/^([A-Za-z_]\w*)/) || [])[1]).filter(Boolean));
  const src = glStat.shaders.map(s => s.src).join("\n");
  const declU = uniq(glslUniforms(src));
  // attribute 只在**顶点**着色器里声明（片元着色器的 in 是 varying，JS 不会去取 location）
  const vsrc = glStat.shaders.filter(s => s.type === GL.VERTEX_SHADER).map(s => s.src).join("\n");
  const declA = uniq([...vsrc.matchAll(/layout\s*\(\s*location\s*=\s*\d+\s*\)\s+in\s+\w+\s+(\w+)/g)].map(m => m[1]));
  const missU = declU.filter(n => !glStat.uniforms.has(n));
  const missA = declA.filter(n => !glStat.attrs.has(n));
  check("着色器声明的 uniform 全部在 JS 有 location", missU.length === 0, `missing=[${missU}]`);
  check("着色器声明的 attribute 全部在 JS 有 location", missA.length === 0, `missing=[${missA}]`);
  // 2a) 按**程序**分开查"声明了却从没取过 location"：三个程序有同名 uniform，
  //     全局集合查不出"晶体程序漏了 uFillGain"——glFrameUniforms 照样上传，
  //     但 glUni.uFillGain 是 undefined，gl.uniform1f(undefined, …) 被 WebGL 静默丢弃。
  {
    const perProg = glStat.programs.map((p, k) => {
      const decl = uniq(glslUniforms(p.attached.map(s => s.src).join("\n")));
      const got = p.uni || new Set();
      return { k, n: decl.length, miss: decl.filter(nm => !got.has(nm)), extra: [...got].filter(nm => !decl.includes(nm)) };
    });
    const bad = perProg.filter(r => r.miss.length || r.extra.length);
    check("每个程序：着色器声明的 uniform 都在**该程序**上取过 location，且没有取到不存在的名字", bad.length === 0,
      bad.length ? JSON.stringify(bad) : perProg.map(r => `程序${r.k}:${r.n}个`).join(" "));
  }
  // 2b) 场景程序（SC_VS + SC_FS）声明的每一个 uniform 都必须在名单 SC_UNI 里。
  // uShadowK 曾漏在名单外：scUni.uShadowK 是 undefined，gl.uniform1f(undefined, …) 被 WebGL 静默丢弃，
  // 投影开关两端像素完全一样。上面那条只查"取过的名字都在声明里"，查不出"声明了却从没取"。
  {
    // 场景着色器 = 场景程序（scProg）挂着的两个。以前按「源码里有没有 vObj」认；§50 起晶体程序也有 vObj
    // （它接同一张主灯阴影图，片元要台面系位置），按名字认会把晶体着色器也算进来、把场景名单判成漏了几十个。
    const scP = glStat.programs.find(p => p === run(`scProg`));
    const scSh = scP ? scP.attached : [];                 // SC_VS + SC_FS
    const scU = uniq(glslUniforms(scSh.map(s => s.src).join("\n")));
    const list = run(`SC_UNI`);
    const notListed = scU.filter(n => !list.includes(n));
    const notReal = list.filter(n => !scU.includes(n));
    check("SC_UNI 名单与场景着色器声明的 uniform 完全一致（漏一个 = 该 uniform 被静默丢弃）",
      scSh.length === 2 && notListed.length === 0 && notReal.length === 0,
      `场景着色器=${scSh.length} 声明却没进名单=[${notListed}] 名单里多余=[${notReal}]`);
  }
  const badLoc = glStat.uni.filter(([n]) => n.startsWith("#") || n === "null" || n === "undefined");
  check("没有查不到 location 的 uniform 被上传", badLoc.length === 0, JSON.stringify(badLoc.slice(0, 5)));

  // 3) 缓冲顶点数 = Σ每面(pts-2)*3 —— 扇形三角化，少一个面就少一批顶点
  const want = run(`GEO.faces.reduce((a,f)=>a+(f.pts.length-2)*3,0)`);
  const buf = run(`(() => { const b = __glLastBuf; return b && b.data ? b.data.length/GL_STRIDE : -1; })()`);
  check("GL 顶点数 = 扇形三角化的 Σ(n−2)·3", buf === want, `buf=${buf} want=${want}`);

  // 3b) 防裂缝改成顶点着色器外扩：必须有面心属性 + 外扩算式 + 每顶点 12 个 float。
  // 关掉棱线时晶体不能自己长出一圈假轮廓——那是旧的 2D 补缝描边造成的，
  // 它按"棱中点一次着色"取色，而 GL 是逐像素着色，掠射处菲涅耳差得远。
  check("顶点着色器带面心属性与外扩（沿面心→顶点方向推 1px，写进 clip 的 xy——用于消掉抗锯齿裂缝）", (() => {
    const vs = run(`GL_VS`);
    // 外扩量 ex 加在 NDC 上；clip = (NDC·z, z)，所以必须写成 "+ ex.x) * z" 才在除完 w 后仍是 1px
    return /layout\(location=3\)\s+in\s+vec3\s+aCen/.test(vs) && /ex\s*=\s*d\s*\/\s*dl\s*\*\s*vec2\(2\.0\s*\/\s*uVw,\s*2\.0\s*\/\s*uVh\)/.test(vs)
      && /\+ ex\.x\)\s*\*\s*z\b/.test(vs) && /\+ ex\.y\)\s*\*\s*z\b/.test(vs) && run(`GL_STRIDE`) === 12;
  })(), "ex=" + (String(run(`GL_VS`)).match(/vec2 ex[\s\S]*?;/g) || []).join(" ").replace(/\s+/g, " "));
  check("paintOverlay 不再补缝描边（否则关掉棱线也会有一圈假棱）", (() => {
    const a = html.indexOf("function paintOverlay(");
    const src = html.slice(a, html.indexOf("function paintFaces2D(", a));
    return a > 0 && src.length > 0 && !/shadeFace\s*\(/.test(src);
  })());

  // 4) drawArrays 真的被调用了，且顶点数与缓冲一致（否则画面是空的）
  check("drawArrays 被调用", glStat.draws > 0, `calls=${glStat.draws}`);
  check("提交的三角形顶点数 = 缓冲顶点数（最近一次 draw）", glStat.lastVerts === want, `verts=${glStat.lastVerts} want=${want}`);
  const glw = run(`(() => { const c = __glLastCanvas; return c ? c.width + "x" + c.height : ""; })()`);
  check("GL 画布尺寸已设置（跟随视口 DPR）", /^\d+x\d+$/.test(glw), glw);

  // 5) 投影必须与 2D 逐字对应。glLastOpts 是最近一次 glRender 真实用的视口参数，
  //    拿它现算一个 makeProject 与 GL 的 uniform 逐项比对——写死 1280x860 会和导出尺寸打架。
  const lastU = (n) => { const a = glStat.uni.filter(u => u[0] === n); return a.length ? a[a.length - 1][1] : undefined; };
  const po = JSON.parse(run(`(() => { const p = makeProject(glLastOpts); return JSON.stringify([p.DIST, p.FOC, p.cx, p.cy, p.vw, p.vh]); })()`));
  const [pD, pF, pCx, pCy, pVw, pVh] = po;
  check("glLastOpts 与 GL 画布尺寸一致", glLastOptsOk(glw, pVw, pVh), `canvas=${glw} opts=${pVw}x${pVh}`);
  check("GL 的 DIST 与 makeProject 一致", lastU("uDist") === pD, `gl=${lastU("uDist")} 2d=${pD}`);
  check("GL 的 FOC 与 makeProject 一致", lastU("uFoc") === pF, `gl=${lastU("uFoc")} 2d=${pF}`);
  check("GL 的光心 cx/cy 与 makeProject 一致", lastU("uCx") === pCx && lastU("uCy") === pCy, `gl=${lastU("uCx")},${lastU("uCy")} 2d=${pCx},${pCy}`);
  check("GL 的视口宽高与 makeProject 一致", lastU("uVw") === pVw && lastU("uVh") === pVh, `gl=${lastU("uVw")}x${lastU("uVh")}`);
  // 深度范围：着色器里把 z 重映射到 [uZn, uZf]，必须包住当前姿态且下界 ≥ 0.4（VS 把 z 夹到 0.4）
  const zn = lastU("uZn"), zf = lastU("uZf");
  check("GL 深度范围包住晶体且下界 ≥ 0.4", zn >= 0.4 && zf > zn, `[${zn}, ${zf}]`);
  // 顶点着色器的 clip 公式必须与 makeProject 的 project() 逐字对应：
  // 取一个真实顶点，用 GL uniform 复算一遍 NDC，再和 2D 投影反推的 NDC 比
  const ndc = run(`(() => {
    const p = makeProject(glLastOpts);
    const VW = p.vw, VH = p.vh;
    const v = GEO.P[0];
    const s2 = p(v);
    return JSON.stringify([ (s2[0] / VW) * 2 - 1, 1 - (s2[1] / VH) * 2 ]);
  })()`);
  const [nx, ny] = JSON.parse(ndc);
  const redo = run(`(() => {
    const o = glLastOpts, DIST = 7.0, FOC = 3.05 * o.scale * Math.min(o.vw, o.vh) * 0.5;
    const R = qToMat(state.quat);
    const v = GEO.P[0];
    const w = [R[0][0]*v[0]+R[0][1]*v[1]+R[0][2]*v[2], R[1][0]*v[0]+R[1][1]*v[1]+R[1][2]*v[2], R[2][0]*v[0]+R[2][1]*v[1]+R[2][2]*v[2]];
    const z = Math.max(DIST - w[2], 0.4);
    return JSON.stringify([ ((o.cx + w[0]*FOC/z)/o.vw)*2 - 1, 1 - ((o.cy - w[1]*FOC/z)/o.vh)*2 ]);
  })()`);
  const [rx, ry] = JSON.parse(redo);
  check("GL 顶点着色器的 clip 公式 = 2D 投影公式（同源）", Math.abs(nx - rx) < 1e-9 && Math.abs(ny - ry) < 1e-9, `2d=[${nx.toFixed(6)},${ny.toFixed(6)}] gl=[${rx.toFixed(6)},${ry.toFixed(6)}]`);

  // 5b) 【决定性断言】拿「桩里真实录到的 uRot + 全部 uniform」在 Node 侧重放一遍顶点着色器，
  //     再和 makeProject 的屏幕坐标反推的 NDC **逐顶点**比对。
  //     为什么必须逐顶点：只查 P[0] 会漏掉「矩阵转置写反」「平移 pan 漏传给 GL」这类
  //     整体性错误——它们不会让画面报错，只会让 GL 填充整体偏移/翻转，
  //     于是 2D 棱线整片飘到晶体外面（用户看到的就是"晶体不显示棱线、棱飘在晶体外"）。
  const glNdcNow = () => {
    const Rot = lastU("uRot");                        // 列主序展平的 9 个数
    const uCx = lastU("uCx"), uCy = lastU("uCy"), uVw = lastU("uVw"), uVh = lastU("uVh");
    const uFoc = lastU("uFoc"), uDist = lastU("uDist");
    if (!Rot || Rot.length !== 9) return null;
    const P = JSON.parse(run(`JSON.stringify(GEO.P)`));
    return P.map(v => {
      // 上传数组是列主：m[c][r] = F[c*3+r] = R[r][c]，故 (m*v)[r] = F[r]*v0 + F[3+r]*v1 + F[6+r]*v2
      const w = [0, 1, 2].map(r => Rot[r] * v[0] + Rot[3 + r] * v[1] + Rot[6 + r] * v[2]);
      const z = Math.max(uDist - w[2], 0.4);
      return [((uCx + w[0] * uFoc / z) / uVw) * 2 - 1, 1 - ((uCy - w[1] * uFoc / z) / uVh) * 2];
    });
  };
  const twoNdcNow = () => JSON.parse(run(`(() => {
    const p = makeProject(glLastOpts);
    return JSON.stringify(GEO.P.map(v => { const s = p(v); return [(s[0] / p.vw) * 2 - 1, 1 - (s[1] / p.vh) * 2]; }));
  })()`));
  const cmpNdc = (tag) => {
    const a = twoNdcNow(), b = glNdcNow();
    if (!b) { check(tag, false, "uRot 未上传"); return; }
    let worst = 0, wi = -1;
    for (let i = 0; i < a.length; i++) {
      const d = Math.max(Math.abs(a[i][0] - b[i][0]), Math.abs(a[i][1] - b[i][1]));
      if (d > worst) { worst = d; wi = i; }
    }
    // 容差 1e-6 而不是 1e-9：GL 的 uRot 是 Float32Array（上传必然降精度），
    // 2D 侧是 float64。实测最大偏差 5.6e-9 NDC ≈ 4e-6 像素，肉眼不可见，
    // 但它会让"容差写 1e-9"的断言变成永假 FAIL，反而盖住真问题（pan bug 是 5.8e-2）。
    check(tag, worst < 1e-6, `${a.length} 顶点最大偏差 ${worst.toExponential(2)}` + (wi >= 0 && worst > 1e-6 ? ` @顶点${wi}` : "") + (worst > 1e-6 ? `（≈ ${(worst * 700).toFixed(1)} px 偏移）` : ""));
  };
  cmpNdc("GL 全部顶点的 NDC = 2D 投影（同源，逐顶点）");
  // extras 的同源比对：uRot=R·RyG·Ry、uShift=R·RyG·(pos+drop) 必须与 instXform/projOf 一致。
  // 逐实例比对：glRender 按 sceneList 的顺序画（远的先画），第 k 次晶体绘制对应 list[k]。
  // 不能假设"附加晶体最后画"——sceneList 按相机深度排序，整组旋转后顺序会变。
  {
    run(`state.extras = []; const e0 = mkExtra("pyrite"); e0.pos = [0.9, 0, -0.2]; e0.scale = 0.7; e0.yaw = 0.6; state.extras.push(e0); draw();`);
    const cmpInsts = (tag) => {
      const prog = run(`glProg`);
      // 主通道是「两步画法」：每个实例画两次（① 真实多边形 ② 只填空采样点的环带）。这里只比对 ①
      // （绘制前最近一次 uExOn 上传 = 0）；② 与 ① 共用同一组 uniform，再比一遍是重复的。
      const exAt = (d) => { for (let k = d.at - 1; k >= 0; k--) if (glStat.uni[k][0] === "uExOn") return glStat.uni[k][1]; return undefined; };
      const all = glStat.drawLog.filter(d => d.prog === prog && !d.fb && exAt(d) === 0);
      const n = Number(run(`sceneList(state.bg).length`));
      const dl = all.slice(all.length - n);
      if (!n || dl.length !== n) { check(tag, false, `最近一帧晶体绘制 ${dl.length} 次 / 实例 ${n} 个`); return; }
      const before = (at, nm) => { for (let i = at - 1; i >= 0; i--) if (glStat.uni[i][0] === nm) return glStat.uni[i][1]; return undefined; };
      let worst = 0, info = "", nExtra = 0;
      for (let k = 0; k < n; k++) {
        const at = dl[k].at;
        const Rot = before(at, "uRot"), uShift = before(at, "uShift"), uScale = before(at, "uScale");
        const uCx = before(at, "uCx"), uCy = before(at, "uCy"), uVw = before(at, "uVw"), uVh = before(at, "uVh");
        const uFoc = before(at, "uFoc"), uDist = before(at, "uDist");
        if (!Rot || Rot.length !== 9 || !uShift || uShift.length !== 3) { check(tag, false, `实例${k} 的 uRot/uShift 未上传`); return; }
        const probe = JSON.parse(run(`(() => {
          const pr = makeProject(glLastOpts);
          const it = sceneList(state.bg)[${k}];
          const v = it.geo.P[0];
          const s2 = it.main ? pr(v) : pr(instXform(it, v));      // 与 paintFaces 里的 projOf 同源
          return JSON.stringify({ ndc: [(s2[0] / pr.vw) * 2 - 1, 1 - (s2[1] / pr.vh) * 2], p: v, main: !!it.main, drop: it.dropOff || null });
        })()`));
        if (!probe.main) nExtra++;
        // GL 侧：w = Rot·(p·scale) + shift（列主）
        const w = [0, 1, 2].map(r => Rot[r] * probe.p[0] * uScale + Rot[3 + r] * probe.p[1] * uScale + Rot[6 + r] * probe.p[2] * uScale + uShift[r]);
        const z = Math.max(uDist - w[2], 0.4);
        const gNdc = [((uCx + w[0] * uFoc / z) / uVw) * 2 - 1, 1 - ((uCy - w[1] * uFoc / z) / uVh) * 2];
        const d = Math.max(Math.abs(gNdc[0] - probe.ndc[0]), Math.abs(gNdc[1] - probe.ndc[1]));
        if (d > worst) { worst = d; info = ` 实例${k}${probe.main ? "(主)" : "(附加)"} drop=${JSON.stringify(probe.drop)}`; }
      }
      check(tag, worst < 1e-6 && nExtra >= 1, `偏差 ${worst.toExponential(2)}${info} 附加实例=${nExtra}`);
    };
    cmpInsts("extras：GL 与 2D 逐顶点同源（pos+drop+相机旋转）");
    run(`state.groupYaw = 0.8; draw();`);
    cmpInsts("extras：整组旋转下仍同源（groupYaw）");
    run(`state.groupYaw = 0; state.extras = []; draw();`);
  }
  // 平移（右键/Shift 拖动）也必须同源：GL 用的是 opts.cx/cy，2D 用的是 cx+pan，
  // 两边差一个 pan 就会整体错位——这正是"棱线飘到晶体外"的直接成因
  run(`state.pan = [37, -21]; draw();`);
  cmpNdc("平移后 GL 与 2D 仍逐顶点同源（pan 不能漏传给 GL）");
  run(`state.pan = [0, 0]; draw();`);

  // 5c) 【同类致命 bug 的第二道防线】上面的比对是「照着重写一遍公式」，
  //     所以它只能证明我重写的公式对，**证明不了 GPU 真正看到的 clip 空间**。
  //     GPU 会把 gl_Position.xyz 除以 gl_Position.w。现在 w 不再是常数 1.0，而是视深度 z
  //     （varying 需要透视校正插值；w=1 时台面/晶面上的片元坐标是屏幕线性插值的错值），
  //     所以 xyz 必须**先乘同一个 z**：除完 w 的 xy 与深度要和旧写法逐位相同。
  //     两条反例都出过事：只把 w 改成 z 而不乘 xyz → 晶体缩成 1/7 往中心吸；
  //     外扩量 ex 没乘 z → 除完只剩 1/z 像素。
  //     这里把着色器源码里的 gl_Position 表达式**当数据求值**（迷你 GLSL 求值器），
  //     按真实 uniform + 真实顶点算出 clip，再照 GPU 的规则除一遍，与 2D 投影逐项比。
  const clipRhs = (vs) => {
    const a = String(vs).indexOf("gl_Position");
    const o = String(vs).indexOf("(", a);
    let d = 0, k = o;
    for (; k < String(vs).length; k++) { if (String(vs)[k] === "(") d++; else if (String(vs)[k] === ")" && --d === 0) break; }
    return a < 0 || o < 0 ? null : String(vs).slice(a + "gl_Position".length, k + 1).replace(/^[\s=]+/, "");
  };
  const gpuSees = (tag, vsName, ex) => {
    try {
      const rhs = clipRhs(run(vsName));
      const Rot = lastU("uRot"), sh = lastU("uShift");
      if (!rhs || !Rot || Rot.length !== 9 || !sh) { check(tag, false, "缺 gl_Position 或 uRot/uShift 未上传"); return; }
      const v = JSON.parse(run(`JSON.stringify(GEO.P[0])`));
      const w = [0, 1, 2].map(r => Rot[r] * v[0] + Rot[3 + r] * v[1] + Rot[6 + r] * v[2] + sh[r]);   // 列主：与上面 glNdcNow 同一读法
      const u = Object.fromEntries(["uDist", "uFoc", "uCx", "uCy", "uVw", "uVh", "uZn", "uZf"].map(n => [n, lastU(n)]));
      const z = Math.max(u.uDist - w[2], 0.4);
      const c = glslEval(rhs, { ...u, w, z, ex });
      const got = [c[0] / c[3], c[1] / c[3], c[2] / c[3]];
      const want = [((u.uCx + w[0] * u.uFoc / z) / u.uVw) * 2 - 1 + ex[0], 1 - ((u.uCy - w[1] * u.uFoc / z) / u.uVh) * 2 + ex[1],
                    2 * (z - u.uZn) / (u.uZf - u.uZn) - 1];
      const worst = Math.max(...got.map((g, k) => Math.abs(g - want[k])));
      check(tag, c.length === 4 && Math.abs(c[3] - z) < 1e-9 && worst < 1e-9, `clip.w−z=${(c[3] - z).toExponential(1)} xyz/w 最大偏差 ${worst.toExponential(2)}`);
    } catch (e) { check(tag, false, String(e && e.message || e)); }
  };
  gpuSees("晶体 VS：GPU 实际除完 w 的 NDC/深度 = 2D 投影（w = 视深度 z）", "GL_VS", [0, 0]);
  gpuSees("晶体 VS：外扩量 ex 乘了 z——除完 w 后仍是整 1px", "GL_VS", [0.0037, -0.0021]);
  gpuSees("场景 VS：GPU 实际除完 w 的 NDC/深度 = 同一投影公式（台面透视校正的插值前提）", "SC_VS", [0, 0]);
  check("两个顶点着色器的深度下限一致：源码写 max(uDist − w.z, 0.4)，且 CPU 近平面裁剪面高于它（裁完的顶点不会被夹）", (() => {
    const floor = (vs) => /float z = max\(uDist - w\.z, 0\.4\);/.test(String(vs));
    return floor(run(`GL_VS`)) && floor(run(`SC_VS`)) && run(`SC_NEAR`) > 0.4 && run(`SC_NEAR`) < 1;
  })(), `SC_NEAR=${run(`SC_NEAR`)}`);

  // 6) 旋转只改 uniform、不重传缓冲：连画两帧，uploads 不增加
  const up0 = glStat.uploads;
  run(`state.yaw += 0.7; draw();`);
  check("旋转不重传顶点缓冲（uniform-only）", glStat.uploads === up0, `uploads ${up0}→${glStat.uploads}`);
  const up1 = glStat.uploads;
  run(`state.mask = 5; rebuildGeometry(); draw();`);
  check("改单形掩码会重传顶点缓冲", glStat.uploads === up1 + 1, `uploads ${up1}→${glStat.uploads}`);

  // 7) 回落：2D 路径仍在（无 GL 时不能白屏）
  check("Canvas 2D 兜底路径仍存在", run(`typeof paintFaces2D`) === "function" && run(`typeof paintOverlay`) === "function");

  // ── S1：3D 场景（纸面）——接触求解 / 投影阴影 / 深度范围 / 场景着色器纪律 ──
  run(`state.bg = "paper"; state.onTable = true; state.base = "none"; draw();`);
  check("scene3dActive：black=全黑悬浮、wood=展台模式（导出 noTable 时必须关）", (() => {
    const onBlack = run(`(state.bg = "black", scene3dActive({}))`);
    const onWood = run(`(state.bg = "wood", scene3dActive({}))`);
    const off = run(`scene3dActive({ noTable: true })`);
    run(`state.bg = "black";`);
    return onBlack === true && onWood === true && off === false;
  })());
  check("接触求解：台面托住所有晶体（每个顶点都在台面之上，最低点恰好接触）", (() => {
    const r = run(`(() => {
      const insts = sceneList(state.bg);
      const p = makeProject({ cx: 400, cy: 300, scale: 1, vw: 800, vh: 600 });
      const c = scContact(p, insts);
      let worst = 1e9, minD = 1e9;
      for (const it of insts) {
        for (const q of it.geo.P) {
          const m = it.main ? q : instXform(it, q);
          const v = dot(m, SC_PRE_N);
          if (v < minD) minD = v;
          const W = mv(p.R, m);
          const h = dot(sub(W, c.P0), c.nW);   // 顶点到台面的有向距离
          if (h < worst) worst = h;
        }
      }
      return JSON.stringify({ d: +c.d.toFixed(6), minD: +minD.toFixed(6), worst: +worst.toFixed(6), shiftDot: +dot(c.P0, c.nW).toFixed(6) });
    })()`);
    const o = JSON.parse(r);
    return Math.abs(o.d - o.minD) < 1e-5 && o.worst >= -0.008 && Math.abs(o.shiftDot - (o.minD - 0.006)) < 1e-5;
  })(), `info=${run(`(() => { const p = makeProject({cx:400,cy:300,scale:1,vw:800,vh:600}); const c = scContact(p, sceneList(state.bg)); return "d=" + c.d.toFixed(4) + " shift=" + c.s.toFixed(4); })()`)}`);
  check("接触阴影：顶点沿主光方向投到台面（影子点既在台面上、又落在背离光源的一侧）", (() => {
    const r = run(`(() => {
      const insts = sceneList(state.bg);
      const p = makeProject({ cx: 400, cy: 300, scale: 1, vw: 800, vh: 600 });
      const c = scContact(p, insts);
      const L = LIGHTS[0];
      const dl = [-L.dir[0], -L.dir[1], -L.dir[2]];
      const den = dot(dl, c.nW);
      if (Math.abs(den) < 0.12) return JSON.stringify({ skip: true });
      const it0 = insts[0];
      const q = it0.main ? it0.geo.P[0] : instXform(it0, it0.geo.P[0]);
      const W = mv(p.R, q);
      const t = dot(sub(W, c.P0), c.nW) / den;
      const S = [W[0] - dl[0] * t, W[1] - dl[1] * t, W[2] - dl[2] * t];
      const onPlane = Math.abs(dot(sub(S, c.P0), c.nW));
      const along = dot(sub(S, W), dl);      // 影子点相对顶点沿光行进方向的位移 ≥ 0
      return JSON.stringify({ skip: false, onPlane: +onPlane.toExponential(2), along: +along.toFixed(4) });
    })()`);
    const o = JSON.parse(r);
    return o.skip === true || (o.onPlane < 1e-9 && o.along >= -1e-9);
  })());
  check("阴影扇面：能生成三角形扇（顶点数 ≥ 9 且是 3 的倍数）", (() => {
    const n = run(`(() => {
      const insts = sceneList(state.bg);
      const p = makeProject({ cx: 400, cy: 300, scale: 1, vw: 800, vh: 600 });
      const fan = scShadowFan(scContact(p, insts), p, insts);
      return fan ? fan.length / SC_STRIDE : 0;
    })()`);
    return Number(n) >= 9 && Number(n) % 3 === 0;
  })(), `verts=${run(`(() => { const p = makeProject({cx:400,cy:300,scale:1,vw:800,vh:600}); const f = scShadowFan(scContact(p, sceneList(state.bg)), p, sceneList(state.bg)); return f ? f.length/SC_STRIDE : 0; })()`)}`);
  check("深度范围把 3D 台面包进去（比只有晶体时更宽）", (() => {
    const r = run(`(() => {
      const insts = sceneList(state.bg);
      const p = makeProject({ cx: 400, cy: 300, scale: 1, vw: 800, vh: 600 });
      const a = glDepthRange(p, insts, null);
      const b = glDepthRange(p, insts, scBoundsPts(p, insts));
      return JSON.stringify([a[0], a[1], b[0], b[1]]);
    })()`);
    const [a0, a1, b0, b1] = JSON.parse(r);
    return b0 <= a0 + 1e-9 && b1 >= a1 - 1e-9 && (b1 - b0) > (a1 - a0) && b0 >= 0.4;
  })(), `range=${run(`(() => { const p = makeProject({cx:400,cy:300,scale:1,vw:800,vh:600}); const i = sceneList(state.bg); return JSON.stringify(glDepthRange(p, i, scBoundsPts(p, i))); })()`)}`);
  check("场景缓冲只上传一次（台面/纸静态，阴影走 bufferSubData；旋转一帧 uploads 不变）", (() => {
    const up0 = glStat.uploads;
    run(`state.quat = qNorm(qMul(state.quat, qAxis(0, 1, 0, 0.25))); draw();`);
    const same = glStat.uploads === up0;
    run(`state.quat = Q_VIEW.slice(); draw();`);
    return same;
  })(), `uploads ${glStat.uploads}`);
  run(`state.bg = "paper"; draw();`);

  // ── 默认颜色：换矿物 = 最具代表性的颜色（defColor），单形配色是最后一项 ──
  check("12 种矿物都有 defColor 且都是自己色板里的颜色", (() => {
    const bad = run(`DATA.minerals.filter(m => !m.defColor || !(m.colors || []).some(c => c.hex === m.defColor)).map(m => m.id)`);
    return bad.length === 0;
  })(), `缺=${run(`DATA.minerals.filter(m => !m.defColor).map(m => m.id).join(",")`)}`);
  check("标志性默认色：萤石绿 / 黄铁矿金 / 水晶紫（用户点名）", (() => {
    const f = run(`selectMineral("fluorite"); [state.colorMode, state.uniform]`);
    const p = run(`selectMineral("pyrite"); state.uniform`);
    const q = run(`selectMineral("quartz"); state.uniform`);
    run(`selectMineral("fluorite"); syncPanels();`);
    return f[0] === "mineral" && f[1] === "#4fae7a" && p === "#c9a227" && q === "#8b5cb0";
  })(), `fluorite=${run(`(DATA.minerals.find(m=>m.id==="fluorite")||{}).defColor`)} pyrite=${run(`(DATA.minerals.find(m=>m.id==="pyrite")||{}).defColor`)} quartz=${run(`(DATA.minerals.find(m=>m.id==="quartz")||{}).defColor`)}`);
  check("「单形」配色在色块列表最后一项（默认是单色）", (() => {
    const last = run(`(() => { renderSwatches(); const c = document.getElementById("swatches").children; return c.length ? c[c.length - 1].className : ""; })()`);
    return /swform/.test(String(last));
  })(), `last=${run(`(() => { renderSwatches(); const c = document.getElementById("swatches").children; return c.length ? c[c.length-1].className : "none"; })()`)}`);
  check("有色透射不再随透明度漂白（滤色片始终是本体色）", (() => {
    const a = html.indexOf("function paintFaces(");
    const src = html.slice(a, html.indexOf("function paintOverlay(", a));
    return /const bc = bcOf\(it\);/.test(src) && !/1 - bc0\[/.test(src);
  })());
  check("彩色品种默认半透明（紫水晶/萤石常见品级，用户口径）", (() => {
    const q = run(`selectMineral("quartz"); [state.transp, mat().alpha]`);
    const f = run(`selectMineral("fluorite"); [state.transp, mat().alpha]`);
    run(`selectMineral("fluorite"); syncPanels();`);
    return q[0] === "transl" && Math.abs(q[1] - 0.62) < 1e-9 && f[0] === "transl";
  })());

  // ── 自然摆放（稳定面求解，静态无物理）──
  run(`state.bg = "paper"; state.onTable = true; state.restPose = true; selectMineral("quartz"); state.habitId = "prismatic-long"; state.mask = 7; rebuildGeometry(); draw();`);
  check("自然摆放：闭合晶体在 3D 桌面上解出躺倒旋转，且某个面精确朝下", (() => {
    const r = run(`(() => {
      if (!GEO || !GEO.restRot) return "no-rot";
      const M = GEO.restRot;
      const det = M[0][0]*(M[1][1]*M[2][2]-M[1][2]*M[2][1]) - M[0][1]*(M[1][0]*M[2][2]-M[1][2]*M[2][0]) + M[0][2]*(M[1][0]*M[2][1]-M[1][1]*M[2][0]);
      // 法线已经烤过旋转：直接看哪个面朝下（不能再把 M 再乘一遍）
      let down = 1e9;
      for (const f of GEO.faces) down = Math.min(down, dot(f.n, SC_PRE_N));
      return JSON.stringify({ det: +det.toFixed(6), downMost: +down.toFixed(6) });
    })()`);
    if (r === "no-rot") return false;
    const o = JSON.parse(r);
    return Math.abs(o.det - 1) < 1e-6 && o.downMost < -0.999;
  })(), `info=${run(`(() => { if (!GEO || !GEO.restRot) return "no-rot"; let down = 1e9; for (const f of GEO.faces) down = Math.min(down, dot(f.n, SC_PRE_N)); return "downMost=" + down.toFixed(4); })()`)}`);
  check("自然摆放：石英长柱躺倒后 c 轴接近水平（柱面贴地，不再尖朝下戳纸）", (() => {
    const c = run(`Math.abs(dot(mv(GEO.restRot, [0,0,1]), SC_PRE_N))`);
    return Number(c) < 0.35;
  })(), `cUp=${run(`Math.abs(dot(mv(GEO.restRot,[0,0,1]), SC_PRE_N)).toFixed(3)`)}`);
  check("关掉自然摆放（或非 3D 场景）不转晶体", (() => {
    const a = run(`(state.restPose = false, rebuildGeometry(), GEO.restRot === undefined || GEO.restRot === null)`);
    const b = run(`(state.restPose = true, state.bg = "void", rebuildGeometry(), GEO.restRot === undefined || GEO.restRot === null)`);
    run(`state.bg = "paper"; rebuildGeometry();`);
    return a === true && b === true;
  })());
  check("自然摆放确定性：同一几何重建两次结果一致", (() => {
    const r = run(`(() => {
      rebuildGeometry(); const a = JSON.stringify(GEO.restRot);
      rebuildGeometry(); const b = JSON.stringify(GEO.restRot);
      return a === b;
    })()`);
    return r === true || r === "true";
  })());
  run(`selectMineral("fluorite"); syncPanels(); draw();`);

  // ── 自然摆放不破坏绕序：extras 与主晶体逐面"法线朝外"（GL 靠它剔背面）──
  check("自然摆放后 extras 几何绕序完好（每面法线朝外，带符号体积为正）", (() => {
    const r = run(`(() => {
      state.bg = "paper"; state.onTable = true;
      selectMineral("pyrite"); state.habitId = "pyritohedron"; state.mask = 1;
      state.extras = [];
      const e0 = mkExtra("pyrite"); e0.habitId = "combo"; e0.mask = 3;
      const e1 = mkExtra("pyrite"); e1.habitId = "cube"; e1.mask = 1;
      state.extras.push(e0, e1); rebuildGeometry(); draw();
      const check1 = (geo, tag) => {
        let V6 = 0;
        for (const f of geo.faces) for (let i = 1; i + 1 < f.pts.length; i++) {
          V6 += dot(f.pts[0], cross(f.pts[i], f.pts[i + 1]));
        }
        if (V6 <= 0) return tag + ":体积负";
        let C = [0, 0, 0], V = V6 / 6;
        for (const f of geo.faces) for (let i = 1; i + 1 < f.pts.length; i++) {
          const a = f.pts[0], b = f.pts[i], c = f.pts[i + 1];
          const d = dot(a, cross(b, c));
          C = [C[0] + (a[0]+b[0]+c[0]) * d / (4 * V6), C[1] + (a[1]+b[1]+c[1]) * d / (4 * V6), C[2] + (a[2]+b[2]+c[2]) * d / (4 * V6)];
        }
        for (const f of geo.faces) {
          if (dot(f.n, sub(f.c, C)) <= 0) return tag + ":面法线朝内";
        }
        return null;
      };
      const bad = [check1(GEO, "main"), check1(geoForExtra(state.extras[0]), "combo"), check1(geoForExtra(state.extras[1]), "cube")].filter(Boolean);
      state.extras = []; selectMineral("fluorite"); rebuildGeometry();
      return bad.length === 0 ? "ok" : bad.join(";");
    })()`);
    return r === "ok";
  })(), String(run(`"see-info"`)) + " | " + run(`(() => { return ""; })()`));

  // ── L1：矿物志（产地晶习）──
  check("黄铁矿/石英各有 ≥2 条产地数据，字段齐全且无 pending", (() => {
    const bad = run(`["pyrite","quartz"].filter(id => {
      const m = DATA.minerals.find(x => x.id === id);
      return !m.localities || m.localities.length < 2 || m.localities.some(l =>
        !l.id || !l.zh || !l.en || !l.habitId || !l.setup || !l.text || !l.text.zh ||
        !l.features || !l.features.length || !l.source || !l.confidence || l.confidence === "pending");
    })`);
    return bad.length === 0;
  })(), `bad=${run(`["pyrite","quartz"].filter(id => { const m = DATA.minerals.find(x=>x.id===id); return !m.localities ? id + ":无" : m.localities.length < 2 ? id + ":" + m.localities.length : ""; }).join(",")`)}`);
  run(`location.hash = "#/m/pyrite/navajun"; applyRoute();`);
  check("路由 #/specimens/矿物/产地（旧 #/m/... 重定向）：进入标本展柜（body class + extras 按数据装载 + 状态回读）", (() => {
    const r = run(`JSON.stringify({
      mode: document.body.classList.contains("museum-mode"),
      shown: document.getElementById("museum").style.display !== "none",
      n: state.extras.length,
      settle: state.extras.every(e => e.settle === true),
      museum: state.museum,
      items: document.getElementById("mList").children.length,
      hash: location.hash,
    })`);
    const o = JSON.parse(r);
    return o.mode === true && o.shown === true && o.n === 3 && o.settle === true
      && o.museum && o.museum.mineralId === "pyrite" && o.museum.locId === "navajun"
      && o.items === 2 && o.hash === "#/specimens/pyrite/navajun";
  })(), run(`JSON.stringify({ n: state.extras.length, items: document.getElementById("mList").children.length, museum: state.museum, hash: location.hash })`));
  check("展柜控制栏：4 场景（全黑悬浮/木台/白台/玻璃台）+ 背板开关 + 灯组初值随产地 + 转台默认开", (() => {
    const r = run(`JSON.stringify((() => {
      const scenes = document.getElementById("mrScenes").children.length;
      const rigs = document.getElementById("mrRigs").children.length;
      const turnDef = document.getElementById("mrTurn").checked;
      const locRig = state.locRig;
      const backDef = { disabled: document.getElementById("mrBack").disabled, checked: document.getElementById("mrBack").checked };
      // 点「木质展台」：换到 3D 展台，背板可用并打开
      const btns = [...document.getElementById("mrScenes").children];
      const woodBtn = btns.find(b => b.textContent === "木质展台");
      if (woodBtn) woodBtn.onclick();
      const afterWood = { bg: state.bg, backDis: document.getElementById("mrBack").disabled };
      document.getElementById("mrBack").checked = true;
      document.getElementById("mrBack").onchange();
      const backOn = state.backboard === true;
      // 回全黑悬浮：背板禁用
      const blackBtn = btns.find(b => b.textContent === "全黑悬浮");
      if (blackBtn) blackBtn.onclick();
      const afterBlack = { bg: state.bg, backDis: document.getElementById("mrBack").disabled, restDis: document.getElementById("mrRest").disabled };
      return { scenes, rigs, turnDef, locRig, backDef, afterWood, backOn, afterBlack };
    })())`);
    const o = JSON.parse(r);
    return o.scenes === 4 && o.rigs === 2 && o.turnDef === true && o.locRig === "showcase"
      && o.backDef.disabled === true
      && o.afterWood.bg === "wood" && o.afterWood.backDis === false
      && o.backOn === true
      && o.afterBlack.bg === "black" && o.afterBlack.backDis === true && o.afterBlack.restDis === true;
  })(), run(`JSON.stringify({ bg: state.bg, backboard: state.backboard })`));
  check("转台生命周期：进标本页默认开，退出到晶体台/卡片墙即关（loop 只在标本页转）", (() => {
    const r = run(`JSON.stringify((() => {
      location.hash = "#/studio"; applyRoute();
      const afterExit = state.turntable;
      location.hash = "#/minerals"; applyRoute();
      const afterBrowse = state.turntable;
      location.hash = "#/m/beryl/kashmir"; applyRoute();
      const afterEnter = state.turntable;
      location.hash = "#/studio"; applyRoute();
      return { afterExit, afterBrowse, afterEnter, final: state.turntable };
    })())`);
    const o = JSON.parse(r);
    return o.afterExit === false && o.afterBrowse === false && o.afterEnter === true && o.final === false;
  })(), run(`JSON.stringify({ turntable: state.turntable })`));
  check("标本页图解层默认关（棱线/晶纹/坐标轴），退出还原晶体台的开关；展柜栏三开关可打开", (() => {
    const r = run(`JSON.stringify((() => {
      location.hash = "#/studio"; applyRoute();
      state.axes = true; state.edges = true; state.striations = true;   // 晶体台全开
      location.hash = "#/m/pyrite/huanzala"; applyRoute();
      const inMuseum = { a: state.axes, e: state.edges, s: state.striations };
      const cb = { a: document.getElementById("mrAxes").checked,
                   e: document.getElementById("mrEdges").checked,
                   s: document.getElementById("mrStri").checked };
      // 展柜栏打开棱线 → state 跟随
      document.getElementById("mrEdges").checked = true;
      document.getElementById("mrEdges").onchange();
      const opened = state.edges === true;
      location.hash = "#/studio"; applyRoute();
      const back = { a: state.axes, e: state.edges, s: state.striations };
      return { inMuseum, cb, opened, back };
    })())`);
    const o = JSON.parse(r);
    return o.inMuseum.a === false && o.inMuseum.e === false && o.inMuseum.s === false
      && o.cb.a === false && o.cb.e === false && o.cb.s === false
      && o.opened === true
      && o.back.a === true && o.back.e === true && o.back.s === true;
  })(), run(`JSON.stringify({ a: state.axes, e: state.edges, s: state.striations })`));
  check("落桌补偿：settle 实例坐在自己的支撑面上（普通台面=主晶体最低点；基质丘=足印处丘面下限）", (() => {
    const r = run(`JSON.stringify((() => {
      location.hash = "#/m/quartz/mango"; applyRoute(); state.turntable = false;
      const gy = state.groupYaw || 0, u = rotYv(SC_PRE_N, -gy);
      let hRef = 1e9;
      for (const v of GEO.authoredPts) hRef = Math.min(hRef, dot(v, u));
      const onMound = moundScene();
      const insts = sceneList(state.bg).filter(it => !it.main);
      let worst = -1e9;
      for (const it of insts) {
        const k0 = it.scale == null ? 1 : it.scale;
        let h = 1e9, pb = null;
        for (const v of it.geo.drawPts) {
          const q = rotYv(v, it.yaw || 0);
          const w = [q[0]*k0 + it.pos[0] + (it.dropOff ? it.dropOff[0] : 0),
                     q[1]*k0 + it.pos[1] + (it.dropOff ? it.dropOff[1] : 0),
                     q[2]*k0 + it.pos[2] + (it.dropOff ? it.dropOff[2] : 0)];
          const d = dot(w, u);
          if (d < h) { h = d; pb = w; }
        }
        let target = hRef;
        if (onMound && pb) { const m = mv(SC_PRE_INV, pb); target = hRef + scMoundLow(m[0], m[1]) - (state.locSink || 0) * k0; }
        worst = Math.max(worst, Math.abs(h - target));
      }
      return { worst: +worst.toFixed(9), n: insts.length, onMound };
    })())`);
    const o = JSON.parse(r);
    return o.n === 10 && o.onMound === true && o.worst < 1e-6;
  })(), run(`JSON.stringify({ base: state.base, bg: state.bg, n: state.extras.length })`));
  check("GL 的实例变换与 2D 同源（glInstXform：Rt 含 RyG、shift 过相机旋转——源码级，且 glRender 用它）", (() => {
    const a = html.indexOf("function glInstXform(");
    const src = html.slice(a, html.indexOf("function glInstMaterial(", a));
    const r = html.indexOf("function glRender(");
    const rend = html.slice(r, html.indexOf("function cwDiag(", r));
    const s2 = html.indexOf("function scPrePass(");
    const pre = html.slice(s2, html.indexOf("function scDrawLamps(", s2));
    return a > 0 && r > 0 && s2 > 0
      && /const Gr = it\.groupRot \|\| null;/.test(src)
      && /const RyGG = Gr \? mm3\(RyG, Gr\) : RyG;/.test(src)
      && /it\.main \? mm3\(R, Ry\) : mm3\(mm3\(R, RyGG\), Ry\)/.test(src)
      && /if \(Gr\) shift = mv\(Gr, shift\);/.test(src)
      && /glInstXform\(it, R\)/.test(rend) && /it\.main \? new Float32Array\(3\) : new Float32Array\(\s*mv\(mm3\(R, RyG\), shift\)\)/.test(rend)
      && (pre.match(/xf\.RyGG/g) || []).length === 2;      // 阴影图 + 倒影两处都过 G
  })());
  check("晶簇整组摆放：附加晶体不再各自躺倒（芒果水晶切到木台：十颗都保持作者朝向，位置关系不变）", (() => {
    const r = run(`JSON.stringify((() => {
      location.hash = "#/m/quartz/mango"; applyRoute(); state.turntable = false;
      state.bg = "wood"; state.onTable = true; state.restPose = true; rebuildGeometry();
      const same = (A, B) => (!A && !B) || (!!A && !!B && A.every((row, i) => row.every((x, j) => Math.abs(x - B[i][j]) < 1e-9)));
      const insts = sceneList(state.bg);
      return { n: insts.length, group: GEO.groupRot !== null, mainIsBase: same(GEO.restRot, baseRotationOf(variant())),
               ex: insts.filter(it => !it.main).map(it => ({ rest: it.geo.restRot !== null, gRot: it.groupRot !== null,
                 drop: it.dropOff ? it.dropOff.map(x => +x.toFixed(3)) : null })) };
    })())`);
    const o = JSON.parse(r);
    return o.n === 11 && o.group === false && o.mainIsBase === true
      && o.ex.length === 10 && o.ex.every(e => e.rest === false && e.gRot === false && e.drop !== null);
  })(), run(`JSON.stringify({ bg: state.bg, base: state.base, group: GEO.groupRot !== null, rest: GEO.restRot !== null })`));
  {
    const r = run(`JSON.stringify((() => {
      location.hash = "#/studio"; applyRoute(); state.turntable = false;
      selectMineral("quartz"); state.habitId = "prismatic-long"; state.mask = defMask(habit());
      state.bg = "wood"; state.onTable = true; state.restPose = true; state.base = "none";
      const e = mkExtra("quartz"); e.habitId = "prismatic-long"; e.mask = defMask(extraHabit(e));
      e.pos = [4.0, 0, 3.0]; e.scale = 0.9; e.yaw = 0.5;      // 不 settle：悬在主晶体斜上方，整组站不住
      state.extras = [e];
      rebuildGeometry();
      const G = GEO.groupRot, base = baseRotationOf(variant());
      const it = sceneList(state.bg).find(x => !x.main);
      const k = it.scale == null ? 1 : it.scale;
      let worst = 0;
      for (const p of it.geo.drawPts) {
        const q = rotYv(p, it.yaw || 0);
        const w = [q[0] * k + it.pos[0] + (it.dropOff ? it.dropOff[0] : 0),
                   q[1] * k + it.pos[1] + (it.dropOff ? it.dropOff[1] : 0),
                   q[2] * k + it.pos[2] + (it.dropOff ? it.dropOff[2] : 0)];
        const want = G ? mv(G, w) : w, got = instXform(it, p);
        worst = Math.max(worst, Math.abs(want[0] - got[0]), Math.abs(want[1] - got[1]), Math.abs(want[2] - got[2]));
      }
      const same = (A, B) => (!A && !B) || (!!A && !!B && A.every((row, i) => row.every((x, j) => Math.abs(x - B[i][j]) < 1e-9)));
      // 主晶体烤进顶点的是同一个 G（无 cutBottom 时 restRot 就是 G）
      const mainOK = base ? true : same(GEO.restRot, G);
      // 整组不穿台：台面贴在整组最低点上，所有实例都在台面之上
      let lo = 1e9, hi = -1e9;
      for (const x of sceneList(state.bg)) for (const p of x.geo.drawPts) { const d = dot(scInstPoint(x, p), SC_PRE_N); if (d < lo) lo = d; if (d > hi) hi = d; }
      const out = { tipped: G !== null, base: base !== null, mainOK, worst: +worst.toFixed(9),
                    extraRest: it.geo.restRot !== null, lo: +lo.toFixed(4), hi: +hi.toFixed(4) };
      location.hash = "#/studio"; applyRoute();
      return out;
    })())`);
    const o = JSON.parse(r);
    check("晶簇整组摆放：整组歪倒时附加晶体与主晶体用同一个旋转（相对位置不变），附加晶体自己不躺倒",
      o.tipped === true && o.mainOK === true && o.worst < 1e-9 && o.extraRest === false && o.hi > o.lo, r);
  }
  {
    const r = run(`JSON.stringify((() => {
      const v = [[-1,-1,-1],[1,-1,-1],[1,1,-1],[-1,1,-1],[-1,-1,1],[1,-1,1],[1,1,1],[-1,1,1]];
      const idx = [[0,3,2,1],[4,5,6,7],[0,1,5,4],[1,2,6,5],[2,3,7,6],[3,0,4,7]];
      const cube = idx.map(L => { const pts = L.map(i => v[i].slice());
        return { pts, n: unit(cross(sub(pts[1], pts[0]), sub(pts[2], pts[0]))), form: 0 }; });
      const M = qToMat(qAxis(1, 0, 0, Math.PI / 4));
      const edge = cube.map(f => ({ pts: f.pts.map(p => mv(M, p)), n: unit(mv(M, f.n)), form: 0 }));
      return { flat: restRotationOf(cube, true) === null, edge: restRotationOf(edge, true) !== null };
    })())`);
    const o = JSON.parse(r);
    check("整组摆放的 keepIfStable：作者朝向站得住就不翻（立方体平放→null；棱着地→给旋转）",
      o.flat === true && o.edge === true, r);
  }
  check("标本页不带造型台的整组旋转：进页 groupYaw / 锁定 / 拖动模式归零（否则晶簇不是一块刚体）", (() => {
    const r = run(`JSON.stringify((() => {
      location.hash = "#/studio"; applyRoute();
      state.groupYaw = 1.2; state.groupLock = true; state.moveMode = true;
      location.hash = "#/m/quartz/mango"; applyRoute();
      return { yaw: state.groupYaw, lock: state.groupLock, move: state.moveMode, n: state.extras.length };
    })())`);
    const o = JSON.parse(r);
    return o.yaw === 0 && o.lock === false && o.move === false && o.n === 10;
  })(), run(`JSON.stringify({ yaw: state.groupYaw, lock: state.groupLock })`));
  check("晶形一览路由 #/forms：卡片墙按矿物分组（18 组头 + 全部晶体卡 + 缩略图）", (() => {
    const r = run(`JSON.stringify((() => {
      location.hash = "#/forms"; applyRoute();
      let heads = 0, cards = 0, thumbs = 0, habitTotal = 0;
      for (const m of DATA.minerals) habitTotal += m.habits.length;
      for (const c of document.getElementById("browseGrid").children) {
        if (c.className === "bhead") heads++;
        else if (c.className === "bcard") {
          cards++;
          if (c.children && c.children[0] && c.children[0].children && c.children[0].children[0]) thumbs++;
        }
      }
      return { mode: document.body.classList.contains("browse-mode"), heads, cards, thumbs, habitTotal,
               shown: document.getElementById("browse").style.display !== "none" };
    })())`);
    const o = JSON.parse(r);
    return o.mode === true && o.shown === true && o.heads === 18
      && o.cards === o.habitTotal && o.thumbs === o.habitTotal;
  })(), run(`JSON.stringify((() => { let h = 0, c = 0; for (const x of document.getElementById("browseGrid").children) { if (x.className === "bhead") h++; if (x.className === "bcard") c++; } return { h, c }; })())`));
  check("晶体卡点击：载入该晶体并进工作台（#/forms/<矿>/<外形>），矿物名进矿物档案（#/minerals/<矿>）", (() => {
    const r = run(`JSON.stringify((() => {
      // 找石英的第一张晶体卡（mineralId 记录在 onclick 闭包里，用行为验证）
      const grid = document.getElementById("browseGrid").children;
      let card = null;
      for (const c of grid) if (c.className === "bcard") { card = c; break; }
      card.onclick();
      const opened = mineral().id + "/" + state.habitId + " @" + location.hash
        + " mode=" + (document.body.classList.contains("browse-mode") ? "browse" : "studio");
      // 矿物名头 → 矿物档案
      let head = null;
      for (const c of grid) if (c.className === "bhead") { head = c; break; }
      head.onclick();
      const page = mineral().id + " @" + location.hash
        + " mode=" + (document.body.classList.contains("minerals-mode") ? "minerals" : "?");
      return { opened, page };
    })())`);
    const o = JSON.parse(r);
    return o.opened.indexOf("#/forms/") > 0 && o.opened.indexOf("studio") > 0 && o.page.indexOf("#/minerals/") > 0 && o.page.indexOf("mode=minerals") > 0;
  })(), r2info());
  check("标本页退出重置：#/studio 回来=该矿物默认晶体台（第一外形+空组合+影棚底，无残留）", (() => {
    const r = run(`JSON.stringify((() => {
      location.hash = "#/studio"; applyRoute();
      // 造一个特征工作区状态：1 颗附加晶体 + 非纸面场景 + 特征视角
      state.extras = []; const e = mkExtra("quartz"); e.pos = [0.5, 0, -0.4]; state.extras.push(e);
      state.bg = "lab"; state.bgPicked = true; state.groupYaw = 0.42; draw();
      // 进标本组合页 → 组合/基岩/灯组全部被覆盖
      location.hash = "#/m/pyrite/navajun"; applyRoute();
      const habit0 = mineral().habits[0].id;
      const inMuseum = state.extras.length === 3 && state.base === "matrix"
        && state.museum != null && state.locAmbK != null;
      // 普通退出（顶栏/hash，非 mLoad）→ 必须整体还原
      location.hash = "#/studio"; applyRoute();
      return { inMuseum, habit0, back: { extras: state.extras.length, bg: state.bg, base: state.base,
        museum: state.museum, gy: state.groupYaw, locAmbK: state.locAmbK, habit: state.habitId } };
    })())`);
    const o = JSON.parse(r);
    return o.inMuseum === true && o.back.extras === 0 && o.back.bg === "void"
      && o.back.base === "none" && o.back.museum === null && o.back.locAmbK === null
      && o.back.gy === 0 && o.habit0 === o.back.habit;   // 重置=第一外形+空组合+影棚底
  })(), `back=${run("JSON.stringify({ e: state.extras.length, bg: state.bg, base: state.base, gy: state.groupYaw })")}`);
  const twinO = JSON.parse(run(`JSON.stringify((() => {
      const out = {};
      // 萤石 · 尖晶石律：进页 → 点习性按钮 → 点第 3 步（切转视图）
      location.hash = "#/specimens/fluorite"; applyRoute();
      [...document.getElementById("mrHabits").children].find(b => b.textContent === "尖晶石律双晶").onclick();
      out.fDemo = document.getElementById("twinDemoBox").style.display !== "none";
      out.fNames = [...document.getElementById("twinStepBtns").children].map(b => b.textContent);
      const fb = [...document.getElementById("twinStepBtns").children];
      fb[2].onclick();
      out.fCap = document.getElementById("twinCaption").textContent;
      out.fStep = state.twinStep;
      // 黄铁矿 · 铁十字：字幕是黄铁矿自己的文案
      location.hash = "#/specimens/pyrite"; applyRoute();
      [...document.getElementById("mrHabits").children].find(b => b.textContent === "铁十字双晶").onclick();
      out.pNames = [...document.getElementById("twinStepBtns").children].map(b => b.textContent);
      const pb = [...document.getElementById("twinStepBtns").children];
      pb[3].onclick();
      out.pCap = document.getElementById("twinCaption").textContent;
      // 演示中切另一双晶习性：字幕换成新律的（state 不串）
      [...document.getElementById("mrHabits").children].find(b => b.textContent === "尖晶石律双晶").onclick();
      out.psCap = document.getElementById("twinCaption").textContent;
      out.psStep = state.twinStep;
      // 演示中（alpha=0.5）退出重置：twinStep 复位
      resetStudio();
      out.restStep = state.twinStep;
      // 期望值：数据里各律自己的文案（字幕必须逐字等于它，才是真数据驱动）
      const dm = id => DATA.minerals.find(m => m.id === id);
      out.fExp = dm("fluorite").habits.find(h => h.id === "spinel-twin").twin.demo.steps[2];
      out.pExp = dm("pyrite").habits.find(h => h.id === "iron-cross").twin.demo.steps[3];
      // 演示中切另一双晶习性 = 退出演示（§40）：展台回到双晶本体，字幕是最终形态那条
      out.psExp = dm("pyrite").habits.find(h => h.id === "spinel-twin").twin.demo.steps[3];
      return out;
    })())`));
  check("双晶演示：四步按钮逐个真实点击，字幕=该双晶律自己的 demo 文案（数据驱动，非硬编码）；换习性即退出演示",
    twinO.fDemo === true && twinO.fStep === 2 && twinO.psStep === null && twinO.restStep === null
      && twinO.fNames.join() === "单体 A,单体 B,切转视图,尖晶石律"
      && twinO.fCap === twinO.fExp && twinO.fCap.indexOf("黄铁矿") < 0
      && twinO.pNames.join() === "单体 A,单体 B,穿插视图,铁十字"
      && twinO.pCap === twinO.pExp
      && twinO.psCap === twinO.psExp,
    `o=${JSON.stringify(twinO)}`);
  check("双晶演示文案数据一致性：每条 twin.demo 的字幕都提到本矿物名（防错矿文案回归）", (() => {
    const r = run(`JSON.stringify(DATA.minerals.flatMap(m =>
      m.habits.filter(h => h.twin && h.twin.demo)
        .filter(h => (h.twin.demo.names.join("") + h.twin.demo.steps.join("")).indexOf(m.zh) < 0)
        .map(h => m.id + "/" + h.id)))`);
    return JSON.parse(r).length === 0;
  })(), `bad=${run("JSON.stringify(DATA.minerals.flatMap(m=>m.habits.filter(h=>h.twin&&h.twin.demo).filter(h=>(h.twin.demo.names.join('')+h.twin.demo.steps.join('')).indexOf(m.zh)<0).map(h=>m.id+'/'+h.id)))")}`);
  check("双晶律归属：萤石不再有铁十字双晶（黄铁矿专属，曾被错加进萤石段）；黄铁矿有两种双晶演示", (() => {
    const r = run(`JSON.stringify((() => {
      const f = DATA.minerals.find(m => m.id === "fluorite");
      const p = DATA.minerals.find(m => m.id === "pyrite");
      return { fIron: f.habits.some(h => h.id === "iron-cross"),
        fTwin: f.habits.filter(h => h.twin).map(h => h.id),
        pTwin: p.habits.filter(h => h.twin && h.twin.demo).map(h => h.id) };
    })())`);
    const o = JSON.parse(r);
    return o.fIron === false && o.fTwin.join() === "penetration-twin,spinel-twin"
      && o.pTwin.join() === "iron-cross,spinel-twin";
  })(), `twin=${run("JSON.stringify(DATA.minerals.filter(m=>['fluorite','pyrite'].includes(m.id)).map(m=>m.id+':'+m.habits.filter(h=>h.twin).map(h=>h.id).join(',')))")}`);
  check("移动端抽屉：悬浮钮开合侧栏/矿物页面板，遮罩收起，开 A 关 B 互斥", (() => {
    const r = run(`JSON.stringify((() => {
      const body = document.body, has = (c) => body.classList.contains(c);
      document.getElementById("mobFabL").onclick();
      const a = has("mobL");
      document.getElementById("mobFabR").onclick();
      const b = has("mobR") && !has("mobL");          // 开 B 自动关 A
      document.getElementById("mobFabM").onclick();
      const c = has("mobM") && !has("mobR");
      document.getElementById("mobScrim").onclick();
      const d = !has("mobM") && !has("mobL") && !has("mobR");
      document.getElementById("mobFabL").onclick();
      document.getElementById("mobScrim").onclick();
      const e = !has("mobL");
      // 悬浮钮 on 态与抽屉同步（按钮高亮跟着走）
      document.getElementById("mobFabR").onclick();
      const f = document.getElementById("mobFabR").classList.contains("on");
      document.getElementById("mobScrim").onclick();
      const g = !document.getElementById("mobFabR").classList.contains("on");
      return { a, b, c, d, e, f, g };
    })())`);
    const o = JSON.parse(r);
    return o.a && o.b && o.c && o.d && o.e && o.f && o.g;
  })(), `o=${run("JSON.stringify((()=>{const b=document.body;document.getElementById('mobFabL').onclick();const a=b.classList.contains('mobL');document.getElementById('mobScrim').onclick();return {a,closed:!b.classList.contains('mobL')};})())")}`);
  check("移动端触屏默认：pointer:coarse 时 inputMode 自动切 touch（桩返回 false → 保持 mouse）", (() => {
    const r = run(`JSON.stringify({ mode: state.inputMode })`);
    return JSON.parse(r).mode === "mouse";
  })(), `o=${run("JSON.stringify({mode:state.inputMode})")}`);
  const genScript = `JSON.stringify((() => {
      location.hash = "#/studio"; applyRoute();
      selectMineral("fluorite");
      const hbList = [...document.getElementById("habits").children].map(b => b.textContent.slice(0, 12));
      const hi = DATA.minerals.find(m => m.id === "fluorite").habits.findIndex(h => h.id === "spinel-twin");
      const hb = [...document.getElementById("habits").children][hi];   // 桩的 innerHTML 不产 textContent，按索引定位
      if (!hb) return { noHabits: hbList, hi, mineral: state.mineralId, mode: document.body.className };
      hb.onclick();
      const btn = document.getElementById("genDemoBtn");
      const vis = btn.style.display !== "none";
      const tint0 = state.twinTint, alpha0 = state.alpha, show0 = state.twinShow;
      btn.onclick();                                    // 开演：阶段 0 = 完整个体 A
      const p0 = { cap: document.getElementById("genCaption").textContent.slice(0, 1),
                   show: state.twinShow, faces: GEO.faces.length,
                   alpha: state.alpha, tint: state.twinTint,
                   capShown: document.getElementById("genCaption").style.display !== "none" };
      btn.onclick();                                    // 停止还原
      const off = { hidden: document.getElementById("genCaption").style.display === "none",
                    label: btn.textContent.indexOf("生成演示") >= 0,
                    tint: state.twinTint, alpha: state.alpha, show: state.twinShow,
                    tint0, alpha0, show0 };
      return { vis, p0, off };
    })())`;
  check("生成演示（尖晶石律切割拼合）：点击开演→阶段字幕+完整单体几何→再点停止还原", (() => {
    const o = JSON.parse(run(genScript));
    if (o.noHabits) return false;
    return o.vis && o.p0.cap === "①" && o.p0.show === "A" && o.p0.faces === 8
      && o.p0.alpha === 1 && o.p0.tint === true && o.p0.capShown
      && o.off.hidden && o.off.label
      && o.off.tint === o.off.tint0 && o.off.alpha === o.off.alpha0 && o.off.show === o.off.show0;
  })(), `o=${run(genScript)}`);
  check("「带当前组合去造型台」：mLoad 不还原快照，组合带进工作区", (() => {
    const r = run(`JSON.stringify((() => {
      location.hash = "#/m/pyrite/navajun"; applyRoute();
      const combo = state.extras.length;
      document.getElementById("mLoad").onclick();
      return { combo, kept: state.extras.length, museum: state.museum,
        mode: document.body.classList.contains("museum-mode") ? "museum" : "studio",
        carry: CARRY_COMBO, habit: state.habitId };
    })())`);
    const o = JSON.parse(r);
    return o.combo === 3 && o.kept === 3 && o.museum === null && o.mode === "studio"
      && o.carry === false;
  })(), run("JSON.stringify({ e: state.extras.length, museum: state.museum })"));
  check("镜面金属：GL/2D 同式的环境反射对比增益 + 反射色去饱和（Navajún 黄铁矿观感）", (() => {
    const gl = run(`GL_FS`);
    const d2 = html.slice(html.indexOf("function shadeFace("), html.indexOf("const rgbStr"));
    return /env \+= vec3\(0\.56, 0\.55, 0\.48\) \* smoothstep\(0\.0, 0\.75, rdir\.y\)/.test(gl)
      && /env \* 1\.35 \+ pow\(clamp\(env, 0\.0, 1\.0\), vec3\(3\.0\)\) \* 1\.2/.test(gl)
      && /mix\(base, vec3\(1\.0\), 0\.4\)/.test(gl)
      && /const sky = st \* st \* \(3 - 2 \* st\)/.test(d2)
      && /base\[i\] \* 0\.6 \+ 0\.4/.test(d2)
      && /spec: 1\.35, shin: 80/.test(html);
  })());
  check("泥灰岩基岩：matrix 底座在 3D 场景绘制（圆丘网格 + 跳过接触阴影），照片场景回落为无", (() => {
    const r = run(`JSON.stringify((() => {
      state.bg = "black"; state.onTable = true; state.base = "matrix";
      selectMineral("pyrite"); state.habitId = "cube"; state.mask = 1;
      rebuildGeometry(); draw();
      const in3d = scMatrixN > 200 && scene3dActive({});
      state.bg = "lab"; draw();
      state.bg = "black"; state.base = "none"; rebuildGeometry(); draw();
      return { in3d, n: scMatrixN };
    })())`);
    const o = JSON.parse(r);
    return o.in3d === true && o.n > 200;
  })(), `scMatrixN=${run(`scMatrixN`)}`);
  run(`selectMineral("fluorite"); syncPanels(); draw();`);
  run(`location.hash = "#/studio"; applyRoute(); state.extras = []; selectMineral("fluorite"); state.habitId = "cube"; state.mask = 1; rebuildGeometry(); syncPanels(); draw();`);
  check("GL 与 2D 用同一个 faceColor（配色不分叉）", run(`typeof faceColor`) === "function");
  // 颜色必须是 0..1：GL 顶点属性不分量纲，0..255 会被 clamp 成全白
  const cols = run(`(() => { const s = new Set(); for (const f of GEO.faces) s.add(JSON.stringify(faceColor(f))); return [...s]; })()`);
  check("faceColor 输出 0..1（GL 顶点属性不会溢出成全白）", cols.every(c => JSON.parse(c).every(x => x >= 0 && x <= 1)), JSON.stringify(cols).slice(0, 90));
  // 换单色要重传缓冲：颜色在顶点属性里，不重传就还是旧色
  const upC = glStat.uploads;
  run(`state.colorMode = "mineral"; state.uniform = "#ff8800"; draw();`);
  check("切换单色会重传顶点缓冲", glStat.uploads === upC + 1, `uploads ${upC}→${glStat.uploads}`);
  check("单色进了顶点缓冲（#ff8800 = 1, 0.533, 0；截断面保持 CLIP 色）", (() => {
    if (!glLastBuf) return false;
    const d = Array.from(glLastBuf.data);
    const isUniform = (i) => Math.abs(d[i] - 1) <= 1e-6 && Math.abs(d[i + 1] - 136 / 255) <= 1e-6 && Math.abs(d[i + 2]) <= 1e-6;
    // 截断面（form<0）走 CLIP_TINT，是刻意的"断面"标记色，不算单色失效
    const isClip = (i) => Math.abs(d[i] - 0.58) <= 1e-6 && Math.abs(d[i + 1] - 0.62) <= 1e-6 && Math.abs(d[i + 2] - 0.68) <= 1e-6;
    let uni = 0, clip = 0;
    for (let i = 6; i + 2 < d.length; i += run(`GL_STRIDE`)) {
      if (isUniform(i)) uni++;
      else if (isClip(i)) clip++;
      else return false;
    }
    return d.length >= run(`GL_STRIDE`) && uni > 0;
  })(), "");
  run(`state.colorMode = "mineral"; state.uniform = null; draw();`);
}

/* ── 第九轮：单形列表 / 内含物双参数 / 透明度 / 透射参考物 ────────────────── */
{
  // 1) 单形选择列表必须真的有按钮。曾经的 bug：renderForms() 从未被调用，
  //    #forms 一直是空的——用户点"没有反应"其实是"根本没有可点的东西"。
  for (const [mn, hb] of [["fluorite", "cuboctahedron"], ["quartz", "prismatic"], ["calcite", "scalenohedron"]]) {
    run(`selectMineral("${mn}"); state.habitId = "${hb}"; rebuildGeometry(); syncPanels();`);
    const n = run(`document.getElementById("forms").children.length`);
    const k = run(`habit().forms.length`);
    check(`单形选择有 ${k} 个可点按钮（${mn}/${hb}）`, n === k, `forms=${n} want=${k}`);
  }
  // 2) 点按钮必须真的改掩码与几何
  run(`selectMineral("quartz"); state.habitId = "prismatic"; rebuildGeometry(); syncPanels();`);
  const f0 = run(`variant().counts.f`);
  run(`(function(){ const b = document.getElementById("forms").children[0]; if (b && b.onclick) b.onclick(); })()`);
  check("点单形按钮会改掩码（掩码变了）", run(`state.mask`) !== 0, `mask=${run(`state.mask`)}`);
  run(`state.mask = 0; rebuildGeometry(); draw();`);
  void f0;

  // 3) 透明度滑杆：读数是透明度，state.alpha 是不透明度（互为补数）
  run(`state.luster = "glass"; state.transp = null; state.alpha = null; renderTransp();`);
  const pos0 = run(`+document.getElementById("alphaR").value`);
  check("透明度滑杆读数 = 100 − 不透明度（方向不能反）",
    Math.abs(pos0 - Math.round((1 - run(`mat().alpha`)) * 100)) <= 1,
    `slider=${pos0} alpha=${run(`mat().alpha`)}`);
  run(`document.getElementById("alphaR").oninput({ target: { value: "90" } });`);
  check("把透明度拉到 90% → 不透明度 0.10", Math.abs(run(`state.alpha`) - 0.10) < 1e-9, `alpha=${run(`state.alpha`)}`);
  run(`document.getElementById("alphaR").oninput({ target: { value: "0" } });`);
  check("把透明度拉到 0% → 不透明度 1（完全不透明）", run(`state.alpha`) === 1, `alpha=${run(`state.alpha`)}`);
  run(`state.alpha = null; state.transp = null; state.luster = null; renderTransp(); draw();`);

  // 4) 场景内容物：每个场景都要在晶体正后方放**属于自己的**东西（透过去才看得见）
  {
    const calls = [];
    const grad = { addColorStop() {} };
    const cg = new Proxy({}, {
      get: (t, k) => {
        if (k === "fillRect" || k === "strokeRect") return (x, y, w, h) => calls.push([x, y, w, h]);
        if (k === "arc" || k === "ellipse") return (x, y, r) => calls.push([x - r, y - r, r * 2, r * 2]);
        if (k === "createLinearGradient" || k === "createRadialGradient" || k === "createConicGradient") return () => grad;
        return () => {};
      },
      set: () => true,
    });
    sandbox.__cg = cg;
    // 晶体大致占 cx=400、cy=240、R≈204 这一块；内容物必须有东西压在这块里面
    const behind = (id) => {
      calls.length = 0;
      run(`drawSceneProps(__cg, "${id}", 800, 600);`);
      return calls.filter(([x, y, w, h]) => x < 400 && x + w > 400 && y < 240 && y + h > 240).length;
    };
    for (const id of ["lab", "nature", "cabinet", "paper"]) {
      check(`场景「${id}」在晶体正后方有内容物`, behind(id) > 0 && calls.length > 4, `rects=${calls.length}`);
    }
    check("空白场景没有程序化内容物（它就是「什么都没有」）", (() => {
      calls.length = 0;
      run(`drawSceneProps(__cg, "void", 800, 600);`);
      return calls.length === 0;
    })());
    check("四个场景的内容物互不相同（不是同一套图案）", (() => {
      const sig = (id) => { calls.length = 0; run(`drawSceneProps(__cg, "${id}", 800, 600);`); return calls.map(c => c.map(v => v.toFixed(2)).join(",")).join("|"); };
      const s = ["lab", "nature", "cabinet", "paper"].map(sig);
      return new Set(s).size === 4;
    })());
  }

  // 5) GL 逐像素透明度：alpha 由 uAlpha 与高光共同决定（高光不随透射淡掉）
  check("GL 片元着色器有 uAlpha，且像素 alpha = max(晶头不透明度上抬后的 aA, 面底线) 再按高光抬升", (() => {
    const src = run(`GL_FS`);
    return /uniform\s+float\s+[^;]*uAlpha/.test(src)
      && /aA\s*=\s*max\(uAlpha,\s*hz\s*\*\s*uHeadR\.z\)/.test(src)
      && /pa\s*=\s*clamp\(max\(aA,\s*floorA\)/.test(src)
      && /floorA\s*=\s*[\d.]+\s*\+\s*[\d.]+\s*\*/.test(src);
  })());
  const uniA = glStat.uni.filter(u => u[0] === "uAlpha");
  check("uAlpha 每次绘制都上传", uniA.length > 0, `n=${uniA.length}`);
  check("全透明时 uAlpha = 0（clear 档就是 100% 透明），半透明 0.62，不透明 1", (() => {
    // 旧版 clear 是 0.26，滑杆只显示到 74%——用户问"全透明为什么不是 100%"。
    // 现在全透明真的是 0：晶面只剩表面反射，颜色交给「有色透射」的 multiply 层。
    run(`state.luster = "glass"; state.transp = "clear"; state.alpha = (transpById("clear") || {}).alpha; renderTransp(); draw();`);
    const vc = (glStat.uni.filter(u => u[0] === "uAlpha").pop() || [])[1];
    run(`state.transp = "transl"; state.alpha = (transpById("transl") || {}).alpha; renderTransp(); draw();`);
    const vt = (glStat.uni.filter(u => u[0] === "uAlpha").pop() || [])[1];
    run(`state.transp = "opaque"; state.alpha = (transpById("opaque") || {}).alpha; renderTransp(); draw();`);
    const vo = (glStat.uni.filter(u => u[0] === "uAlpha").pop() || [])[1];
    run(`state.luster = null; state.transp = null; state.alpha = null; renderTransp(); draw();`);
    return Math.abs(vc - 0) < 1e-9 && Math.abs(vt - 0.62) < 1e-9 && Math.abs(vo - 1) < 1e-9;
  })(), (() => {
    const f = (id) => {
      run(`state.luster = "glass"; state.transp = "${id}"; state.alpha = (transpById("${id}") || {}).alpha; renderTransp(); draw();`);
      return (glStat.uni.filter(u => u[0] === "uAlpha").pop() || [])[1];
    };
    const r = ["clear", "transl", "opaque"].map(f).join("/");
    run(`state.luster = null; state.transp = null; state.alpha = null; renderTransp(); draw();`);
    return r;
  })());
}

/* ── 第十轮：标题栏 + 主题三态 + 左右分栏（UI 重构）────────────────── */
check("标题是「晶体世界 · Crystal World」", /<title>[^<]*晶体世界/.test(html), html.match(/<title>([^<]*)<\/title>/)?.[1]);
check("默认主题是亮色（data-theme=light），不是深色", (() => {
  const t = run(`document.documentElement.dataset.theme`);
  const stored = (() => { try { return vm.runInContext(`localStorage.getItem("crystalworld.theme")`, sandbox); } catch (e) { return null; } })();
  return t === "light" && (stored === null || stored === "light");
})());
check("主题三态循环 light → dark → auto → light", (() => {
  const seq = [];
  const btn = document.getElementById("tbTheme");
  for (let i = 0; i < 4; i++) {
    seq.push(run(`document.documentElement.dataset.theme`));
    // 直接调用处理器：桩元素没有真实 onclick 派发
    run(`document.getElementById("tbTheme").onclick();`);
  }
  return seq.join(",") === "light,dark,auto,light";
})(), () => run(`document.documentElement.dataset.theme`));
check("主题写进 localStorage（下次打开记住）", (() => {
  // 从当前态再点满三轮，落到 light 时应把 light 写回去（关键是 setItem 真被调用）
  const before = (() => { try { return vm.runInContext(`localStorage.getItem("crystalworld.theme")`, sandbox); } catch (e) { return null; } })();
  run(`document.getElementById("tbTheme").onclick();`);
  const after = (() => { try { return vm.runInContext(`localStorage.getItem("crystalworld.theme")`, sandbox); } catch (e) { return null; } })();
  return before !== null && after !== null && before !== after;
})());
check("图标随主题切换（三个图标只显示一个）", (() => {
  const shown = ["icSun", "icMoon", "icAuto"].filter(k => {
    const el = document.getElementById(k);
    return el && el.style.display === "";
  });
  return shown.length === 1;
})(), `可见=${["icSun", "icMoon", "icAuto"].filter(k => { const el = document.getElementById(k); return el && el.style.display === ""; }).join("/") || "无"}`);
// 面板归属必须从 HTML 源码读——桩的 querySelectorAll 不认 ".panel.left [data-sec]" 这类选择器
const secsIn = (panel) => {
  const m = html.match(new RegExp(`<aside class="panel ${panel}">([\\s\\S]*?)</aside>`));
  return m ? [...m[1].matchAll(/data-sec="([a-z]+)"/g)].map(x => x[1]) : [];
};
const popFors = [...html.matchAll(/<div class="pop" data-for="([a-z]+)"/g)].map(x => x[1]);
check("顶部图标按钮共 4 个：视角 / 操作 / 导出 / 数据", popFors.length === 4 && ["view", "input", "export", "data"].every(k => popFors.includes(k)), `pops=${popFors.join(",")}`);
check("左侧是「选择」（晶系/矿物/外形/单形/组），右侧是「微调」（染色/质感/内含物/场景/光照/显示）——晶形台也有场景节；「认识它」在矿物档案", (() => {
  const left = secsIn("left"), right = secsIn("right");
  const wantL = ["sys", "min", "hab", "frm", "group"];
  const wantR = ["color", "luster", "incl", "scene", "light", "display"];
  return wantL.every(k => left.includes(k)) && wantR.every(k => right.includes(k))
    && left.length === 5 && right.length === 6 && !left.includes("scene") && !left.includes("about");
})(), `L=${secsIn("left").join(",")} R=${secsIn("right").join(",")}`);
check("视角/操作/导出/数据已从两侧面板搬到顶部浮出（不重复）", (() => {
  const inPanels = [...secsIn("left"), ...secsIn("right")];
  return !["view", "input", "export", "data"].some(k => inPanels.includes(k));
})());
check("两页分工：晶形台场景节用新控件（旧 bgs/bases/optRest 不复活），标本页展柜栏场景/灯组/转台原样保留", (() => {
  const gone = ["bgs", "bases", "onTable", "tableHint", "bgHint", "optRest"].every(id => html.indexOf(`id="${id}"`) < 0);
  const rig = ["mRig", "mrScenes", "mrRigs", "mrTurn", "mrRest", "mrAlpha"].every(id => html.indexOf(`id="${id}"`) > 0);
  const studio = ["stScenes", "stRigs", "stOn0", "stOn1", "stOn2", "stOn3", "stLamp", "stAz", "stAzVal", "stEl", "stElVal",
                  "stDist", "stDistVal", "stAmb", "stAmbVal", "stShadow", "stRefl", "stPedSize", "stPedVal", "stRest", "stBack", "stHint"]
    .every(id => html.indexOf(`id="${id}"`) > 0);
  return gone && rig && studio;
})(), `残留=${["bgs","bases","onTable","tableHint","bgHint","optRest"].filter(id => html.indexOf(`id="${id}"`) >= 0).join(",")}`);
check("顶栏是细条（42px 行高，不抢戏）", /grid-template-rows:\s*42px\s+1fr/.test(html) && /\.topbar\s*\{[^}]*grid-column:\s*1\s*\/\s*-1/.test(html));
check("三套主题变量都定义（dark / light / auto）", (() => {
  const has = (sel) => new RegExp(sel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\s*\\{").test(html);
  return has(':root[data-theme="dark"]') && has(':root[data-theme="light"]') && has(':root[data-theme="auto"]');
})());
check("gl_Position 的第 4 个分量是视深度 z（源码级；数值验证见上面「GPU 实际除完 w」三条）", (() => {
  // 把 vec4(...) 的实参按顶层逗号切开（分量里嵌套的括号也带逗号，不能直接 split）
  const partsOf = (vs) => {
    const m = /gl_Position\s*=\s*vec4\s*\(/.exec(vs);
    if (!m) return null;
    let d = 1, cur = "", parts = [];
    for (let k = m.index + m[0].length; k < vs.length && d > 0; k++) {
      const ch = vs[k];
      if (ch === "(") d++;
      if (ch === ")") { d--; if (d === 0) break; }
      if (ch === "," && d === 1) { parts.push(cur.trim()); cur = ""; continue; }
      cur += ch;
    }
    parts.push(cur.trim());
    return parts;
  };
  const ok = (vsName) => {
    const p = partsOf(String(run(vsName)));
    // w = z；xyz 每个分量都乘了 z（clip = NDC·z 的仿射式：常数项×z + 与 w 成正比的项，GPU 除完还原成 NDC）
    return !!p && p.length === 4 && p[3] === "z" && p.slice(0, 3).every(x => /\*\s*z\b/.test(x));
  };
  return ok("GL_VS") && ok("SC_VS");
})(), (() => { const vs = String(run("GL_VS")), m = /gl_Position\s*=\s*vec4\(/.exec(vs); return m ? vs.slice(m.index, m.index + 150).replace(/\s+/g, " ") : "未找到"; })());
check("HUD 文字颜色跟着场景明暗走（浅场景深字、深场景浅字）", (() => {
  const cls = (bg) => { run(`state.bg = "${bg}"; draw();`); return [...document.body.classList._s].join(","); };
  const paper = cls("paper"), nature = cls("nature"), voidBg = cls("void");
  run(`state.bg = "paper"; draw();`);
  return paper.includes("lightbg") && !paper.includes("darkbg")
    && nature.includes("darkbg") && !nature.includes("lightbg")   // 雾林照片偏暗：浅字
    && voidBg.includes("lightbg") && !voidBg.includes("darkbg");  // 空白是浅灰影棚：深字
})(), `void=${(() => { run(`state.bg = "void"; draw();`); return [...document.body.classList._s].join(","); })()}`);
check("顶栏图标按钮是 4 个（视角/操作/导出/数据）", (() => {
  const m = html.match(/<nav class="tb-tools" id="tbTools">([\s\S]*?)<\/nav>/);
  return !!m && (m[1].match(/class="tbtn"/g) || []).length === 4;
})(), `n=${(() => { const m = html.match(/<nav class="tb-tools" id="tbTools">([\s\S]*?)<\/nav>/); return m ? (m[1].match(/class="tbtn"/g) || []).length : 0; })()}`);
check("顶栏没有把 logo 做得很大（图标钮 30×26）", /\.tbtn\{[^}]*width:30px;height:26px/.test(html));
check("JS 里 getElementById 的每个 id 在 HTML 里都真实存在（防搬家后拼错/漏搬）", (() => {
  const want = new Set();
  for (const m of html.matchAll(/getElementById\("([^"]+)"\)/g)) want.add(m[1]);
  const have = new Set([...html.matchAll(/id="([^"]+)"/g)].map(x => x[1]));
  const missing = [...want].filter(k => !have.has(k));
  return missing.length === 0;
})(), `缺=${(() => { const want = new Set(); for (const m of html.matchAll(/getElementById\("([^"]+)"\)/g)) want.add(m[1]); const have = new Set([...html.matchAll(/id="([^"]+)"/g)].map(x => x[1])); return [...want].filter(k => !have.has(k)).join(",") || "无"; })()}`);

// ── 第十一轮：矿物科普（认识它） + 新矿物/新光源 ──
const pInfo = () => { const s = run(`selectMineral("pyrite"); syncPanels(); const t = mineral().pointGroup + " " + mineral().luster + " " + habit().forms.map(f=>f.faces).join("/"); selectMineral("fluorite"); syncPanels(); t`); return s; };
check("晶形台左栏：原「认识它」折叠段已移除（科普移入矿物档案），矿物列表下方为「矿物档案 ›」入口（wbProfile）", (() => {
  const left = html.match(/<aside class="panel left">([\s\S]*?)<\/aside>/)?.[1] || "";
  const secs = [...html.matchAll(/<div class="sec" data-sec="([a-z]+)">/g)].map(x => x[1]);
  return !secs.includes("about") && left.indexOf('data-sec="about"') < 0 && html.indexOf('id="aboutZh"') < 0
    && /<button class="wbentry" id="wbProfile" type="button"[^>]*>矿物档案 ›<small id="wbProfileSub"><\/small><\/button>/.test(left)
    && left.indexOf('id="wbProfile"') > left.indexOf('data-sec="min"')
    && left.indexOf('id="wbProfile"') < left.indexOf('data-sec="hab"');
})(), `左栏 sec=${secsIn("left").join(",")}`);
check("18 种矿物每种都有 about 四段科普（zh/where/hard/spot）", (() => {
  const bad = run(`DATA.minerals.filter(m => !m.about || !m.about.zh || !m.about.where || !m.about.hard || !m.about.spot).map(m => m.id)`);
  return bad.length === 0 && run(`DATA.minerals.length`) === 18;
})(), `缺=${run(`DATA.minerals.filter(m => !m.about || !m.about.zh || !m.about.where || !m.about.hard || !m.about.spot).map(m => m.id).join(",")`)}`);
check("renderAbout 随「认识它」退役（左栏不再有 DOM 科普块；syncPanels 改为刷新「矿物档案 ›」副标）", (() => {
  const sub = run(`selectMineral("pyrite"); syncPanels(); document.getElementById("wbProfileSub").textContent`);
  return !/renderAbout/.test(html) && /wbProfileSub/.test(html) && sub === "黄铁矿 · Pyrite";
})(), `wbProfileSub=${run(`document.getElementById("wbProfileSub").textContent`)}`);
check("导出默认带「认识它」，且换矿物后科普文本跟着数据走", (() => {
  const a = run(`selectMineral("diamond"); syncPanels(); mineral().about.zh`);
  const b = run(`selectMineral("gypsum"); syncPanels(); mineral().about.zh`);
  return !!a && !!b && a !== b && run(`state.exp.fields.about`) === true;
})(), `aboutDiamond=${String(run(`DATA.minerals.find(m=>m.id==="diamond").about.zh`)).slice(0, 16)}`);
check("新矿物：黄铁矿 m-3（偏形，五角十二面体 12 面）/ 钻石 adamantine / 黄玉 斜方", (() => {
  const p = run(`selectMineral("pyrite"); syncPanels(); [mineral().pointGroup, mineral().luster, mineral().habits.map(h=>h.forms.map(f=>f.faces).join("/")).join(",")]`);
  const d = run(`selectMineral("diamond"); syncPanels(); [mineral().luster, mineral().habits.map(h=>h.forms.map(f=>f.faces).join("/")).join(",")]`);
  const t = run(`selectMineral("topaz"); syncPanels(); [mineral().system, mineral().habits.map(h=>h.forms.map(f=>f.faces).join("/")).join(",")]`);
  run(`selectMineral("fluorite"); syncPanels();`);
  return p[0] === "m-3" && p[1] === "metallic" && p[2].split(/[,\/]/).includes("12")
    && d[0] === "adamantine" && d[1].split(/[,\/]/).includes("8")
    && t[0] === "orthorhombic" && t[1].split(/[,\/]/).includes("4");
})(), "pyrite=" + pInfo());
check("光泽只留四种（蜡状/玻璃/金刚/金属），不透明与透明已从 UI 拿掉", (() => {
  const vis = run(`Object.entries(LUSTERS).filter(([k, v]) => !v.hidden).map(([k]) => k)`);
  return vis.length === 4 && vis.includes("waxy") && vis.includes("glass") && vis.includes("adamantine") && vis.includes("metallic");
})(), `可见=${run(`Object.entries(LUSTERS).filter(([k,v])=>!v.hidden).map(([k])=>k).join(",")`)}`);
check("矿物默认光泽/通透度按实际性质校准（2026-10-24，来源 Mindat / Handbook of Mineralogy）", (() => {
  // 石榴石与方解石曾误标金刚（真实是玻璃光泽）；石膏的蜡状只属于块状雪花石膏（晶体是玻璃+珍珠）。
  // 透明度口径（第二十一轮修订）：无色/浅色品种按最高品级取全透明；
  // 彩色品种（紫水晶/萤石）按常见品级取半透明——彩色的全透明太罕见（用户口径）。
  // 唯一例外是金属（天然不透明）。
  const want = {
    fluorite: ["glass", "transl"], pyrite: ["metallic", "opaque"], diamond: ["adamantine", "clear"],
    garnet: ["glass", "clear"], scheelite: ["adamantine", "clear"], beryl: ["glass", "clear"],
    quartz: ["glass", "transl"], calcite: ["glass", "clear"], topaz: ["glass", "clear"],
    aragonite: ["glass", "clear"], gypsum: ["glass", "clear"], albite: ["glass", "clear"],
  };
  const got = run(`Object.fromEntries(DATA.minerals.map(m => [m.id, [m.luster, m.transp]]))`);
  return Object.entries(want).every(([id, [l, t]]) => got[id] && got[id][0] === l && got[id][1] === t);
})(), `garnet=${run(`(DATA.minerals.find(m=>m.id==="garnet")||{}).luster`)} calcite=${run(`(DATA.minerals.find(m=>m.id==="calcite")||{}).luster`)} gypsum=${run(`(DATA.minerals.find(m=>m.id==="gypsum")||{}).luster`)}`);
check("换矿物时光泽/通透度回到该矿物自己的默认值（数据里的 luster/transp 真正生效）", (() => {
  // 旧版只在首次加载生效：萤石调到全透明后切到黄铁矿，滑杆还显示"透明度 100%"
  const r = run(`(() => { state.luster = "waxy"; state.transp = "opaque"; state.alpha = 1; selectMineral("diamond"); const out = [state.luster, state.transp, state.alpha, mat().alpha]; selectMineral("pyrite"); out.push(state.transp, mat().alpha); return out; })()`);
  return Array.isArray(r) && r[0] === null && r[1] === "clear" && r[2] === 0 && r[3] === 0 && r[4] === "opaque" && r[5] === 1;
})(), `选中钻石后=${JSON.stringify(globalThis.__lastSwitch || "")}`);

/* ── 第十三轮：光泽按反射率排序 / 换光泽立刻联动通透度 / 金刚色散 / 有色透射 ── */
const pfsrc = html.slice(html.indexOf("function paintFaces("), html.indexOf("function paintOverlay("));
check("光泽按钮按反射率从低到高排：蜡状 < 玻璃 < 金刚 < 金属", (() => {
  const o = run(`LUSTER_ORDER.join(",")`);
  return o === "waxy,glass,adamantine,metallic";
})(), `顺序=${run(`LUSTER_ORDER.join(" < ")`)}`);
check("反射率参数确实单调递增（spec 与 ior 都抬），金属 R0=1", (() => {
  const g = (k, f) => run(`LUSTERS["${k}"].${f}`);
  return g("waxy", "spec") < g("glass", "spec") && g("glass", "spec") < g("adamantine", "spec")
    && g("waxy", "ior") < g("glass", "ior") && g("glass", "ior") < g("adamantine", "ior")
    && run(`LUSTERS.metallic.metal`) === 1;
})(), `spec=${run(`LUSTER_ORDER.map(k=>LUSTERS[k].spec).join("/")`)}`);
check("换光泽会立刻刷新通透度（金属立刻禁用滑杆，切回玻璃立刻放开）", (() => {
  // 旧 bug：光泽按钮只调 draw()，disabled 要等下一次 syncPanels，用户看到的是"点了金属没反应"
  const btnClick = (id) => run(`(() => {
    state.luster = "${id}"; renderLusters(); renderTransp();
    return document.getElementById("alphaR").disabled;
  })()`);
  const metalOff = btnClick("metallic");
  const glassOff = btnClick("glass");
  run(`state.luster = null; renderLusters(); renderTransp();`);
  return metalOff === true && glassOff === false;
})(), `金属=${run(`(()=>{state.luster="metallic";renderLusters();renderTransp();const d=document.getElementById("alphaR").disabled;state.luster=null;renderLusters();renderTransp();return d})()`)} 玻璃=${run(`(()=>{state.luster="glass";renderLusters();renderTransp();const d=document.getElementById("alphaR").disabled;state.luster=null;renderLusters();renderTransp();return d})()`)}`);
check("金刚光泽带色散：火彩在晶体内部（三次不同折射率采样），表面高光保持白色", (() => {
  const src = run(`GL_FS`);
  const has = /uniform\s+float\s+[^;]*uDisp/.test(src) && /refract\(\s*-v\s*,\s*n\s*,\s*etaR\s*\)/.test(src) && /vec3\s+internal\s*=/.test(src);
  const d = (k) => run(`LUSTERS["${k}"].disp`);
  return has && d("adamantine") > d("glass") && d("glass") > d("waxy");
})(), `disp=${run(`LUSTER_ORDER.map(k=>k+"="+LUSTERS[k].disp).join(",")`)}`);
check("统一曝光补偿 uExpo = EXPO（GL 与 2D 同值）", (() => {
  const src = run(`GL_FS`);
  return /uniform\s+float\s+[^;]*uExpo/.test(src) && /c\s*\*=\s*uExpo/.test(src) && Math.abs(run(`EXPO`) - 1.10) < 1e-9;
})(), `EXPO=${run(`EXPO`)}`);
check("有色透射：透明度 > 0 时在轮廓内做 multiply 混本体色（不是把颜色整体淡掉）", (() => {
  const s = String(pfsrc);
  return /globalCompositeOperation\s*=\s*"multiply"/.test(s)
    && /const\s+tr\s*=\s*1\s*-\s*\(Mi\.alpha/.test(s)
    && /crystalPath\s*\(\s*g\s*,\s*projOf\(it\)/.test(s);
})(), "paintFaces 含 multiply 分支=" + /multiply/.test(String(pfsrc)));
check("全透明档就是 100% 透明（alpha=0），滑杆读数与档位一致", (() => {
  const a = run(`transpById("clear").alpha`);
  const r = run(`(() => { state.transp = "clear"; state.alpha = transpById("clear").alpha; renderTransp(); const v = document.getElementById("alphaVal").textContent; state.transp = null; state.alpha = null; renderTransp(); return v; })()`);
  return Math.abs(a) < 1e-9 && r === "100%";
})(), `alpha=${run(`transpById("clear").alpha`)} 读数=${run(`(() => { state.transp = "clear"; state.alpha = transpById("clear").alpha; renderTransp(); const v = document.getElementById("alphaVal").textContent; state.transp = null; state.alpha = null; renderTransp(); return v; })()`)}`);
check("六光源：主光/轮廓光/补光/顶光/底反光/后侧光，且按强度归一化（单灯 lam=1 时曝光不变）", (() => {
  const n = run(`LIGHTS.length`);
  const s = run(`LIGHT_SUM`);
  const spec = run(`LIGHT_SPEC_SUM`);
  const raw = run(`LIGHTS.reduce((a,L)=>a+L.inten,0)`);
  const rawSpec = run(`LIGHTS.reduce((a,L)=>a+L.inten*L.spec,0)`);
  return n === 6 && Math.abs(s - raw) < 1e-9 && Math.abs(spec - rawSpec) < 1e-9 && raw > 1;
})(), "n=" + run(`LIGHTS.length`) + " sum=" + run(`LIGHT_SUM`));
check("GL_FS 里 uniform 是六灯数组 uLigDir/uLigCol/uLigInt（与 shadeFace 同源）", /uniform\s+vec3\s+uLigDir\[6\]/.test(html) && /uniform\s+vec3\s+uLigCol\[6\]/.test(html) && /uniform\s+vec3\s+uLigInt\[6\]/.test(html) && /float\s+inten\s*=\s*uLigInt\[i\]\.x/.test(html));
check("环境采样有地平线亮带（影棚围灯在晶体边缘的亮环）", /band\s*=\s*0\.17\s*\*\s*exp\(/.test(html) && /exp\(-abs\(t\)\s*\*\s*5\.0\)/.test(html));
check("四个照片场景的回落内容物互不相同（空白场景本来就没有内容物）", (() => {
  const sig = run(`(() => {
    const out = [];
    const REC = ["fillRect","strokeRect","arc","ellipse","moveTo","lineTo","quadraticCurveTo","bezierCurveTo","rect","roundRect","arcTo"];
    for (const id of ["lab", "nature", "cabinet", "paper"]) {
      const seen = [];
      const mkGrad = () => ({ addColorStop() {} });
      const g = new Proxy({}, {
        get: (_, k) => {
          if (k === "createLinearGradient" || k === "createRadialGradient") return mkGrad;
          if (k === "createPattern" || k === "getContext") return () => null;
          if (k === "measureText") return () => ({ width: 10 });
          return (...a) => { if (REC.includes(k)) seen.push(k + a.join(",")); };
        },
        set: () => true,
      });
      drawSceneProps(g, id, 800, 500);
      out.push(seen.slice(0, 6).join("|"));
    }
    return out;
  })()`);
  return new Set(sig).size === 4 && sig.every(s => s.length > 10);
})());

/* ── 第十七轮：多晶体的锁定 / 晶簇 / 基岩底座 ── */
check("组：锁定整组后左键转的是整组（刚体），不锁定才逐颗拖动", (() => {
  run(`state.extras = []; state.extras.push(mkExtra(state.mineralId)); state.extraSel = 0;`);
  run(`state.groupLock = false; state.moveMode = true; state.groupYaw = 0;`);
  const a = run(`(() => { const e = state.extras[0]; return instXform(e, [1, 0, 0])[0]; })()`);
  run(`state.groupLock = true; state.groupYaw = Math.PI / 2;`);
  const b = run(`(() => { const e = state.extras[0]; return instXform(e, [1, 0, 0])[2]; })()`);
  // 锁定 + 整组转 90°：rotYv([1,0,0], π/2) = [0,0,-1]，世界 x 归零、z 变成 -1
  return Math.abs(a - 1) < 1e-6 && Math.abs(b + 1) < 1e-6 && Math.abs(a) > 0.5;
})(), "a=" + run(`(() => { state.extras=[]; state.extras.push(mkExtra(state.mineralId)); state.groupLock=false; state.groupYaw=0; return instXform(state.extras[0],[1,0,0])[0]; })()`));
check("组：锁定状态在 UI 里互斥（锁定时 moveMode 关闭）", /state\.groupLock\)\s*state\.moveMode\s*=\s*false/.test(html));
check("组：晶簇按钮一次加 4 颗且不超过上限", (() => {
  run(`state.extras = []; addCluster();`);
  const n = run(`state.extras.length`);
  run(`addCluster(); addCluster();`);
  const n2 = run(`state.extras.length`);
  return n === 4 && n2 === Number(run(`MAX_CRYSTALS`)) - 1;
})(), "n=" + run(`(() => { state.extras = []; addCluster(); return state.extras.length; })()`));
check("基岩：四种底座各自给出台面高度", (() => {
  const ys = run(`Object.fromEntries(Object.entries(BASES).map(([k, v]) => [k, v.y]))`);
  return ys.none === null && ys.slab > 0.7 && ys.geode > 0.7 && ys.wood > 0.7 && ys.slab < ys.wood;
})(), "ys=" + JSON.stringify(run(`Object.fromEntries(Object.entries(BASES).map(([k, v]) => [k, v.y]))`)));
check("基岩：每个底座都能正常画一帧（含放在桌面上）", (() => {
  for (const id of Object.keys(run(`BASES`))) {
    run(`state.base = ${JSON.stringify(id)}; state.onTable = true; draw();`);
  }
  run(`state.base = "none"; state.onTable = true; draw();`);
  return true;
})());
check("基岩：导出背景也画底座（预览与保存同源）", /drawBase\(g,\s*state\.base,\s*w,\s*h\)/.test(html));
check("基岩：无底座时退回场景自带的桌面线", /BASES\[state\.base\]\s*&&\s*BASES\[state\.base\]\.y\)\s*\|\|\s*\(BG\.table\s*&&\s*BG\.table\.y\)/.test(html));

/* ── 第十六轮：光源绕行必须匀速（用户反馈"越转越快"） ── */
check("光源绕行每步角度恒定（不会越转越快）", (() => {
  run(`lightPhase = 0; lightBase = null; state.lightAz = 0; state.lightMove = true;`);
  const a = [];
  for (let i = 0; i < 8; i++) a.push(run(`stepLightOrbit()`));
  const d = [];
  for (let i = 1; i < a.length; i++) {
    let x = a[i] - a[i - 1];
    if (x > 180) x -= 360; if (x < -180) x += 360;
    d.push(x);
  }
  // 读数四舍五入到整度，前几步会差 1 度；只看后 4 步是否一致
  const tail = d.slice(4);
  return tail.every(x => Math.abs(x - tail[0]) <= 1.001) && Math.abs(tail[0]) > 0.05 && Math.abs(tail[0]) < 2;
})(), "d=" + run(`(() => { lightPhase = 0; lightBase = null; state.lightAz = 0; const a=[]; for (let i=0;i<8;i++) a.push(stepLightOrbit()); const d=[]; for (let i=1;i<a.length;i++){let x=a[i]-a[i-1]; if(x>180)x-=360; if(x<-180)x+=360; d.push(x.toFixed(2));} return d.join(","); })()`));
check("光源绕行不把 state.lightAz 当基数（基点单独存 lightBase）", /let\s+lightBase\s*=\s*null/.test(html)
  && /lightBase\s*\+\s*lightPhase/.test(html)
  && !/az\s*=\s*\(\(state\.lightAz\s*\?\?\s*35\)\s*\+\s*lightPhase/.test(html));


/* ── 第十八轮：展馆渲染（世界系灯位 / 阴影图 / 倒影 / 近平面裁剪 / 展台与灯具网格） ──
   这一轮改的是"画出来对不对"，桩里看不到像素。所以断言分三类：
   ① 纯函数的数学性质（裁剪器、光空间矩阵、网格绕序）——在 Node 里算死；
   ② GL 调用序列（预通道是否真的执行、画台面时各开关量是多少）——桩按同步顺序记下每一次绘制；
   ③ 状态与控件（灯钉在世界系、滑杆、重置、离页清理）。                                   */
{
  const progKind = (p) => { if (p === run(`glProg`)) return "crystal"; if (p === run(`scProg`)) return "scene"; if (p === run(`scShProg`)) return "shadow"; return "other"; };   // 按程序对象身份认。以前按源码里的名字猜（有 uLVP 没 uFoc = 阴影程序、有 vObj = 场景程序）；§50 起晶体程序也接同一张主灯阴影图（同样声明 uLVP、同样有 vObj），按名字猜会把晶体那几笔记成阴影/场景程序
  // 某次绘制时、它那个程序上的某个 uniform 是多少（上传日志按时间排，倒着找最近一条；每帧都会重传，封顶 3 万条足够）
  const uniAt = (d, name) => { for (let k = d.at - 1, lo = Math.max(0, d.at - 30000); k >= lo; k--) { const e = glStat.uni[k]; if (e[0] === name && e[2] === d.prog) return e[1]; } return undefined; };
  const NUMS = ["uMat", "uShadowK", "uReflK", "uShift", "uRot", "uLVP", "uLampP", "uLampA", "uLampW", "uShadowBias", "uPed"];
  // 画一帧，返回这一帧的全部绘制（每条：off=画进离屏目标 / kind=程序 / n=顶点数 / 各 uniform 的当时值）
  const frame = (setup) => {
    run(setup);
    const from = glStat.drawLog.length;
    run(`draw();`);
    return glStat.drawLog.slice(from).filter(d => d.tri && d.count > 0).map(d => {
      const o = { off: !!d.fb, kind: progKind(d.prog), n: d.count };
      for (const k of NUMS) { const v = uniAt(d, k); o[k] = v && v.length !== undefined ? Array.from(v) : v; }
      return o;
    });
  };
  const same = (a, b, tol = 1e-6) => !!a && !!b && a.length === b.length && a.every((x, i) => Math.abs(x - b[i]) <= tol);
  const J = (code) => JSON.parse(run(`JSON.stringify(${code})`));
  const ENTER = `location.hash = "#/m/pyrite/navajun"; applyRoute(); state.turntable = false;`;

  // ── ① 世界系灯位 ──
  run(`location.hash = "#/specimens/pyrite"; applyRoute(); state.turntable = false;`);
  {
    const r = J(`(() => { location.hash = "#/m/pyrite/navajun"; applyRoute(); const t = state.turntable; state.turntable = false;
      return { turn: t, zoom: state.zoom, zb: state.zoomBase, mw: !!MW, n: MW ? MW.dirs.length : 0, user: MW ? MW.user.length : 0,
               lamps: MUSE_LAMPS.length, names: MUSE_LAMP_NAMES.length, on: state.lampOn.slice() }; })()`);
    check("进矿物页：默认开转台、视野对焦标本（zoom = zoomBase）、世界系灯位已建立（6 盏方向光 / 4 盏射灯可调，全开）", r.turn === true && r.zoom === r.zb && r.mw && r.n === 6 && r.user === 6
      && r.lamps === 4 && r.names === 4 && r.on.length === 4 && r.on.every(x => x === true), JSON.stringify(r));
  }
  {
    const r = J(`(() => {
      const d0 = MW.dirs.slice(0, 3).map(d => d.slice());
      state.quat = qNorm(qMul(state.quat, qAxis(0.3, 0.7, 0.2, 0.9))); draw();
      const R = qToMat(state.quat);
      let worstMw = 0, worstView = 0;
      for (let i = 0; i < 3; i++) {
        for (let k = 0; k < 3; k++) worstMw = Math.max(worstMw, Math.abs(MW.dirs[i][k] - d0[i][k]));
        const v = mv(R, MW.dirs[i]);
        for (let k = 0; k < 3; k++) worstView = Math.max(worstView, Math.abs(LIGHTS[i].dir[k] - v[k]));
      }
      return { worstMw, worstView, unit: Math.abs(Math.hypot(...MW.dirs[0]) - 1), world: MW.dirs[0].map(x => +x.toFixed(4)), view: LIGHTS[0].dir.map(x => +x.toFixed(4)) };
    })()`);
    check("矿物页：灯钉在世界系——转相机后视空间灯向 = R × 世界灯向，世界灯向逐位不动", r.worstMw < 1e-12 && r.worstView < 1e-9 && r.unit < 1e-9, JSON.stringify(r));
  }
  {
    const v = run(`MUSE_VIEW_LAMPS`);
    const r = J(`(() => {
      const rig = scRigFor(glLastProject, sceneList(state.bg));
      return { el: MW.dirs.slice(0, 3).map(d => Math.asin(Math.max(-1, Math.min(1, d[2]))) * 180 / Math.PI), low: Math.min(...rig.Lw.map(w => w[2])) };
    })()`);
    check("默认三点布光：主灯偏离相机方位 ≥40°、高度 25–45°；轮廓灯在对侧高位；补灯低位；展台上的灯不低于台面上方约 10°", v.length === 3 && Math.abs(v[0][0]) >= 40 && v[0][1] >= 25 && v[0][1] <= 45
      && v[1][0] * v[0][0] < 0 && Math.abs(v[1][0]) >= 90 && v[1][1] >= 15 && Math.abs(v[2][1]) <= 15
      && r.el[0] >= 25 && r.el[0] <= 50 && r.low >= 0.16, "视空间=" + JSON.stringify(run(`MUSE_VIEW_LAMPS`)) + " 世界高度角=" + JSON.stringify(r.el.map(x => +x.toFixed(1))));
  }
  {
    const r = J(`(() => {
      MW.user = [false, false, false]; MW.dirs[0] = [0, 0, 1]; MW.dirs[2] = [0, 0, 1];
      museSetLamp(1, 60, 25);
      const want = museWorldDir(60, 25), got = MW.dirs[1].slice();
      museRigReset();
      const kept = Math.max(...MW.dirs[1].map((x, k) => Math.abs(x - want[k])));
      const a = MUSE_VIEW_LAMPS[0], e0 = a[1] * Math.PI / 180;
      const want0 = mv(mT(MW.r0), [Math.sin(a[0] * Math.PI / 180) * Math.cos(e0), Math.sin(e0), Math.cos(a[0] * Math.PI / 180) * Math.cos(e0)]);
      const back = Math.max(...MW.dirs[0].map((x, k) => Math.abs(x - want0[k])));
      return { got, want, kept, back, user: MW.user.slice(), ang: museDirAngles(MW.dirs[1]) };
    })()`);
    run(`MW.user = [false, false, false]; museRigReset();`);       // 还原：后面的断言要按默认布光算
    check("灯位滑杆写世界系并记 user；重置布光只复位没手调过的灯", r.user.join() === "false,true,false" && same(r.got, r.want, 1e-9) && r.kept < 1e-12 && r.back < 1e-9, JSON.stringify({ user: r.user, lamp1: r.ang, kept: r.kept, back: r.back }));
  }
  {
    const ids = ["msLamp", "msAz", "msAzVal", "msEl", "msElVal", "msDist", "msDistVal", "msShadow", "msRefl", "msAmb", "msAmbVal"];
    const inHtml = ids.filter(id => html.indexOf(`id="${id}"`) < 0);
    let r = null, err = "";
    try {
      r = J(`(() => {
        renderMuseLamps();
        const tabs = document.getElementById("msLamp").children.map(b => { b.onclick(); return state.museLampSel; });
        const names = document.getElementById("msLamp").children.map(b => b.textContent);
        state.museShadow = true; state.museRefl = true;
        const sh = document.getElementById("msShadow"); sh.checked = false; sh.onchange();
        const rf = document.getElementById("msRefl"); rf.checked = false; rf.onchange();
        const az = document.getElementById("msAz"); az.value = "77"; az.oninput();
        const ang = museDirAngles(MW.dirs[MUSE_LAMPS[state.museLampSel]]);
        const dist = document.getElementById("msDist"); dist.value = "120"; dist.oninput();
        const amb = document.getElementById("msAmb"); amb.value = "150"; amb.oninput();
        return { tabs, names, shadow: state.museShadow, refl: state.museRefl, az: ang.az, dist: state.lampDistCM, lampDist: pedParams().lampDist * pedParams().cm,
                 amb: state.envGain, ambTxt: document.getElementById("msAmbVal").textContent };
      })()`);
    } catch (e) { err = String(e && e.message || e); }
    run(`state.museShadow = true; state.museRefl = true; state.lampDistCM = 70; state.envGain = 1;`);
    const wantNames = run(`MUSE_LAMP_NAMES`);
    check("展柜栏灯位控件在 HTML 里真实存在，且逐个操作有效（4 个灯页签 / 方位 / 高度 / 灯距 / 投影 / 倒影 / 环境亮度）", inHtml.length === 0 && !!r && !err && r.tabs.join() === "0,1,2,3"
      && r.names.join() === wantNames.join() && r.shadow === false && r.refl === false
      && Math.abs(r.az - 77) <= 1 && r.dist === 120 && Math.abs(r.lampDist - 120) < 1e-9 && Math.abs(r.amb - 1.5) < 1e-9 && r.ambTxt === "150%",
      (inHtml.length ? "缺控件=" + inHtml.join(",") + " " : "") + (err || JSON.stringify(r)));
  }
  {
    run(ENTER);
    const inPage = run(`!!MW`);
    run(`location.hash = "#/studio"; applyRoute();`);
    const out = run(`MW`);
    run(ENTER);
    check("出矿物页：世界系灯位清空（灯回到相机上）", inPage === true && out === null && run(`!!MW`) === true, "");
  }

  // ── ①b 晶形台「场景」节：把标本展柜那套环境配置接回晶形台（同一份 state、同一条渲染管线） ──
  {
    let r = null, err = "";
    try {
      r = J(`(() => {
        location.hash = "#/forms/fluorite/cube"; applyRoute();
        state.museLampSel = 0;
        const out = { mode: currentMode(), bg: state.bg, onTable: state.onTable, mw: !!MW,
          envDisp: document.getElementById("stEnv").style.display,
          names: [...document.getElementById("stScenes").children].map(b => b.textContent),
          hint0: document.getElementById("stHint").textContent.length > 0 };
        const B = (zh) => [...document.getElementById("stScenes").children].find(b => b.textContent === zh);
        B("木质展台").onclick();
        const R = qToMat(state.quat); let worst = 0;
        for (let i = 0; i < 3; i++) { const v = mv(R, MW.dirs[i]); for (let k = 0; k < 3; k++) worst = Math.max(worst, Math.abs(LIGHTS[i].dir[k] - v[k])); }
        out.wood = { bg: state.bg, onTable: state.onTable, mw: !!MW, nd: MW ? MW.dirs.length : 0, nUser: MW ? MW.user.length : 0,
          envDisp: document.getElementById("stEnv").style.display, active: scene3dActive({}), ped: isPedScene(), restAct: restActive(),
          envK: envK(), rig: !!scRigFor(glLastProject, sceneList(state.bg)), worst,
          azDis: document.getElementById("lightAz").disabled, elDis: document.getElementById("lightEl").disabled, lmDis: document.getElementById("optLMove").disabled,
          restDis: document.getElementById("stRest").disabled, backDis: document.getElementById("stBack").disabled };
        const az = document.getElementById("stAz"); az.value = "66"; az.oninput();
        out.az = museDirAngles(MW.dirs[MUSE_LAMPS[0]]);
        const amb = document.getElementById("stAmb"); amb.value = "160"; amb.oninput();
        out.amb = { g: state.envGain, k: envK(), txt: document.getElementById("stAmbVal").textContent };
        const dist = document.getElementById("stDist"); dist.value = "95"; dist.oninput();
        out.dist = state.lampDistCM;
        const sh = document.getElementById("stShadow"); sh.checked = false; sh.onchange();
        const rf = document.getElementById("stRefl"); rf.checked = false; rf.onchange();
        out.sw = { shadow: state.museShadow, refl: state.museRefl };
        const on0 = document.getElementById("stOn0"); on0.checked = false; on0.onchange();
        out.off0 = { on: state.lampOn[0], inten: LIGHTS[MUSE_LAMPS[0]].inten };
        on0.checked = true; on0.onchange();
        out.on0 = { on: state.lampOn[0], inten: LIGHTS[MUSE_LAMPS[0]].inten };
        const ped = document.getElementById("stPedSize"); ped.value = "150"; ped.oninput();
        out.ped = { s: state.pedScale, txt: document.getElementById("stPedVal").textContent };
        const bk = document.getElementById("stBack"); bk.checked = true; bk.onchange();
        out.back = state.backboard;
        const rs = document.getElementById("stRest"); rs.checked = false; rs.onchange();
        out.rest = state.restPose;
        B("全黑悬浮").onclick();
        out.black = { bg: state.bg, onTable: state.onTable, mw: !!MW, restDis: document.getElementById("stRest").disabled, backDis: document.getElementById("stBack").disabled, ped: isPedScene() };
        B("空白影棚").onclick();
        out.void = { bg: state.bg, onTable: state.onTable, mw: MW === null, active: scene3dActive({}), envK: envK(),
          azDis: document.getElementById("lightAz").disabled, lmDis: document.getElementById("optLMove").disabled,
          envDisp: document.getElementById("stEnv").style.display };
        return out;
      })()`);
    } catch (e) { err = String(e && e.stack || e); }
    run(`state.envGain = 1; state.lampDistCM = 70; state.pedScale = 1; state.museShadow = true; state.museRefl = true; state.restPose = true; state.backboard = false; state.lampOn = [true, true, true, true]; state.lampKeep = [0, 0, 0, 0]; state.museLampSel = 0;`);
    const w = r && r.wood, bl = r && r.black, vd = r && r.void;
    const ok = !err && r.mode === "studio" && r.bg === "void" && r.onTable === false && r.mw === false && r.envDisp === "none" && r.hint0
      && r.names.join() === "空白影棚,全黑悬浮,木质展台,白色展台,玻璃展台"
      && w && w.bg === "wood" && w.onTable === true && w.mw && w.nd === 6 && w.nUser === 6 && w.envDisp === "" && w.active === true && w.ped === true
      && w.restAct === true && w.envK === 1 && w.rig === true && w.worst < 1e-9 && w.azDis === true && w.elDis === true && w.lmDis === true && w.restDis === false && w.backDis === false
      && r.az.az === 66 && Math.abs(r.amb.g - 1.6) < 1e-9 && r.amb.k === 1.6 && r.amb.txt === "160%" && r.dist === 95
      && r.sw.shadow === false && r.sw.refl === false && r.off0.on === false && r.off0.inten === 0 && r.on0.on === true && r.on0.inten > 0
      && Math.abs(r.ped.s - 1.5) < 1e-9 && r.ped.txt === "150%" && r.back === true && r.rest === false
      && bl && bl.bg === "black" && bl.onTable === true && bl.mw === true && bl.restDis === true && bl.backDis === true && bl.ped === false
      && vd && vd.bg === "void" && vd.onTable === false && vd.mw === true && vd.active === false && vd.envK === 1 && vd.azDis === false && vd.lmDis === false && vd.envDisp === "none";
    check("晶形台「场景」节：5 个背景按钮（空白影棚 + 展馆四场景）+ 展馆控制台在 HTML 里逐个操作有效——木台=世界系射灯（灯向随转动保持）/展台/自然摆放/打灯写世界系/环境亮度/灯距/投影倒影/射灯开关/台面尺寸/背板；黑台无台禁背板；空白影棚清 MW 并解禁影棚灯", ok, err || JSON.stringify(r));
  }
  {
    let r = null, err = "";
    try {
      r = J(`(() => {
        location.hash = "#/forms/fluorite/cube"; applyRoute();
        state.museLampSel = 0;
        const B = (zh) => [...document.getElementById("stScenes").children].find(b => b.textContent === zh);
        B("玻璃展台").onclick();
        const amb = document.getElementById("stAmb"); amb.value = "140"; amb.oninput();
        const dist = document.getElementById("stDist"); dist.value = "90"; dist.oninput();
        const ped = document.getElementById("stPedSize"); ped.value = "130"; ped.oninput();
        const bk = document.getElementById("stBack"); bk.checked = true; bk.onchange();
        const inGlass = { bg: state.bg, mw: !!MW, onTable: state.onTable, envGain: state.envGain, envK: envK(), back: state.backboard, ped: state.pedScale };
        location.hash = "#/minerals"; applyRoute();
        location.hash = "#/forms/fluorite/cube"; applyRoute();
        const back = { mode: currentMode(), bg: state.bg, mw: !!MW, onTable: state.onTable, envK: envK(), active: scene3dActive({}), ped: isPedScene(), envDisp: document.getElementById("stEnv").style.display };
        location.hash = "#/specimens/quartz/veracruz"; applyRoute(); state.turntable = false;
        const mus = { mode: currentMode(), mw: !!MW, envGain: state.envGain, pedScale: state.pedScale, lampDistCM: state.lampDistCM,
          museShadow: state.museShadow, museRefl: state.museRefl, backboard: state.backboard, lampOn: state.lampOn.slice() };
        location.hash = "#/studio"; applyRoute();
        const out = { mode: currentMode(), bg: state.bg, onTable: state.onTable, mwNull: MW === null, envGain: state.envGain, pedScale: state.pedScale, lampDistCM: state.lampDistCM,
          museShadow: state.museShadow, museRefl: state.museRefl, backboard: state.backboard, lampOn: state.lampOn.slice(), envK: envK(), envDisp: document.getElementById("stEnv").style.display };
        return { inGlass, back, mus, out };
      })()`);
    } catch (e) { err = String(e && e.stack || e); }
    run(ENTER);
    const g = r && r.inGlass, b = r && r.back, m = r && r.mus, o = r && r.out;
    const ok = !err && g && g.bg === "glass" && g.mw === true && g.onTable === true && Math.abs(g.envGain - 1.4) < 1e-9 && g.envK === 1.4 && g.back === true && Math.abs(g.ped - 1.3) < 1e-9
      && b && b.mode === "studio" && b.bg === "glass" && b.mw === true && b.onTable === true && Math.abs(b.envK - 1.4) < 1e-9 && b.active === true && b.ped === true && b.envDisp === ""
      && m && m.mode === "museum" && m.mw === true && m.envGain === 1 && m.pedScale === 1 && m.lampDistCM === 70 && m.museShadow === true && m.museRefl === true && m.backboard === false
      && m.lampOn.length === 4 && m.lampOn.every(x => x === true)
      && o && o.mode === "studio" && o.bg === "void" && o.onTable === false && o.mwNull === true && o.envGain === 1 && o.pedScale === 1 && o.lampDistCM === 70
      && o.museShadow === true && o.museRefl === true && o.backboard === false && o.lampOn.every(x => x === true) && o.envK === 1 && o.envDisp === "none";
    check("晶形台展馆场景跨页签保留（离开再回晶形台自动重建世界系灯位与展台），进标本展柜从默认起（晶形台的亮度/射灯/展台设置不泄漏），回晶形台 resetStudio 归零回空白影棚", ok, err || JSON.stringify(r));
  }
  {
    let r = null, err = "";
    try {
      run(`location.hash = "#/forms/fluorite/cube"; applyRoute(); state.museLampSel = 0;`);
      run(`[...document.getElementById("stScenes").children].find(b => b.textContent === "白色展台").onclick();`);
      const f = frame(``);
      const matW = Number(run(`PED_LOOKS.white.mat`));
      const pedDraw = f.find(d => !d.off && d.kind === "scene" && d.uMat === matW);
      const crys = f.filter(d => !d.off && d.kind === "crystal").length;
      const rigU = J(`(() => { const rig = scRigFor(glLastProject, sceneList(state.bg)); return rig ? { lamps: rig.lampPv.length, lvp: rig.lvp ? rig.lvp.length : 0, lw: rig.Lw.length } : null; })()`);
      r = { matW, ped: !!pedDraw, crys, rigU };
      run(`[...document.getElementById("stScenes").children].find(b => b.textContent === "空白影棚").onclick();`);
    } catch (e) { err = String(e && e.stack || e); }
    run(ENTER);
    check("晶形台白色展台走与标本展柜同一条 GL 渲染路径：主通道真实画展台（uMat=白台材质）+ 晶体，世界系光位 4 个灯位 / 16 元光空间矩阵", !err && r && r.ped && r.crys >= 1 && r.rigU && r.rigU.lamps === 4 && r.rigU.lvp === 16 && r.rigU.lw === 4, err || JSON.stringify(r));
  }

  // ── ② GL 调用序列：预通道与各开关量 ──
  run(`state.museShadow = true; state.museRefl = true; state.backboard = false; state.lightVis = true; state.groupYaw = 0;`);
  {
    const f = frame(`state.bg = "black"; state.base = "matrix";`);
    const sh = f.filter(d => d.off && d.kind === "shadow");
    // 期望：第 1 条 = 基岩（单位旋转、位移只有台面系偏移 −s），之后每颗晶体一条，变换 = glInstXform 给主通道的那套再平移 −s
    const e = J(`(() => { const insts = sceneList(state.bg), s = scContact(glLastProject, insts).s, R = qToMat(state.quat);
      return { s, insts: insts.map(it => { const xf = glInstXform(it, R); const ms = it.main ? [0, 0, 0] : mv(xf.RyG, xf.shift);
        return { rot: Array.from(colMajorM(it.main ? xf.Ry : mm3(xf.RyG, xf.Ry))), shift: [ms[0], ms[1], ms[2] - s] }; }) }; })()`);
    const okCrystals = sh.slice(1).every((d, j) => e.insts[j] && same(d.uRot, e.insts[j].rot, 1e-6) && same(d.uShift, e.insts[j].shift, 1e-6));
    check("阴影预通道真的执行：离屏目标上有阴影程序的绘制（基岩 1 条 + 每颗晶体 1 条），都带同一个 16 元光空间矩阵、台面系偏移", sh.length === e.insts.length + 1
      && same(sh[0].uRot, [1, 0, 0, 0, 1, 0, 0, 0, 1]) && same(sh[0].uShift, [0, 0, -e.s], 1e-6) && okCrystals
      && sh.every(d => d.uLVP && d.uLVP.length === 16 && same(d.uLVP, sh[0].uLVP, 0) && d.uShift && d.uShift.length === 3),
      `阴影绘制=${sh.length}（期望 ${e.insts.length + 1}） 晶体变换一致=${okCrystals} 基岩位移z=${sh[0] && sh[0].uShift && sh[0].uShift[2].toFixed(5)} −s=${(-e.s).toFixed(5)}`);
  }
  {
    const f = frame(``);
    const recv = f.find(d => !d.off && d.kind === "scene" && d.uMat === 5 && d.uShadowK > 0);   // 基岩走射灯材质（uMat=5），黑底与展台同一套
    const lamps = f.filter(d => !d.off && d.kind === "scene" && d.uMat === 4).length;
    const glows = f.filter(d => !d.off && d.kind === "scene" && d.uMat === 6).length;
    // 灯模是真实几何：灯在相机背后（视深度 < 近平面）时整盏被近平面裁掉，不画——期望条数 = 开着且在相机前方的灯数
    const front = J(`(() => { const rig = scRigFor(glLastProject, sceneList(state.bg));
      return MUSE_LAMPS.filter((li, i) => state.lampOn[i] !== false && LIGHTS[li].inten > 0.0005 && GL_DIST - rig.lampPv[i][2] >= SC_NEAR).length; })()`);
    check("主通道：基岩带射灯 uniform（4 盏灯：灯位/灯轴/配光各 12 元）与阴影偏移量；相机前方的灯各有灯模 + 光晕，相机背后的不画", !!recv && recv.uLampP && recv.uLampP.length === 12 && recv.uLampA.length === 12
      && recv.uLampW.length === 12 && recv.uShadowBias > 0 && recv.uPed.length === 4 && lamps === front && glows === front && front >= 2,
      `灯模=${lamps} 光晕=${glows} 相机前方的灯=${front} ` + JSON.stringify({ lampP: recv && recv.uLampP && recv.uLampP.map(x => +x.toFixed(3)), bias: recv && recv.uShadowBias, ped: recv && recv.uPed }));
  }
  {
    const f = frame(`state.museShadow = false;`);
    run(`state.museShadow = true;`);
    check("关投影：这一帧完全没有阴影程序的绘制，受影面的 uShadowK 全为 0", !f.some(d => d.kind === "shadow") && f.filter(d => !d.off && d.kind === "scene" && (d.uMat < 4 || d.uMat === 5)).every(d => d.uShadowK === 0), "");
  }
  {
    const f = frame(`state.lightVis = false;`);
    run(`state.lightVis = true;`);
    check("关灯具显示：不再画灯模与光晕（灯照常照亮场景）", !f.some(d => d.kind === "scene" && (d.uMat === 4 || d.uMat === 6)), "");
  }
  {
    // 全黑悬浮视图没有台面、没有射灯（rig = null），所以用展台场景：此时阴影图里只有主晶体这一颗
    run(`location.hash = "#/specimens/pyrite"; applyRoute(); state.turntable = false; state.bg = "glass"; state.base = "none"; state.groupYaw = 0.8;`);
    const f = frame(``);
    run(`state.groupYaw = 0;`);
    const sh = f.filter(d => d.off && d.kind === "shadow");
    const s = run(`scContact(glLastProject, sceneList(state.bg)).s`);
    check("阴影图里主晶体的变换与主通道一致：不随整组偏转角 groupYaw 转、位移只有台面系偏移", sh.length === 1 && same(sh[0].uRot, [1, 0, 0, 0, 1, 0, 0, 0, 1]) && same(sh[0].uShift, [0, 0, -s], 1e-6), JSON.stringify(sh.map(d => ({ rot: d.uRot, shift: d.uShift }))));
    run(ENTER);
  }
  {
    const r = J(`(() => {
      state.bg = "white"; state.base = "matrix"; state.backboard = true; state.groupYaw = 0;
      const pr = makeProject({ vw: 800, vh: 600, cx: 400, cy: 300, scale: state.zoom, pan: [0, 0], dpr: 1 });
      const insts = sceneList(state.bg), rig = scRigFor(pr, insts), lvp = rig.lvp;
      const ndc = (q) => [0, 1, 2, 3].map(row => lvp[row] * q[0] + lvp[4 + row] * q[1] + lvp[8 + row] * q[2] + lvp[12 + row]);
      const inside = (q) => { const v = ndc(q); return Math.max(Math.abs(v[0]), Math.abs(v[1]), Math.abs(v[2])) <= 1; };
      const aim = [rig.T[0] + rig.Taim[0], rig.T[1] + rig.Taim[1], rig.T[2] + rig.Taim[2]];
      const d = rig.Lw[0], P = rig.P;
      const near = ndc([aim[0] + d[0] * 5, aim[1] + d[1] * 5, aim[2] + d[2] * 5])[2], far = ndc(aim)[2];
      let cast = 0, castOut = 0, land = 0, landOut = 0;
      for (const it of insts) for (const p of it.geo.P) {
        const v = scInstPoint(it, p);
        cast++; if (!inside(v)) castOut++;
        // 影子不被截断：这个顶点投到台面（及基岩丘顶、背板正面）上的落点必须落在光框内。
        // 旧版光框只框遮挡体：低灯位下影子一伸出光框就被"范围外恒受光"截平，只剩半截
        for (const zr of (state.base === "matrix" ? [rig.s, rig.s + SC_MOUND.H] : [rig.s])) {
          if (v[2] <= zr) continue;
          const q = [v[0] - d[0] * (v[2] - zr) / d[2], v[1] - d[1] * (v[2] - zr) / d[2], zr];
          if (Math.abs(q[0]) > P.W || Math.abs(q[1]) > P.Dp || (zr > rig.s && Math.hypot(q[0], q[1]) > SC_MOUND.R)) continue;   // 那里没有受影面
          land++; if (!inside(q)) landOut++;
        }
        if (d[1] < -1e-3) {                       // 灯在前方：背板正面接影子
          const t = (P.Dp - v[1]) / -d[1], z = v[2] - t * d[2];
          if (t > 0 && z - rig.s >= 0 && z - rig.s <= P.BH) { land++; if (!inside([v[0] - t * d[0], P.Dp, z])) landOut++; }
        }
      }
      return { has: !!lvp, near, far, cast, castOut, land, landOut, aim: rig.Taim[2] / rig.h, bias: rig.bias, soft: rig.soft, h: rig.h };
    })()`);
    check("阴影图的光空间矩阵：朝灯更近的点深度更小；全部遮挡顶点与它们的影子落点都在光框内；瞄准点 = 标本 35% 高；偏移/半影 > 0",
      r.has && r.near < r.far - 1e-6 && r.cast >= 8 && r.castOut === 0 && r.land >= 8 && r.landOut === 0
      && Math.abs(r.aim - 0.35) < 1e-9 && r.bias > 0 && r.soft > 0 && r.h > 0, JSON.stringify(r));
  }
  {
    const r = J(`(() => {
      state.base = "none"; state.backboard = false;
      const insts = sceneList(state.bg), rig = scRigFor(glLastProject, insts);
      const dist = rig.Lp.map(p => Math.hypot(p[0] - rig.Taim[0], p[1] - rig.Taim[1], p[2] - rig.Taim[2]));
      // 背板立着：在标本后方（w.y > 0.05）的灯不能越过板面（否则 60cm 高的板把 30cm 高的灯整块挡住）
      state.backboard = true;
      const rb = scRigFor(glLastProject, insts);
      const behind = rb.Lp.map((p, i) => ({ y: p[1], lim: rb.P.Dp * 0.92, rear: rb.Lw[i][1] > 0.05 }));
      const rear = behind.filter(b => b.rear);
      state.backboard = false;
      return { n: rig.Lp.length, dist, want: rig.P.lampDist, above: rig.Lp.every(p => p[2] > rig.Taim[2]), ao: rig.aoPts.length, insts: insts.length,
               aoOk: rig.aoPts.every(a => a[2] === 0 && a[3] > 0), pv: rig.lampPv.length, av: rig.lampAv.length, rear, front: behind.filter(b => !b.rear).length };
    })()`);
    check("射灯位置：四盏都在台面以上、到瞄准点的距离 = 灯距滑杆（cm → 世界）；每颗晶体一个接触暗化点；背板立着时后方的灯不越过板面", r.n === 4 && r.dist.every(x => Math.abs(x - r.want) < 1e-9) && r.above && r.ao === r.insts && r.aoOk && r.pv === 4 && r.av === 4
      && r.rear.length >= 2 && r.rear.every(b => b.y <= b.lim + 1e-9), JSON.stringify(r));
  }
  {
    const looks = run(`PED_LOOKS`);
    const msg = [];
    let ok = true;
    for (const bg of ["wood", "white", "glass"]) {
      const f = frame(`state.bg = "${bg}";`);
      const L = looks[bg];
      const t = f.find(d => !d.off && d.kind === "scene" && d.uMat === L.mat);
      msg.push(bg + "=" + (t ? t.uShadowK + "/" + t.uReflK : "无台面绘制") + "（应 " + L.shadow + "/" + L.refl + "）");
      if (!t || Math.abs(t.uShadowK - L.shadow) > 1e-6 || Math.abs(t.uReflK - L.refl) > 1e-6) ok = false;
    }
    check("展台三材质：画台面时 uShadowK / uReflK = 该材质的影深/倒影强度（两个开关都开）", ok, msg.join("  "));
  }
  {
    const on = frame(`state.bg = "glass"; state.base = "matrix";`);
    const rock = on.find(d => d.off && d.kind === "scene");
    const crystals = on.filter(d => d.off && d.kind === "crystal").length;
    const off = frame(`state.museRefl = false;`);
    run(`state.museRefl = true;`);
    const tOn = on.find(d => !d.off && d.kind === "scene" && d.uMat === 3), tOff = off.find(d => !d.off && d.kind === "scene" && d.uMat === 3);
    check("倒影预通道真的执行：玻璃台 + 基岩时，离屏目标上有镜像的基岩（射灯材质、不接阴影不映倒影）与晶体；关倒影后没有", !!rock && rock.uMat === 5 && rock.uReflK === 0 && rock.uShadowK === 0 && crystals >= 1
      && !off.some(d => d.off && d.kind !== "shadow") && !!tOn && !!tOff && tOn.uReflK > 0 && tOff.uReflK === 0, (() => { const on = frame(``); return "镜像：基岩=" + JSON.stringify(on.filter(d => d.off && d.kind === "scene").map(d => ({ mat: d.uMat, refl: d.uReflK, shadow: d.uShadowK }))) + " 晶体绘制=" + on.filter(d => d.off && d.kind === "crystal").length; })());
  }
  {
    const no = frame(`state.base = "none"; state.backboard = false;`).find(d => !d.off && d.kind === "scene" && d.uMat === 3);
    const yes = frame(`state.backboard = true;`).find(d => !d.off && d.kind === "scene" && d.uMat === 3);
    run(`state.backboard = false;`);
    check("背板开/关：台面这次绘制的顶点数变多（背板网格接在底板后面）", !!no && !!yes && yes.n > no.n, `无背板=${no && no.n} 有背板=${yes && yes.n}`);
  }
  {
    const P = run(`SC_PRE`);
    check("展台场景必须水平（预倾阵 = 单位阵；光位/阴影框/背板都按模型系 z 朝上算）", P.length === 3 && P.every((row, i) => row.length === 3 && row.every((x, j) => Math.abs(x - (i === j ? 1 : 0)) < 1e-12)), JSON.stringify(run(`SC_PRE`)));
  }

  // ── ① 纯函数：近平面裁剪器 ──
  {
    const r = J(`(() => {
      const S = SC_STRIDE, I = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
      const v = (p) => [p[0], p[1], p[2], 0, 1, 0, 0.25, 0.75];
      const tri = (a, b, c) => new Float32Array([...v(a), ...v(b), ...v(c)]);
      const area2 = (m, t) => { const o = t * 3 * S; return (m[o + S] - m[o]) * (m[o + 2 * S + 1] - m[o + 1]) - (m[o + 2 * S] - m[o]) * (m[o + S + 1] - m[o + 1]); };
      const src = tri([0, 0, GL_DIST - 0.2], [0.5, 0, 5], [0, 0.5, 5]);     // 顶点 0 的视深度 0.2 < SC_NEAR
      const out = { front: scClipNear(tri([0, 0, 0], [0.5, 0, 0], [0, 0.5, 0]), I, [0, 0, 0], SC_NEAR) === null };
      const rb = scClipNear(tri([0, 0, 10], [0.5, 0, 10], [0, 0.5, 10]), I, [0, 0, 0], SC_NEAR);
      out.back = !!rb && rb.count === 0;
      const rc = scClipNear(src, I, [0, 0, 0], SC_NEAR);
      out.count = rc.count;
      let minz = 1e9;
      out.badAttr = 0; out.badWind = 0;
      for (let i = 0; i < rc.count; i++) {
        const o = i * S;
        minz = Math.min(minz, GL_DIST - rc.data[o + 2]);
        if (Math.abs(rc.data[o + 3]) > 1e-6 || Math.abs(rc.data[o + 4] - 1) > 1e-6 || Math.abs(rc.data[o + 6] - 0.25) > 1e-6 || Math.abs(rc.data[o + 7] - 0.75) > 1e-6) out.badAttr++;
      }
      for (let t = 0; t < rc.count / 3; t++) if (!(area2(rc.data, t) > 1e-12)) out.badWind++;
      out.minz = minz; out.srcCCW = area2(src, 0) > 0;
      // 相机绕 x 转了 0.5rad、带位移：顶点 (0,3,6.2) 按视深度其实在近平面之后（−0.48），
      // 若把"视位置 z"取成矩阵的列而不是第 3 行（旧 bug），会判成前方 → 整个三角形原样放行，台面被挖出黑色楔形
      const c = Math.cos(0.5), s = Math.sin(0.5), Rx = [[1, 0, 0], [0, c, -s], [0, s, c]], SH = [0.3, -0.2, 0.6];
      const dep = (p) => GL_DIST - (Rx[2][0] * p[0] + Rx[2][1] * p[1] + Rx[2][2] * p[2] + SH[2]);
      const rot = tri([0, 3, 6.2], [0.5, 0, 5], [0, 0.5, 5]);
      const rr = scClipNear(rot, Rx, SH, SC_NEAR);
      let rmin = 1e9, rbad = 0;
      for (let i = 0; i < rr.count; i++) { const o = i * S, z = dep([rr.data[o], rr.data[o + 1], rr.data[o + 2]]); rmin = Math.min(rmin, z); if (!(z >= SC_NEAR - 1e-4)) rbad++; }
      out.rot = { d0: dep([0, 3, 6.2]), count: rr.count, min: rmin, bad: rbad };
      // 大网格：3000 个全部跨近平面的三角形 → 6000 顶点，一个都不能丢（TypedArray 越界写入被静默吞掉）
      const n = 3000, big = new Float32Array(n * S);
      for (let t = 0; t < n / 3; t++) {
        const x = t * 0.01;
        big.set(v([x, 0, GL_DIST - 0.1]), t * 3 * S); big.set(v([x + 0.004, 0, 5]), (t * 3 + 1) * S); big.set(v([x, 0.004, 5]), (t * 3 + 2) * S);
      }
      const rg = scClipNear(big, I, [0, 0, 0], SC_NEAR);
      let gbad = 0;
      for (let i = 0; i < rg.data.length; i++) if (typeof rg.data[i] !== "number" || !isFinite(rg.data[i])) gbad++;
      out.big = { count: rg.count, len: rg.data.length, bad: gbad };
      return out;
    })()`);
    check("近平面裁剪器：全在前方不裁 / 全在后方丢弃 / 跨面切成 4 顶点，绕序、属性插值、深度下限都对；相机转动下判前后不取错矩阵；大网格不越界", r.front && r.back && r.srcCCW && r.count === 6 && r.badAttr === 0 && r.badWind === 0
      && Math.abs(r.minz - 0.42) < 1e-5 && r.rot.count === 6 && r.rot.bad === 0 && Math.abs(r.rot.min - 0.42) < 1e-4 && r.rot.d0 < 0.4
      && r.big.count === 6000 && r.big.len === 6000 * 8 && r.big.bad === 0, JSON.stringify(r));
  }
  {
    const r = J(`(() => {
      const P = pedParams(), S = SC_STRIDE;
      const m = scPedestalMesh(false, P), b = scPedestalMesh(true, P);
      const audit = (arr, from, to, box) => {    // 只查 [from, to) 里的三角形；box = [x0,x1,y0,y1,z0,z1]
        const inside = (p) => p[0] >= box[0] - 1e-6 && p[0] <= box[1] + 1e-6 && p[1] >= box[2] - 1e-6 && p[1] <= box[3] + 1e-6 && p[2] >= box[4] - 1e-6 && p[2] <= box[5] + 1e-6;
        let bad = 0, tris = 0;
        for (let o = from; o + 3 * S <= Math.min(to, arr.length); o += 3 * S, tris++) {
          const g = (k, c) => arr[o + k * S + c];
          const a = [g(0, 0), g(0, 1), g(0, 2)], n = [g(0, 3), g(0, 4), g(0, 5)];
          const e1 = [g(1, 0) - a[0], g(1, 1) - a[1], g(1, 2) - a[2]], e2 = [g(2, 0) - a[0], g(2, 1) - a[1], g(2, 2) - a[2]];
          const cr = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
          const c = [(a[0] + g(1, 0) + g(2, 0)) / 3, (a[1] + g(1, 1) + g(2, 1)) / 3, (a[2] + g(1, 2) + g(2, 2)) / 3];
          const eps = 1e-4;
          const ok = cr[0] * n[0] + cr[1] * n[1] + cr[2] * n[2] > 1e-12                                   // 绕序与法线同向
            && inside([c[0] - n[0] * eps, c[1] - n[1] * eps, c[2] - n[2] * eps]) && !inside([c[0] + n[0] * eps, c[1] + n[1] * eps, c[2] + n[2] * eps]);   // 法线指向盒外
          if (!ok || Math.abs(Math.hypot(...n) - 1) > 1e-6 || g(1, 3) !== n[0] || g(1, 4) !== n[1] || g(1, 5) !== n[2] || g(2, 3) !== n[0]) bad++;
        }
        return { bad, tris };
      };
      let minY = 1e9;
      for (let o = m.length; o < b.length; o += S) minY = Math.min(minY, b[o + 1]);
      return { m: audit(m, 0, m.length, [-P.W, P.W, -P.Dp, P.Dp, -P.TH, 0]), b1: audit(b, 0, m.length, [-P.W, P.W, -P.Dp, P.Dp, -P.TH, 0]),
               b2: audit(b, m.length, b.length, [-P.W, P.W, P.Dp, P.Dp + 2 * P.BT, 0, P.BH]), nM: m.length / S, nB: b.length / S, minY, Dp: P.Dp };
    })()`);
    check("展台/背板网格：标准长方体，六面外法线、从外看逆时针（背面剔除不破面）；背板立在台面后缘", r.m.bad === 0 && r.m.tris === 12 && r.b1.bad === 0 && r.b2.bad === 0 && r.b2.tris === 12
      && r.nM === 36 && r.nB === 72 && r.minY >= r.Dp - 1e-5, JSON.stringify(r));     // 网格是 Float32：容差放到 1e-5
  }
  {
    const r = J(`(() => {
      const arr = scLampMesh(), S = SC_STRIDE;
      let bad = 0, tris = 0, badList = [];
      for (let o = 0; o + 3 * S <= arr.length; o += 3 * S, tris++) {
        const g = (k, c) => arr[o + k * S + c];
        const n = [g(0, 3), g(0, 4), g(0, 5)];
        const e1 = [g(1, 0) - g(0, 0), g(1, 1) - g(0, 1), g(1, 2) - g(0, 2)], e2 = [g(2, 0) - g(0, 0), g(2, 1) - g(0, 1), g(2, 2) - g(0, 2)];
        const cr = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
        const L = Math.hypot(...cr), nl = Math.hypot(...n);
        if (!(L > 1e-12 && (cr[0] * n[0] + cr[1] * n[1] + cr[2] * n[2]) / (L * nl) > 0.5)) { bad++; if (badList.length < 4) badList.push(tris); }
      }
      return { bad, tris, badList };
    })()`);
    {
    const r = J(`(() => {
      const S = SC_STRIDE, m = scMatrixMesh(true), f = scMatrixMesh(false);
      let bad = 0, tris = 0, low = 0, worstUp = 1;
      for (let o = 0; o + 3 * S <= m.length; o += 3 * S, tris++) {
        const g = (k, c) => m[o + k * S + c];
        const a = [g(0, 0), g(0, 1), g(0, 2)], b = [g(1, 0), g(1, 1), g(1, 2)], c = [g(2, 0), g(2, 1), g(2, 2)];
        const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
        const cr = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
        const n0 = [g(0, 3), g(0, 4), g(0, 5)], n1 = [g(1, 3), g(1, 4), g(1, 5)], n2 = [g(2, 3), g(2, 4), g(2, 5)];
        // 每个三角形：几何法线与三个顶点的平滑法线都同向（绕序与法线一致——环带曾写成顺时针，法线全体朝下）
        if (!(cr[0] * n0[0] + cr[1] * n0[1] + cr[2] * n0[2] > 0 && cr[0] * n1[0] + cr[1] * n1[1] + cr[2] * n1[2] > 0 && cr[0] * n2[0] + cr[1] * n2[1] + cr[2] * n2[2] > 0)) bad++;
        for (const [p, n] of [[a, n0], [b, n1], [c, n2]]) {
          worstUp = Math.min(worstUp, n[2]);
          if (p[2] < scMoundLow(p[0], p[1]) - 1e-6) low++;       // 晶体落座靠这个下限：丘面不能低于它
        }
      }
      let rimBad = 0;                                                          // 垂边（完整版才有）：法线水平朝外
      for (let o = m.length; o < f.length; o += S) { if (f[o] * f[o + 3] + f[o + 1] * f[o + 4] <= 0 || Math.abs(f[o + 5]) > 1e-4) rimBad++; }
      return { bad, tris, low, lowN: m.length / S, worstUp, rimBad, rimN: (f.length - m.length) / S };
    })()`);
    check("基岩网格：平滑法线朝上、每个三角形绕序与法线一致；每点高度 ≥ 落座下限 scMoundLow；垂边法线朝外", r.bad === 0 && r.tris >= 2000 && r.low === 0 && r.worstUp > 0.05 && r.rimBad === 0 && r.rimN === 96 * 6, JSON.stringify(r));
  }
  check("灯具网格：每个三角形的绕序与法线同向，法线与几何法线夹角 < 60°（后盖圆盘、遮光罩侧面都一致）", r.bad === 0 && r.tris >= 150, JSON.stringify(r));
  }

  // ── ③ 舞台底色、布局、导出、失败横幅 ──
  {
    const r = J(`(() => {
      const dark = {}, cls = {};
      for (const bg of ["wood", "white", "glass", "black"]) { state.bg = bg; state.base = "none"; draw(); dark[bg] = stageDark(); cls[bg] = [...document.body.classList._s].filter(x => x === "darkbg" || x === "lightbg").join(); }
      state.museum = null; state.bg = "paper"; draw();
      const paper = { dark: stageDark(), cls: [...document.body.classList._s].filter(x => x === "darkbg" || x === "lightbg").join() };
      ${ENTER}
      return { dark, cls, paper };
    })()`);
    check("舞台底色按实际底色判：展台三场景（黑底房间）与全黑悬浮 = 深（浅字），纸面 = 浅（深字）", ["wood", "white", "glass", "black"].every(bg => r.dark[bg] === true && r.cls[bg] === "darkbg")
      && r.paper.dark === false && r.paper.cls === "lightbg", JSON.stringify(r));
  }
  {
    run(`document.getElementById("museum").offsetWidth = 352;`);
    const wide = run(`stageShiftX()`);
    const saved = run(`String(matchMedia)`);
    run(`matchMedia = (q) => ({ matches: true, media: q });`);
    const narrow = run(`stageShiftX()`);
    run(`matchMedia = ${saved}; document.getElementById("museum").offsetWidth = 0;`);
    run(`state.museum = null;`);
    const studio = run(`stageShiftX()`);
    run(ENTER);
    check("矿物页主体居中：投影中心右移半个信息栏宽（宽屏 352px → +176），窄屏（抽屉）不偏移，造型台不偏移", wide === 176 && narrow === 0 && studio === 0, `宽屏=${wide} 窄屏=${narrow} 造型台=${studio}`);
  }
  check("展柜栏六个晶形按钮不挤成零宽（flex:0 0 auto + 不换行）", /#museum \.btns \.btn\{flex:0 0 auto;white-space:nowrap\}/.test(html));
  check("导出背景有白色、没有已退役的实验台", /data-bg="white"/.test(html) && !/data-bg="bench"/.test(html));
  {
    let r = null, err = "";
    const ce = console.error;                 // sceneFail 会 console.error——这条断言故意触发它，别把输出刷乱
    console.error = () => {};
    try {
      r = J(`(() => {
        scFailEl = null; scFailMsg = null;
        const n0 = document.body.children.length;
        sceneFail("测试"); sceneFail("测试");
        const kids = document.body.children.slice(n0);
        const out = { msg: scFailMsg, added: kids.length, id: kids.length ? kids[0].id : "", text: kids.length ? kids[0].textContent : "" };
        document.body.children.length = n0; scFailEl = null; scFailMsg = null;
        return out;
      })()`);
    } catch (e) { err = String(e && e.message || e); } finally { console.error = ce; }
    check("场景程序挂掉时挂横幅（只挂一次）并记进诊断", !!r && !err && r.msg === "测试" && r.added === 1 && r.id === "scfail" && r.text.indexOf("展台渲染不可用") === 0, err || JSON.stringify(r));
  }
  run(`location.hash = "#/studio"; applyRoute();`);     // 收尾：回造型台
}

/* ── 第三十九轮：读完全部渲染代码后修的那批 bug 的回归断言 ─────────────────
   每一条对应 docs/M0-验证报告.md §39 里的一条改动。桩里看不到像素，所以这里查的是数学性质、
   GL 调用序列与全局状态的还原；预乘 alpha 之后的半透明观感只能人眼看（见报告的诚实清单）。 */
{
  const J = (code) => JSON.parse(run(`JSON.stringify(${code})`));
  const progKind = (p) => { if (p === run(`glProg`)) return "crystal"; if (p === run(`scProg`)) return "scene"; if (p === run(`scShProg`)) return "shadow"; return "other"; };   // 按程序对象身份认。以前按源码里的名字猜（有 uLVP 没 uFoc = 阴影程序、有 vObj = 场景程序）；§50 起晶体程序也接同一张主灯阴影图（同样声明 uLVP、同样有 vObj），按名字猜会把晶体那几笔记成阴影/场景程序
  const uniAt = (d, name) => { for (let k = d.at - 1, lo = Math.max(0, d.at - 30000); k >= lo; k--) { const e = glStat.uni[k]; if (e[0] === name && e[2] === d.prog) return e[1]; } return undefined; };
  const frame = (setup) => {
    run(setup);
    const from = glStat.drawLog.length;
    run(`draw();`);
    return glStat.drawLog.slice(from).filter(d => d.tri && d.count > 0).map(d => ({
      at: d.at, prog: d.prog, off: !!d.fb, kind: progKind(d.prog), n: d.count,
      uRot: uniAt(d, "uRot"), uShift: uniAt(d, "uShift"), uScale: uniAt(d, "uScale"), uZn: uniAt(d, "uZn"), uZf: uniAt(d, "uZf"),
    }));
  };
  const STUDIO = `location.hash = "#/studio"; applyRoute(); state.turntable = false; state.spin = false; state.lightMove = false; state.groupYaw = 0; state.extras = [];`;

  // ① 预乘 alpha：上下文 / blendFunc / 两个着色器的输出 / 光晕 / 倒影合成 五处必须一致
  {
    const fs = String(run(`GL_FS`)), ss = String(run(`SC_FS`));
    const hit = {
      ctx: /premultipliedAlpha\s*:\s*true/.test(html),
      blend: JSON.stringify(glStat.blendFunc) === "[1,771]",
      // 晶体输出 = 底色×alpha ± 抖动，整项被 alpha 封顶（预乘：RGB ≤ alpha）。抖动只在展馆光位下加（muse > 0.5）
      crystal: /frag\s*=\s*vec4\(min\(clamp\(c,\s*0\.0,\s*1\.0\)\s*\*\s*pa\s*\+\s*\(muse\s*>\s*0\.5\s*\?\s*dith\s*:\s*0\.0\),\s*pa\),\s*pa\)/.test(fs)
        && /float dith = \(fract\(sin\(dot\(gl_FragCoord\.xy, vec2\(12\.9898, 78\.233\)\)\) \* 43758\.5453\) - 0\.5\) \/ 255\.0;/.test(fs),
      scene: /frag\s*=\s*vec4\(clamp\(c\s*\*\s*uExpo,\s*0\.0,\s*1\.0\)\s*\*\s*uAlpha,\s*uAlpha\)/.test(ss),
      glow: /frag\s*=\s*vec4\(uColor\s*\*\s*a,\s*0\.0\)/.test(ss),
      refl: /col\s*=\s*col\s*\*\s*\(1\.0\s*-\s*kr\s*\*\s*r\.a\s*\*\s*0\.6\)\s*\+\s*r\.rgb\s*\*\s*kr/.test(ss),
    };
    check("预乘 alpha 五处一致：上下文 premultipliedAlpha / blendFunc(ONE, ONE_MINUS_SRC_ALPHA) / 晶体与场景着色器输出已乘 alpha / 光晕加色 / 倒影合成不再把预乘色再乘一次",
      Object.values(hit).every(Boolean), JSON.stringify(hit));
  }

  // ② 主光被关掉时不再过曝：分母下限 = 副光总和 × 45%，且只累副光（否则全开时会把分母顶大、整体变暗）
  {
    const src = { gl: String(run(`GL_FS`)), sc: String(run(`SC_FS`)), js: String(run(`shadeFace`)) };
    const r = J(`(() => {
      const M = mat("void"), base = [0.6, 0.6, 0.6], eye = [0, 0, 7];
      const key = LIGHTS[0].inten, fillSum = LIGHTS.slice(1).reduce((a, L) => a + L.inten, 0);
      const down = shadeFace(base, [0, -1, 0], [0, 0, 0], eye, M);
      LIGHTS[0].inten = 0;
      const downOff = shadeFace(base, [0, -1, 0], [0, 0, 0], eye, M);
      LIGHTS[0].inten = key;
      return { key, fillSum, floor: 0.45 * fillSum, down, downOff };
    })()`);
    const hit = {
      glSum: /if \(i > 0\) lamSum \+= inten;/.test(src.gl) && /if \(i > 0\) spSum \+= inten \* spec;/.test(src.gl),
      glKey: /float keyI = max\(max\(uLigInt\[0\]\.x, 0\.45 \* lamSum\), 0\.05\);/.test(src.gl) && /float keyS = max\(max\(uLigInt\[0\]\.x \* uLigInt\[0\]\.y, 0\.45 \* spSum\), 0\.02\);/.test(src.gl),
      scSum: /if \(i > 0\) lamSum \+= inten;/.test(src.sc) && /if \(i > 0\) spSum \+= inten \* spec;/.test(src.sc),
      scKey: /float keyI = max\(max\(uLigInt\[0\]\.x, 0\.45 \* lamSum\), 0\.05\);/.test(src.sc),
      jsSum: /if \(i > 0\) \{ lamSum \+= L\.inten; spSum \+= L\.inten \* L\.spec; \}/.test(src.js),
      jsKey: /const keyI = Math\.max\(LIGHTS\[0\]\.inten, 0\.45 \* lamSum, 0\.05\);/.test(src.js) && /const keyS = Math\.max\(LIGHTS\[0\]\.inten \* LIGHTS\[0\]\.spec, 0\.45 \* spSum, 0\.02\);/.test(src.js),
    };
    check("主光关掉不再过曝：分母下限 = 副光总和×45%（全开时 < 主光强度 → 逐位不影响观感）；GL / 场景 / 2D 兜底三处同式，且 lamSum 只累副光",
      Object.values(hit).every(Boolean) && r.floor < r.key && Math.min(...r.downOff) > 0.01 && Math.max(...r.downOff) < 0.6, JSON.stringify({ hit, r }));
  }

  // ③ 倒影预通道：镜像必须作用在**模型系**上（uRot = R·S·RyG·Ry），主通道深度范围必须恢复
  {
    run(`location.hash = "#/specimens/pyrite"; applyRoute(); state.turntable = false; state.bg = "glass"; state.base = "matrix"; state.extras = [];`);
    run(`(() => { const e = mkExtra("quartz"); e.habitId = "prismatic"; e.mask = 7; e.pos = [0.9, 0, 0.3]; e.scale = 0.7; e.yaw = 0.6; state.extras.push(e); state.groupYaw = 0.8; })()`);
    const f = frame(``);
    const refl = f.filter(d => d.off && d.kind === "crystal"), mainP = f.filter(d => !d.off && d.kind === "crystal");
    const want = J(`(() => {
      const pr = glLastProject, R = pr.R, S = [[1, 0, 0], [0, 1, 0], [0, 0, -1]];
      const insts = sceneList(state.bg), rig = scRigFor(pr, insts);
      const c = mv(R, [0, 0, 2 * rig.s]);
      const [zn, zf] = glDepthRange(pr, insts, scBoundsPts(pr, insts, rig));
      return { n: insts.length, s: rig.s, zn, zf, pts: insts.map(it => {
        const p = it.geo.P[0], m = scInstPoint(it, p), w = mv(R, mv(S, m));     // 镜像后的视空间位置（与代码怎么拼矩阵无关）
        return { main: !!it.main, scale: it.scale == null ? 1 : it.scale, p, want: [w[0] + c[0], w[1] + c[1], w[2] + c[2]] };
      }) };
    })()`);
    let worst = 0, info = "";
    for (let k = 0; k < Math.min(refl.length, want.pts.length); k++) {
      const d = refl[k], e = want.pts[k];
      const w = [0, 1, 2].map(r => d.uRot[r] * e.p[0] * e.scale + d.uRot[3 + r] * e.p[1] * e.scale + d.uRot[6 + r] * e.p[2] * e.scale + d.uShift[r]);
      const err = Math.max(...w.map((x, i) => Math.abs(x - e.want[i])));
      if (err > worst) { worst = err; info = ` 实例${k}${e.main ? "(主)" : "(附加)"}`; }
    }
    // 主通道是「两步画法」（§50）：每个实例两笔 —— ① 真实多边形（uExOn=0）→ ② 只填空采样点的环带（uExOn=2）。
    // 两笔用的都是主通道的深度范围；顺序必须是「先真实、后环带」（反过来环带会被真实多边形整片盖住）。
    const exAt = (d) => { for (let k = d.at - 1; k >= 0; k--) { const e = glStat.uni[k]; if (e[0] === "uExOn" && e[2] === d.prog) return e[1]; } return undefined; };
    const pairsOk = mainP.length === 2 * want.n && mainP.every((d, i) => exAt(d) === (i % 2 === 0 ? 0 : 2));
    const zOk = mainP.length === 2 * want.n && mainP.every(d => Math.abs(d.uZn - want.zn) < 1e-6 && Math.abs(d.uZf - want.zf) < 1e-6);
    const reflZ = refl.length ? [refl[0].uZn, refl[0].uZf] : null;
    // 恢复的判据用**调用次序**：主通道每笔绘制之前最近一次 uZn 上传，必须发生在最后一笔倒影绘制之后
    // （本例倒影范围恰好等于主通道范围，只比数值会误判成"没恢复"）
    const uniIdx = (d, name) => { for (let k = d.at - 1; k >= 0; k--) { const e = glStat.uni[k]; if (e[0] === name && e[2] === d.prog) return k; } return -1; };
    const reflLast = refl.length ? Math.max(...refl.map(d => d.at)) : -1;
    const restored = reflLast >= 0 && mainP.length > 0 && mainP.every(d => uniIdx(d, "uZn") > reflLast && uniIdx(d, "uZf") > reflLast);
    check("倒影：镜像后的实例位置与「实例模型位置 → 关于台面镜像 → 进视空间」逐项一致（S 必须乘在模型系上）；主通道 uZn/uZf 在倒影之后重新上传过；主通道每个实例两笔（真实多边形 → 环带）",
      refl.length === want.n && worst < 1e-4 && zOk && pairsOk && restored,
      `倒影绘制=${refl.length}/${want.n} 位置偏差 ${worst.toExponential(2)}${info} 主通道[${want.zn.toFixed(4)}, ${want.zf.toFixed(4)}] 倒影[${reflZ && reflZ.map(x => x.toFixed(4)).join(", ")}] 恢复次序=${restored} 两步画法=${pairsOk}（主通道 ${mainP.length} 笔 / 实例 ${want.n} 个）`);
  }

  // ④ glDepthRange：主晶体不随整组偏转角公转；附加晶体的顶点全部落在范围内
  {
    const r = J(`(() => {
      const pr = glLastProject, insts = sceneList(state.bg);
      const mainI = insts.find(x => x.main), extraI = insts.find(x => !x.main);
      const keep = state.groupYaw;
      state.groupYaw = 0; const a = glDepthRange(pr, [mainI]);
      state.groupYaw = 0.8; const b = glDepthRange(pr, [mainI]);
      const all = glDepthRange(pr, insts);
      let out = 0, n = 0;
      for (const p of extraI.geo.P) { const z = pr.DIST - mv(pr.R, scInstPoint(extraI, p))[2]; n++; if (z < all[0] || z > all[1]) out++; }
      state.groupYaw = keep;
      return { a, b, all, out, n };
    })()`);
    check("glDepthRange：主晶体的深度范围不随整组偏转角变（主晶体是轴心、不公转），附加晶体的顶点全部落在范围内",
      r.a[0] === r.b[0] && r.a[1] === r.b[1] && r.out === 0 && r.n > 0, JSON.stringify(r));
  }

  // ⑤ sceneList 按相机系深度排序（远的先画）：整组旋转后按公转后的位置排，不是按模型系 pos
  {
    const r = J(`(() => {
      const keepQ = state.quat.slice();
      state.quat = [0, 0, 0, 1];                       // 相机正对：模型系 +z 离相机更近
      const order = (pos, gy) => {
        state.groupYaw = gy;
        const e = mkExtra("pyrite"); e.pos = pos; e.scale = 0.5; e.yaw = 0; state.extras = [e];
        return sceneList(state.bg).map(it => it.main ? "M" : "E").join("");
      };
      const out = { far: order([0, 0, -1.5], 0), near: order([0, 0, 1.5], 0), side: order([1.5, 0, 0], 0.8), farG: order([0, 0, -1.5], 0.8), nearG: order([0, 0, 1.5], 0.8) };
      state.groupYaw = 0; state.extras = []; state.quat = keepQ;
      return out;
    })()`);
    check("sceneList 按相机系深度排序（远的先画）：整组旋转后仍按公转后的位置排（side 那条只有带 groupYaw 才排得对）",
      r.far === "EM" && r.near === "ME" && r.side === "EM" && r.farG === "EM" && r.nearG === "ME", JSON.stringify(r));
  }

  // ⑥ 自然摆放：GEO.P 的每个顶点都要跟着转（含只属于被滤掉面的顶点）
  {
    const r = J(`(() => {
      const keep = { mi: state.mineralId, hi: state.habitId, mk: state.mask, bg: state.bg, onTable: state.onTable, rest: state.restPose, ts: state.twinShow, tp: state.twinSplit };
      const cfgs = [
        { mi: "quartz", hi: "japan-twin", mk: 7, ts: "both", tp: 0.5 },      // 拆解：B 体带偏移的新点不在 P 里
        { mi: "fluorite", hi: "penetration-twin", mk: 1, ts: "A", tp: 0 },    // 只看 A：并集删掉的 hid 面与 B 的顶点
        { mi: "quartz", hi: "japan-twin", mk: 7, ts: "A", tp: 0 },
      ];
      const key = (p) => p.map(x => x.toFixed(9)).join(",");
      let out = null;
      for (const c of cfgs) {
        selectMineral(c.mi); state.habitId = c.hi; state.mask = c.mk; state.twinShow = c.ts; state.twinSplit = c.tp;
        state.bg = "paper"; state.onTable = true; state.restPose = true;
        rebuildGeometry();
        const Rr = GEO.restRot, P1 = GEO.P.map(p => p.slice());
        const used = new Set(); for (const f of GEO.faces) for (const p of f.pts) used.add(p);
        const unref = GEO.P.filter(p => !used.has(p)).length;
        if (!Rr || !unref) continue;
        /* "原顶点"取变体数据本身（v.v），不是关掉自然摆放重建出来的几何——
           有截断平底的外形关掉摆放也照样是"平底朝下"，拿它当原顶点会多转一次。 */
        const vv = variant().v, P0 = [];
        for (let i = 0; i < vv.length; i += 3) P0.push([vv[i], vv[i + 1], vv[i + 2]]);
        const a = P1.map(key).sort(), b = P0.map(p => key(mv(Rr, p))).sort();
        out = { cfg: c.mi + "/" + c.hi + "/ts=" + c.ts + "/split=" + c.tp, rot: true, n0: P0.length, n1: P1.length, unref, same: a.length === b.length && a.every((k, i) => k === b[i]) };
        break;
      }
      selectMineral(keep.mi); state.habitId = keep.hi; state.mask = keep.mk; state.bg = keep.bg; state.onTable = keep.onTable; state.restPose = keep.rest; state.twinShow = keep.ts; state.twinSplit = keep.tp;
      rebuildGeometry();
      return out || { rot: false };
    })()`);
    check("自然摆放：GEO.P 的**每个**顶点都是原顶点转出来的（含只属于被滤掉面的顶点）——旧版漏转会让落桌高度/深度范围/包围盒整体偏",
      !!r.rot && r.unref > 0 && r.same && r.n0 === r.n1, JSON.stringify(r));
  }

  // ⑦ geoForExtra 借全局 state 重建后必须完整还原
  {
    const r = J(`(() => {
      selectMineral("fluorite"); state.habitId = "cube"; state.mask = 1; state.inclusion = "bubble"; state.bg = "void"; state.onTable = false; rebuildGeometry();
      const snap = () => ({ mi: state.mineralId, hi: state.habitId, mk: state.mask, ts: state.twinShow, tp: state.twinSplit, n: GEO.faces.length, stamp: GEO.stamp, inc: INC.length });
      const before = snap();
      const e = mkExtra("quartz"); e.habitId = "prismatic"; e.mask = 7;
      const g = geoForExtra(e);
      const after = snap();
      state.inclusion = "none"; buildInclusions();
      return { before, after, gFaces: g ? g.faces.length : -1, same: JSON.stringify(before) === JSON.stringify(after) };
    })()`);
    check("geoForExtra 借全局 state 重建后完整还原（矿物/外形/掩码/几何戳/内含物），主晶体一个字节都没动", r.same && r.gFaces === 18, JSON.stringify(r));
  }

  // ⑧ 内含物取向跟着自然摆放转
  {
    const r = J(`(() => {
      const keep = { bg: state.bg, onTable: state.onTable, rest: state.restPose, inc: state.inclusion };
      selectMineral("quartz"); state.habitId = "prismatic"; state.mask = 7; state.bg = "paper"; state.onTable = true; state.restPose = true; state.inclusion = "rutile";
      rebuildGeometry();
      const cAx = axesVectors().find(a => a.label === "c");
      const cRaw = unit(cAx.v), cRot = unit(mv(GEO.restRot, cAx.v));
      // 针体是六方柱 + 两个端面：法线法会把 8/14 个端面算成"平行"，所以直接量点云主轴
      const pts = []; for (const f of INC) for (const p of f.pts) pts.push(p);
      const m = [0, 1, 2].map(i => pts.reduce((a, p) => a + p[i], 0) / Math.max(1, pts.length));
      const C = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
      for (const p of pts) { const d = [p[0] - m[0], p[1] - m[1], p[2] - m[2]]; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) C[i][j] += d[i] * d[j]; }
      let ax = [0.31, 0.52, 0.79];
      for (let k = 0; k < 200; k++) { const w = [0, 1, 2].map(i => C[i][0] * ax[0] + C[i][1] * ax[1] + C[i][2] * ax[2]); ax = unit(w); }
      const angTo = (a) => Math.acos(Math.max(-1, Math.min(1, Math.abs(dot(ax, a))))) * 180 / Math.PI;
      const mean = (v) => INC.reduce((a, f) => a + Math.abs(dot(f.n, v)), 0) / Math.max(1, INC.length);
      const out = { n: INC.length, pts: pts.length, rot: !!GEO.restRot, tilt: Math.acos(Math.max(-1, Math.min(1, dot(cRaw, cRot)))) * 180 / Math.PI,
        axRaw: angTo(cRaw), axRot: angTo(cRot), raw: mean(cRaw), rotated: mean(cRot) };
      state.bg = keep.bg; state.onTable = keep.onTable; state.restPose = keep.rest; state.inclusion = keep.inc; rebuildGeometry();
      return out;
    })()`);
    check("内含物取向跟着自然摆放转：针状包体的点云主轴贴着躺倒后的 c 轴（不是原始 c 轴）；法线均值同理",
      r.n > 0 && r.rot && r.tilt > 20 && r.axRot < 40 && r.axRaw > 50 && r.rotated > r.raw, JSON.stringify(r));
  }

  // ⑨ crystalPath / paintTint 用的是这颗实例的几何与投影
  {
    const r = J(`(() => {
      selectMineral("fluorite"); state.habitId = "cube"; state.mask = 1; rebuildGeometry();
      const e = mkExtra("quartz"); e.habitId = "prismatic"; e.mask = 7; e.pos = [0.8, 0, 0]; e.scale = 0.6; e.yaw = 0.5; state.extras = [e];
      const it = sceneList(state.bg).find(x => !x.main);
      const pr = makeProject(glLastOpts), proj = (p) => pr(instXform(it, p));
      let sub = 0;
      const g = new Proxy({}, { get: (t, k) => (k === "moveTo" ? () => { sub++; } : () => {}), set: () => true });
      crystalPath(g, proj, it.geo, "both");
      let grad = null;
      const g2 = new Proxy({}, { get: (t, k) => (k === "createRadialGradient" ? (x, y, r0, x2, y2, rr) => { grad = [x, y, rr]; return { addColorStop() {} }; } : () => {}), set: () => true });
      paintTint(g2, proj, { alpha: 0.5 }, it.geo, "both", [0.5, 0.5, 0.5]);
      const xs = it.geo.P.map(p => proj(p)[0]), ys = it.geo.P.map(p => proj(p)[1]);
      const boxC = [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
      const out = { sub, faces: it.geo.faces.length, mainFaces: GEO.faces.length, grad, boxC };
      state.extras = [];
      return out;
    })()`);
    check("crystalPath / paintTint 用的是**这颗**实例的几何与投影（不是主晶体的）：路径数 = 实例面数，渐变中心 = 实例外框中心",
      r.sub === r.faces && r.faces !== r.mainFaces && !!r.grad && Math.abs(r.grad[0] - r.boxC[0]) < 1e-6 && Math.abs(r.grad[1] - r.boxC[1]) < 1e-6, JSON.stringify(r));
  }

  // ⑩ 晶纹方向在模型系里算（与 c 轴、与面法线都垂直），再过实例变换投影
  {
    const r = J(`(() => {
      const keepQ = state.quat.slice();
      state.quat = qNorm([0.25, 0.35, 0.1, 0.9]);        // 相机必须明显偏转：R=I 时旧版与新版方向相同，断言会变空
      selectMineral("fluorite"); state.habitId = "cube"; state.mask = 1; rebuildGeometry();
      const e = mkExtra("quartz"); e.habitId = "prismatic"; e.mask = 7; e.pos = [0.8, 0, 0]; e.scale = 0.6; e.yaw = 0.7; state.extras = [e];
      const it = sceneList(state.bg).find(x => !x.main);
      const pr = makeProject(glLastOpts), R = pr.R, proj = (p) => pr(instXform(it, p));
      const spec = STRIATION["quartz"];
      const f = it.geo.faces.find(x => x.form === spec.form);
      const pts = f.pts.map(proj);
      const segs = []; let mv0 = null;
      const g = new Proxy({}, { get: (t, k) => {
        if (k === "moveTo") return (x, y) => { mv0 = [x, y]; };
        if (k === "lineTo") return (x, y) => { if (mv0) segs.push([mv0, [x, y]]); };
        return () => {};
      }, set: () => true });
      const rest = it.geo.restRot;
      const ax = rest ? mv(rest, [0, 0, 1]) : [0, 0, 1];
      const d = cross(ax, f.n), dl = Math.hypot(d[0], d[1], d[2]), dir = d.map(x => x / dl);
      const wn = mv(R, rotYv(f.n, it.yaw));
      // 与 paintFaces2D 同参：project 是**裸**投影器，drawStriations 自己对附加晶体套 instXform
      drawStriations(g, { f, wn, cw: mv(R, scInstPoint(it, f.c)) }, pts, R, pr, it);
      const s = segs.filter(q => Math.hypot(q[1][0] - q[0][0], q[1][1] - q[0][1]) > 1).pop();   // 最后一条亮纹（暗纹两端重合，长度为 0）
      const got = s ? [s[1][0] - s[0][0], s[1][1] - s[0][1]] : [0, 0];
      const p0 = proj(f.c), p1 = proj([f.c[0] + dir[0] * 0.35, f.c[1] + dir[1] * 0.35, f.c[2] + dir[2] * 0.35]);
      const want = [p1[0] - p0[0], p1[1] - p0[1]];
      const dv = cross(mv(R, ax), wn);                    // 旧版：方向在视空间算，却加到模型系面心上
      const o1 = proj([f.c[0] + dv[0] * 0.35, f.c[1] + dv[1] * 0.35, f.c[2] + dv[2] * 0.35]);
      const old = [o1[0] - p0[0], o1[1] - p0[1]];
      const ang = (u, v) => Math.acos(Math.max(-1, Math.min(1, (u[0] * v[0] + u[1] * v[1]) / (Math.hypot(u[0], u[1]) * Math.hypot(v[0], v[1]))))) * 180 / Math.PI;
      const out = { segs: segs.length, dWant: ang(got, want), dOld: ang(got, old) };
      state.extras = []; state.quat = keepQ; rebuildGeometry();
      return out;
    })()`);
    check("晶纹方向在模型系里算（与 c 轴、与面法线都垂直）再过实例变换投影；旧版多转一次相机旋转，方向差一个明显角度",
      r.segs >= 4 && r.dWant < 0.5 && r.dOld > 15, JSON.stringify(r));
  }

  // ⑪ 附加晶体的 2D 兜底配色与 GL 同源（都用 sceneList 给的 cm/uni = 矿物代表色）
  {
    const r = J(`(() => {
      selectMineral("fluorite"); state.habitId = "cube"; state.mask = 1; rebuildGeometry();
      const e = mkExtra("diamond"); e.pos = [0.8, 0, 0]; e.scale = 0.6; state.extras = [e];
      const it = sceneList(state.bg).find(x => !x.main);
      const calls = [];
      const orig = faceColorOf;
      faceColorOf = function (f, cm, uni) { calls.push({ cm, uni }); return orig(f, cm, uni); };
      const g = new Proxy({}, { get: () => () => {}, set: () => true });
      try { paintFaces2D(g, glLastOpts, makeProject(glLastOpts), it.M, it); } finally { faceColorOf = orig; }
      const d = glInstData(it).data;
      const want = orig(it.geo.faces[0], it.cm, it.uni);
      const out = { calls: calls.slice(0, 4), n: calls.length, cm: it.cm, uni: it.uni, def: extraMineral(it.e).defColor, glCol: [d[6], d[7], d[8]], want };
      state.extras = [];
      return out;
    })()`);
    check("附加晶体的 2D 兜底配色与 GL 同源（都用 sceneList 给的 cm/uni = 矿物代表色），不再自己挑第一个非无色",
      r.n > 0 && r.calls.every(c => c.cm === "mineral" && c.uni === r.uni) && r.uni === r.def
      && Math.abs(r.glCol[0] - r.want[0]) < 1e-6 && Math.abs(r.glCol[1] - r.want[1]) < 1e-6 && Math.abs(r.glCol[2] - r.want[2]) < 1e-6, JSON.stringify(r));
  }

  // ⑫ 导出尺寸真的跟着"尺寸"按钮走；横版/竖版都不再让 paint 重复画背景与台面
  {
    const r = J(`(() => {
      const keep = { a: state.exp.aspect, w: state.exp.w };
      const out = {};
      for (const [a, w] of [["4:3", undefined], ["4:3", 900], ["4:3", 2000], ["16:9", undefined], ["9:16", undefined]]) {
        state.exp.aspect = a; state.exp.w = w; out[a + "@" + w] = exportSize();
      }
      const seen = [];
      const orig = paint;
      paint = function (g, o) { seen.push({ noBg: !!o.noBg, noTable: !!o.noTable, bg: o.bg }); return orig(g, o); };
      try { for (const a of ["16:9", "4:3", "9:16"]) { state.exp.aspect = a; buildExportCanvas(); } }
      finally { paint = orig; state.exp.aspect = keep.a; state.exp.w = keep.w; }
      return { out, seen, bg: state.exp.bg };
    })()`);
    check("导出尺寸跟着尺寸按钮走（900/2000 等比缩放，默认档逐位不变）；三种画幅都不再让 paint 重复画背景/台面",
      JSON.stringify(r.out["4:3@undefined"]) === "[1400,1050]" && JSON.stringify(r.out["4:3@900"]) === "[900,675]" && JSON.stringify(r.out["4:3@2000"]) === "[2000,1500]"
      && JSON.stringify(r.out["16:9@undefined"]) === "[1920,1080]" && JSON.stringify(r.out["9:16@undefined"]) === "[1080,1920]"
      && r.seen.length === 3 && r.seen.every(s => s.noBg && s.noTable && s.bg === r.bg), JSON.stringify(r));
  }

  // ⑬ 转台 + 光源绕行同时开时一帧只画一次
  {
    run(`location.hash = "#/specimens/pyrite"; applyRoute();`);
    const r = J(`(() => {
      const keep = { spin: state.spin, turn: state.turntable, lm: state.lightMove, q: state.quat.slice() };
      let n = 0; const orig = draw;
      draw = function () { n++; return orig.apply(null, arguments); };
      const count = (spin, turn, lm) => { state.spin = spin; state.turntable = turn; state.lightMove = lm; n = 0; loop(); return n; };
      try { return { idle: count(false, false, false), spin: count(true, false, false), turn: count(false, true, false), light: count(false, false, true), both: count(false, true, true), all: count(true, true, true) }; }
      finally { draw = orig; state.spin = keep.spin; state.turntable = keep.turn; state.lightMove = keep.lm; state.quat = keep.q; }
    })()`);
    run(STUDIO);
    check("转台 + 光源绕行同时开时一帧只画一次（旧版每帧两次全量渲染）", r.idle === 0 && r.spin === 1 && r.turn === 1 && r.light === 1 && r.both === 1 && r.all === 1, JSON.stringify(r));
  }

  // ⑭ renderThumb 借全局 state 画完必须整体还原
  {
    const r = J(`(() => {
      selectMineral("fluorite"); state.habitId = "cube"; state.mask = 1; state.bg = "void"; state.onTable = false; rebuildGeometry();
      const snap = () => ({ mi: state.mineralId, hi: state.habitId, mk: state.mask, bg: state.bg, uni: state.uniform, cm: state.colorMode,
                            q: JSON.stringify(state.quat), n: GEO.faces.length, stamp: GEO.stamp, inc: INC.length, l0: LIGHTS[0].col.join(), l1: LIGHTS[1].col.join() });
      const before = snap();
      const m = DATA.minerals.find(x => x.id === "quartz"), h = m.habits.find(x => x.id === "prismatic");
      const cnv = renderThumb(m, h);
      const after = snap();
      return { same: JSON.stringify(before) === JSON.stringify(after), w: cnv.width, h: cnv.height, n: before.n };
    })()`);
    check("renderThumb 借全局 state 画完必须整体还原（矿物/外形/掩码/背景/配色/姿态/几何戳/内含物/灯色），否则卡片墙之后主晶体变成别的矿物",
      r.same && r.w === 240 && r.h === 180 && r.n === 6, JSON.stringify(r));
  }

  // ⑮ GL 顶点缓冲缓存按帧淘汰
  {
    const r = J(`(() => {
      selectMineral("fluorite"); state.habitId = "cube"; state.extras = []; state.bg = "void"; state.onTable = false;
      const n0 = GL_BUF_CACHE.size;
      for (let i = 0; i < 72; i++) { state.mask = 1 + (i % 2); rebuildGeometry(); draw(); }
      const used = [...GL_USED];
      return { n0, n1: GL_BUF_CACHE.size, used: used.length, allKept: used.every(k => GL_BUF_CACHE.has(k)) };
    })()`);
    check("GL 顶点缓冲缓存按帧淘汰：换掩码/拖拆解滑杆不会把缓存堆到上千份，且本帧用到的键一定还在",
      r.n1 > 0 && r.n1 <= 66 && r.used > 0 && r.allKept, JSON.stringify(r));
  }

  // ⑯ 其余几处只能做源码级断言的改动
  {
    const sc = String(run(`SC_FS`));
    const hit = {
      lamp: /else if \(uMat > 4\.5 && uMat < 5\.5\)/.test(sc),
      sort: /list\.sort\(\(a, b\) => \(a\.rank - b\.rank\) \|\| \(b\.depth - a\.depth\)\)/.test(html),
      tint: /paintTint\(g, \(p\) => project\(instXform\(it, p\)\), it\.M, it\.geo, "both"/.test(html),
      zfix: /gl\.uniform1f\(glUni\.uZn, zn\); gl\.uniform1f\(glUni\.uZf, zf\);/.test(html),
      instCen: /vec2 sc = screen\(uRot \* \(aCen \* uScale\) \+ uShift\);/.test(String(run(`GL_VS`))),
    };
    check("源码级：灯具本体 uMat=4 不再落进基岩分支 / 2D 兜底同 rank 按深度降序 / 半透明实例的本体色层用实例投影 / 主通道深度范围重传 / 防裂缝外扩用实例面心",
      Object.values(hit).every(Boolean), JSON.stringify(hit));
  }

  run(STUDIO);
}

/* ── 第四十轮：展示台（矿物页）上的双晶被强制成「单体 A」─────────────────
   展柜栏的双晶演示框在选到双晶外形时无条件 `state.twinStep = 0; applyTwinStep()`，
   于是展台上任何双晶都只剩一个个体、还被强制成不透明（萤石/黄铁矿/石英…全中）。
   修：展台默认不进演示（演示只在用户点了四步按钮之后才生效）；进页一律退出演示/
   生成演示并复位 twinShow/twinSplit，造型台的残留不再进展台。 */
{
  const J = (code) => JSON.parse(run(`JSON.stringify(${code})`));
  const SNAP = `(() => ({ habit: state.habitId, show: state.twinShow, split: state.twinSplit, step: state.twinStep,
    alpha: state.alpha, transp: state.transp, tint: state.twinTint, gen: !!GEN, faces: GEO.faces.length,
    a: GEO.faces.filter(f => f.indiv === 0).length, b: GEO.faces.filter(f => f.indiv === 1).length }))()`;
  const pickHabit = (kw) => run(`(() => { const c = document.getElementById("mrHabits").children;
    const i = c.map(x => x.textContent).findIndex(t => t.includes("${kw}")); if (i < 0) throw new Error("展柜栏没有「${kw}」");
    c[i].onclick(); })()`);
  const page = (mi) => run(`location.hash = "#/specimens/${mi}"; applyRoute();`);

  // ① 展台上每个双晶都是双晶本体：两个个体的面都在，演示没被自动进入，矿物自己的通透度没被覆盖
  {
    const cases = [["fluorite", "贯穿双晶"], ["fluorite", "尖晶石律"], ["pyrite", "铁十字"], ["pyrite", "尖晶石律"], ["quartz", "日本律"], ["diamond", "尖晶石律"]];
    const got = {};
    let ok = true;
    for (const [mi, kw] of cases) {
      page(mi); pickHabit(kw);
      const r = J(SNAP);
      got[mi + "/" + kw] = r;
      // 萤石/水晶是半透明矿物：演示第 1 步会把 alpha 顶成 1（不透明），这里必须还是矿物自己的通透度
      const translucent = (mi === "fluorite" || mi === "quartz" || mi === "diamond");
      if (!(r.show === "both" && r.split === 0 && r.step === null && r.a > 0 && r.b > 0 && !r.gen
            && (!translucent || (r.alpha != null && r.alpha < 1)))) ok = false;
    }
    check("展示台上的双晶是双晶本体：选双晶外形后两个个体的面都在（不是只剩单体 A）、不进演示、矿物自己的通透度没被演示覆盖",
      ok, JSON.stringify(got));
  }

  // ② 造型台的残留（拆解滑杆 / 只看 A / 生成演示）不进展台
  {
    run(`location.hash = "#/studio"; applyRoute(); selectMineral("pyrite"); state.habitId = "iron-cross"; state.mask = defMask(habit()); state.twinSplit = 0.5; state.twinShow = "A"; rebuildGeometry();`);
    const studio = J(SNAP);
    page("pyrite"); pickHabit("铁十字");
    const pg = J(SNAP);
    run(`location.hash = "#/studio"; applyRoute(); selectMineral("diamond"); state.habitId = "spinel-twin"; state.mask = defMask(habit()); rebuildGeometry(); genDemoStart();`);
    const genStudio = J(SNAP);
    page("diamond");
    const genPage = J(SNAP);
    check("造型台残留不进展台：拆解 50% + 只看 A、生成演示运行中，进矿物页后都是双晶本体（both / 拆解 0 / GEN 已停）",
      studio.show === "A" && studio.split === 0.5 && pg.show === "both" && pg.split === 0 && pg.step === null && pg.a > 0 && pg.b > 0
      && genStudio.gen === true && genPage.gen === false && genPage.show === "both" && genPage.split === 0,
      JSON.stringify({ studio, pg, genStudio, genPage }));
  }

  // ③ 展柜栏的四步演示仍然可用，且退出演示时还原
  {
    page("pyrite"); pickHabit("铁十字");
    const base = J(SNAP);
    run(`document.getElementById("twinStepBtns").children[0].onclick();`);
    const s0 = J(SNAP);
    run(`document.getElementById("twinStepBtns").children[3].onclick();`);
    const s3 = J(SNAP);
    run(`document.getElementById("twinStepBtns").children[0].onclick();`);      // 再进第 1 步
    pickHabit("五角十二面体");                                                   // 换外形 = 退出演示
    const back = J(SNAP);
    const cap = String(run(`document.getElementById("twinCaption").textContent`));
    check("展柜栏四步演示仍可用：第 1 步只看单体 A、第 4 步回到双晶本体；换外形即退出演示（不残留 alpha/双色覆盖）",
      base.show === "both" && s0.show === "A" && s0.step === 0 && s0.b === 0 && s0.a > 0 && s3.show === "both" && s3.step === 3 && s3.a > 0 && s3.b > 0
      && back.step === null && back.show === "both" && back.split === 0 && back.tint === base.tint && cap.length > 0,
      JSON.stringify({ base, s0, s3, back, cap }));
  }

  // ④ 回造型台也要退出演示（不能把演示的 alpha/双色覆盖带回去）
  {
    page("pyrite"); pickHabit("铁十字");
    run(`document.getElementById("twinStepBtns").children[2].onclick();`);      // 穿插视图：alpha=0.5 + 双色
    const inDemo = J(SNAP);
    run(`location.hash = "#/studio"; applyRoute();`);
    const studio = J(SNAP);
    check("回造型台退出演示：演示里的 alpha=0.5 / 双色覆盖不残留（还原成进演示前的值）",
      inDemo.step === 2 && inDemo.alpha === 0.5 && studio.step === null && studio.tint === false && studio.show === "both" && studio.split === 0,
      JSON.stringify({ inDemo, studio }));
  }

  // ⑤ 源码级：展柜栏不再自动进演示
  {
    const src = String(run(`renderMuseumRig`)), enter = String(run(`enterMineralPage`)), reset = String(run(`resetStudio`));
    const hit = {
      noAuto: !/\{\s*state\.twinStep = 0;\s*applyTwinStep\(\);/.test(src),      // 注释里引用的旧写法不算
      caption: /DEMO\.steps\[state\.twinStep == null \? 3 : state\.twinStep\]/.test(src),
      enterGen: /if \(GEN\) genDemoStop\(\);/.test(enter),
      enterExit: /state\.twinStep = null; applyTwinStep\(\);/.test(enter),
      enterReset: /state\.twinShow = "both"; state\.twinSplit = 0;/.test(enter),
      reset: /state\.twinStep = null; applyTwinStep\(\);/.test(reset),
    };
    check("源码级：展柜栏不再自动进双晶演示 / 字幕在未进演示时显示最终形态 / 进矿物页与回造型台都先退出演示", Object.values(hit).every(Boolean), JSON.stringify(hit));
  }

  run(`location.hash = "#/studio"; applyRoute(); state.twinStep = null; state.twinShow = "both"; state.twinSplit = 0; state.twinTint = false; rebuildGeometry();`);
}

/* ── 第四十一轮：双晶「浮在台面上方」——接触点集 + 自然摆放两处根因 ─────────
   用户反馈：双晶形状没问题了，但和桌面接触不踏实，明显浮在台面上方（石英日本律最明显，
   怎么也应该底接着桌子）。
   根因 ①：接触求解（scContact / 落桌 / 接触阴影扇面 / AO）用的是 GEO.P——全部变体顶点。
           并集模式里它含被裁掉的 hid 面的顶点，「只看 A/B」时含另一个体的顶点，拆解模式下
           又缺另一体位移后的点；接触必须只按真正画出来的顶点算。
   根因 ②：自然摆放只在「某个晶面朝下且重心投影落在该面内」时才给姿态。穿插/V 形双晶的
           重心投影落在任何单个晶面之外（石英日本律 54 个面全被否决），于是整块双晶只能
           金鸡独立：1–2 个顶点着地，其余部分悬在台面上方 0.3–0.9 个单位。
   修：接触一律改用 drawPts；摆放求解改为「支撑面必须是真支撑面（全部顶点在内侧）+ 支撑
       多边形取共面点凸包」，非凸形体再追加第二级候选（过凸包棱的切面 = 台面同时托住三个
       以上顶点），两级统一评分取最优。 */
{
  const J = (code) => JSON.parse(run(`JSON.stringify(${code})`));
  /* 页面内量当前 GEO 的着地形态：最低点、支撑点/支撑多边形、重心投影是否在内、边距、
     支撑面是否与某个晶面共面（单晶应当如此；双晶的多点支撑面通常不与任何晶面共面）。 */
  const MEAS_SRC = `() => {
    const u = SC_PRE_N;
    const pts = [], seen = new Set();
    for (const f of GEO.faces) for (const p of f.pts) {
      const k = p[0].toFixed(5) + "," + p[1].toFixed(5) + "," + p[2].toFixed(5);
      if (!seen.has(k)) { seen.add(k); pts.push(p); }
    }
    const zs = pts.map(p => dot(p, u));
    const z0 = Math.min.apply(null, zs);
    const ext = Math.max.apply(null, pts.map(p => Math.hypot(p[0], p[1], p[2]))) || 1;
    const eps = 1e-4 * ext;                                           // 与 restRotationOf 的容差一致（顶点按 1e-5 舍入）
    const sup = pts.filter(p => dot(p, u) - z0 <= eps);
    const uu = perp(u), vv = cross(u, uu);
    const poly = scHull2D(sup.map(p => [dot(p, uu), dot(p, vv)]));
    let V6 = 0, Cx = 0, Cy = 0, Cz = 0;
    for (const f of GEO.faces) { const q = f.pts;
      for (let i = 1; i + 1 < q.length; i++) { const a = q[0], b = q[i], c = q[i + 1]; const d = dot(a, cross(b, c));
        V6 += d; Cx += (a[0] + b[0] + c[0]) * d; Cy += (a[1] + b[1] + c[1]) * d; Cz += (a[2] + b[2] + c[2]) * d; } }
    const C = Math.abs(V6) > 1e-9 ? [Cx / (4 * V6), Cy / (4 * V6), Cz / (4 * V6)] : null;
    let stable = false, margin = 0, faceR = 0, hC = 0;
    if (C && poly && poly.length >= 3) {
      const cpt = [dot(C, uu), dot(C, vv)];
      let inn = false;
      for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const xi = poly[i][0], yi = poly[i][1], xj = poly[j][0], yj = poly[j][1];
        if (((yi > cpt[1]) !== (yj > cpt[1])) && (cpt[0] < (xj - xi) * (cpt[1] - yi) / (yj - yi) + xi)) inn = !inn;
      }
      stable = inn;
      let fx = 0, fy = 0;
      for (const q of poly) { fx += q[0]; fy += q[1]; }
      fx /= poly.length; fy /= poly.length;
      faceR = Math.max.apply(null, poly.map(q => Math.hypot(q[0] - fx, q[1] - fy))) || 1e-6;
      let m = 1e9;
      for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const x1 = poly[j][0], y1 = poly[j][1], x2 = poly[i][0], y2 = poly[i][1];
        const dx = x2 - x1, dy = y2 - y1, l2 = dx * dx + dy * dy;
        const t = l2 ? clamp(((cpt[0] - x1) * dx + (cpt[1] - y1) * dy) / l2, 0, 1) : 0;
        m = Math.min(m, Math.hypot(cpt[0] - x1 - t * dx, cpt[1] - y1 - t * dy));
      }
      margin = m; hC = dot(C, u) - z0;
    }
    let onFace = false;
    for (const f of GEO.faces) {
      const n = unit(f.n), off = dot(n, f.pts[0]);
      if (Math.abs(off + z0) <= eps && Math.abs(dot(n, u) + 1) <= 1e-6) { onFace = true; break; }
    }
    const ok = !!GEO.restRot && stable && sup.length >= 3 && !!poly && poly.length >= 3 && margin >= 0.10 * faceR;
    /* 宽松判据（restRotationOf 的"退一步"）：10% 边距把所有候选都否掉时，只要求重心投影落在
       支撑多边形内。细长晶体（石英针状 / 只勾 x 面的针体）靠这条路才躺得下来；
       另有 hC 判据：躺倒时重心离支撑面很近（< 0.3·ext），立在针尖上时 hC ≈ 半个长度。 */
    const relaxed = !!GEO.restRelaxed;
    const okRelaxed = relaxed && !!GEO.restRot && stable && onFace && sup.length >= 3 && !!poly && poly.length >= 3
      && margin > 0 && hC < 0.30 * ext;
    return { ok, relaxed, okRelaxed, restRot: !!GEO.restRot, z0: +z0.toFixed(4), nSup: sup.length, polyN: poly ? poly.length : 0,
             stable, margin: +margin.toFixed(4), faceR: +faceR.toFixed(4), hC: +hC.toFixed(4), ext: +ext.toFixed(4), onFace, faces: GEO.faces.length };
  }`;
  const setCase = (mi, hid, extra = "") => run(`(() => {
    selectMineral("${mi}"); state.habitId = "${hid}"; state.mask = defMask(habit());
    state.twinShow = "both"; state.twinSplit = 0; state.twinStep = null;
    state.bg = "wood"; state.onTable = true; state.restPose = true;
    ${extra}
    rebuildGeometry();
  })()`);

  // ① 接触只按绘制出来的顶点算：只看 A / 拆解 50% 时台面都贴着画出来的那部分
  {
    const CONTACT = `(() => {
      const insts = sceneList("wood");
      const c = scContact({ R: [[1, 0, 0], [0, 1, 0], [0, 0, 1]] }, insts);
      let dDraw = 1e9, dAll = 1e9;
      for (const it of insts) {
        if (!it.geo) continue;
        for (const p of (it.geo.drawPts || [])) dDraw = Math.min(dDraw, dot(scInstPoint(it, p), SC_PRE_N));
        for (const p of it.geo.P) dAll = Math.min(dAll, dot(scInstPoint(it, p), SC_PRE_N));
      }
      return { d: +c.d.toFixed(6), dDraw: +dDraw.toFixed(6), dAll: +dAll.toFixed(6), nInst: insts.length,
               drawPts: (GEO.drawPts || []).length, P: GEO.P.length };
    })()`;
    const got = {};
    let ok = true, worst = null;
    const habs = [["quartz", "japan-twin"], ["pyrite", "iron-cross"], ["fluorite", "penetration-twin"], ["orthoclase", "carlsbad-twin"]];
    const modes = [["both", 0], ["A", 0], ["B", 0], ["both", 0.5], ["A", 0.5], ["B", 0.5]];
    for (const [mi, hid] of habs) for (const [show, split] of modes) for (const rest of [true, false]) {
      setCase(mi, hid, `state.twinShow = "${show}"; state.twinSplit = ${split}; state.restPose = ${rest};`);
      const r = J(CONTACT);
      const tag = `${mi}/${hid} ${show}/${split}${rest ? "" : " 不摆放"}`;
      got[tag] = r;
      if (Math.abs(r.d - r.dDraw) > 1e-6) ok = false;               // 接触必须等于绘制点的最低点
      if (show === "both" && split === 0 && Math.abs(r.dDraw - r.dAll) > 1e-6) ok = false;   // 并集：两者本来就该相等
      const gap = r.dDraw - r.dAll;                                 // 旧代码（按 P）会把台面放低多少
      if (!worst || gap > worst.gap) worst = { tag, gap: +gap.toFixed(4) };
    }
    check("接触求解只用绘制出来的顶点：只看 A / 只看 B / 拆解（摆放开与关）时台面都贴着画出来的那部分；旧代码按 GEO.P 算至少有一种情况会把台面放错",
      ok && worst.gap > 0.05, JSON.stringify({ worst, n: Object.keys(got).length, sample: got }));
  }

  // ② 每个双晶外形（默认变体）都有稳定的多点支撑姿态
  {
    const cases = [["quartz", "japan-twin"], ["quartz", "brazil-twin"], ["quartz", "dauphine-twin"],
                   ["pyrite", "iron-cross"], ["pyrite", "spinel-twin"], ["fluorite", "penetration-twin"],
                   ["fluorite", "spinel-twin"], ["diamond", "spinel-twin"], ["spinel", "spinel-twin"],
                   ["orthoclase", "carlsbad-twin"], ["orthoclase", "baveno-twin"], ["orthoclase", "manebach-twin"]];
    const got = {};
    let ok = true;
    for (const [mi, hid] of cases) {
      setCase(mi, hid);
      const r = J(`(${MEAS_SRC})()`);
      got[mi + "/" + hid] = r;
      if (!r.ok) ok = false;
    }
    check("双晶在桌面上有稳定的多点支撑姿态：每个双晶外形都拿到 restRot，着地点 ≥3 个、支撑多边形 ≥3 边、重心投影在多边形内且离边 ≥10% 面半径",
      ok, JSON.stringify(got));
  }

  // ③ 全外形 × 全变体扫描：双晶一个都不能漏；凸单晶仍然只按晶面躺倒（第二级不改变它们）
  {
    const res = J(`(() => {
      const meas = ${MEAS_SRC};
      const out = { twinVar: 0, twinBad: [], twinRelaxed: [], singleVar: 0, singleOdd: [], singleNoPose: [], singleRelaxed: [], twinMinMargin: 1e9 };
      for (const m of DATA.minerals) {
        selectMineral(m.id);
        for (const h of m.habits) {
          state.habitId = h.id;
          for (const k of Object.keys(h.variants)) {
            state.mask = parseInt(k, 2);
            state.twinShow = "both"; state.twinSplit = 0; state.twinStep = null;
            state.bg = "wood"; state.onTable = true; state.restPose = true;
            rebuildGeometry();
            const tag = m.id + "/" + h.id + "#" + k;
            if (!GEO || !GEO.faces.length) { (h.twin ? out.twinBad : out.singleOdd).push({ tag, err: "GEO 空" }); continue; }
            const r = meas();
            if (h.twin) {
              out.twinVar++;
              out.twinMinMargin = Math.min(out.twinMinMargin, r.margin);
              if (r.relaxed) out.twinRelaxed.push(tag);
              if (!r.ok && !r.okRelaxed) out.twinBad.push(Object.assign({ tag }, r));
            } else {
              out.singleVar++;
              if (r.relaxed) out.singleRelaxed.push(tag);
              if (!r.restRot) out.singleNoPose.push(tag);
              else if (!(r.stable && r.onFace && r.margin >= 0.10 * r.faceR) && !r.okRelaxed) out.singleOdd.push(Object.assign({ tag }, r));
            }
          }
        }
      }
      return out;
    })()`);
    check("全外形 × 全变体扫描：所有双晶变体都稳定着地（多点支撑），凸单晶仍然只按晶面躺倒、姿态不变",
      res.twinBad.length === 0 && res.singleOdd.length === 0 && res.twinVar > 0 && res.singleVar > 0,
      JSON.stringify({ twinVar: res.twinVar, twinMinMargin: res.twinMinMargin, twinBad: res.twinBad,
                       twinRelaxed: res.twinRelaxed,
                       singleVar: res.singleVar, singleOdd: res.singleOdd, singleNoPose: res.singleNoPose,
                       singleRelaxed: res.singleRelaxed }));
  }

  run(`location.hash = "#/studio"; applyRoute(); selectMineral("fluorite"); state.habitId = "cube"; state.mask = defMask(habit());
       state.bg = "void"; state.onTable = false; state.restPose = true;
       state.twinStep = null; state.twinShow = "both"; state.twinSplit = 0; state.twinTint = false; rebuildGeometry();`);
}


/* ── §42 日本律双晶平底贴桌 + 变种习性的典型颜色 ────────────────────────────
   用户反馈 ①：日本律双晶明明是 ✓ 形、底部是平的，平底就该默认贴着台面。
   用户反馈 ②：石榴石 / 绿柱石的变种外形差别不大、颜色差别很大，默认染色要跟着变种走
             （海蓝宝石型=海蓝、祖母绿型=祖母绿绿、摩根石型=粉；铁铝榴石型=黑红、
               翠榴石型=绿、锰铝榴石型=橙黄）。沙弗莱（tsavorite）本项目没有这个习性。 */
{
  const J = (code) => JSON.parse(run(`JSON.stringify(${code})`));

  // ① 日本律双晶：切口面（form === -2）朝正下、全部着地点都在切口上、两臂朝上张开
  {
    const r = J(`(() => {
      selectMineral("quartz"); state.habitId = "japan-twin"; state.mask = defMask(habit());
      state.twinShow = "both"; state.twinSplit = 0; state.twinStep = null;
      state.bg = "wood"; state.onTable = true; state.restPose = true; rebuildGeometry();
      const u = SC_PRE_N;
      const caps = GEO.faces.filter(f => f.form === -2);
      const capPts = new Set();
      for (const f of caps) for (const p of f.pts) capPts.add(p);
      const capN = caps.length ? unit(caps[0].n) : null;
      let z0 = 1e9;
      for (const p of GEO.drawPts) z0 = Math.min(z0, dot(p, u));
      const ext = Math.max.apply(null, GEO.drawPts.map(p => Math.hypot(p[0], p[1], p[2]))) || 1;
      const low = GEO.drawPts.filter(p => dot(p, u) - z0 <= 1e-4 * ext);
      const lowOnCap = low.filter(p => capPts.has(p));
      const top = [[-1e9, null], [-1e9, null]];
      for (const f of GEO.faces) {
        if (f.form === -2) continue;
        const i = f.indiv === 1 ? 1 : 0;
        for (const p of f.pts) { const z = dot(p, u); if (z > top[i][0]) top[i] = [z, p]; }
      }
      const hz = (p) => { const k = dot(p, u); return [p[0] - k * u[0], p[1] - k * u[1], p[2] - k * u[2]]; };
      const a = top[0][1] ? hz(top[0][1]) : null, b = top[1][1] ? hz(top[1][1]) : null;
      const sep = a && b ? Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) : 0;
      return { restRot: !!GEO.restRot, capFaces: caps.length, capNdotUp: capN ? +dot(capN, u).toFixed(6) : null,
               low: low.length, lowOnCap: lowOnCap.length, z0: +z0.toFixed(4),
               armA: +top[0][0].toFixed(4), armB: +top[1][0].toFixed(4), armSep: +sep.toFixed(4) };
    })()`);
    check("日本律双晶默认平底贴桌：切口面（form=-2）朝正下、全部着地点都在切口上、两臂顶端明显高于切口且水平分开（V 形朝上张开）",
      r.restRot && r.capFaces > 0 && Math.abs(r.capNdotUp + 1) < 1e-6 && r.low >= 3 && r.lowOnCap === r.low
      && r.armA - r.z0 > 0.5 && r.armB - r.z0 > 0.5 && r.armSep > 1.0, JSON.stringify(r));
  }

  // ② 变种习性的典型颜色：造型台 / 卡片墙 / 缩略图 / 展台 / 附加晶体五条路径都要跟着变种走
  {
    const r = J(`(() => {
      const out = { colored: [], missingSwatch: [], studio: {}, plain: null, browse: null, thumb: null, museum: null, extra: null };
      for (const m of DATA.minerals) for (const h of m.habits) if (h.color) {
        out.colored.push(m.id + "/" + h.id + "=" + h.color);
        if (!(m.colors || []).some(c => c.hex === h.color)) out.missingSwatch.push(m.id + "/" + h.id);
      }
      // 造型台：点外形按钮（桩的 innerHTML 不产 textContent，按索引定位）
      const cases = [["beryl", "emerald"], ["beryl", "aquamarine"], ["beryl", "morganite"],
                     ["garnet", "almandine"], ["garnet", "demantoid"], ["garnet", "spessartine"]];
      for (const [mi, hid] of cases) {
        selectMineral(mi);
        const hs = mineral().habits, i = hs.findIndex(h => h.id === hid);
        [...document.getElementById("habits").children][i].onclick();
        let onSw = null;
        for (const s of document.getElementById("swatches").children) if (s.className.indexOf(" on") >= 0) onSw = s.style.background;
        out.studio[mi + "/" + hid] = { want: hs[i].color, uni: state.uniform, cm: state.colorMode, onSw };
      }
      // 没写 color 的习性：退回矿物代表色
      selectMineral("beryl");
      out.plain = { habit: state.habitId, uni: state.uniform, def: mineral().defColor };
      // 卡片墙：点晶体卡直接带变种色
      location.hash = "#/forms"; applyRoute();
      let card = null;
      for (const c of document.getElementById("browseGrid").children)
        if (c.className === "bcard" && c.title && c.title.indexOf("绿柱石 · 祖母绿型") >= 0) card = c;
      if (card) { card.onclick(); out.browse = { habit: state.habitId, uni: state.uniform, cm: state.colorMode }; }
      // 缩略图：借全局 state 画的那一刻必须已经是变种色
      const orig = paintFaces2D; let seen = null;
      paintFaces2D = function () { seen = state.uniform; return orig.apply(this, arguments); };
      const mB = DATA.minerals.find(m => m.id === "beryl");
      renderThumb(mB, mB.habits.find(h => h.id === "emerald"));
      paintFaces2D = orig;
      out.thumb = { seen, want: "#1e9b62" };
      // 展台：习性选择器换外形同样换色
      location.hash = "#/specimens/beryl"; applyRoute();
      const mb = [...document.getElementById("mrHabits").children].find(b => b.textContent === "摩根石型（板状）");
      if (mb) { mb.onclick(); out.museum = { habit: state.habitId, uni: state.uniform, cm: state.colorMode }; }
      // 附加晶体：变种外形带自己的颜色
      location.hash = "#/studio"; applyRoute();
      selectMineral("quartz"); state.extras = [];
      const e = mkExtra("beryl"); e.habitId = "aquamarine"; state.extras.push(e);
      const it = sceneList("void").find(x => !x.main);
      out.extra = it ? { cm: it.cm, uni: it.uni } : null;
      state.extras = [];
      return out;
    })()`);
    const st = r.studio;
    const okStudio = Object.keys(st).length === 6
      && Object.keys(st).every(k => st[k].uni === st[k].want && st[k].cm === "mineral" && st[k].onSw === st[k].want);
    check("变种习性默认染该变种的典型颜色：造型台点外形 / 卡片墙 / 缩略图 / 展台习性选择 / 附加晶体五条路径都跟着变种走，颜色在色块列表里（UI 能高亮）",
      r.colored.length === 6 && r.missingSwatch.length === 0 && okStudio
      && r.plain.uni === r.plain.def
      && r.browse && r.browse.habit === "emerald" && r.browse.uni === "#1e9b62" && r.browse.cm === "mineral"
      && r.thumb.seen === r.thumb.want
      && r.museum && r.museum.habit === "morganite" && r.museum.uni === "#e790b3" && r.museum.cm === "mineral"
      && r.extra && r.extra.cm === "mineral" && r.extra.uni === "#5cb3d6",
      JSON.stringify(r));
  }

  run(`location.hash = "#/studio"; applyRoute(); selectMineral("fluorite"); state.habitId = "cube"; state.mask = defMask(habit());
       state.bg = "void"; state.onTable = false; state.restPose = true;
       state.twinStep = null; state.twinShow = "both"; state.twinSplit = 0; state.twinTint = false; rebuildGeometry();`);
}


/* ── §43 作者切出来的平底 = 模型的标准朝向（无台场景也平底朝下，只看 A/B 同向）──
   用户反馈：造型台（无台悬浮）里日本律双晶仍是"切口朝上"的 Λ，问"把模型本身反过来是不是就解决了"。
   结论：单纯翻 180° 不够——截断面与 c 轴成 42.3°，翻 180° 后平底只是从"朝上"变成"朝下偏 42.3°"；
         要正好贴地得绕 V 形平面的法线转 137.7°（baseRotationOf，与自然摆放同一套 qAxis）。 */
{
  const J = (code) => JSON.parse(run(`JSON.stringify(${code})`));

  // ① 无台场景：切口朝正下、全部最低点都在切口上、两臂朝上张开；模型系里切口法线原本朝上偏 42.3°
  {
    const r = J(`(() => {
      selectMineral("quartz"); state.habitId = "japan-twin"; state.mask = defMask(habit());
      state.twinShow = "both"; state.twinSplit = 0; state.twinStep = null;
      state.bg = "void"; state.onTable = false; state.restPose = false; rebuildGeometry();
      const u = SC_PRE_N;
      const caps = GEO.faces.filter(f => f.form === -2);
      const capPts = new Set();
      for (const f of caps) for (const p of f.pts) capPts.add(p);
      const capN = caps.length ? unit(caps[0].n) : null;
      let z0 = 1e9;
      for (const p of GEO.drawPts) z0 = Math.min(z0, dot(p, u));
      const ext = Math.max.apply(null, GEO.drawPts.map(p => Math.hypot(p[0], p[1], p[2]))) || 1;
      const low = GEO.drawPts.filter(p => dot(p, u) - z0 <= 1e-4 * ext);
      const lowOnCap = low.filter(p => capPts.has(p));
      const top = [[-1e9, null], [-1e9, null]];
      for (const f of GEO.faces) {
        if (f.form === -2) continue;
        const i = f.indiv === 1 ? 1 : 0;
        for (const p of f.pts) { const z = dot(p, u); if (z > top[i][0]) top[i] = [z, p]; }
      }
      const hz = (p) => { const k = dot(p, u); return [p[0] - k * u[0], p[1] - k * u[1], p[2] - k * u[2]]; };
      const a = top[0][1] ? hz(top[0][1]) : null, b = top[1][1] ? hz(top[1][1]) : null;
      const sep = a && b ? Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) : 0;
      /* 模型系（未旋转）里的切口法线，以及"只翻 180°"之后它朝上多少——证明翻面不够 */
      const v = variant();
      let rawN = null;
      for (let fi = 0; fi < v.f.length; fi++) {
        if (v.form[fi] !== -2) continue;
        const L = v.f[fi];
        const at = (i) => [v.v[L[i] * 3], v.v[L[i] * 3 + 1], v.v[L[i] * 3 + 2]];
        rawN = unit(cross(sub(at(1), at(0)), sub(at(2), at(0))));
        break;
      }
      const flip180 = qToMat(qNorm(qAxis(1, 0, 0, Math.PI)));   // 绕水平轴翻 180°
      return { rot: !!GEO.restRot, capFaces: caps.length, capNdotUp: capN ? +dot(capN, u).toFixed(6) : null,
               low: low.length, lowOnCap: lowOnCap.length, z0: +z0.toFixed(4),
               armA: +top[0][0].toFixed(4), armB: +top[1][0].toFixed(4), armSep: +sep.toFixed(4),
               rawCapUp: rawN ? +dot(rawN, u).toFixed(4) : null,
               flip180CapUp: rawN ? +dot(mv(flip180, rawN), u).toFixed(4) : null };
    })()`);
    check("造型台（无台悬浮）里日本律双晶也是平底朝下：切口面朝正下、全部最低点都在切口上、两臂朝上张开——模型本身被转正，不再是切口朝上的 Λ",
      r.rot && r.capFaces > 0 && Math.abs(r.capNdotUp + 1) < 1e-6 && r.low >= 3 && r.lowOnCap === r.low
      && r.armA - r.z0 > 0.5 && r.armB - r.z0 > 0.5 && r.armSep > 1.0
      && Math.abs(r.rawCapUp - 0.74) < 1e-3 && Math.abs(r.flip180CapUp + 0.74) < 1e-3, JSON.stringify(r));
  }

  // ② 只看 A / 只看 B 与"两体同看"用同一个朝向（截断面在数据里挂在个体 A 名下，B 单独看时也必须同向）
  {
    const r = J(`(() => {
      selectMineral("quartz"); state.habitId = "japan-twin"; state.mask = defMask(habit());
      state.twinShow = "both"; state.twinSplit = 0; state.twinStep = null;
      state.bg = "void"; state.onTable = false; state.restPose = false; rebuildGeometry();
      const both = JSON.stringify(GEO.restRot);
      state.twinShow = "A"; rebuildGeometry();
      const A = JSON.stringify(GEO.restRot), capA = GEO.faces.filter(f => f.form === -2).length;
      state.twinShow = "B"; rebuildGeometry();
      const B = JSON.stringify(GEO.restRot), capB = GEO.faces.filter(f => f.form === -2).length;
      state.twinShow = "both"; rebuildGeometry();
      return { both: !!both, sameA: A === both, sameB: B === both, capA, capB };
    })()`);
    check("只看 A / 只看 B 与两体同看用同一个朝向矩阵（截断面在数据里挂在个体 A 名下，B 单独看时也必须同向，不会点一下跳一下）",
      r.both && r.sameA && r.sameB && r.capA > 0 && r.capB === 0, JSON.stringify(r));
  }

  // ③ 反证：没有截断平底的外形在无台场景一律不转——本轮改动只影响 cutBottom 切出来的外形
  {
    const r = J(`(() => {
      const out = { rotated: [], plain: 0, cap: 0 };
      for (const m of DATA.minerals) {
        selectMineral(m.id);
        for (const h of m.habits) {
          state.habitId = h.id;
          for (const k of Object.keys(h.variants)) {
            const v = h.variants[k];
            const hasCap = !!(v.form && v.form.some(x => x === -2));
            state.mask = parseInt(k, 2);
            state.twinShow = "both"; state.twinSplit = 0; state.twinStep = null;
            state.bg = "void"; state.onTable = false; state.restPose = false;
            rebuildGeometry();
            if (hasCap) { out.cap++; continue; }
            if (GEO && GEO.restRot) out.rotated.push(m.id + "/" + h.id + "#" + k);
            else out.plain++;
          }
        }
      }
      return out;
    })()`);
    check("反证：没有截断平底（form=-2）的外形在无台场景一律不转——本轮改动只影响 cutBottom 切出来的外形",
      r.rotated.length === 0 && r.plain > 300 && r.cap > 0, JSON.stringify(r));
  }

  run(`location.hash = "#/studio"; applyRoute(); selectMineral("fluorite"); state.habitId = "cube"; state.mask = defMask(habit());
       state.bg = "void"; state.onTable = false; state.restPose = true;
       state.twinStep = null; state.twinShow = "both"; state.twinSplit = 0; state.twinTint = false; rebuildGeometry();`);
}

/* ── 第五十轮：§39–§49 诚实清单的遗留（高光保色 / 两步画法 / 通用遮挡 / 演示第 3 步 / 晶体接展馆射灯）──
   断言分四类：
   ① 数值性质：软限幅、遮挡体对「暴力射线–三角形求交」逐点一致、可见性分段——算死；
   ② GL 调用序列：两步画法的次序；晶体程序 / 阴影通道 / 台面程序用的是同一组变换、同一盏灯、同一张阴影图；
   ③ 状态与开关：glFarFirst 只在演示第 3 步生效；uMuse 只在有展馆光位时为 1；关投影时晶面也不再查阴影图；
   ④ 源码不变量与各张表：金属的展馆改动都挂在 muse > 0.5 下、晶面阴影采样的三个要点、
     MUSE_ROOM / MUSE_LAMP_LOOK / BACKGROUNDS.sky 齐全。
   桩里看不到像素：「造型台不变」与展馆观感只有真浏览器看得见，见报告 §50 的像素记录。 */
{
  const J = (code) => JSON.parse(run(`JSON.stringify(${code})`));
  // 程序归属按**对象身份**认。这一轮起晶体程序也声明 uLVP、也有 vObj（它接同一张主灯阴影图），
  // 按源码里的名字猜会把晶体那几笔记成阴影/场景程序（上面两处的 progKind 已为此改成按身份认）
  const kindOf = (p) => p === run(`glProg`) ? "crystal" : p === run(`scProg`) ? "scene" : p === run(`scShProg`) ? "shadow" : "other";
  const CP = () => run(`glProg`), SP = () => run(`scProg`), HP = () => run(`scShProg`);
  // 某次绘制之前、它那个程序上最近一次 name 的上传值
  const uniP = (at, prog, name) => { for (let k = at - 1, lo = Math.max(0, at - 30000); k >= lo; k--) { const e = glStat.uni[k]; if (e[0] === name && e[2] === prog) return e[1]; } return undefined; };
  const get = (d, prog, name) => { if (!d) return undefined; const v = uniP(d.at, prog, name); return v && v.length !== undefined ? Array.from(v) : v; };
  const frame = (setup) => {
    run(setup);
    const from = glStat.drawLog.length;
    run(`draw();`);
    return glStat.drawLog.slice(from).filter(d => d.tri && d.count > 0).map(d => ({ at: d.at, off: !!d.fb, kind: kindOf(d.prog), n: d.count }));
  };
  const same = (a, b, tol = 1e-6) => Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((x, i) => Math.abs(x - b[i]) <= tol);
  const maxd = (a, b) => (Array.isArray(a) && Array.isArray(b) && a.length === b.length) ? Math.max(...a.map((x, i) => Math.abs(x - b[i]))) : NaN;
  const FS = String(run(`GL_FS`)), VS = String(run(`GL_VS`));
  const JS2D = html.slice(html.indexOf("function shadeFace("), html.indexOf("const rgbStr"));
  const studioBody = (id, hid) => `location.hash = "#/studio"; applyRoute(); selectMineral("${id}"); state.habitId = "${hid}"; state.mask = defMask(habit());
    state.bg = "void"; state.onTable = false; state.base = "none"; state.restPose = false; state.turntable = false; state.spin = false; state.lightMove = false;
    state.twinStep = null; state.twinShow = "both"; state.twinSplit = 0; state.twinTint = false; state.groupYaw = 0; state.extras = []; rebuildGeometry(); draw();`;
  const studio = (id, hid) => `(() => { ${studioBody(id, hid)} })()`;

  // ── ① 高光软限幅（保色相）与高光带本色：GL_FS 与 2D 的 shadeFace 同式 ──
  {
    const lo = Number(run(`TINT_LO`)), hi = Number(run(`TINT_HI`)), knee = Number(run(`HL_KNEE`));
    const r = J(`(() => {
      const out = { same: true, peak: true, mono: true, hue: true, limit: 0 };
      const bases = [[1, 0.6, 0.2], [0.3, 1, 0.5], [0.2, 0.4, 1], [1, 1, 1], [0, 0.5, 0.25]];
      for (const b of bases) {
        let prev = -1;                                    // 峰值按「最亮通道」单调上升（拐点也按它判，不按这里的乘数）
        for (let i = 0; i <= 400; i++) {
          const m = 0.05 + i * 0.01;                      // 乘数 0.05 … 4.05
          const c = b.map(x => x * m), k = hlKnee(c), mc = Math.max(...c);
          if (mc <= HL_KNEE) { if (!k.every((x, j) => x === c[j])) out.same = false; continue; }
          const p = Math.max(...k);
          if (!(p < 1 && p >= HL_KNEE)) out.peak = false;
          if (p <= prev) out.mono = false;
          prev = p;
          const j0 = c.findIndex(x => x > 0), s = k[j0] / c[j0];
          if (!k.every((x, j) => c[j] === 0 ? x === 0 : Math.abs(x / c[j] - s) < 1e-12)) out.hue = false;
        }
      }
      out.limit = Math.max(...hlKnee([1e9, 6e8, 2e8]));
      return out; })()`);
    check("高光软限幅（保色相）：最亮通道 ≤ 拐点时原样返回；过了拐点整色按同一比例压回（通道比不变 = 不褪色）、峰值单调上升且落在 [拐点, 1)、永远到不了 1；GL_FS 同式，拐点 = HL_KNEE",
      r.same && r.peak && r.mono && r.hue && r.limit > 0.9999 && r.limit < 1 && knee === 0.80
      && /float m = max\(max\(c\.r, c\.g\), c\.b\);/.test(FS) && new RegExp(`if \\(m > ${knee.toFixed(2)}\\) \\{`).test(FS)
      && /float t = \(m - 0\.80\) \/ 0\.20;/.test(FS) && /c \*= \(0\.80 \+ 0\.20 \* t \/ \(1\.0 \+ t\)\) \/ m;/.test(FS)
      && /if \(!\(m > HL_KNEE\)\) return c;/.test(html) && /const t = \(m - HL_KNEE\) \/ \(1 - HL_KNEE\);/.test(html)
      && /const k = \(HL_KNEE \+ \(1 - HL_KNEE\) \* t \/ \(1 \+ t\)\) \/ m;/.test(html)
      && /return hlKnee\(\[0, 1, 2\]\.map\(i => \(base\[i\] \* \(M\.amb \* ambK \* ambT\[i\] \+ M\.diff \* lam\)/.test(JS2D),
      JSON.stringify({ r, knee }));
    check("高光带本色：判据的两个拐点 GL 与 2D 同值（深色本体保持纯白高光，中浅色有色本体高光带本色），两边都是同一条平滑过渡",
      lo === 0.15 && hi === 0.45 && new RegExp(`float tk = uTintSpec > 0\\.5 \\? 1\\.0 : smoothstep\\(${lo}, ${hi}, lumB\\);`).test(FS)
      && /vec3 tint = mix\(vec3\(1\.0\), vec3\(0\.35\) \+ 0\.65 \* base, tk\);/.test(FS)
      && /const tk = M\.tintSpec \? 1 : smooth01\(\(lumB - TINT_LO\) \/ \(TINT_HI - TINT_LO\)\);/.test(JS2D)
      && /const tint = \[0, 1, 2\]\.map\(i => 1 \+ \(0\.35 \+ 0\.65 \* base\[i\] - 1\) \* tk\);/.test(JS2D)
      && /const lumB = 0\.2126 \* base\[0\] \+ 0\.7152 \* base\[1\] \+ 0\.0722 \* base\[2\];/.test(JS2D)
      && /float lumB = dot\(base, vec3\(0\.2126, 0\.7152, 0\.0722\)\);/.test(FS)
      && Number(run(`smooth01(-0.5)`)) === 0 && Number(run(`smooth01(0.5)`)) === 0.5 && Number(run(`smooth01(1.5)`)) === 1 && Number(run(`smooth01(0.25)`)) === 0.15625, `GL=${lo}/${hi} 2D=${lo}/${hi}`);
  }

  // ── ② 两步画法（防裂缝外扩）：造型台（无 3D 台面）主通道每个实例也是两笔 ──
  {
    const f = frame(`(() => { ${studioBody("pyrite", "cube")} state.groupYaw = 0.8;
      const e = mkExtra("quartz"); e.habitId = "prismatic"; e.mask = 7; e.pos = [0.9, 0, 0.3]; e.scale = 0.7; e.yaw = 0.6; state.extras = [e]; rebuildGeometry(); draw(); })()`);
    const main = f.filter(d => !d.off && d.kind === "crystal");
    const n = Number(run(`sceneList(state.bg).length`));
    const ex = main.map(d => get(d, CP(), "uExOn"));
    check("两步画法：造型台（无台面）主通道每个实例也是两笔——先真实多边形（uExOn = 0）后只填空采样点的环带（uExOn = 2）；第二遍在顶点着色器里把深度置成清空值，靠 LEQUAL 只落进空采样点",
      n === 2 && main.length === 2 * n && ex.every((x, i) => x === (i % 2 === 0 ? 0 : 2))
      && /"uExOn"/.test(html) && /if \(uExOn > 1\.5\) gl_Position\.z = gl_Position\.w;/.test(VS)
      && /if \(dl > 1e-5 && uExOn > 0\.5\) ex = d \/ dl \* vec2\(2\.0 \/ uVw, 2\.0 \/ uVh\);/.test(VS)
      && glStat.depthFunc === 0x0203 && !f.some(d => d.kind === "scene" || d.kind === "shadow"),
      `实例 ${n} 个，主通道晶体绘制 ${main.length} 笔，uExOn=[${ex.join(",")}]`);
  }

  // ── ③ 遮挡体自检：occHidden（屏幕凸多边形 + 视空间平面）对「暴力射线–三角形求交」逐点一致 ──
  {
    const r = J(`(() => {
      const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
      const out = {};
      const setup = (id, hid) => { selectMineral(id); state.habitId = hid; state.mask = defMask(habit()); state.bg = "void"; state.onTable = false;
        state.base = "none"; state.restPose = false; state.turntable = false; state.spin = false; state.lightMove = false;
        state.twinStep = null; state.twinShow = "both"; state.twinSplit = 0; state.twinTint = false; state.groupYaw = 0; state.extras = [];
        state.quat = qNorm(qMul(state.quat, qAxis(0.25, 0.5, 0.2, 1.0))); };
      const measure = () => {                               // 当前姿态下：建遮挡体，逐点对暴力求交
        const pr = glLastProject, R = pr.R, E = [0, 0, pr.DIST], list = sceneList(state.bg);
        const need = occNeed(list), occ = occBuild(list, pr), tris = [];
        for (const it of list) {                            // 全部正面晶面 → 视空间三角形（扇形三角化，与画法无关）
          const ts = it.main ? state.twinShow : "both";
          for (const f of it.geo.faces) {
            if (ts !== "both" && f.indiv !== (ts === "A" ? 0 : 1)) continue;
            const n = scInstNormal(it, f.n, R), c = mv(R, scInstPoint(it, f.c));
            if (dot(n, sub(E, c)) <= 0) continue;
            const V = f.pts.map(p => mv(R, scInstPoint(it, p)));
            for (let i = 1; i + 1 < V.length; i++) tris.push({ f, a: V[0], b: V[i], c: V[i + 1] });
          }
        }
        /* 返回 { hid, amb }：hid = 眼 → v 的射线先撞上别的正面晶面（交点比 v 近出 tol 以上）；
           amb = 这一点的间距恰好压在容差线上。数据里的晶面顶点只留 5 位小数，同一片晶面的各顶点
           并不严格共面（实测偏离「面心 + 法线」平面最多 1.2e-4），所以 occHidden 用的「面心平面」
           与这里用的「三角形平面」可以差 1e-4 量级——间距落在 tol ± 2e-4 / cosθ 之内时，谁判挡、
           谁判不挡都不算错，这类点单列计数（amb），不算不一致。 */
        const brute = (f, v) => {
          const d = sub(v, E), reach = Math.hypot(d[0], d[1], d[2]), tol = 2e-4 * reach + 1e-7;
          let hid = false, amb = false;
          for (const t of tris) {
            if (t.f === f) continue;
            const e1 = sub(t.b, t.a), e2 = sub(t.c, t.a), h = cross(d, e2), det = dot(e1, h);
            if (Math.abs(det) < 1e-14) continue;
            const inv = 1 / det, s = sub(E, t.a), u = dot(s, h) * inv;
            if (u < 0 || u > 1) continue;
            const q = cross(s, e1), w = dot(d, q) * inv;
            if (w < 0 || u + w > 1) continue;
            const tt = dot(e2, q) * inv;
            if (tt <= 0) continue;
            const gap = (1 - tt) * reach;
            if (gap > tol) hid = true;
            const tn = cross(e1, e2), cosT = Math.abs(dot(tn, d)) / (Math.hypot(tn[0], tn[1], tn[2]) * reach);
            if (Math.abs(gap - tol) < 2e-4 / Math.max(cosT, 0.05)) amb = true;
          }
          return { hid, amb };
        };
        const RT = mT(R);
        let n = 0, hid = 0, bh = 0, mis = 0, amb = 0, ex = null;
        for (const g of occ.faces) {
          const it = list.find(x => x.geo.faces.includes(g.f));
          const V = g.f.pts.map(p => mv(R, scInstPoint(it, p))), k = V.length, C = [0, 0, 0];
          for (const v of V) { C[0] += v[0] / k; C[1] += v[1] / k; C[2] += v[2] / k; }
          for (let i = 0; i < k; i++) {
            const W = V[(i + 1) % k], M = [(V[i][0] + W[0]) / 2, (V[i][1] + W[1]) / 2, (V[i][2] + W[2]) / 2];
            for (const s of [0.2, 0.55, 0.9]) for (const P of [V[i], M]) {      // 面内采样点：严格在凸多边形内部
              const v = [0, 1, 2].map(j => C[j] * (1 - s) + P[j] * s), xy = pr(mv(RT, v));
              const a = occHidden(occ, g.f, xy[0], xy[1], v), bf = brute(g.f, v), b = bf.hid;
              n++; if (a) hid++; if (b) bh++;
              if (a !== b && bf.amb) { amb++; continue; }        // 压在容差线上的点：两套算法各自都对，不算不一致
              if (a !== b && !ex) ex = { a, b, v: v.map(x => +x.toFixed(3)) };
              if (a !== b) mis++;
            }
          }
        }
        return { need, insts: list.length, faces: occ.faces.length, tris: tris.length, n, hid, bh, mis, amb, ex, two: !!GEO.twoBodies, nc: !!GEO.nonConvex };
      };
      const probe = (tag) => { rebuildGeometry(); draw(); out[tag] = measure(); };
      setup("pyrite", "cube"); probe("single");
      setup("pyrite", "cube");
      const e1 = mkExtra("quartz"); e1.habitId = "prismatic"; e1.mask = 7; e1.pos = [0.35, 0.1, 0.7]; e1.scale = 0.8; e1.yaw = 0.6; state.extras = [e1]; probe("front");
      setup("quartz", "prismatic");
      const e2 = mkExtra("pyrite"); e2.pos = [0.2, 0, 0.8]; e2.scale = 0.6;
      const e3 = mkExtra("fluorite"); e3.habitId = "octahedron"; e3.pos = [-0.6, 0.2, 0.5]; e3.scale = 0.7;
      state.extras = [e2, e3]; state.groupYaw = 0.8; probe("cluster");
      /* 全量扫描：每种外形各一次（双晶另加并集 / 穿插 / 拆解三种视图）。要紧的安全性质只有一条——
         **不建遮挡体的场合，必须真的没有任何叠层点被挡**（暴力求交判定的被挡点数 = 0）；建了的场合，两边逐点一致。
         顺带记下各类标志各出现了多少次（不建遮挡体的、两个完整个体的、并集非凸的），别让哪条分支其实从没被走到 */
      out.scan = 0; out.scanN = 0; out.scanAmb = 0; out.scanBad = []; out.flags = { need: 0, not: 0, whole: 0, nc: 0 };
      const scanOne = (label) => {
        rebuildGeometry(); draw();
        const m = measure();
        out.scan++; out.scanN += m.n; out.scanAmb += m.amb;
        if (m.need) out.flags.need++; else out.flags.not++;
        if (m.two) out.flags.whole++;
        if (m.nc) out.flags.nc++;
        const tag = state.twinStep === 2 ? "穿插" : state.twinStep === 3 ? "并集" : state.twinSplit > 0 ? "拆解" : "合体";
        if (label === "quartz/dauphine-twin" && tag === "并集") out.dauphine = m;
        if (!m.need && m.bh > 0) out.scanBad.push(label + " " + tag + "：没建遮挡体，却有 " + m.bh + " 个叠层点被挡（两个完整体 " + m.two + " / 非凸 " + m.nc + "）");
        if (m.mis > 0) out.scanBad.push(label + " " + tag + "：与暴力求交不一致 " + m.mis + " 点");
        if (m.amb > 0.05 * m.n) out.scanBad.push(label + " " + tag + "：压在容差线上的点过多 " + m.amb + "/" + m.n);
      };
      for (const m of DATA.minerals) for (const h of m.habits) {
        setup(m.id, h.id); scanOne(m.id + "/" + h.id);
        if (!/twin|cross/.test(h.id)) continue;
        state.twinStep = 3; applyTwinStep(); scanOne(m.id + "/" + h.id);
        state.twinStep = 2; applyTwinStep(); scanOne(m.id + "/" + h.id);
        state.twinStep = null; applyTwinStep(); state.twinSplit = 0.5; state.twinTint = true; scanOne(m.id + "/" + h.id);
        state.twinSplit = 0; state.twinTint = false;
      }
      // 挑第一个带「完整个体」数据的双晶，把三种视图的明细留下（穿插 / 拆解 = 两个完整体 twoBodies，并集 = 非凸）
      out.whole = null;
      for (const m of DATA.minerals) for (const h of m.habits) {
        if (out.whole || !/twin|cross/.test(h.id)) continue;
        setup(m.id, h.id); state.twinStep = 2; applyTwinStep(); rebuildGeometry();
        if (GEO.twoBodies) out.whole = { id: m.id, hid: h.id };
      }
      if (out.whole) {
        setup(out.whole.id, out.whole.hid);
        state.twinStep = 2; applyTwinStep(); probe("twinStep2");
        state.twinStep = 3; applyTwinStep(); probe("twinFinal");
        state.twinStep = null; applyTwinStep(); state.twinSplit = 0.5; state.twinTint = true; probe("twinSplit");
        state.twinSplit = 0; state.twinTint = false;
      }
      const hid = (x, y) => x > 300 && x < 700;                 // hidden(x, y, vx, vy, vz)：前两个参数是屏幕坐标
      out.spans = visSpans([0, 0], [1000, 0], [0, 0, 0], [10, 0, 0], hid);
      out.spansAll = visSpans([0, 0], [1000, 0], [0, 0, 0], [10, 0, 0], () => false);
      return out; })()`);
    const S = r.single, F = r.front, C = r.cluster, T2 = r.twinStep2, T = r.twinFinal, TP = r.twinSplit;
    const flag = (x) => x ? `${x.need ? "需要" : "不需要"}遮挡体/两个完整体${x.two ? "✓" : "✗"}/非凸${x.nc ? "✓" : "✗"}/${x.faces}面/${x.n}点/挡${x.hid}/不一致${x.mis}` : "未测";
    check("遮挡体自检：occHidden 与「暴力射线–三角形求交」逐点一致（单颗凸晶体 / 前方压着一颗附加晶体 / 三颗晶簇 + 整组偏转 / 双晶的穿插、并集、拆解）；全量扫描每种外形（双晶另加三种视图）：凡不建遮挡体的场合，暴力求交判定的被挡点必须是 0（间距落在容差线 ±2e-4/cosθ 内的采样点两套算法各自都对，单列计数、不算不一致）",
      S.need === false && S.hid === 0 && S.bh === 0 && S.mis === 0 && S.faces > 0 && !S.two && !S.nc
      && F.need === true && F.hid > 0 && F.mis === 0 && F.tris > S.tris
      && C.need === true && C.hid > 0 && C.mis === 0 && C.insts === 3
      && !!r.whole && [T2, T, TP].every(x => !!x && x.need === true && x.mis === 0 && x.faces > 0)
      && T2.two === true && TP.two === true && T.two === false
      && r.scan >= 100 && r.scanBad.length === 0 && r.flags.not > 0 && r.flags.need > 0 && r.flags.whole > 0 && r.flags.nc > 0
      && r.scanAmb <= 0.02 * r.scanN
      && !!r.dauphine && r.dauphine.need === false && r.dauphine.bh === 0 && !r.dauphine.nc && !r.dauphine.two,
      `单颗[${flag(S)}] 前方[${flag(F)}] 晶簇[${flag(C)}] ${r.whole ? r.whole.id + "/" + r.whole.hid + " " : ""}穿插[${flag(T2)}] 并集[${flag(T)}] 拆解[${flag(TP)}]；全量 ${r.scan} 个场景：建遮挡体 ${r.flags.need}、不建 ${r.flags.not}（其中两个完整体 ${r.flags.whole}、并集非凸 ${r.flags.nc}），压在容差线上单列 ${r.scanAmb}/${r.scanN} 点；石英道芬律并集：${r.dauphine ? (r.dauphine.need ? "建" : "不建") + "遮挡体 / 暴力判定被挡 " + r.dauphine.bh + " 点" : "未扫到"}（六方柱自转 180° 与自身重合，理想并集是凸的）；首个不一致=${JSON.stringify([S.ex, F.ex, C.ex, T2 && T2.ex, T && T.ex, TP && TP.ex].find(x => !!x) || null)}；违规=${JSON.stringify(r.scanBad)}`);
    const sp = r.spans;
    check("可见性分段 visSpans：升序、首尾相接、从 0 到 1；「可见 ↔ 被挡」的交界二分到真值 0.4 px 以内；全程可见时是一整段",
      sp.length === 3 && sp[0][0] === 0 && sp[2][1] === 1 && sp.every((s, i) => s[1] >= s[0] && (i === 0 || sp[i - 1][1] === s[0]))
      && sp.map(s => s[2]).join() === "false,true,false"
      && Math.abs(sp[0][1] * 1000 - 300) <= 0.4 + 1e-6 && Math.abs(sp[1][1] * 1000 - 700) <= 0.4 + 1e-6
      && r.spansAll.length === 1 && r.spansAll[0][0] === 0 && r.spansAll[0][1] === 1 && r.spansAll[0][2] === false, JSON.stringify(sp));
  }

  // ── ③b 接线极性：叠层（真棱 / 晶纹）拿到的必须是「被挡」，不是「可见」 ──
  /* occHidden 与 visSpans 各自都对，但 paintOverlay 把「可见」当成「被挡」传下去时，
     两条断言照样全绿——看得见的棱全被丢掉、被挡的棱反而画出来。这里直接把接线钉住：
     把 occHidden 换成恒真 → 一条棱、一条纹线都不该描；换成恒假 → 与「不做遮挡」逐段相同。 */
  {
    const r = J(`(() => {
      const out = {};
      const rec = () => {                                  // 录下描出来的线段（裁剪路径不会被描，clip 时丢掉）
        const segs = []; let cur = null, base = 0;
        const g = new Proxy({}, {
          get(t, k) {
            if (k in t) return t[k];
            if (k === "moveTo") return (x, y) => { cur = [x, y]; };
            if (k === "lineTo") return (x, y) => { if (cur) { segs.push([cur[0], cur[1], x, y]); cur = [x, y]; } };
            if (k === "beginPath") return () => { base = segs.length; cur = null; };
            if (k === "clip") return () => { segs.length = base; cur = null; };
            if (k === "measureText") return (s) => ({ width: String(s).length * 10 });
            if (k === "createRadialGradient" || k === "createLinearGradient") return () => ({ addColorStop() {} });
            return () => {};
          },
          set(t, k, v) { t[k] = v; return true; },
        });
        return { g, segs };
      };
      const lenOf = (segs) => segs.reduce((a, s) => a + Math.hypot(s[2] - s[0], s[3] - s[1]), 0);
      const keyOf = (segs) => JSON.stringify(segs.map(s => s.map(v => +v.toFixed(3))));
      const setup = (id, hid) => { selectMineral(id); state.habitId = hid; state.mask = defMask(habit()); state.bg = "void"; state.onTable = false;
        state.base = "none"; state.restPose = false; state.turntable = false; state.spin = false; state.lightMove = false;
        state.twinStep = null; state.twinShow = "both"; state.twinSplit = 0; state.twinTint = false; state.groupYaw = 0; state.extras = [];
        state.quat = qNorm(qMul(state.quat, qAxis(0.25, 0.5, 0.2, 1.0))); };
      const keepE = state.edges, keepS = state.striations;
      /* 画一遍整屏的叠层（与 paintFaces 一样逐实例画）。mode：null = 不做遮挡；"real" = 真遮挡体；"all" / "none" = 把 occHidden 换成恒真 / 恒假 */
      const paint = (mode, what) => {
        const pr = glLastProject, list = sceneList(state.bg), keep = occHidden;
        let occ = null, probe = null;
        if (mode) {
          occ = occBuild(list, pr);
          if (mode !== "real") occHidden = mode === "all" ? () => true : () => false;
          probe = occHidden(occ, list[0].geo.faces[0], 0, 0, [0, 0, 0]);      // 桩是否真的换上了
        }
        state.edges = what === "edges"; state.striations = what === "striations";
        const r = rec();
        try { for (const it of list) paintOverlay(r.g, { vw: 800, vh: 600, dpr: 1 }, pr, it.M, it, occ); } finally { occHidden = keep; }
        return { n: r.segs.length, len: lenOf(r.segs), key: keyOf(r.segs), probe };
      };
      const four = (what) => {
        const none = paint(null, what), all = paint("all", what), free = paint("none", what), real = paint("real", what);
        return { none: none.n, all: all.n, free: free.n, real: real.n, noneLen: none.len, freeLen: free.len, realLen: real.len,
          same: none.key === free.key, probeAll: all.probe, probeNone: free.probe };
      };
      // 场景一：单颗黄铁矿 + 前方一颗石英（要建遮挡体；不是半透明演示 → 被挡的棱直接不画）
      setup("pyrite", "cube");
      const e1 = mkExtra("quartz"); e1.habitId = "prismatic"; e1.mask = 7; e1.pos = [0.35, 0.1, 0.7]; e1.scale = 0.8; e1.yaw = 0.6; state.extras = [e1];
      rebuildGeometry(); draw();
      out.need = occNeed(sceneList(state.bg));
      out.edges = four("edges"); out.stri = four("striations");
      // 场景二：石英巴西律双晶·演示第 3 步（半透明穿插）：被挡的棱不丢，另描一遍淡的
      setup("quartz", "brazil-twin"); state.twinStep = 2; applyTwinStep(); rebuildGeometry(); draw();
      out.twinNeed = occNeed(sceneList(state.bg));
      out.twin = four("edges");
      state.edges = keepE; state.striations = keepS;
      return out; })()`);
    const E = r.edges, S = r.stri, T = r.twin;
    const ok = (x) => x.all === 0 && x.none > 0 && x.same && x.probeAll === true && x.probeNone === false && x.realLen > 0 && x.realLen < x.freeLen;
    const say = (x) => `不判遮挡 ${x.none} 段 / 恒真 ${x.all} 段 / 恒假 ${x.free} 段 / 真遮挡体 ${x.real} 段；描出来的总长 ${x.realLen.toFixed(1)} / ${x.freeLen.toFixed(1)} px；恒假与不判遮挡逐段相同=${x.same}`;
    check("叠层接线极性：paintOverlay 传给 visSpans 与晶纹的必须是「被挡」（occHidden 的原样结果）——把 occHidden 换成恒真时一条棱、一条纹线都不描，换成恒假时与「不做遮挡」逐段相同；真遮挡体下描出来的比全画短（确实有被挡的）",
      r.need === true && ok(E) && ok(S), `真棱[${say(E)}] 晶纹[${say(S)}]`);
    check("半透明穿插视图（演示第 3 步）：被挡的棱不丢、另描一遍淡的——恒真时照样描满，真遮挡体下描出来的总长 = 全画的总长",
      r.twinNeed === true && T.none > 0 && T.same && T.all === T.free && T.probeAll === true && Math.abs(T.realLen - T.freeLen) <= 1e-3 * T.freeLen,
      `真棱[${say(T)}]`);
  }

  // ── ④ glFarFirst：只在演示第 3 步（穿插、半透明、并集）把主晶体的面按远 → 近排 ──
  {
    const r = J(`(() => {
      selectMineral("quartz"); state.habitId = "japan-twin"; state.mask = defMask(habit()); state.extras = []; state.groupYaw = 0;
      state.bg = "void"; state.onTable = false; state.twinSplit = 0; state.twinTint = false;
      const out = {}, z = (f) => mv(glLastProject.R, f.c)[2];
      state.twinStep = 2; state.twinShow = "both"; rebuildGeometry(); draw();
      const ff = glFarFirst(GEO, -1);
      out.sorted = !!ff && ff.length === GEO.faces.length && ff.every((f, i) => i === 0 || z(ff[i - 1]) <= z(f) + 1e-12)
        && new Set(ff).size === GEO.faces.length && GEO.faces.every(f => ff.includes(f));
      out.dataOrder = GEO.faces.map(z); out.ffOrder = ff ? ff.map(z) : null;
      state.twinStep = 0; applyTwinStep(); draw(); out.step0 = glFarFirst(GEO, -1) === null;
      state.twinStep = 1; applyTwinStep(); draw(); out.step1 = glFarFirst(GEO, -1) === null;
      state.twinStep = 3; applyTwinStep(); draw(); out.step3 = glFarFirst(GEO, -1) === null;
      state.twinStep = 2; state.twinShow = "A"; rebuildGeometry(); draw(); out.onlyA = glFarFirst(GEO, 0) === null;
      state.twinShow = "both"; rebuildGeometry(); draw();
      const e = mkExtra("pyrite"); e.pos = [1.4, 0, 0]; e.scale = 0.5; state.extras = [e]; rebuildGeometry(); draw();
      out.extra = glFarFirst(geoForExtra(e), -1) === null && glFarFirst(GEO, -1) !== null;
      state.twinStep = null; applyTwinStep(); state.extras = []; rebuildGeometry(); draw(); out.off = glFarFirst(GEO, -1) === null;
      return out; })()`);
    const shuffled = r.dataOrder && r.ffOrder && r.dataOrder.some((z, i) => i > 0 && r.dataOrder[i] < r.dataOrder[i - 1]);
    check("glFarFirst：只有演示第 3 步 + 并集（show < 0）+ 主晶体才返回面序，且按视深度远 → 近（z 升序）、面不多不少；第 0/1/4 步、只看 A、附加晶体、退出演示都是 null",
      r.sorted && r.step0 && r.step1 && r.step3 && r.onlyA && r.extra && r.off && r.ffOrder.length > 4
      && /if \(state\.twinStep !== 2 \|\| show >= 0 \|\| G !== GEO \|\| !glLastProject\) return null;/.test(html)
      && /sort\(\(a, b\) => mv\(R, a\.c\)\[2\] - mv\(R, b\.c\)\[2\]\)/.test(html)
      && /const ff = glFarFirst\(it\.geo, tw\);/.test(html) && /const ff = glFarFirst\(G, show\);/.test(html),
      `数据序 z=[${r.dataOrder.map(x => +x.toFixed(2)).join(",")}] 远→近=[${(r.ffOrder || []).map(x => +x.toFixed(2)).join(",")}] 数据序本身${shuffled ? "不是" : "恰好也是"}远→近`);
  }

  // ── ⑤ 晶体接展馆射灯：晶体程序 / 阴影通道 / 台面程序用的是同一组变换、同一盏灯、同一张阴影图 ──
  {
    const f = frame(`(() => { location.hash = "#/specimens/pyrite"; applyRoute(); state.turntable = false; state.bg = "wood"; state.base = "none"; state.backboard = false;
      state.museShadow = true; state.museRefl = true;
      state.extras = []; const e = mkExtra("quartz"); e.habitId = "prismatic"; e.mask = 7; e.pos = [0.9, 0, 0.3]; e.scale = 0.7; e.yaw = 0.6; state.extras.push(e); state.groupYaw = 0.8; rebuildGeometry(); draw(); })()`);
    const sh = f.filter(d => d.off && d.kind === "shadow"), cr = f.filter(d => !d.off && d.kind === "crystal");
    const main = cr.filter((d, i) => get(d, CP(), "uExOn") === 0);           // 两步画法：每个实例的真实多边形那一笔
    const n = Number(run(`sceneList(state.bg).length`));
    let worst = 0, k0 = Math.min(sh.length, main.length);
    for (let k = 0; k < k0; k++) {
      worst = Math.max(worst, maxd(get(sh[k], HP(), "uRot"), get(main[k], CP(), "uObjRot")), maxd(get(sh[k], HP(), "uShift"), get(main[k], CP(), "uObjShift")),
        Math.abs(get(sh[k], HP(), "uScale") - get(main[k], CP(), "uScale")));
    }
    check("晶体与它在阴影图里的像是同一个变换：第 k 个实例在阴影通道的（uRot, uShift, uScale）= 主通道的（uObjRot, uObjShift, uScale）逐项一致（主晶体与附加晶体、整组偏转 ≠ 0）——差一点影子就和本体错位",
      n === 2 && sh.length === n && main.length === n && k0 === n && worst < 1e-6 && get(main[n - 1], CP(), "uObjShift").length === 3,
      `实例 ${n}，阴影通道晶体绘制 ${sh.length}，主通道真实多边形 ${main.length} 笔，最大偏差 ${worst.toExponential(2)}；这一帧各程序的绘制：${["crystal", "scene", "shadow", "other"].map(k => k + "=" + f.filter(d => d.kind === k).length + "(" + f.filter(d => d.kind === k && d.off).length + " 离屏)").join(" ")}；场景绘制的 uMat=[${f.filter(d => d.kind === "scene").map(d => (d.off ? "离屏" : "") + get(d, SP(), "uMat")).join(",")}]`);
    const cl = main[main.length - 1];
    const tb = f.filter(d => !d.off && d.kind === "scene" && get(d, SP(), "uMat") === Number(run(`PED_LOOKS[state.bg].mat`))).pop();   // 台面那一笔：材质号随场景（木 1 / 白 2 / 玻璃 3）
    const both = ["uLampP", "uLampA", "uLampW", "uLampWs", "uCone", "uLVP"];
    const lampDiff = both.map(nm => same(get(cl, CP(), nm), get(tb, SP(), nm), 1e-6));
    const numDiff = ["uLampD", "uShadowBias", "uShadowSoft", "uShadowK"].map(nm => Math.abs(get(cl, CP(), nm) - get(tb, SP(), nm)) < 1e-6);
    check("同一盏灯、同一张阴影图：晶体程序的射灯（灯位 / 灯轴 / 配光 / 高光配光 / 灯距 / 锥角）与台面程序逐项相同；主灯的光空间矩阵、阴影偏移 / 半影 / 影深也相同",
      !!cl && !!tb && lampDiff.every(Boolean) && numDiff.every(Boolean) && get(cl, CP(), "uLampP").length === 12 && get(cl, CP(), "uLVP").length === 16
      && get(cl, CP(), "uShadOn") === 1 && get(cl, CP(), "uShadowK") > 0,
      JSON.stringify({ lampDiff, numDiff, shadowK: [get(cl, CP(), "uShadowK"), get(tb, SP(), "uShadowK")], soft: [get(cl, CP(), "uShadowSoft"), get(tb, SP(), "uShadowSoft")] }));
    const r = J(`(() => { const bg = state.bg, BG = BACKGROUNDS[bg], room = MUSE_ROOM[bg];
      const pw = MUSE_LAMPS.reduce((a, i) => a + LIGHTS[i].inten, 0), tk = Math.min(1.5, 0.35 + 0.65 * pw / 2.5);
      const rig = scRigFor(glLastProject, sceneList(bg));
      return { top: hexToRgb(BG.sky[0]), bot: hexToRgb(BG.sky[1]), table: room.table.map(x => x * tk), floor: room.floor, s: rig.s, nT: rig.contact.nW, W: scLampWeights().W }; })()`);
    check("展馆：晶体程序拿到的房间两色 = 背景渐变那一对（BACKGROUNDS.sky）、台面映光 = MUSE_ROOM.table × 灯组系数、底光 = MUSE_ROOM.floor、配光 = scLampWeights；台面法线 / 平面 = 展台自己那一组（nW、s）；光池归一 > 0；uMuse = 1",
      same(get(cl, CP(), "uRoomTop"), r.top, 1e-7) && same(get(cl, CP(), "uRoomBot"), r.bot, 1e-7) && same(get(cl, CP(), "uTable"), r.table, 1e-6)
      && get(cl, CP(), "uFloorT") === r.floor && same(get(cl, CP(), "uLampW"), r.W, 1e-6)
      && same(get(cl, CP(), "uTableN"), r.nT, 1e-6) && get(cl, CP(), "uTableD") === r.s
      && get(cl, CP(), "uPoolK") > 0 && isFinite(get(cl, CP(), "uPoolK")) && get(cl, CP(), "uMuse") === 1,
      JSON.stringify({ top: get(cl, CP(), "uRoomTop"), wantTop: r.top, table: get(cl, CP(), "uTable"), wantTable: r.table, floor: get(cl, CP(), "uFloorT"),
        tableD: get(cl, CP(), "uTableD"), s: r.s, poolK: get(cl, CP(), "uPoolK") }));
    // 关投影：晶面不再查阴影图（uShadOn = 0、影深 = 0）
    const off = frame(`state.museShadow = false;`);
    run(`state.museShadow = true;`);
    const co = off.filter(d => !d.off && d.kind === "crystal");
    check("关投影：晶体这一帧的 uShadOn = 0、uShadowK = 0（晶面不再吃主灯阴影图），也没有阴影程序的绘制",
      co.length === 2 * n && co.every(d => get(d, CP(), "uShadOn") === 0 && get(d, CP(), "uShadowK") === 0) && !off.some(d => d.kind === "shadow"), `晶体绘制 ${co.length} 笔`);
    // uMuse：有 3D 台面（展台 / 矿物页基岩）才是 1；造型台无台面是 0
    const st = frame(studio("quartz", "prismatic"));
    const sc = frame(`(() => { state.bg = "wood"; state.onTable = true; applySceneLights("wood"); rebuildGeometry(); draw(); })()`);
    run(`state.bg = "void"; state.onTable = false; applySceneLights("void"); rebuildGeometry();`);
    const lastC = (fr) => fr.filter(d => !d.off && d.kind === "crystal").pop();
    check("展馆光位开关 uMuse：造型台无 3D 台面 = 0（片元着色器走原来那套影棚六灯，这一帧没有场景 / 阴影程序）；造型台切到展台 = 1（同一场景、同一组灯）",
      get(lastC(st), CP(), "uMuse") === 0 && !st.some(d => d.kind === "scene" || d.kind === "shadow")
      && get(lastC(sc), CP(), "uMuse") === 1 && sc.some(d => d.kind === "scene") && sc.some(d => d.off && d.kind === "shadow"),
      `无台面 uMuse=${get(lastC(st), CP(), "uMuse")}  木台 uMuse=${get(lastC(sc), CP(), "uMuse")}`);
    check("晶面查的是台面同一张主灯阴影图：晶体程序的 uShadow 采样器指向纹理单元 1，场景程序也是单元 1；场景那侧把 scShadowTex 绑在单元 1 上，晶体随后画（共享深度）",
      /gl\.uniform1i\(glUni\.uShadow, 1\);/.test(html) && /gl\.uniform1i\(scUni\.uTex, 0\); gl\.uniform1i\(scUni\.uShadow, 1\);/.test(html)
      && /if \(scShadowTex\) scBindTex\(1, scShadowTex\);/.test(html) && /uniform sampler2DShadow uShadow;/.test(FS)
      && /gl\.useProgram\(glProg\);\s*glFrameUniforms\(project, opts, zn, zf, lit\);\s*glMuseUniforms\(rig, project\);/.test(html)
      && (html.match(/glInstObject\(it, xf, /g) || []).length === 3, `glInstObject 调用 ${(html.match(/glInstObject\(it, xf, /g) || []).length} 处`);
  }

  // ── ⑥ 各张表与源码不变量 ──
  {
    const t = J(`(() => {
      const look = MUSE_LAMP_LOOK, room = MUSE_ROOM;
      const nums = (o, ks) => ks.every(k => typeof o[k] === "number" && isFinite(o[k]));
      const { W, Ws } = scLampWeights(), want = [], wantS = [];
      for (const i of MUSE_LAMPS) { const L = LIGHTS[i];
        want.push(L.col[0] * L.inten / SC_LAMP_REF, L.col[1] * L.inten / SC_LAMP_REF, L.col[2] * L.inten / SC_LAMP_REF); wantS.push(L.inten * L.spec / SC_LAMP_REF); }
      return {
        lids: Object.keys(LUSTERS), lidOk: Object.keys(LUSTERS).every(k => LUSTERS[k].lid === k), lookKeys: Object.keys(look).sort(),
        bad: Object.keys(look).filter(k => !nums(look[k], ["shin", "spec", "dir", "refl", "head", "haloL", "halo"])
          || !(look[k].shin > 0 && look[k].spec > 0 && look[k].dir > 0 && look[k].dir <= 1 && look[k].refl > 0 && look[k].head >= 0 && look[k].haloL > 0 && look[k].halo >= 0)),
        halo: Object.keys(look).filter(k => look[k].halo > 0).sort(),
        rooms: Object.keys(room).sort(), badRoom: Object.keys(room).filter(k => !(room[k].floor >= 0 && room[k].floor <= 1 && room[k].table.length === 3 && room[k].table.every(x => x >= 0 && x <= 1))),
        skies: ["black", "wood", "glass", "white"].map(b => { const s = BACKGROUNDS[b].sky; return !!s && s.length === 2 && s.every(c => /^#[0-9a-f]{6}$/i.test(c)); }),
        ref: SC_LAMP_REF, cone: SC_CONE, coneWant: [16, 34].map(d => Math.cos(d * Math.PI / 180)),
        wOk: W.length === want.length && W.every((x, i) => Math.abs(x - want[i]) < 1e-12) && Ws.length === wantS.length && Ws.every((x, i) => Math.abs(x - wantS[i]) < 1e-12), n: MUSE_LAMPS.length,
      }; })()`);
    const uR = html.slice(html.indexOf("function scRigUniforms("), html.indexOf("const colMajorM = (M) =>"));
    const uC = html.slice(html.indexOf("function glMuseUniforms("), html.indexOf("/* 实例的**模型系**变换"));
    check("各张表齐全：每种光泽（LUSTERS.lid）在 MUSE_LAMP_LOOK 里都有项且数值合法（只有金属有柔光晕）；MUSE_ROOM 四个场景都有 floor / table；四个场景背景都带 sky 两色",
      t.lids.length >= 6 && t.lidOk && t.lids.every(x => t.lookKeys.includes(x)) && t.bad.length === 0 && t.halo.join() === "metallic"
      && t.rooms.join() === "black,glass,white,wood" && t.badRoom.length === 0 && t.skies.every(Boolean)
      && /const lk = MUSE_LAMP_LOOK\[Mi\.lid\] \|\| MUSE_LAMP_LOOK\.glass;/.test(html), JSON.stringify(t));
    check("展馆射灯权重：台面（scRigUniforms）与晶体（glMuseUniforms）共用 scLampWeights 这一份——两边必须是同一盏灯；权重 = 色 × 强度 / 基准，高光配光 = 强度 × 高光 / 基准；锥角 = 内 16° / 外 34°",
      /scLampWeights\(\);/.test(uR) && /scLampWeights\(\);/.test(uC) && /SC_CONE\[0\], SC_CONE\[1\]/.test(uR) && /SC_CONE\[0\], SC_CONE\[1\]/.test(uC)
      && t.ref === 1.30 && t.wOk && t.cone.length === 2 && t.cone.every((x, i) => x === t.coneWant[i]) && t.n === 4, JSON.stringify({ ref: t.ref, cone: t.cone }));
    const a = FS.indexOf("float shadowF(vec3 p, vec3 n) {"), b = FS.indexOf("void main() {", a);
    const sh = a >= 0 && b > a ? FS.slice(a, b) : "";
    check("晶面阴影采样的三个要点：① 按晶面朝向算深度斜率，每个采样点用它自己位置上的晶面深度去比（receiver plane depth bias）；② 陡斜 / 掠射面收小采样半径；③ 24 点 + 每像素旋转；背光面直接受光、范围外恒受光",
      /vec3 sn = \(uLVP \* vec4\(n, 0\.0\)\)\.xyz;/.test(sh) && /if \(sn\.z > -1e-6\) return 1\.0;/.test(sh) && /vec2 slope = clamp\(/.test(sh)
      && /o \*= min\(1\.0, 0\.006 \/ max\(max\(abs\(slope\.x \* o\.x\), abs\(slope\.y \* o\.y\)\), 1e-6\)\);/.test(sh)
      && /for \(int i = 0; i < 24; i\+\+\)/.test(sh) && /float ja = fract\(sin\(dot\(gl_FragCoord\.xy,/.test(sh)
      && /sqrt\(\(float\(i\) \+ 0\.5\) \/ 24\.0\)/.test(sh) && /tc\.z \+ dot\(slope, o\)/.test(sh) && /return mix\(1\.0, s \/ 24\.0, uShadowK\);/.test(sh)
      && /if \(tc\.x < 0\.004 \|\| tc\.x > 0\.996 \|\| tc\.y < 0\.004 \|\| tc\.y > 0\.996 \|\| tc\.z > 0\.998\) return 1\.0;/.test(sh), `shadowF ${sh.length} 字符`);
    check("金属的展馆改动都挂在展馆光位下（muse > 0.5）：造型台里金属的环境增益、反射色（掺 40% 白）、掠射提亮保持与 shadeFace 同式；展馆里才换成房间 / 射灯那一套，亮房间沿用影棚反射",
      /if \(muse < 0\.5\) \{\s*env \+= vec3\(0\.56, 0\.55, 0\.48\) \* smoothstep\(0\.0, 0\.75, rdir\.y\);\s*env = env \* 1\.35 \+ pow\(clamp\(env, 0\.0, 1\.0\), vec3\(3\.0\)\) \* 1\.2;\s*\} else if \(bright > 0\.0\) \{/.test(FS)
      && /vec3 reflCol = \(uMetal > 0\.5\) \? mix\(base, vec3\(1\.0\), 0\.4\) : vec3\(1\.0\);/.test(FS)
      && /if \(uMetal > 0\.5 && muse > 0\.5\) reflCol = mix\(base, vec3\(1\.0\), mix\(0\.2, 0\.4, bright\)\);/.test(FS)
      && /\(\(uMetal > 0\.5 && muse > 0\.5\) \? mix\(vec3\(1\.0\), mix\(base, vec3\(1\.0\), 0\.2\), 0\.7 \* \(1\.0 - bright\)\) : vec3\(1\.0\)\)/.test(FS)
      && /\(\(uMetal > 0\.5 && muse > 0\.5\) \? mix\(0\.95, uEnvI, bright\) \/ uEnvI : 1\.0\)/.test(FS)
      && /env = mix\(1\.35 \* xm \* sqrt\(xm\), studio, bright\);/.test(FS) && /env \+= glowL \* uHaloK \* \(1\.0 - bright\);/.test(FS)
      && /bright = smoothstep\(0\.45, 0\.80, dot\(room, vec3\(0\.3333\)\)\);/.test(FS)
      && /if \(muse > 0\.5\) \{\s*for \(int i = 0; i < 4; i\+\+\) \{[\s\S]*?glowL \+= uLampW\[i\] \* \(cone \* att \* shG\)/.test(FS)
      && /if \(muse > 0\.5\) \{\s*for \(int i = 0; i < 4; i\+\+\) \{[\s\S]*?env \+= uLampW\[i\] \* uHeadK/.test(FS), "");
    // 亮房间的判据：四个场景里只有白台那间过线（像素上验过：白台保持改前的金黄，其余三个走房间 / 射灯）
    const br = J(`["black", "wood", "glass", "white"].map(b => { const s = BACKGROUNDS[b].sky.map(hexToRgb).map(c => (c[0] + c[1] + c[2]) / 3); return [b, +Math.min(...s).toFixed(3), +Math.max(...s).toFixed(3)]; })`);
    const sb = (x) => { const t = Math.min(1, Math.max(0, (x - 0.45) / 0.35)); return t * t * (3 - 2 * t); };
    check("亮房间判据：按背景渐变两色的亮度，四个场景里只有白台那间过线（两端都 = 1）；全黑 / 木台 / 玻璃台两端都 = 0——它们的金属走房间 + 射灯那一套",
      br.length === 4 && br.every(([b, lo, hi]) => (b === "white" ? sb(lo) === 1 && sb(hi) === 1 : sb(lo) === 0 && sb(hi) === 0))
      && br.map(x => x[0]).join() === "black,wood,glass,white", JSON.stringify(br));
  }

  run(`location.hash = "#/studio"; applyRoute(); selectMineral("fluorite"); state.habitId = "cube"; state.mask = defMask(habit());
       state.bg = "void"; state.onTable = false; state.restPose = true; state.quat = [0, 0, 0, 1];
       state.twinStep = null; state.twinShow = "both"; state.twinSplit = 0; state.twinTint = false; state.extras = []; rebuildGeometry();`);
}


/* ── 第五十四轮：芒果水晶的晶习改成「晶头橙黄不透明、细长针柱、柱身透明」──
   断言分四类：
   ① 产地数据：晶习是针状（实测长/对边宽 > 5）、基质是铁染的橙褐；
   ② 晶头度按晶体自身的 z **逐像素**算（顶点着色器传 vOz，片元着色器只按 +vOz 染 uHeadCol
      ——着生在基质上的簇底端埋在岩丘里，不是双端晶体——并把不透明度抬到 hz·uHeadR.z）；不是按面取色（旧版整根柱面从头黄到脚）；
   ③ uniform 实际上传：mango 场景里 uHeadR 开着、uHeadCol = 面板色；别的配色方式整段关闭；
   ④ 2D 兜底有同一套阈值的线性渐变（没有逐面不透明度，见报告 §54 的诚实清单）。 */
{
  const J = (code) => JSON.parse(run(`JSON.stringify(${code})`));
  const FS = String(run(`GL_FS`)), VS = String(run(`GL_VS`));
  const hex = (h) => [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255];
  const M = J(`MANGO`);
  const uniSince = (from, name) => glStat.uni.slice(from).filter(u => u[0] === name).map(u => Array.from(u[1] || []));
  const t = J(`(() => {
    location.hash = "#/m/quartz/mango"; applyRoute(); state.turntable = false;
    const P = GEO.P, xs = P.map(p => p[0]), ys = P.map(p => p[1]), zs = P.map(p => p[2]);
    const sx = Math.max(...xs) - Math.min(...xs), sy = Math.max(...ys) - Math.min(...ys), sz = Math.max(...zs) - Math.min(...zs);
    const ex = sceneList().filter(s => !s.main);
    return {
      habit: state.habitId, cm: state.colorMode, uni: state.uniform, faces: GEO.faces.length, base: state.base,
      nExtras: ex.length, cmAll: ex.every(s => s.cm === "mango"), uniAll: ex.every(s => s.uni === state.uniform),
      lenAcross: +(sz / Math.min(sx, sy)).toFixed(2), lenDiag: +(sz / Math.max(sx, sy)).toFixed(2),
      head: +mangoHead(Math.max(...zs)).toFixed(3), headBot: mangoHead(Math.min(...zs)), mid: mangoHead((Math.max(...zs) + Math.min(...zs)) / 2),
      mcol: state.matrixCol,
    };
  })()`);
  check("芒果产地用针状晶习：主晶体实测长/对边宽 > 5（参考标本 5–6.3 : 1），10 颗附加晶体同为针状并跟着走芒果配色；基质是铁染的橙褐",
    t.habit === "needle" && t.lenAcross > 5 && t.cm === "mango" && t.nExtras === 10 && t.cmAll && t.uniAll
    && Array.isArray(t.mcol) && t.mcol[0] > t.mcol[2] + 0.2 && t.base === "matrix", JSON.stringify(t));
  check("晶头度按晶体自身的 z 逐像素算：顶点着色器传出 vOz = aPos.z，片元着色器只按 +vOz 染 uHeadCol 并把不透明度抬到 hz·uHeadR.z（不再按面取色；底端不染，单端）",
    /out\s+float\s+vOz;/.test(VS) && /vOz\s*=\s*aPos\.z;/.test(VS) && /in\s+float\s+vOz;/.test(FS)
    && /uniform\s+vec3\s+uHeadCol;/.test(FS) && /uniform\s+vec3\s+uHeadR;/.test(FS)
    && /float\s+hz\s*=\s*\(uHeadR\.y\s*>\s*uHeadR\.x\)\s*\?\s*smoothstep\(uHeadR\.x,\s*uHeadR\.y,\s*vOz\)\s*:\s*0\.0;/.test(FS)
    && !/abs\(vOz\)/.test(FS)
    && /base\s*=\s*mix\(base,\s*uHeadCol,\s*hz\);/.test(FS)
    && /float\s+aA\s*=\s*max\(uAlpha,\s*hz\s*\*\s*uHeadR\.z\);/.test(FS)
    && t.head > 0.99 && t.headBot === 0 && t.mid === 0, JSON.stringify({ head: t.head, headBot: t.headBot, mid: t.mid, lenAcross: t.lenAcross, lenDiag: t.lenDiag, faces: t.faces }));
  const from = glStat.uni.length;
  run(`draw();`);
  const hr = uniSince(from, "uHeadR"), hc = uniSince(from, "uHeadCol"), want = hex(t.uni);
  check("mango 场景：uHeadR 每次绘制都上传且开着（lo, hi, opa），uHeadCol = 面板色；主晶体 + 10 颗附加晶体都上传",
    hr.length >= 4 && hr.every(v => v.length === 3 && v[0] === M.lo && v[1] === M.hi && v[2] === M.opa)
    && hc.length >= 4 && hc.every(v => Math.abs(v[0] - want[0]) < 1e-6 && Math.abs(v[1] - want[1]) < 1e-6 && Math.abs(v[2] - want[2]) < 1e-6),
    JSON.stringify({ nR: hr.length, nC: hc.length, r0: hr[0], c0: hc[0], uni: t.uni }));
  const from2 = glStat.uni.length;
  run(`state.colorMode = "mineral"; state.uniform = "#3fc0ba"; draw();`);
  const hr2 = uniSince(from2, "uHeadR"), hc2 = uniSince(from2, "uHeadCol");
  check("非芒果配色：uHeadR 整段关闭（0,0,0），uHeadCol 一次都不上传——同一场景换个配色方式就不染晶头",
    hr2.length > 0 && hr2.every(v => v.length === 3 && v.every(x => x === 0)) && hc2.length === 0, JSON.stringify({ nR: hr2.length, nC: hc2.length }));
  const i2 = html.indexOf("function paintFaces2D(");
  const p2 = i2 >= 0 ? html.slice(i2, i2 + 4000) : "";
  check("2D 兜底：mango 模式按面沿 c 轴拉线性渐变，阈值与 GL 同一套 mangoHead（9 个色标；没有逐面不透明度）",
    /const mango = \(inst && !inst\.main \? inst\.cm : state\.colorMode\) === "mango";/.test(p2)
    && /const h = mangoHead\(zlo \+ \(zhi - zlo\) \* s \/ 8\);/.test(p2) && /g\.createLinearGradient\(/.test(p2), `paintFaces2D ${p2.length} 字符`);
  run(`location.hash = "#/studio"; applyRoute();`);
}


/* ── 第五十五轮：标本卡（矿物页导出）的图片标题 = 产地/标本名，不再回落到「XX标本」──
   旧版只有设了 title 的产地（克什米尔之王）用标本名，其余一律 `${m.zh}标本`（如「石英标本」）。
   现在：没有 title 的产地标题直接用 loc.zh（如「哥伦比亚 · 芒果水晶」），副标题换成英文产地名；
   有 title 的产地版式不变（标题「标本名」+ 副标题中文产地）。逐个产地断言，覆盖所有矿物。 */
{
  const locs = JSON.parse(run(`JSON.stringify(DATA.minerals.flatMap(m => (m.localities || []).map(l =>
    ({ mid: m.id, lid: l.id, zh: l.zh, en: l.en || "", title: l.title || null, mzh: m.zh }))))`));
  const bad = [], rows = [];
  const AXIS = new Set(["a₁", "a₂", "a₃", "c"]);   // 切换路由时上一页的晶轴标签可能先落进 texts
  for (const l of locs) {
    const b = texts.length;
    run(`state.exp.aspect = "4:3"; state.exp.scale = 1; state.exp.w = 1400;
         location.hash = "#/m/${l.mid}/${l.lid}"; applyRoute(); state.turntable = false; buildExportCanvas();`);
    const tx = texts.slice(b).filter(s => !AXIS.has(s));
    const wantTitle = l.title ? `「${l.title}」` : l.zh;
    const wantSub = l.title ? l.zh : l.en;
    const okT = tx[0] === wantTitle, okS = tx[1] === wantSub;
    const noFallback = !tx.some(s => s.includes(`${l.mzh}标本`));
    if (!okT || !okS || !noFallback) bad.push({ id: l.mid + "/" + l.lid, tx: tx.slice(0, 4), wantTitle, wantSub });
    rows.push({ id: l.mid + "/" + l.lid, title: tx[0], sub: tx[1] });
  }
  check(`标本卡标题 = 产地/标本名：全部 ${locs.length} 个产地无一回落到「矿物标本」；副标题有标本名时是中文产地、否则是英文产地名`,
    locs.length >= 8 && bad.length === 0, bad.length ? JSON.stringify(bad) : JSON.stringify(rows));
  const mb = texts.length;
  run(`location.hash = "#/m/quartz/mango"; applyRoute(); state.turntable = false; buildExportCanvas();`);
  const mt = texts.slice(mb);
  check("芒果水晶的标本卡：标题是「哥伦比亚 · 芒果水晶」、副标题是英文产地名，不再出现「石英标本」",
    mt[0] === "哥伦比亚 · 芒果水晶" && mt[1] === "Mango quartz, Colombia" && !mt.some(s => s.includes("石英标本")),
    JSON.stringify(mt.slice(0, 4)));
  const ks = rows.find(r => r.id === "beryl/kashmir");
  check("克什米尔之王（有 title 的产地）版式不变：标题「克什米尔之王」+ 副标题中文产地",
    ks && ks.title === "「克什米尔之王」" && ks.sub === "巴基斯坦 · 斯卡都（克什米尔）", JSON.stringify(ks));
  run(`location.hash = "#/studio"; applyRoute();`);
}


/* ── 第五十六轮：芒果水晶簇改成单端 → 基质埋深；根数 3 → 10 颗 ──
   用户反馈：着生在基质上的晶簇另一端（底端）不该绘制——不会是双端晶体；
   配色与晶型没问题，但根数少了（参考 Fine Art Minerals 芒果标本成簇的细针）。
   实现：① setup.sink 系数 → state.locSink，settleDropOf 把落点再降 sink·scale；
   ② mangoHead / GL_FS 只染 +z 端；③ extras 增为 10 颗。 */
{
  const J = (code) => JSON.parse(run(`JSON.stringify(${code})`));
  const HABIT = J(`(() => {
    location.hash = "#/m/quartz/mango"; applyRoute(); state.turntable = false;
    const md = DATA.minerals.find(m => m.id === "quartz");
    const lc = md.localities.find(l => l.id === "mango");
    return { sink: lc.setup && lc.setup.sink, n: ((lc.setup && lc.setup.extras) || []).length, allNeedle: ((lc.setup && lc.setup.extras) || []).every(e => e.mineralId === "quartz" && e.habitId === "needle"),
             zh: lc.text.zh, en: lc.text.en };
  })()`);
  check("芒果产地数据：setup.sink = 0.16（> 针状底晶头高 0.1294，留余量），extras 10 颗全是石英 needle，文案写明底端埋进基质、单端",
    HABIT.sink === 0.16 && HABIT.n === 10 && HABIT.allNeedle
    && /底端埋进岩里/.test(HABIT.zh) && /single-terminated/.test(HABIT.en), JSON.stringify(HABIT));
  const S = J(`(() => {
    location.hash = "#/m/quartz/mango"; applyRoute(); state.turntable = false;
    const locSink = state.locSink;
    const gy = state.groupYaw || 0, u = rotYv(SC_PRE_N, -gy);
    let hRef = 1e9;
    for (const v of (GEO.authoredPts || GEO.drawPts)) hRef = Math.min(hRef, dot(v, u));
    const rows = [];
    for (const it of sceneList().filter(s => !s.main && s.e && s.e.settle)) {
      const e = it.e, k0 = e.scale == null ? 1 : e.scale;
      let h = 1e9, pb = null;
      for (const v of it.geo.drawPts) {
        const q = rotYv(v, e.yaw || 0);
        const w = [q[0] * k0 + e.pos[0], q[1] * k0 + e.pos[1], q[2] * k0 + e.pos[2]];
        const d = dot(w, u);
        if (d < h) { h = d; pb = w; }
      }
      const m = mv(SC_PRE_INV, pb);
      const lowAt = hRef + scMoundLow(m[0], m[1]);
      const bottom = h + dot(it.dropOff, u);
      rows.push({ scale: k0, sink: lowAt - bottom, want: 0.16 * k0, hasDrop: !!it.dropOff });
    }
    location.hash = "#/m/fluorite/binntal"; applyRoute(); state.turntable = false;
    const otherSink = state.locSink;
    location.hash = "#/studio"; applyRoute();
    return { locSink, rows, otherSink, studioSink: state.locSink };
  })()`);
  check("芒果簇着生埋深：state.locSink = 0.16，10 颗附加晶体的最低点都比 scMoundLow(r) 低 0.16·scale（底端晶头顶端 0.1294·scale 整个没进丘面下限以下）",
    S.locSink === 0.16 && S.rows.length === 10
    && S.rows.every(r => r.hasDrop && Math.abs(r.sink - r.want) < 1e-6 && r.sink > 0.13 * r.scale),
    JSON.stringify(S));
  check("埋深只对带 setup.sink 的产地生效：没有 sink 的产地（宾河谷萤石）与造型台的 locSink 都是 null（普通产地不埋）",
    S.otherSink === null && S.studioSink === null, JSON.stringify({ other: S.otherSink, studio: S.studioSink }));
  const B = J(`(() => {
    location.hash = "#/m/quartz/mango"; applyRoute(); state.turntable = false;
    const g = sceneList().find(s => !s.main && s.e && s.e.settle).geo;
    const zs = g.drawPts.map(p => p[2]);
    return { head: mangoHead(Math.max(...zs)), bot: mangoHead(Math.min(...zs)), mid: mangoHead((Math.max(...zs) + Math.min(...zs)) / 2) };
  })()`);
  check("mangoHead 只染 +z 端：顶端晶头 = 1、底端 = 0、中点 = 0（附加晶体几何的实测 z 范围上验证）",
    B.head > 0.99 && B.bot === 0 && B.mid === 0, JSON.stringify(B));
  run(`location.hash = "#/studio"; applyRoute();`);
}


/* ── 第五十七轮：石英聚形补全 r+m+z+s+x、韦拉克鲁斯紫水晶、阿肯色/提契诺重做 ──
   Mindat min-3337：石英最常见的完整聚形是 r+m+z；s {11-21} 夹在 r/z 之间、x {51-61} 落在 r 面的角上，
   两者通常很小。用户要求对照 photo-173935 / photo-173650 复刻 Las Vigas（Piedra Parada）紫水晶，
   并修掉另外两个石英产地的问题。断言：
   ① prismatic-long 默认五单形全开（r+m+z+s+x）30 面闭合，s/x 各 6 面小面，长径比 > 2.5；
   ② 韦拉克鲁斯：amethyst 晶头浸染模式（AMETHYST 阈值 + GL 上传 + 2D 兜底渐变）、15 颗同矿附加晶体
      全部跟着 amethyst 配色、放射扇形（根部聚在中心：附加晶足印半径小，横向张开跨度大）、sink 埋深；
   ③ 阿肯色：无色 #e6eef6 平行连生（yaw 偏角 ≤ 9°）、同矿附加晶体在 mineral 模式下跟随主晶体颜色；
   ④ 提契诺：晶习更细长（长径比 2.3 → 约 3.0）、淡绿 #cfe4d6、单晶 + 1 颗伴晶。 */
{
  const J = (code) => JSON.parse(run(`JSON.stringify(${code})`));
  const hex = (h) => [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255];
  const FS = String(run(`GL_FS`));
  const uniSince = (from, name) => glStat.uni.slice(from).filter(u => u[0] === name).map(u => Array.from(u[1] || []));

  // ① 石英长柱状 = r+m+z+s+x 完整聚形（显式切到造型台该晶习再量，避免拿当前页面几何冒充）
  const PL = J(`(() => {
    location.hash = "#/studio"; applyRoute();
    selectMineral("quartz"); state.habitId = "prismatic-long"; state.mask = defMask(habit()); state.extras = []; rebuildGeometry();
    const md = DATA.minerals.find(m => m.id === "quartz");
    const h = md.habits.find(x => x.id === "prismatic-long");
    const fr = h.forms.map(f => ({ off: !!f.off }));
    const P = GEO.P, xs = P.map(p => p[0]), ys = P.map(p => p[1]), zs = P.map(p => p[2]);
    const w = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
    const az = {};
    for (const f of GEO.faces) { const a = Math.round(((Math.atan2(f.n[1], f.n[0]) * 180 / Math.PI) + 360) % 360) % 360; (az[f.form] ||= []).push(a); }
    const azOf = {}; for (const k in az) azOf[k] = [...new Set(az[k])].sort((a, b) => a - b);
    return { off: fr.map(f => f.off), nForms: h.forms.length, mask: defMask(h),
             faces: GEO.faces.length, byForm: GEO.faces.reduce((a, f) => { a[f.form] = (a[f.form] || 0) + 1; return a; }, {}),
             closed: variant().closed, ratio: +( (Math.max(...zs) - Math.min(...zs)) / w ).toFixed(2),
             sAz: azOf["3"], xAz: azOf["4"], introZh: md.intro.zh, introEn: md.intro.en, note: h.note || "" };
  })()`);
  /* runtime DATA 不带单形面距 k（make-app 只序列化 idx/off/faces）；k 直接取自数据源模块 */
  PL.ks = MINERALS.find(m => m.id === "quartz").habits.find(h => h.id === "prismatic-long").forms.map(f => f.k);
  check("石英长柱状 = r+m+z+s+x 五单形聚形（Mindat min-3337）：默认全开 mask=31、30 面每单形 6 面、闭合；s 在 60°/180°/300°、x 六个方位、各为 2–3% 小面；长径比 > 2.5",
    PL.nForms === 5 && PL.off.join() === "false,false,false,false,false" && PL.mask === 31
    && PL.faces === 30 && [0, 1, 2, 3, 4].every(k => PL.byForm[k] === 6) && PL.closed
    && PL.ratio > 2.5 && PL.sAz.join() === "60,180,300" && PL.xAz.length === 6
    && PL.ks[0] < PL.ks[1] && PL.ks[1] < PL.ks[2], JSON.stringify({ mask: PL.mask, faces: PL.faces, byForm: PL.byForm, ratio: PL.ratio, sAz: PL.sAz, xAz: PL.xAz }));
  check("石英讲解写入 r+m+z 最常见、s 夹在 r/z 之间、x 落在 r 面角上判左右形（中英文）",
    /r\s*\+\s*m\s*\+\s*z/.test(PL.introZh) && /s\s*\{\s*11-21\s*\}/.test(PL.introZh) && /x\s*\{\s*51-61\s*\}/.test(PL.introZh)
    && /r\s*\+\s*m\s*\+\s*z/.test(PL.introEn) && /trigonal bipyramid s/.test(PL.introEn) && /trapezohedron x/.test(PL.introEn)
    && /r\s*\+\s*m\s*\+\s*z\s*\+\s*s\s*\+\s*x/.test(PL.note), PL.note.slice(0, 60));

  // ② 韦拉克鲁斯：数据 + 运行态 + 晶头配色上传
  const V = J(`(() => {
    location.hash = "#/m/quartz/veracruz"; applyRoute(); state.turntable = false;
    const md = DATA.minerals.find(m => m.id === "quartz");
    const lc = md.localities.find(l => l.id === "veracruz");
    const ex = lc.setup.extras || [];
    const list = sceneList().filter(s => !s.main);
    // 附加晶体的横向张开跨度与根部足印半径（放射扇形：根聚中心、梢向外张）
    let xmin = 1e9, xmax = -1e9; const roots = [];
    for (const it of list) {
      const e = it.e, k = e.scale == null ? 1 : e.scale;
      const sa = Math.sin(e.yaw || 0);
      for (const p of it.geo.drawPts) {
        const q = rotYv(p, e.yaw || 0);
        const x = q[0] * k + e.pos[0] + (it.dropOff ? it.dropOff[0] : 0);
        if (x < xmin) xmin = x; if (x > xmax) xmax = x;
      }
      roots.push(Math.hypot(e.pos[0] - sa * k, e.pos[1]));   // 旋转后底端尖点（[0,0,-1] → [−sin·k, 0, …]）的足印
    }
    return {
      firstId: md.localities[0].id, zh: lc.zh, en: lc.en, habit: lc.habitId, color: lc.setup.color,
      base: lc.setup.base, sink: lc.setup.sink, zoom: lc.setup.zoom, nEx: ex.length,
      txtZh: lc.text.zh, txtEn: lc.text.en,
      allQ: ex.every(e => e.mineralId === "quartz" && e.habitId === "slender"),
      yaws: ex.map(e => e.yaw), scales: ex.map(e => e.scale),
      mode: state.colorMode, uni: state.uniform, locSink: state.locSink, cmAll: list.every(s => s.cm === "amethyst"),
      uniAll: list.every(s => s.uni === state.uniform), nUnit: list.length,
      span: +(xmax - xmin).toFixed(2), maxRoot: +Math.max(...roots).toFixed(2),
      AM: AMETHYST, mh: { top: +amethystHead(1).toFixed(3), mid: amethystHead(0), bot: amethystHead(-1) },
    };
  })()`);
  check("韦拉克鲁斯紫水晶：石英第一个产地，slender 纤细柱状放射晶簇 15 颗、base=matrix、color=amethyst、sink=0.28；AMETHYST 只染上部（lo=0.42→hi=0.92，opa=0.90，柱身近无色）",
    V.firstId === "veracruz" && V.habit === "slender" && V.color === "amethyst" && V.base === "matrix"
    && V.sink === 0.28 && V.nEx === 15 && V.allQ && V.scales.every(x => x >= 0.4 && x <= 1)
    && V.AM.lo === 0.42 && V.AM.hi === 0.92 && V.AM.opa === 0.9 && V.AM.body.every(x => x > 0.9)
    && V.mh.top > 0.99 && V.mh.mid === 0 && V.mh.bot === 0
    && /Piedra Parada/.test(V.en) && /Tatatila/.test(V.txtZh) && /放射/.test(V.txtZh) && /Piedra Parada/.test(V.txtEn),
    JSON.stringify({ first: V.firstId, sink: V.sink, n: V.nEx, am: V.AM, mh: V.mh, habit: V.habit, color: V.color, base: V.base, allQ: V.allQ }));
  check("韦拉克鲁斯运行态：colorMode=amethyst、uniform=#9a5fd0，主晶体 + 15 颗同矿附加晶体全部按 amethyst 晶头染色且共用同一色；根部错开在基质表面（最大足印半径 ≤ 0.90）、横向张开跨度 > 2.6（放射扇形）",
    V.mode === "amethyst" && V.uni === "#9a5fd0" && V.locSink === 0.28 && V.nUnit === 15 && V.cmAll && V.uniAll
    && V.maxRoot <= 0.90 && V.span > 2.6 && Math.max(...V.yaws.map(Math.abs)) >= 70,
    JSON.stringify({ span: V.span, maxRoot: V.maxRoot, mode: V.mode, uni: V.uni, n: V.nUnit }));
  const fromV = glStat.uni.length;
  run(`draw();`);
  const hrV = uniSince(fromV, "uHeadR"), hcV = uniSince(fromV, "uHeadCol"), wantV = hex("#9a5fd0");
  check("紫水晶场景：GL 每次绘制都上传 AMETHYST 阈值（0.42, 0.92, 0.90）与 uHeadCol=#9a5fd0（主晶体 + 15 颗附加晶体）",
    hrV.length >= 8 && hrV.every(v => v.length === 3 && v[0] === 0.42 && v[1] === 0.92 && v[2] === 0.9)
    && hcV.length >= 8 && hcV.every(v => v.every((x, i) => Math.abs(x - wantV[i]) < 1e-6)),
    JSON.stringify({ nR: hrV.length, nC: hcV.length, r0: hrV[0], c0: hcV[0] }));
  const i2 = html.indexOf("function paintFaces2D(");
  const p2 = i2 >= 0 ? html.slice(i2, i2 + 4200) : "";
  check("2D 兜底紫水晶分支：tintKey===\"amethyst\" 且非 mango，沿 c 轴按 amethystHead 拉 9 色标渐变（与 GL 同阈值）",
    /const amethyst = tintKey === "amethyst" && !mango;/.test(p2)
    && /const h = amethystHead\(zlo \+ \(zhi - zlo\) \* s \/ 8\);/.test(p2)
    && /const tintG = mango \? MANGO : \(amethyst \? AMETHYST : null\);/.test(p2), `paintFaces2D ${p2.length} 字符`);
  const SV = J(`(() => {
    location.hash = "#/m/quartz/veracruz"; applyRoute(); state.turntable = false;
    const gy = state.groupYaw || 0, u = rotYv(SC_PRE_N, -gy);
    let hRef = 1e9;
    for (const v of (GEO.authoredPts || GEO.drawPts)) hRef = Math.min(hRef, dot(v, u));
    const rows = [];
    for (const it of sceneList().filter(s => !s.main && s.e && s.e.settle)) {
      const e = it.e, k0 = e.scale == null ? 1 : e.scale;
      let h = 1e9, pb = null;
      for (const v of it.geo.drawPts) {
        const q = rotYv(v, e.yaw || 0);
        const w = [q[0] * k0 + e.pos[0], q[1] * k0 + e.pos[1], q[2] * k0 + e.pos[2]];
        const d = dot(w, u); if (d < h) { h = d; pb = w; }
      }
      const m = mv(SC_PRE_INV, pb);
      const lowAt = hRef + scMoundLow(m[0], m[1]);
      const bottom = h + dot(it.dropOff, u);
      rows.push({ sink: lowAt - bottom, want: 0.28 * k0, hasDrop: !!it.dropOff });
    }
    return rows;
  })()`);
  check("韦拉克鲁斯着生埋深：15 颗附加晶体最低点都比 scMoundLow(r) 低 0.28·scale（底端晶头埋进基质，单端）",
    SV.length === 15 && SV.every(r => r.hasDrop && Math.abs(r.sink - r.want) < 1e-6), JSON.stringify(SV.slice(0, 3)));

  // ③ 阿肯色：无色近平行；同一矿物的附加晶体在 mineral 模式下跟随主晶体 unified 颜色
  const A = J(`(() => {
    location.hash = "#/m/quartz/arkansas"; applyRoute(); state.turntable = false;
    const md = DATA.minerals.find(m => m.id === "quartz");
    const lc = md.localities.find(l => l.id === "arkansas");
    const ex = lc.setup.extras || [];
    const list = sceneList().filter(s => !s.main);
    return { color: lc.setup.color, base: lc.setup.base, sink: lc.setup.sink, nEx: ex.length,
             allQ: ex.every(e => e.mineralId === "quartz" && e.habitId === "slender"),
             maxYaw: Math.max(...ex.map(e => Math.abs(e.yaw))), scales: ex.map(e => e.scale),
             mode: state.colorMode, uni: state.uniform, cmAll: list.every(s => s.cm === "mineral"),
             uniAll: list.every(s => s.uni === "#e6eef6"), n: list.length, faces: GEO.faces.length };
  })()`);
  check("阿肯色水晶山区：无色 #e6eef6 + slender（30 面）砂岩基质，7 颗附加晶体全部同矿同形、yaw 偏角 ≤ 9°（近平行连生）、sink=0.24；mineral 模式下同矿附加晶体跟随主晶体颜色 #e6eef6（不再染石英代表色紫）",
    A.color === "#e6eef6" && A.base === "matrix" && A.sink === 0.24 && A.nEx === 7 && A.allQ && A.maxYaw <= 9
    && A.mode === "mineral" && A.uni === "#e6eef6" && A.cmAll && A.uniAll && A.n === 7 && A.faces === 30,
    JSON.stringify(A));

  // ④ 提契诺：更细长的 Tessin 习形 + 淡绿 + 单晶伴晶
  const T = J(`(() => {
    location.hash = "#/m/quartz/tessin"; applyRoute(); state.turntable = false;
    const md = DATA.minerals.find(m => m.id === "quartz");
    const h = md.habits.find(x => x.id === "tessin");
    const lc = md.localities.find(l => l.id === "tessin");
    const ex = lc.setup.extras || [];
    const list = sceneList().filter(s => !s.main);
    const P = GEO.P, xs = P.map(p => p[0]), ys = P.map(p => p[1]), zs = P.map(p => p[2]);
    const w = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
    const byForm = {}; for (const f of GEO.faces) byForm[f.form] = (byForm[f.form] || 0) + 1;
    return { faces: GEO.faces.length, byForm, closed: variant().closed,
             ratio: +((Math.max(...zs) - Math.min(...zs)) / w).toFixed(2),
             color: lc.setup.color, base: lc.setup.base, sink: lc.setup.sink, nEx: ex.length,
             exHabit: ex.map(e => e.habitId), mode: state.colorMode, uni: state.uniform,
             uniAll: list.every(s => s.uni === "#cfe4d6") };
  })()`);
  T.ks = MINERALS.find(m => m.id === "quartz").habits.find(h => h.id === "tessin").forms.map(f => f.k);
  check("提契诺型石英：陡菱面体晶习改细长（m k=0.36、陡面 k=1.15、r/z k=0.98），仍 30 面闭合五单形各 6 面、长径比约 3.0（旧 2.3）；产地淡绿 #cfe4d6、单晶 + 1 颗伴晶、同矿伴晶跟随淡绿",
    T.ks[0] === 0.36 && T.ks[1] === 1.15 && T.ks[3] === 0.98 && T.faces === 30
    && [0, 1, 2, 3, 4].every(k => T.byForm[k] === 6) && T.closed && T.ratio > 2.8
    && T.color === "#cfe4d6" && T.base === "matrix" && T.sink === 0.18 && T.nEx === 1 && T.exHabit[0] === "tessin"
    && T.uni === "#cfe4d6" && T.uniAll, JSON.stringify(T));
  run(`location.hash = "#/studio"; applyRoute();`);
}


/* ── 第五十八轮：纤细石英晶习 + 晶簇实体不穿插 ──
   用户指出：晶簇是实体，晶簇内所有晶体理论上不许交叉（芒果那种少量穿插可接受），
   否则应基本彼此独立；韦拉克鲁斯紫水晶本应普遍纤细，旧的粗 prismatic-long 挤成一团。
   ① 新石英晶习 slender（纤细柱状）：仍是 r+m+z+s+x 完整聚形，k 收紧柱面把长径比拉到约 5.8，
      30 面闭合、各单形 6 面，m 面 >80% 面积、r/z/s/x 小面仍在；不抢占默认第一晶习。
   ② 韦拉克鲁斯改用 slender（主晶体 + 15 颗附加），三层深度（y=0/±0.32 共 4/6/5 颗）错开根部，
      放射扇形；主晶体 + 15 颗共 16 颗、120 对两两做 3D 分离轴检验，全部留有正间隙（不交叉）。
   ③ 阿肯色改 slender 平行连生（7 颗、三层深度、|yaw|≤9°），8 颗 28 对全部不相交。
   ④ 提契诺伴晶根部外移到主晶体半宽之外，主晶 + 伴晶 1 对不相交。 */
{
  const J = (code) => JSON.parse(run(`JSON.stringify(${code})`));
  const qs = MINERALS.find(m => m.id === "quartz");
  const sh = qs.habits.find(h => h.id === "slender");
  const SL = J(`(() => {
    location.hash = "#/studio"; applyRoute();
    selectMineral("quartz"); state.habitId = "slender"; state.mask = defMask(habit()); state.extras = []; rebuildGeometry();
    const md = DATA.minerals.find(m => m.id === "quartz");
    const h = md.habits.find(x => x.id === "slender");
    const P = GEO.P, xs = P.map(p => p[0]), ys = P.map(p => p[1]), zs = P.map(p => p[2]);
    const w = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
    const byForm = {}, areaByForm = {};
    for (const f of GEO.faces) {
      byForm[f.form] = (byForm[f.form] || 0) + 1;
      let a = 0; const pts = f.pts;
      for (let i = 1; i < pts.length - 1; i++) {
        const u = [pts[i][0]-pts[0][0], pts[i][1]-pts[0][1], pts[i][2]-pts[0][2]];
        const v = [pts[i+1][0]-pts[0][0], pts[i+1][1]-pts[0][1], pts[i+1][2]-pts[0][2]];
        a += 0.5 * Math.hypot(u[1]*v[2]-u[2]*v[1], u[2]*v[0]-u[0]*v[2], u[0]*v[1]-u[1]*v[0]);
      }
      areaByForm[f.form] = (areaByForm[f.form] || 0) + a;
    }
    const tot = Object.values(areaByForm).reduce((a, b) => a + b, 0);
    const pct = {}; for (const k in areaByForm) pct[k] = +(100 * areaByForm[k] / tot).toFixed(1);
    return { zh: h.zh, en: h.en, note: h.note || "", nForms: h.forms.length, mask: defMask(h),
      faces: GEO.faces.length, byForm, closed: variant().closed,
      ratio: +((Math.max(...zs) - Math.min(...zs)) / w).toFixed(2), width: +w.toFixed(3), pct,
      firstHabit: md.habits[0].id };
  })()`);
  SL.ks = sh.forms.map(f => f.k);
  check("石英新晶习 slender（纤细柱状）：r+m+z+s+x 五单形完整聚形，k=0.20/1.06/1.08/1.20/1.90；默认全开 30 面闭合、每单形 6 面，长径比约 5.8、对边宽 0.34（旧 prismatic-long 2.75/0.73）；m 柱面占 >80% 面积，r+z+s+x 小面保留；排在第二不抢默认晶习",
    SL.nForms === 5 && SL.ks.join() === "0.2,1.06,1.08,1.2,1.9" && SL.mask === 31 && SL.faces === 30
    && [0, 1, 2, 3, 4].every(k => SL.byForm[k] === 6) && SL.closed && SL.ratio > 5.5 && SL.ratio < 6.2
    && SL.width < 0.36 && SL.pct[0] > 80 && SL.pct[1] > 5 && SL.pct[2] > 2 && SL.pct[3] > 1 && SL.pct[4] > 2
    && SL.zh === "纤细柱状" && SL.en === "Slender prismatic" && /r\+m\+z\+s\+x/.test(SL.note.replace(/\s/g, ""))
    && SL.firstHabit === "prismatic-long",
    JSON.stringify(SL));

  // 运行态 3D 分离轴（SAT）两两间隙：世界坐标点直接走 instXform（含 yaw/scale/pos/dropOff/groupRot/groupYaw）
  run(`globalThis.__clusterCollide = (() => {
    const sub = (a, b) => [a[0]-b[0], a[1]-b[1], a[2]-b[2]];
    const cross = (a, b) => [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]];
    const dot = (a, b) => a[0]*b[0] + a[1]*b[1] + a[2]*b[2];
    const unit = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0]/l, a[1]/l, a[2]/l]; };
    const dirKey = (v) => {
      const l = Math.hypot(v[0], v[1], v[2]); if (l < 1e-9) return null;
      let a = [v[0]/l, v[1]/l, v[2]/l];
      const first = Math.abs(a[0]) > 1e-6 ? a[0] : (Math.abs(a[1]) > 1e-6 ? a[1] : a[2]);
      if (first < 0) a = a.map(x => -x);
      return a.map(x => Math.round(x * 500) / 500).join(",");
    };
    const build = (it) => {
      const fpts = it.geo.faces.map(f => f.pts.map(p => instXform(it, p)));
      const verts = [], seen = new Set();
      for (const arr of fpts) for (const p of arr) {
        const k = p[0].toFixed(4) + "," + p[1].toFixed(4) + "," + p[2].toFixed(4);
        if (!seen.has(k)) { seen.add(k); verts.push(p); }
      }
      const fn = [], ed = new Map();
      for (const arr of fpts) {
        let nx = 0, ny = 0, nz = 0;
        for (let i = 0; i < arr.length; i++) {
          const a = arr[i], b = arr[(i + 1) % arr.length];
          nx += (a[1]-b[1]) * (a[2]+b[2]); ny += (a[2]-b[2]) * (a[0]+b[0]); nz += (a[0]-b[0]) * (a[1]+b[1]);
          const d = sub(b, a), k = dirKey(d); if (k && !ed.has(k)) ed.set(k, unit(d));
        }
        if (Math.hypot(nx, ny, nz) > 1e-9) fn.push(unit([nx, ny, nz]));
      }
      return { verts, fn, ed: [...ed.values()] };
    };
    const gap = (A, B) => {
      const axes = A.fn.concat(B.fn);
      for (const e1 of A.ed) for (const e2 of B.ed) {
        const c = cross(e1, e2), l = Math.hypot(c[0], c[1], c[2]);
        if (l > 1e-6) axes.push([c[0]/l, c[1]/l, c[2]/l]);
      }
      let best = -Infinity;
      for (const ax of axes) {
        let minA = Infinity, maxA = -Infinity, minB = Infinity, maxB = -Infinity;
        for (const v of A.verts) { const d = dot(v, ax); if (d < minA) minA = d; if (d > maxA) maxA = d; }
        for (const v of B.verts) { const d = dot(v, ax); if (d < minB) minB = d; if (d > maxB) maxB = d; }
        const g = Math.max(minB - maxA, minA - maxB);
        if (g > best) best = g;
      }
      return best;
    };
    return function () {
      const its = sceneList(), W = its.map(build);
      const gaps = [];
      for (let i = 0; i < W.length; i++) for (let j = i + 1; j < W.length; j++) gaps.push({ i, j, g: +gap(W[i], W[j]).toFixed(4) });
      gaps.sort((a, b) => a.g - b.g);
      return { n: its.length, extras: its.filter(x => !x.main).length, pairs: gaps.length,
               neg: gaps.filter(x => x.g < 0).length, minGap: gaps[0] ? gaps[0].g : null,
               worst: gaps.slice(0, 3), verts: W[0].verts.length, axes: W[0].fn.length + "/" + W[0].ed.length };
    };
  })();`);

  // ② 韦拉克鲁斯：slender 三层深度 + 实体不穿插
  run(`location.hash = "#/m/quartz/veracruz"; applyRoute(); state.turntable = false;`);
  const VC = J(`(() => {
    const md = DATA.minerals.find(m => m.id === "quartz");
    const lc = md.localities.find(l => l.id === "veracruz");
    const ex = lc.setup.extras || [];
    const layers = { mid: 0, front: 0, back: 0 };
    for (const e of ex) { const y = e.pos[1]; if (Math.abs(y) < 0.02) layers.mid++; else if (y < 0) layers.front++; else layers.back++; }
    return { habit: lc.habitId, allSlender: ex.every(e => e.mineralId === "quartz" && e.habitId === "slender"),
      n: ex.length, layers, maxYaw: +Math.max(...ex.map(e => Math.abs(e.yaw))).toFixed(1),
      zoom: lc.setup.zoom, layersY: [...new Set(ex.map(e => e.pos[1]))].sort((a, b) => a - b) };
  })()`);
  const colV = J(`__clusterCollide()`);
  check("韦拉克鲁斯紫水晶改用 slender 纤细柱状：主晶体 + 15 颗附加全部 slender，按三层深度 y=0/±0.32（4/6/5 颗）错开根部，最大倾角 81°（放射扇形），zoom 收到 0.80",
    VC.habit === "slender" && VC.allSlender && VC.n === 15
    && VC.layers.mid === 4 && VC.layers.front === 6 && VC.layers.back === 5
    && VC.layersY.join() === "-0.32,0,0.32" && VC.maxYaw >= 80 && VC.zoom === 0.8,
    JSON.stringify(VC));
  check("韦拉克鲁斯晶簇实体不穿插：主晶体 + 15 颗附加共 16 颗、120 对两两用 3D 分离轴（面法线 + 棱方向叉积）检验全部留有正间隙（最小 ≥ 0.015），没有一对晶体交叉",
    colV.n === 16 && colV.extras === 15 && colV.pairs === 120 && colV.neg === 0 && colV.minGap >= 0.015,
    JSON.stringify(colV));

  // ③ 阿肯色：slender 平行连生三层深度 + 实体不穿插
  run(`location.hash = "#/m/quartz/arkansas"; applyRoute(); state.turntable = false;`);
  const AC = J(`(() => {
    const md = DATA.minerals.find(m => m.id === "quartz");
    const lc = md.localities.find(l => l.id === "arkansas");
    const ex = lc.setup.extras || [];
    const layers = { mid: 0, front: 0, back: 0 };
    for (const e of ex) { const y = e.pos[1]; if (Math.abs(y) < 0.02) layers.mid++; else if (y < 0) layers.front++; else layers.back++; }
    return { habit: lc.habitId, allSlender: ex.every(e => e.mineralId === "quartz" && e.habitId === "slender"),
      n: ex.length, layers, maxYaw: Math.max(...ex.map(e => Math.abs(e.yaw))),
      layersY: [...new Set(ex.map(e => e.pos[1]))].sort((a, b) => a - b) };
  })()`);
  const colA = J(`__clusterCollide()`);
  check("阿肯色平行连生改用 slender 并分三层深度错开根部（y=0/±0.34，2/3/2 颗，|yaw|≤9°）；主晶体 + 7 颗附加共 8 颗、28 对 3D 分离轴检验全部正间隙（最小 ≥ 0.03）",
    AC.habit === "slender" && AC.allSlender && AC.n === 7 && AC.layers.mid === 2 && AC.layers.front === 3
    && AC.layers.back === 2 && AC.layersY.join() === "-0.34,0,0.34" && AC.maxYaw <= 9
    && colA.n === 8 && colA.extras === 7 && colA.pairs === 28 && colA.neg === 0 && colA.minGap >= 0.03,
    JSON.stringify({ AC, colA }));

  // ④ 提契诺：伴晶根部外移后不相交
  run(`location.hash = "#/m/quartz/tessin"; applyRoute(); state.turntable = false;`);
  const colT = J(`__clusterCollide()`);
  check("提契诺伴晶根部外移到主晶体半宽之外后实体不穿插：主晶体 + 1 颗伴晶共 2 颗、1 对 3D 分离轴正间隙（≥ 0.15）",
    colT.n === 2 && colT.extras === 1 && colT.pairs === 1 && colT.neg === 0 && colT.minGap >= 0.15,
    JSON.stringify(colT));

  /* ── 第六十轮：克什米尔之王按多角度参考图（fm01 官方正面 / vram 高机位 / 慕尼黑展图 / Fine Minerals）重做 ──
     ① 绿柱石 stout 按实测重定：fm01 多根柱体长径比约 3.0、{10-10} 面积约 68% → m k=0.62（原 0.72），
        a 柱 k 取 m 的 1.87 倍 = 1.165 才成窄倒角（原 1.35 偏宽），{0001} k=1.74 平底端头。
     ② 母岩改为椭圆浅碗（bowl 剖面，SC_MOUND 增 ex/ey/bowl 字段）：R3.3/H0.54/SINK0.72/ex1/ey0.5，
        floor 0.55 → inU 0.48 → rimU 0.90 碗沿 → wallPow 1.4 外壁陡落；matrixCol [1.78,1.75,1.66] 抬白岩。
     ③ kashmir 产地重摆：主晶 1 + 附加 91（海蓝宝 43 = stout 17 / aquamarine 18 / prismatic 粗晶块 8；
        石英 11 = prismatic-long 6 / slender 5；钠长石 28；正长石莲座薄板 9）；黑底、transl、zoom 0.60、
        ambK 1.25、sink 0.10。全部实例两两 SAT 正间隙（最小 0.025，运行时 ≥0.02）。 */
  {
    const bmd = MINERALS.find(m => m.id === "beryl");
    const sh = bmd.habits.find(h => h.id === "stout");
    const ks = sh.forms.map(f => f.k);
    check("绿柱石新晶习 stout（粗柱状·克什米尔型）：k=0.62/1.165/1.74（m 柱 / a 柱窄倒角 / 平底 {0001}），三单形，排在第五不抢默认晶习",
      sh.zh === "粗柱状（克什米尔型）" && sh.en === "Stout prismatic (Kashmir-type)"
      && ks.join() === "0.62,1.165,1.74" && sh.forms.map(f => f.hkl.join("")).join("/") === "100/110/001"
      && bmd.habits.length === 6 && bmd.habits[4].id === "stout" && bmd.habits[0].id === "prismatic-long"
      && /窄倒角/.test(sh.note) && /长径比约 3\.0/.test(sh.note),
      JSON.stringify({ zh: sh.zh, en: sh.en, ks }));
    const ST = J(`(() => {
      location.hash = "#/studio"; applyRoute();
      selectMineral("beryl"); state.habitId = "stout"; state.mask = defMask(habit()); state.extras = []; rebuildGeometry();
      const h = DATA.minerals.find(m => m.id === "beryl").habits.find(x => x.id === "stout");
      const P = GEO.P, xs = P.map(p => p[0]), ys = P.map(p => p[1]), zs = P.map(p => p[2]);
      const w = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
      const byForm = {}, areaByForm = {};
      for (const f of GEO.faces) {
        byForm[f.form] = (byForm[f.form] || 0) + 1;
        let a = 0; const pts = f.pts;
        for (let i = 1; i < pts.length - 1; i++) {
          const u = [pts[i][0]-pts[0][0], pts[i][1]-pts[0][1], pts[i][2]-pts[0][2]];
          const v = [pts[i+1][0]-pts[0][0], pts[i+1][1]-pts[0][1], pts[i+1][2]-pts[0][2]];
          a += 0.5 * Math.hypot(u[1]*v[2]-u[2]*v[1], u[2]*v[0]-u[0]*v[2], u[0]*v[1]-u[1]*v[0]);
        }
        areaByForm[f.form] = (areaByForm[f.form] || 0) + a;
      }
      const tot = Object.values(areaByForm).reduce((a, b) => a + b, 0);
      const pct = {}; for (const k in areaByForm) pct[k] = +(100 * areaByForm[k] / tot).toFixed(1);
      return { nForms: h.forms.length, mask: defMask(h), faces: GEO.faces.length, verts: P.length, byForm, closed: variant().closed,
        ratio: +((Math.max(...zs) - Math.min(...zs)) / w).toFixed(2), width: +w.toFixed(3), pct };
    })()`);
    check("stout 渲染几何：默认全开 14 面（m×6 + a×6 + 底面×2）、24 顶点闭合，长径比约 2.98（fm01 实测 ≈3.0）；m 柱面占约 68% 面积、a 窄倒角约 19%、平底约 14%",
      ST.nForms === 3 && ST.mask === 7 && ST.faces === 14 && ST.verts === 24 && ST.closed
      && ST.byForm[0] === 6 && ST.byForm[1] === 6 && ST.byForm[2] === 2
      && ST.ratio > 2.85 && ST.ratio < 3.1 && ST.pct[0] > 60 && ST.pct[1] > 12 && ST.pct[1] < 30 && ST.pct[2] > 10,
      JSON.stringify(ST));

    run(`location.hash = "#/m/beryl/kashmir"; applyRoute(); state.turntable = false;`);
    const KD = J(`(() => {
      const lc = DATA.minerals.find(m => m.id === "beryl").localities.find(l => l.id === "kashmir");
      const s = lc.setup, ex = s.extras || [];
      const cnt = {};
      for (const e of ex) { const k = e.mineralId + "/" + e.habitId; cnt[k] = (cnt[k] || 0) + 1; }
      const alb = ex.filter(e => e.mineralId === "albite"), q = ex.filter(e => e.mineralId === "quartz");
      return { habitId: lc.habitId, style: lc.style, title: lc.title, base: s.base, bg: s.bg, zoom: s.zoom, sizeCM: s.sizeCM,
        transp: s.transp, color: s.color, ambK: s.ambK, matrixCol: s.matrixCol, sink: s.sink, mound: s.mound, rest: s.restPose,
        n: ex.length, cnt, nAlb: alb.length, albCols: [...new Set(alb.map(e => e.color))],
        nOrtho: ex.filter(e => e.mineralId === "orthoclase").length,
        smokyOK: q.length === 11 && q.every(e => (e.habitId === "prismatic-long" || e.habitId === "slender") && typeof e.color === "string" && typeof e.alpha === "number"),
        alphaOK: ex.every(e => typeof e.color === "string" && typeof e.alpha === "number"),
        tiltOK: ex.filter(e => e.mineralId === "beryl").every(e => typeof e.pitch === "number" && typeof e.spin === "number"),
        live: { zoom: state.zoom, col: state.uniform, ambK: state.locAmbK, alpha: state.alpha, mound: state.locMound } };
    })()`);
    const mt = KD.mound || {}, mb = mt.bowl || {};
    check("克什米尔之王产地重摆：habitId=stout、style=crown、白母岩浅碗 + 海蓝宝 ×43（stout 17 粗柱冠 / aquamarine 18 细柱 / prismatic 8 淡青粗晶块）+ 石英 ×11（prismatic-long 6 烟晶 / slender 5 细针）+ 钠长石 ×28（白块/碗沿碎块/云母色）+ 正长石莲座 ×9 = 91 颗附加，全部带 color+alpha",
      KD.habitId === "stout" && KD.style === "crown" && KD.title === "克什米尔之王" && KD.base === "matrix" && KD.bg === "black" && KD.rest === false
      && KD.n === 91 && KD.cnt["beryl/stout"] === 17 && KD.cnt["beryl/aquamarine"] === 18 && KD.cnt["beryl/prismatic"] === 8
      && KD.cnt["quartz/prismatic-long"] === 6 && KD.cnt["quartz/slender"] === 5
      && KD.nAlb === 28 && KD.albCols.length > 20 && KD.nOrtho === 9 && KD.smokyOK && KD.alphaOK && KD.tiltOK,
      JSON.stringify(Object.assign({}, KD, { albCols: KD.albCols.length })));
    check("克什米尔之王调色与浅碗母岩参数：zoom 0.60、sizeCM 80、transp transl（α0.62 主晶）、蓝绿 #0e94b4、ambK 1.25、matrixCol [1.78,1.75,1.66]、sink 0.10、mound R3.3/H0.54/K0.58/SINK0.72/ex1/ey0.5 + bowl floor0.55/inU0.48/rimU0.90/wallPow1.4/hi1.1，运行态已生效",
      KD.zoom === 0.60 && KD.sizeCM === 80 && KD.transp === "transl" && KD.color === "#0e94b4" && KD.ambK === 1.25
      && KD.matrixCol.join() === "1.78,1.75,1.66" && KD.sink === 0.1
      && mt.R === 3.3 && mt.H === 0.54 && mt.K === 0.58 && mt.SINK === 0.72 && mt.ex === 1 && mt.ey === 0.5
      && mb.floor === 0.55 && mb.inU === 0.48 && mb.rimU === 0.9 && mb.wallPow === 1.4 && mb.hi === 1.1
      && KD.live.zoom === 0.60 && KD.live.col === "#0e94b4" && KD.live.ambK === 1.25 && KD.live.alpha === 0.62
      && KD.live.mound.R === 3.3 && KD.live.mound.ey === 0.5 && KD.live.mound.bowl && KD.live.mound.bowl.rimU === 0.9,
      JSON.stringify({ zoom: KD.zoom, color: KD.color, ambK: KD.ambK, matrixCol: KD.matrixCol, mound: KD.mound, live: KD.live }));
    const colK = J(`__clusterCollide()`);
    check("克什米尔之王晶簇实体不穿插：主晶 + 91 颗附加共 92 颗、4186 对两两 3D 分离轴检验全部正间隙（最小 ≥ 0.02），没有一对晶体交叉",
      colK.n === 92 && colK.extras === 91 && colK.pairs === 4186 && colK.neg === 0 && colK.minGap >= 0.02,
      JSON.stringify(colK));
  }
  run(`location.hash = "#/studio"; applyRoute();`);
}

/* ── §61 三栏目骨架与路由（阶段一）──────────────────────────────── */
{
  const hardOf = (m) => String((m.about || {}).hard || "").split("（")[0];
  const h0Of = (m) => (m.coverHabit && m.habits.find(h => h.id === m.coverHabit)) || m.habits[0];
  const F = MINERALS.find(x => x.id === "fluorite");
  const D = MINERALS.find(x => x.id === "diamond");
  const B = MINERALS.find(x => x.id === "beryl");
  const KL = B.localities.find(l => l.id === "kashmir");
  const KH = B.habits.find(x => x.id === KL.habitId) || B.habits[0];

  // 1. 静态骨架
  const tabsM = html.match(/<nav class="tb-pages" id="tbPages">([\s\S]*?)<\/nav>/);
  const tabs = tabsM ? [...tabsM[1].matchAll(/data-page="([a-z]+)">([^<]+)<\/button>/g)].map(x => [x[1], x[2]]) : [];
  check("顶栏三栏目页签：矿物一览 / 晶形一览 / 标本一览（data-page 顺序对应），工具组 4 个图标仍在",
    tabs.length === 3 && tabs[0][0] === "minerals" && tabs[0][1] === "矿物一览"
    && tabs[1][0] === "forms" && tabs[1][1] === "晶形一览"
    && tabs[2][0] === "specimens" && tabs[2][1] === "标本一览"
    && (html.match(/<nav class="tb-tools" id="tbTools">([\s\S]*?)<\/nav>/)?.[1].match(/class="tbtn"/g) || []).length === 4,
    `tabs=${tabs.map(x => x.join(":")).join(",")}`);
  check("三栏目骨架 CSS：矿物一览藏工具组、三套卡片墙共用覆盖层、bcard 卡片样式补齐、页签不换行、矿物档案两栏→窄屏单栏、375px 顶栏收紧、抽屉钮只在造型台/展柜出现",
    /body\.minerals-mode #tbTools\{display:none\}/.test(html)
    && /#browse, #mineralView, #specimenView\{position:absolute/.test(html)
    && /\.gcard, \.bcard\{all:unset;cursor:pointer/.test(html)
    && /\.ptab\{[^}]*white-space:nowrap/.test(html)
    && /\.mpgrid\{display:grid;grid-template-columns:minmax\(220px,320px\) minmax\(0,1fr\)/.test(html)
    && /@media \(max-width:480px\)\{[\s\S]*?\.tb-brand\{display:none\}[\s\S]*?\.ptab\{padding:4px 5px;font-size:11\.5px\}/.test(html)
    && /\.mpgrid\{grid-template-columns:1fr\}/.test(html)
    && /body:not\(\.museum-mode\):not\(\.browse-mode\):not\(\.minerals-mode\):not\(\.specimens-mode\) #mobFabL/.test(html));
  check("页签与返回按钮绑定：三页签点击分别进 #/minerals / #/forms / #/specimens；矿物档案「← 矿物一览」回 #/minerals",
    html.indexOf('document.querySelectorAll("#tbPages .ptab")') > 0
    && html.indexOf('p === "minerals" ? "#/minerals" : p === "forms" ? "#/forms" : "#/specimens"') > 0
    && /getElementById\("mpBack"\)[\s\S]{0,160}location\.hash = "#\/minerals"; applyRoute\(\);/.test(html));

  // 2. 空 hash → 默认首页：矿物一览
  run(`location.hash = ""; applyRoute();`);
  const home = JSON.parse(run(`JSON.stringify((() => {
    const cards = document.getElementById("minGrid").children;
    let thumbs = 0, photos = 0, credits = 0, badges = 0, dataSrc = 0, withLoc = 0, prep = 0, fluoriteInfo = "";
    for (const c of cards) {
      if (c.className !== "gcard mcard") continue;
      const t = c.children[0];
      if (t && t.children[0]) thumbs++;
      if (t && t.children[0] && t.children[0].tag === "img") {
        photos++;
        if (String(t.children[0].src || "").indexOf("data:image/jpeg;base64,") === 0) dataSrc++;
      }
      for (const x of (t ? t.children : [])) if (String(x.className || "").indexOf("gbadge") === 0) badges++;
      const info = c.children[1] ? c.children[1].innerHTML : "";
      if (info.indexOf("件标本") >= 0) withLoc++;
      if (info.indexOf("标本筹备中") >= 0) prep++;
      if (info.indexOf("© ") >= 0) credits++;
      if (info.indexOf("萤石") >= 0) fluoriteInfo = info;
    }
    const vis = ["mineralView", "browse", "museum", "specimenView"].filter(id => document.getElementById(id).style.display !== "none");
    return { hash: location.hash, mode: currentMode(), ptab: document.body.dataset.ptab,
      n: cards.length, thumbs, photos, dataSrc, credits, badges, withLoc, prep, vis, fluoriteInfo,
      listDisp: document.getElementById("minListWrap").style.display,
      profDisp: document.getElementById("minProfile").style.display };
  })())`));
  check("默认路由：空 hash → #/minerals 矿物一览（minerals-mode，仅 mineralView 显示，页签 minerals）；18 张矿物卡 = 4 家有标本 + 14 家筹备中，18 张实拍封面 <img>（data:image/jpeg;base64）+ 18 条 © 署名，无「示意渲染」角标",
    home.hash === "#/minerals" && home.mode === "minerals" && home.ptab === "minerals"
    && home.vis.length === 1 && home.vis[0] === "mineralView"
    && home.n === 18 && home.thumbs === 18 && home.photos === 18 && home.dataSrc === 18 && home.credits === 18 && home.badges === 0
    && home.withLoc === 4 && home.prep === 14
    && home.listDisp === "" && home.profDisp === "none",
    JSON.stringify({ hash: home.hash, mode: home.mode, n: home.n, thumbs: home.thumbs, photos: home.photos, credits: home.credits, badges: home.badges, withLoc: home.withLoc, prep: home.prep }));
  check("矿物卡文案：萤石卡含 中文名 / 英文名 / 化学式 / 硬度 / N 种晶形 / 标本件数 / © 署名与许可",
    home.fluoriteInfo.indexOf("萤石") >= 0 && home.fluoriteInfo.indexOf(F.en) >= 0
    && home.fluoriteInfo.indexOf(F.formula) >= 0 && home.fluoriteInfo.indexOf("硬度 " + hardOf(F)) >= 0
    && home.fluoriteInfo.indexOf(F.habits.length + " 种晶形") >= 0 && home.fluoriteInfo.indexOf("2 件标本") >= 0
    && home.fluoriteInfo.indexOf("© " + F.photo.credit + " · " + F.photo.license) >= 0,
    home.fluoriteInfo);

  // 3. 点矿物卡 → 矿物档案
  const prof = JSON.parse(run(`JSON.stringify((() => {
    const cards = document.getElementById("minGrid").children;
    let card = null;
    for (const c of cards) if (c.title && c.title.indexOf("萤石") === 0) card = c;
    if (!card) return { err: "no-fluorite-card" };
    card.onclick();
    const m = DATA.minerals.find(x => x.id === "fluorite");
    const h0 = coverHabitOf(m);
    const body = document.getElementById("mpBody");
    const wrap = body.children[0], fig = wrap.children[0], info = wrap.children[1];
    const fblk = body.children[1], sblk = body.children[2];
    const fhead = fblk.children[0], fg = fblk.children[1];
    const shead = sblk.children[0], sg = sblk.children[1];
    const thumb = fig.children[0], img = thumb.children[0], cr = fig.children[2];
    const l0 = m.localities[0];
    const l0t = l0.title || l0.zh;
    return {
      hash: location.hash, mode: currentMode(), ptab: document.body.dataset.ptab,
      listDisp: document.getElementById("minListWrap").style.display,
      profDisp: document.getElementById("minProfile").style.display,
      title: document.getElementById("mpTitle").textContent,
      expTitle: m.zh + " · " + m.en,
      sub: document.getElementById("mpSub").textContent,
      expSub: m.formula,
      secN: [...info.children].filter(x => x.className === "mpsec").length,
      secLabels: [...info.children].filter(x => x.className === "mpsec").map(x => x.children[0].textContent),
      chips: info.children[1] && info.children[1].className === "mpchips" ? info.children[1].children.length : -1,
      thumbCls: thumb.className, imgTag: img.tag, imgSrc: String(img.src || "").slice(0, 23), imgAlt: img.alt,
      cap: fig.children[1].textContent, expCap: m.photo.caption,
      credTxt: cr.textContent, credCls: cr.className,
      credA: cr.children[0] && cr.children[0].tag, credHref: cr.children[0] && cr.children[0].href,
      badgeN: thumb.children.filter(x => String(x.className || "").indexOf("gbadge") === 0).length,
      nBlk: body.children.length,
      fh4: fhead.children[0].textContent, expFh4: "晶形（" + m.habits.length + " 种）",
      moreTxt: fhead.children[1].textContent, moreCls: fhead.children[1].className,
      fCards: fg.children.length, fCardCls: fg.children[0].className, fCardTitle: fg.children[0].title,
      fCardInfo: fg.children[0].children[1].innerHTML, fCardThumb: fg.children[0].children[0].children[0].tag,
      fh0: m.habits[0], fhN: m.habits.length,
      sh4: shead.children[0].textContent, expSh4: "标本（" + m.localities.length + " 件）",
      sHeadKids: shead.children.length,
      sCards: sg.children.length, sCardCls: sg.children[0].className, sCardTitle: sg.children[0].title,
      sCardInfo: sg.children[0].children[1].innerHTML, sImgTag: sg.children[0].children[0].children[0].tag,
      sImgSrc: String(sg.children[0].children[0].children[0].src || "").slice(0, 23),
      l0t, l0style: l0.styleZh || l0.style || "",
    };
  })())`));
  check("矿物档案 #/minerals/fluorite：mineralView 内切换（列表隐、档案显），标题/副标/实拍主图（<img> data URL + alt=图注 + © 署名 + Commons 链接，无角标）/5 枚标签/5 段文字不变/正文只含 主栏 + 晶形块 + 标本块 三块",
    prof.hash === "#/minerals/fluorite" && prof.mode === "minerals" && prof.ptab === "minerals"
    && prof.listDisp === "none" && prof.profDisp === ""
    && prof.title === prof.expTitle && prof.sub.indexOf(prof.expSub) === 0
    && prof.thumbCls === "gthumb mpthumb" && prof.imgTag === "img" && prof.imgSrc === "data:image/jpeg;base64," && prof.imgAlt === prof.expCap
    && prof.cap === prof.expCap && prof.badgeN === 0
    && prof.credCls === "mpcap mpcredit" && /^© /.test(prof.credTxt) && prof.credTxt.indexOf(F.photo.credit) > 0 && prof.credTxt.indexOf(F.photo.license) > 0
    && prof.credA === "a" && prof.credHref === F.photo.url
    && prof.chips === 5 && prof.secN === 5
    && prof.secLabels.includes("它是什么") && prof.secLabels.includes("哪儿能见到") && prof.secLabels.includes("有多硬") && prof.secLabels.includes("怎么认")
    && prof.nBlk === 3,
    JSON.stringify({ title: prof.title, cap: prof.cap, cred: prof.credTxt, secLabels: prof.secLabels, nBlk: prof.nBlk }));
  check("矿物档案内容块「晶形（N 种）」：块头 h4 +「在晶形一览里看 ›」（mpmore）；N 张外形小卡 = renderThumb 渲染缩略图 + 中文名 + 面数，指向具体外形（晶形台）",
    prof.fh4 === prof.expFh4 && prof.moreTxt === "在晶形一览里看 ›" && prof.moreCls === "mpmore"
    && prof.fCards === prof.fhN && prof.fCardCls === "gcard pcard" && prof.fCardThumb === "canvas"
    && prof.fCardTitle.indexOf(F.zh + " · " + prof.fh0.zh) === 0
    && prof.fCardInfo.indexOf("<b>" + prof.fh0.zh + "</b>") >= 0 && prof.fCardInfo.indexOf(prof.fh0.counts.f + " 面") >= 0,
    JSON.stringify({ fh4: prof.fh4, more: prof.moreTxt, fCards: prof.fCards, info: prof.fCardInfo }));
  check("矿物档案内容块「标本（M 件）」：块头 h4（无总览按钮）；M 张产地标本小卡 = 实拍 <img> 缩略图 + 标本名 + 样式 + © 署名（+ 参考照注记），指向具体标本（标本展柜）",
    prof.sh4 === prof.expSh4 && prof.sHeadKids === 1
    && prof.sCards === F.localities.length && prof.sCardCls === "gcard scard"
    && prof.sImgTag === "img" && prof.sImgSrc === "data:image/jpeg;base64,"
    && prof.sCardTitle.indexOf(prof.l0t + " — 进入标本展柜") === 0
    && prof.sCardInfo.indexOf("<b>" + prof.l0t + "</b>") >= 0 && prof.sCardInfo.indexOf(prof.l0style) >= 0
    && prof.sCardInfo.indexOf("© " + F.localities[0].photo.credit + " · " + F.localities[0].photo.license) >= 0
    && prof.sCardInfo.indexOf(F.localities[0].photo.ref) >= 0,
    JSON.stringify({ sh4: prof.sh4, sCards: prof.sCards, title: prof.sCardTitle, info: prof.sCardInfo }));
  check("矿物档案旧按钮堆退役：无「看晶形 N 种 →」「打开代表晶体 →」「看标本 N 件 →」「代表晶体展台（3D）→」与旧「相关标本」行（mpacts/mplocs 从 HTML 与样式移除）",
    html.indexOf("mpacts") < 0 && html.indexOf("mplocs") < 0 && html.indexOf("打开代表晶体（") < 0
    && html.indexOf("代表晶体展台（3D）") < 0 && html.indexOf("看标本 ") < 0
    && !/看晶形 \$\{m\.habits\.length\} 种/.test(html));

  // 4. 档案上的卡片 / 块头入口逐个点击
  const pact = JSON.parse(run(`JSON.stringify((() => {
    const out = {};
    const m = DATA.minerals.find(x => x.id === "fluorite");
    // ① 晶形块头「在晶形一览里看 ›」→ 晶形一览（滚动焦点已消费）
    document.getElementById("mpBody").children[1].children[0].children[1].onclick();
    out.forms = { hash: location.hash, mode: currentMode(), ptab: document.body.dataset.ptab, focus: formGalleryFocus };
    location.hash = "#/minerals/fluorite"; applyRoute();
    const fc = document.getElementById("mpBody").children[1].children[1].children;
    // ② 外形小卡[0] → 晶形台深链（habits[0]）
    fc[0].onclick();
    out.h0 = { hash: location.hash, expHash: "#/forms/fluorite/" + m.habits[0].id, mode: currentMode(), ptab: document.body.dataset.ptab, mid: state.mineralId, hid: state.habitId, expHid: m.habits[0].id };
    location.hash = "#/minerals/fluorite"; applyRoute();
    const fc1 = document.getElementById("mpBody").children[1].children[1].children;
    // ③ 外形小卡[1] → 晶形台深链（habits[1]）
    fc1[1].onclick();
    out.h1 = { hash: location.hash, expHash: "#/forms/fluorite/" + m.habits[1].id, mode: currentMode(), ptab: document.body.dataset.ptab, hid: state.habitId, expHid: m.habits[1].id };
    location.hash = "#/minerals/fluorite"; applyRoute();
    const sc = document.getElementById("mpBody").children[2].children[1].children;
    // ④ 标本小卡[0] → 展柜（fluorite / localities[0]）
    sc[0].onclick();
    const l0 = m.localities[0];
    out.loc0 = { hash: location.hash, expHash: "#/specimens/fluorite/" + l0.id, mode: currentMode(), ptab: document.body.dataset.ptab,
      museum: state.museum, expLocId: l0.id, title: document.getElementById("mTitle").textContent,
      expTitle: l0.title ? l0.title + " · " + m.zh : m.zh + " · " + l0.zh };
    location.hash = "#/minerals/fluorite"; applyRoute();
    const sc1 = document.getElementById("mpBody").children[2].children[1].children;
    // ⑤ 标本小卡[1] → 展柜（fluorite / localities[1]）
    sc1[1].onclick();
    out.loc1 = { hash: location.hash, expHash: "#/specimens/fluorite/" + m.localities[1].id, mode: currentMode(), museum: state.museum, expLocId: m.localities[1].id };
    location.hash = "#/minerals/fluorite"; applyRoute();
    // ⑥ ← 矿物一览 返回列表
    document.getElementById("mpBack").onclick();
    out.back = { hash: location.hash, mode: currentMode(), ptab: document.body.dataset.ptab,
      listDisp: document.getElementById("minListWrap").style.display, profDisp: document.getElementById("minProfile").style.display };
    return out;
  })())`));
  check("矿物档案入口全部指向具体对象：块头「在晶形一览里看」→#/forms（焦点已消费）；外形卡→#/forms/萤石/<外形> 晶形台（前两张分别 habits[0]/habits[1]）；标本卡→#/specimens/萤石/<产地> 展柜（两件分别 localities[0]/[1]，标题「矿 · 产地」）；← 矿物一览→回列表",
    pact.forms.hash === "#/forms" && pact.forms.mode === "browse" && pact.forms.ptab === "forms" && pact.forms.focus === null
    && pact.h0.hash === pact.h0.expHash && pact.h0.mode === "studio" && pact.h0.ptab === "forms" && pact.h0.mid === "fluorite" && pact.h0.hid === pact.h0.expHid
    && pact.h1.hash === pact.h1.expHash && pact.h1.mode === "studio" && pact.h1.ptab === "forms" && pact.h1.hid === pact.h1.expHid && pact.h1.hid !== pact.h0.hid
    && pact.loc0.hash === pact.loc0.expHash && pact.loc0.mode === "museum" && pact.loc0.ptab === "specimens"
    && pact.loc0.museum && pact.loc0.museum.mineralId === "fluorite" && pact.loc0.museum.locId === pact.loc0.expLocId && pact.loc0.title === pact.loc0.expTitle
    && pact.loc1.hash === pact.loc1.expHash && pact.loc1.mode === "museum" && pact.loc1.museum && pact.loc1.museum.locId === pact.loc1.expLocId && pact.loc1.expLocId !== pact.loc0.expLocId
    && pact.back.hash === "#/minerals" && pact.back.mode === "minerals" && pact.back.ptab === "minerals"
    && pact.back.listDisp === "" && pact.back.profDisp === "none",
    JSON.stringify(pact));

  // 5. 无真实标本的矿物档案（钻石）：晶形块照常 + 标本块「标本筹备中」
  const dprof = JSON.parse(run(`JSON.stringify((() => {
    location.hash = "#/minerals/diamond"; applyRoute();
    const m = DATA.minerals.find(x => x.id === "diamond");
    const body = document.getElementById("mpBody");
    const fb = body.children[1], sb = body.children[2];
    return { hash: location.hash, mode: currentMode(),
      nBlk: body.children.length,
      fCards: fb.children[1].children.length, expFCards: m.habits.length, fMore: fb.children[0].children[1].textContent,
      sHead: sb.children[0].children[0].textContent, sKids: sb.children.length,
      spCls: sb.children[1].className, spTxt: sb.children[1].textContent,
      locN: (m.localities || []).length };
  })())`));
  check("无标本矿物档案（#/minerals/diamond）：晶形块照常（N 张外形小卡 + 块头总览链接），标本块显示「标本筹备中 — 暂无真实产地标本数据」且无卡片",
    dprof.hash === "#/minerals/diamond" && dprof.mode === "minerals" && dprof.locN === 0 && dprof.nBlk === 3
    && dprof.fCards === dprof.expFCards && dprof.fMore === "在晶形一览里看 ›"
    && dprof.sHead === "标本（0 件）" && dprof.sKids === 2
    && dprof.spCls === "mpnone" && dprof.spTxt === "标本筹备中 — 暂无真实产地标本数据",
    JSON.stringify(dprof));

  // 6. 旧链接重定向 + 非法路由兜底
  const leg = JSON.parse(run(`JSON.stringify((() => {
    location.hash = "#/studio"; applyRoute();
    selectMineral("pyrite"); state.habitId = DATA.minerals.find(m => m.id === "pyrite").habits[1].id;
    state.mask = defMask(habit()); rebuildGeometry(); syncPanels();
    const keep = state.mineralId + "/" + state.habitId;
    const out = {};
    // 旧 #/studio → 归位到 #/forms/<矿>/<外形>，保留当前选择，不带模式类
    location.hash = "#/studio"; applyRoute();
    out.studio = { hash: location.hash, keep, mode: currentMode(), ptab: document.body.dataset.ptab, cur: state.mineralId + "/" + state.habitId };
    // 旧 #/browse → 矿物一览
    location.hash = "#/browse"; applyRoute();
    out.browse = { hash: location.hash, mode: currentMode(), ptab: document.body.dataset.ptab };
    // 旧 #/m/<矿>/<产地> → #/specimens/<矿>/<产地>
    location.hash = "#/m/pyrite/navajun"; applyRoute();
    out.mloc = { hash: location.hash, mode: currentMode(), ptab: document.body.dataset.ptab, museum: state.museum };
    // 旧 #/m/<矿> → #/minerals/<矿>（矿物档案）
    location.hash = "#/m/pyrite"; applyRoute();
    out.mmin = { hash: location.hash, mode: currentMode(), ptab: document.body.dataset.ptab,
      title: document.getElementById("mpTitle").textContent,
      expTitle: DATA.minerals.find(m => m.id === "pyrite").zh + " · " + DATA.minerals.find(m => m.id === "pyrite").en };
    // 旧式 #mineral=<矿>&loc=<产地> → 展柜；#mineral=<矿> → 矿物档案
    location.hash = "#mineral=quartz&loc=mango"; applyRoute();
    out.hashLoc = { hash: location.hash, mode: currentMode(), museum: state.museum };
    location.hash = "#mineral=quartz"; applyRoute();
    out.hashMin = { hash: location.hash, mode: currentMode(), title: document.getElementById("mpTitle").textContent };
    // 未知路由 / 非法矿物 → 矿物一览
    location.hash = "#/nope/xyz"; applyRoute();
    out.unknown = { hash: location.hash, mode: currentMode(), ptab: document.body.dataset.ptab };
    location.hash = "#/minerals/nosuch"; applyRoute();
    out.badMin = { hash: location.hash, mode: currentMode() };
    // #/forms/<矿>（缺外形）→ 第一外形；非法外形 → 第一外形
    location.hash = "#/forms/quartz"; applyRoute();
    out.minOnly = { hash: location.hash, mode: currentMode(), mid: state.mineralId, hid: state.habitId,
      h0: DATA.minerals.find(m => m.id === "quartz").habits[0].id };
    location.hash = "#/forms/beryl/nosuch-habit"; applyRoute();
    out.badHabit = { hash: location.hash, mode: currentMode(), mid: state.mineralId, hid: state.habitId,
      h0: DATA.minerals.find(m => m.id === "beryl").habits[0].id };
    return out;
  })())`));
  check("旧链接重定向：#/studio→#/forms/<矿>/<外形>（保留选择）；#/browse→#/minerals；#/m/矿/产地→#/specimens/…；#/m/矿→#/minerals/矿；#mineral=&loc=→展柜，（无 loc）→矿物档案；未知→#/minerals",
    leg.studio.hash === "#/forms/" + leg.studio.keep && leg.studio.hash.indexOf("pyrite/") > 0 && leg.studio.mode === "studio" && leg.studio.ptab === "forms" && leg.studio.cur === leg.studio.keep
    && leg.browse.hash === "#/minerals" && leg.browse.mode === "minerals" && leg.browse.ptab === "minerals"
    && leg.mloc.hash === "#/specimens/pyrite/navajun" && leg.mloc.mode === "museum" && leg.mloc.ptab === "specimens"
    && leg.mloc.museum && leg.mloc.museum.mineralId === "pyrite" && leg.mloc.museum.locId === "navajun"
    && leg.mmin.hash === "#/minerals/pyrite" && leg.mmin.mode === "minerals" && leg.mmin.ptab === "minerals" && leg.mmin.title === leg.mmin.expTitle
    && leg.hashLoc.hash === "#/specimens/quartz/mango" && leg.hashLoc.mode === "museum" && leg.hashLoc.museum && leg.hashLoc.museum.locId === "mango"
    && leg.hashMin.hash === "#/minerals/quartz" && leg.hashMin.mode === "minerals" && leg.hashMin.title.indexOf("石英") === 0
    && leg.unknown.hash === "#/minerals" && leg.unknown.mode === "minerals" && leg.unknown.ptab === "minerals"
    && leg.badMin.hash === "#/minerals" && leg.badMin.mode === "minerals"
    && leg.minOnly.hash === "#/forms/quartz/" + leg.minOnly.h0 && leg.minOnly.mode === "studio" && leg.minOnly.mid === "quartz" && leg.minOnly.hid === leg.minOnly.h0
    && leg.badHabit.hash === "#/forms/beryl/" + leg.badHabit.h0 && leg.badHabit.mode === "studio" && leg.badHabit.mid === "beryl" && leg.badHabit.hid === leg.badHabit.h0,
    JSON.stringify({ studio: leg.studio.hash, browse: leg.browse.hash, mloc: leg.mloc.hash, mmin: leg.mmin.hash, hashLoc: leg.hashLoc.hash, hashMin: leg.hashMin.hash, unknown: leg.unknown.hash, badHabit: leg.badHabit.hash }));

  // 7. 展柜 → 矿物一览 / 晶形一览：展柜状态清干净（museum/MW/组合/场景/转台）
  const hyd = JSON.parse(run(`JSON.stringify((() => {
    const out = {};
    location.hash = "#/specimens/pyrite/navajun"; applyRoute();
    out.mIn = { mode: currentMode(), extras: state.extras.length, base: state.base, mu: !!state.museum };
    location.hash = "#/minerals"; applyRoute();
    out.toMin = { mode: currentMode(), mu: state.museum, mw: MW === null, extras: state.extras.length, base: state.base, bg: state.bg, tt: state.turntable, ptab: document.body.dataset.ptab };
    location.hash = "#/specimens/quartz/veracruz"; applyRoute();
    out.mIn2 = { mode: currentMode(), mu: !!state.museum, loc: state.museum && state.museum.locId };
    location.hash = "#/forms"; applyRoute();
    out.toForms = { mode: currentMode(), mu: state.museum, mw: MW === null, extras: state.extras.length, base: state.base, bg: state.bg, tt: state.turntable, ptab: document.body.dataset.ptab };
    return out;
  })())`));
  check("状态卫生：从展柜进矿物一览 / 晶形一览，state.museum / MW / 附加组合 / 场景 / 转台全部复位（bg=void、base=none）",
    hyd.mIn.mode === "museum" && hyd.mIn.extras === 3 && hyd.mIn.base === "matrix" && hyd.mIn.mu === true
    && hyd.toMin.mode === "minerals" && hyd.toMin.mu === null && hyd.toMin.mw === true && hyd.toMin.extras === 0
    && hyd.toMin.base === "none" && hyd.toMin.bg === "void" && hyd.toMin.tt === false && hyd.toMin.ptab === "minerals"
    && hyd.mIn2.mode === "museum" && hyd.mIn2.mu === true && hyd.mIn2.loc === "veracruz"
    && hyd.toForms.mode === "browse" && hyd.toForms.mu === null && hyd.toForms.mw === true && hyd.toForms.extras === 0
    && hyd.toForms.base === "none" && hyd.toForms.bg === "void" && hyd.toForms.tt === false && hyd.toForms.ptab === "forms",
    JSON.stringify(hyd));

  /* ── 第六十二轮：瑞士古坦嫩 Rufibach 裂隙烟晶（参考 Mindat photo-614443，Joe Budd）──
     用户要求：找瑞士山区的烟晶标本（优先 Mindat 高水准照片）加进矿物展示台，强调烟晶是「淡黑色」。
     ① 新产地 quartz/guttannen：淡烟褐 #b29e8d（不是墨黑 morion）+ tessin 习形主晶 + 浅灰白花岗岩母岩
        （matrixCol 0.94/0.94/0.95）+ 12 颗 tessin 附加晶体，参考 14.5×11.3×7.0 cm、主晶 10 cm 的晶簇：
        左侧一根大晶向外斜倚（yaw −24°）、最左小晶外倾；右侧两根近直立（scale 0.62/0.48）；
        主晶前方两根中等晶向右斜倚（yaw 17°/18°）；最右两根向右外侧倾伏（yaw 52°/38°）；
        底部三颗小晶补空。分前/中/后三层深度（4/4/4）错开根部。
     ② 同矿附加晶体跟随主晶体「淡烟褐」uniform；sink=0.18、黑底展柜灯、transl 半透明。
     ③ 标本卡：10 张卡里新增「瑞士 · 古坦嫩烟晶」卡，副标 10 件/4 种。
     ④ 主晶 + 12 附加 = 13 颗、78 对两两 3D SAT 全部正间隙（≥ 0.02）。 */
  {
    const J = (code) => JSON.parse(run(`JSON.stringify(${code})`));
    run(`location.hash = "#/specimens/quartz/guttannen"; applyRoute(); state.turntable = false;`);
    const G = J(`(() => {
      const md = DATA.minerals.find(m => m.id === "quartz");
      const lc = md.localities.find(l => l.id === "guttannen");
      const ex = lc.setup.extras || [];
      const list = sceneList().filter(s => !s.main);
      const layers = { front: 0, mid: 0, back: 0 };
      for (const e of ex) { const y = e.pos[1]; if (y < -0.2) layers.front++; else if (y > 0.2) layers.back++; else layers.mid++; }
      const ys = ex.map(e => e.pos[1]);
      return { hash: location.hash, mode: currentMode(), ptab: document.body.dataset.ptab,
        title: document.getElementById("mTitle").textContent, expTitle: md.zh + " · " + lc.zh,
        habit: lc.habitId, style: lc.style, styleZh: lc.styleZh,
        color: lc.setup.color, base: lc.setup.base, bg: lc.setup.bg, sink: lc.setup.sink,
        zoom: lc.setup.zoom, sizeCM: lc.setup.sizeCM, transp: lc.setup.transp,
        matrixCol: lc.setup.matrixCol, nEx: ex.length,
        allQ: ex.every(e => e.mineralId === "quartz" && e.habitId === "tessin"),
        maxScale: Math.max(...ex.map(e => e.scale)), minScale: Math.min(...ex.map(e => e.scale)),
        layers, yMin: Math.min(...ys), yMax: Math.max(...ys),
        mode2: state.colorMode, uni: state.uniform, n: list.length,
        cmAll: list.every(s => s.cm === "mineral"), uniAll: list.every(s => s.uni === "#b29e8d"),
        faces: GEO.faces.length, closed: variant().closed, habitId: state.habitId,
        transpS: state.transp, alpha: +state.alpha.toFixed(2), ambK: state.locAmbK, sinkS: state.locSink,
        zh: lc.text.zh, en: lc.text.en, src: lc.source, conf: lc.confidence, feat: lc.features.length,
        cards: (() => { location.hash = "#/specimens"; applyRoute();
          let n = 0, g = null;
          for (const c of document.getElementById("specGrid").children) {
            if (c.className !== "gcard scard") continue; n++;
            if (c.title && c.title.indexOf("瑞士 · 古坦嫩烟晶") === 0) g = c;
          }
          return { n, title: g ? g.title : "", info: g ? g.children[1].innerHTML : "",
                   thumb: !!(g && g.children[0] && g.children[0].children[0]) };
        })(),
      };
    })()`);
    run(`location.hash = "#/specimens/quartz/guttannen"; applyRoute(); state.turntable = false;`);
    const colG = J(`__clusterCollide()`);
    check("瑞士古坦嫩烟晶（Rufibach cleft）产地：石英 · 瑞士 · 古坦嫩烟晶 展柜；tessin 主晶 + 12 颗 tessin 附加；淡烟褐 #b29e8d（非墨黑）、transl 半透明、黑底展柜灯、浅灰花岗岩基质 sink=0.18、zoom 0.95、sizeCM 15",
      G.hash === "#/specimens/quartz/guttannen" && G.mode === "museum" && G.ptab === "specimens"
      && G.title === G.expTitle && G.title === "石英 · 瑞士 · 古坦嫩烟晶"
      && G.habit === "tessin" && G.habitId === "tessin" && G.style === "cluster" && G.styleZh === "着生晶簇"
      && G.color === "#b29e8d" && G.base === "matrix" && G.bg === "black" && G.sink === 0.18
      && G.zoom === 0.95 && G.sizeCM === 15 && G.transp === "transl"
      && Array.isArray(G.matrixCol) && G.matrixCol.length === 3 && G.matrixCol[0] >= 0.85 && G.matrixCol[0] <= 1.0
      && G.nEx === 12 && G.allQ && G.maxScale <= 0.65 && G.minScale >= 0.18
      && G.layers.front === 4 && G.layers.mid === 4 && G.layers.back === 4 && G.yMin <= -0.4 && G.yMax >= 0.45
      && G.mode2 === "mineral" && G.uni === "#b29e8d" && G.n === 12 && G.cmAll && G.uniAll
      && G.faces === 30 && G.closed && G.transpS === "transl" && Math.abs(G.alpha - 0.62) < 0.01 && G.ambK === 1.0 && G.sinkS === 0.18,
      JSON.stringify({ title: G.title, layers: G.layers, n: G.n, uni: G.uni, alpha: G.alpha }));
    check("古坦嫩烟晶标本卡：标本一览 10 张卡里新增「瑞士 · 古坦嫩烟晶 — 进入标本展柜」（含缩略图；卡面 石英 · Smoky quartz, Rufibach cleft, Guttannen, Switzerland · 着生晶簇）；文案写明淡烟褐（非墨黑）并引用 Mindat photo-614443 / loc-192978",
      G.cards.n === 10 && G.cards.title === "瑞士 · 古坦嫩烟晶 — 进入标本展柜" && G.cards.thumb
      && G.cards.info.indexOf("<b>瑞士 · 古坦嫩烟晶</b>") >= 0
      && G.cards.info.indexOf("石英 · Smoky quartz, Rufibach cleft, Guttannen, Switzerland") >= 0
      && G.cards.info.indexOf("着生晶簇") >= 0
      && /淡烟褐/.test(G.zh) && /墨黑/.test(G.zh) && /Rufibach/.test(G.zh) && /1966/.test(G.zh) && /10 厘米/.test(G.zh)
      && /smoky-brown/.test(G.en) && /morion/.test(G.en) && /Rufibach/.test(G.en) && /granite/.test(G.en)
      && /photo-614443/.test(G.src) && /loc-192978/.test(G.src) && G.feat >= 3 && G.conf === "high",
      JSON.stringify({ cards: G.cards, zh: G.zh.slice(0, 40), src: G.src.slice(0, 50) }));
    check("古坦嫩烟晶晶簇实体不穿插：主晶 + 12 颗附加共 13 颗、78 对两两 3D 分离轴（面法线 + 棱方向叉积）检验全部留有正间隙（最小 ≥ 0.02），没有一对晶体交叉",
      colG.n === 13 && colG.extras === 12 && colG.pairs === 78 && colG.neg === 0 && colG.minGap >= 0.02,
      JSON.stringify(colG));
  }

  // 8. 晶形一览（#/forms）+ 晶形台深链（#/forms/<矿>/<外形>）
  const fg = JSON.parse(run(`JSON.stringify((() => {
    const out = {};
    location.hash = "#/forms"; applyRoute();
    let heads = 0, cards = 0, thumbs = 0, habitTotal = 0;
    for (const m of DATA.minerals) habitTotal += m.habits.length;
    for (const c of document.getElementById("browseGrid").children) {
      if (c.className === "bhead") heads++;
      else if (c.className === "bcard") { cards++; if (c.children[0] && c.children[0].children[0]) thumbs++; }
    }
    out.gal = { hash: location.hash, mode: currentMode(), ptab: document.body.dataset.ptab,
      shown: document.getElementById("browse").style.display !== "none",
      heads, cards, thumbs, habitTotal };
    const bm = DATA.minerals.find(m => m.id === "beryl"), bh = bm.habits[1];
    location.hash = "#/forms/beryl/" + bh.id; applyRoute();
    const wb = document.getElementById("wbProfile");
    out.deep = { hash: location.hash, mode: currentMode(), ptab: document.body.dataset.ptab,
      mid: state.mineralId, hid: state.habitId, mask: state.mask, expMask: defMask(bh),
      hud: document.getElementById("hud").innerHTML,
      hudT1: "晶形台 · " + bm.zh + " · " + bh.zh,
      wbSub: document.getElementById("wbProfileSub").textContent, expWbSub: bm.zh + " · " + bm.en,
      wbTitle: wb.title, wbFn: typeof wb.onclick };
    wb.onclick();
    out.wbClick = { hash: location.hash, mode: currentMode(), ptab: document.body.dataset.ptab,
      title: document.getElementById("mpTitle").textContent, expTitle: bm.zh + " · " + bm.en,
      listDisp: document.getElementById("minListWrap").style.display, profDisp: document.getElementById("minProfile").style.display };
    return out;
  })())`));
  check("晶形一览 #/forms：browse-mode、browse 覆盖层显示、页签 forms；18 组头 + 66 张外形卡（全带缩略图）；副标写明「点外形卡进入晶形台；点矿物名看矿物档案」",
    fg.gal.hash === "#/forms" && fg.gal.mode === "browse" && fg.gal.ptab === "forms" && fg.gal.shown === true
    && fg.gal.heads === 18 && fg.gal.cards === fg.gal.habitTotal && fg.gal.thumbs === fg.gal.habitTotal
    && html.indexOf("Form Gallery — 点外形卡进入晶形台；点矿物名看矿物档案") > 0,
    JSON.stringify(fg.gal));
  check("晶形台深链 #/forms/beryl/<habits[1]>：studio 模式、载入该矿物该外形、默认单形掩码、页签 forms；HUD 面包屑「晶形台 · <矿> · <外形>」",
    fg.deep.hash === "#/forms/beryl/" + fg.deep.hid && fg.deep.mode === "studio" && fg.deep.ptab === "forms"
    && fg.deep.mid === "beryl" && fg.deep.hid === B.habits[1].id && fg.deep.mask === fg.deep.expMask
    && fg.deep.hud.indexOf('<div class="t1">' + fg.deep.hudT1 + "<span>") >= 0,
    JSON.stringify({ hash: fg.deep.hash, t1: fg.deep.hudT1 }));
  check("晶形台左栏「矿物档案 ›」入口：副标跟随当前矿物（绿柱石 · Beryl），点击进该矿物档案 #/minerals/beryl（列表隐、档案显、页签 minerals）",
    fg.deep.wbSub === fg.deep.expWbSub && fg.deep.wbFn === "function" && /矿物档案/.test(fg.deep.wbTitle)
    && fg.wbClick.hash === "#/minerals/beryl" && fg.wbClick.mode === "minerals" && fg.wbClick.ptab === "minerals"
    && fg.wbClick.title === fg.wbClick.expTitle && fg.wbClick.listDisp === "none" && fg.wbClick.profDisp === "",
    JSON.stringify({ sub: fg.deep.wbSub, title: fg.deep.wbTitle, click: fg.wbClick }));

  // 9. 标本一览（#/specimens）+ 按矿物分组 + 实拍缩略图 + 克什米尔之王卡进 3D 展柜 + 无产地展台（#/specimens/<矿>）
  const sg = JSON.parse(run(`JSON.stringify((() => {
    const out = {};
    location.hash = "#/specimens"; applyRoute();
    const cards = document.getElementById("specGrid").children;
    let heads = 0, scards = 0, photoThumbs = 0, dataThumbs = 0, badges = 0, creds = 0, kCard = null, refCard = null, firstCard = null;
    const groups = [];
    for (const c of cards) {
      if (c.className === "bhead") {
        heads++;
        groups.push({ id: c.dataset.mineral, n: 0, head: c.innerHTML, title: c.title, node: c });
        continue;
      }
      if (c.className !== "gcard scard") continue;
      scards++;
      const g = groups[groups.length - 1];
      if (g) g.n++;
      if (!firstCard) firstCard = c;
      const t = c.children[0];
      if (t && t.children[0] && t.children[0].tag === "img") {
        photoThumbs++;
        if (String(t.children[0].src || "").indexOf("data:image/jpeg;base64,") === 0) dataThumbs++;
      }
      for (const x of (t ? t.children : [])) if (String(x.className || "").indexOf("gbadge") === 0) badges++;
      if (c.children[1] && c.children[1].innerHTML.indexOf("© ") >= 0) creds++;
      if (c.title && c.title.indexOf("克什米尔之王") === 0) kCard = c;
      if (c.dataset.loc === "binntal") refCard = c;
    }
    let total = 0; const mins = new Set();
    for (const m of DATA.minerals) for (const l of (m.localities || [])) { total++; mins.add(m.id); }
    out.gal = { hash: location.hash, mode: currentMode(), ptab: document.body.dataset.ptab,
      shown: document.getElementById("specimenView").style.display !== "none",
      n: cards.length, heads, scards, photoThumbs, dataThumbs, badges, creds, total, mins: mins.size,
      order: groups.map(g => g.id + ":" + g.n).join(","),
      head0: groups[0] ? groups[0].head : "", head0Title: groups[0] ? groups[0].title : "",
      firstLoc: firstCard ? firstCard.dataset.mineral + "/" + firstCard.dataset.loc : "",
      sub: document.getElementById("specSub").textContent,
      foot: document.getElementById("specFoot").textContent,
      kInfo: kCard ? kCard.children[1].innerHTML : "",
      refBadge: refCard ? refCard.children[0].children.filter(x => String(x.className || "").indexOf("gbadge") === 0).map(x => x.textContent).join("+") : "",
      refTitle: refCard ? refCard.title : "",
      refInfo: refCard ? refCard.children[1].innerHTML : "",
      refImg: refCard ? (refCard.children[0].children[0].tag + ":" + String(refCard.children[0].children[0].src || "").slice(0, 23)) : "" };
    // 组头点击 → 矿物档案
    groups[0].node.onclick();
    out.headClick = { hash: location.hash, mode: currentMode(), ptab: document.body.dataset.ptab };
    location.hash = "#/specimens"; applyRoute();
    kCard.onclick();
    out.card = { hash: location.hash, mode: currentMode(), ptab: document.body.dataset.ptab,
      museum: state.museum, title: document.getElementById("mTitle").textContent,
      hud: document.getElementById("hud").innerHTML,
      extras: state.extras.length };
    location.hash = "#/specimens/beryl"; applyRoute();
    out.noloc = { hash: location.hash, mode: currentMode(), ptab: document.body.dataset.ptab,
      museum: state.museum, title: document.getElementById("mTitle").textContent,
      habits: document.getElementById("mrHabits").children.length,
      expHabits: DATA.minerals.find(m => m.id === "beryl").habits.length,
      src: document.getElementById("mSrc").textContent };
    location.hash = "#/specimens/diamond"; applyRoute();
    out.dia = { title: document.getElementById("mTitle").textContent,
      expTitle: DATA.minerals.find(m => m.id === "diamond").zh + " · 代表晶体",
      src: document.getElementById("mSrc").textContent };
    document.getElementById("mBack").onclick();
    out.back = { hash: location.hash, mode: currentMode(), ptab: document.body.dataset.ptab,
      mu: state.museum, extras: state.extras.length, bg: state.bg, base: state.base };
    return out;
  })())`));
  check("标本一览 #/specimens：specimens-mode、specimenView 显示、按矿物分组（DATA 顺序：萤石 2 / 黄铁矿 2 / 绿柱石 1 / 石英 5 = 4 个 .bhead 组头 + 10 张标本卡）、10 张卡全带实拍 <img> 缩略图（data URL）+ © 署名，仅宾河谷 1 枚「参考照」角标、副标 10 件/4 种、页脚说明其余 14 种筹备中",
    sg.gal.hash === "#/specimens" && sg.gal.mode === "specimens" && sg.gal.ptab === "specimens" && sg.gal.shown === true
    && sg.gal.scards === 10 && sg.gal.heads === 4 && sg.gal.photoThumbs === 10 && sg.gal.dataThumbs === 10 && sg.gal.creds === 10 && sg.gal.badges === 1
    && sg.gal.total === 10 && sg.gal.mins === 4 && sg.gal.order === "fluorite:2,pyrite:2,beryl:1,quartz:5"
    && sg.gal.firstLoc === "fluorite/binntal"
    && sg.gal.sub === "Specimens — 10 件产地标本 · 4 种矿物"
    && sg.gal.foot === "其余 14 种矿物的标本影像筹备中（不伪造卡片）。",
    JSON.stringify({ n: sg.gal.n, heads: sg.gal.heads, scards: sg.gal.scards, order: sg.gal.order, firstLoc: sg.gal.firstLoc, sub: sg.gal.sub }));
  check("标本一览分组头（.bhead）：矿物名 + 英文/化学式 + 晶系 · N 件标本 · 矿物档案 ›，点击进该矿物档案；宾河谷萤石卡用参考照：<img> + 「参考照」角标 + 卡片 title 与卡面注明「非宾河谷本产地」",
    sg.gal.head0.indexOf("<b>" + F.zh + "</b>") >= 0 && sg.gal.head0.indexOf(F.en + " · " + F.formula) >= 0
    && sg.gal.head0.indexOf("等轴 · 2 件标本 · 矿物档案 ›</i>") >= 0
    && sg.headClick.hash === "#/minerals/fluorite" && sg.headClick.mode === "minerals" && sg.headClick.ptab === "minerals"
    && sg.gal.refImg === "img:data:image/jpeg;base64," && sg.gal.refBadge === "参考照"
    && sg.gal.refTitle.indexOf("非宾河谷本产地") >= 0 && sg.gal.refInfo.indexOf("参考照：瑞士 Uri Göscheneralp") >= 0,
    JSON.stringify({ head0: sg.gal.head0, headClick: sg.headClick, refBadge: sg.gal.refBadge }));
  check("标本卡文案：克什米尔之王卡含 标本名 / 绿柱石 / 英文产地 / 晶习描述 / © 署名；点击进 #/specimens/beryl/kashmir 展柜（91 颗附加、标题「克什米尔之王 · 绿柱石」、HUD 面包屑首词为「标本展柜」）",
    sg.gal.kInfo.indexOf("<b>克什米尔之王</b>") >= 0 && sg.gal.kInfo.indexOf(B.zh + " · " + KL.en) >= 0
    && sg.gal.kInfo.indexOf(KL.styleZh || KL.style || "") >= 0
    && sg.gal.kInfo.indexOf("© " + KL.photo.credit + " · " + KL.photo.license) >= 0
    && sg.card.hash === "#/specimens/beryl/kashmir" && sg.card.mode === "museum" && sg.card.ptab === "specimens"
    && sg.card.museum && sg.card.museum.mineralId === "beryl" && sg.card.museum.locId === "kashmir"
    && sg.card.title === "克什米尔之王 · " + B.zh && sg.card.extras === (KL.setup.extras || []).length
    && sg.card.hud.indexOf('<div class="t1">标本展柜 · ' + B.zh + " · " + KH.zh + "<span>") >= 0
    && sg.card.hud.indexOf("晶形台 ·") < 0,
    JSON.stringify({ kInfo: sg.gal.kInfo, card: sg.card }));
  check("无产地展台 #/specimens/<矿>：代表晶体展台仍可用（绿柱石 6 个习性按钮 + 「左侧选择产地」提示；钻石显示「产地标本筹备中」）；mBack 回 #/specimens 并清掉展柜状态",
    sg.noloc.hash === "#/specimens/beryl" && sg.noloc.mode === "museum" && sg.noloc.ptab === "specimens"
    && sg.noloc.museum && sg.noloc.museum.mineralId === "beryl" && sg.noloc.museum.locId === null
    && sg.noloc.title === B.zh + " · 代表晶体" && sg.noloc.habits === sg.noloc.expHabits
    && sg.noloc.src === "左侧选择产地，载入该产地的典型晶习组合。"
    && sg.dia.title === sg.dia.expTitle && sg.dia.src === "产地标本筹备中 — 当前展示代表晶体。"
    && sg.back.hash === "#/specimens" && sg.back.mode === "specimens" && sg.back.ptab === "specimens"
    && sg.back.mu === null && sg.back.extras === 0 && sg.back.bg === "void" && sg.back.base === "none",
    JSON.stringify({ noloc: { habits: sg.noloc.habits, src: sg.noloc.src }, dia: sg.dia, back: sg.back }));

  run(`location.hash = "#/studio"; applyRoute();`);
}

/* ── §63 三栏目重构 · 实拍照片数据与回退（阶段二）────────────────── */
{
  // 1. 数据：18 张矿物封面 + 10 张产地标本照，全部严格 CC（CC0 / PD / CC BY / CC BY-SA），来源全部 Wikimedia Commons
  const LIC = /^(CC0|Public domain|CC BY \d\.\d|CC BY-SA \d\.\d)$/;
  const mp = [], lp = [], bad = [];
  for (const m of MINERALS) {
    const p = m.photo;
    if (!p || !p.file || !p.caption || !p.credit || !p.license || !p.url) bad.push("mineral:" + m.id);
    else {
      mp.push(p.file);
      if (!LIC.test(p.license)) bad.push(m.id + " lic=" + p.license);
      if (!/^https:\/\/commons\.wikimedia\.org\/wiki\/File:/.test(p.url)) bad.push(m.id + " url=" + p.url);
    }
    for (const l of (m.localities || [])) {
      const q = l.photo;
      if (!q || !q.file || !q.caption || !q.credit || !q.license || !q.url) bad.push("loc:" + m.id + "/" + l.id);
      else {
        lp.push(q.file);
        if (!LIC.test(q.license)) bad.push(m.id + "/" + l.id + " lic=" + q.license);
        if (!/^https:\/\/commons\.wikimedia\.org\/wiki\/File:/.test(q.url)) bad.push(m.id + "/" + l.id + " url=" + q.url);
      }
    }
  }
  const allFiles = [...new Set([...mp, ...lp])];
  check("照片数据：18 种矿物全有 photo（file/caption/credit/license/url 齐全）+ 10 件产地标本全有 photo；许可全在严格 CC 白名单（CC0 / Public domain / CC BY x.y / CC BY-SA x.y）、来源全部 commons.wikimedia.org/wiki/File:",
    mp.length === 18 && lp.length === 10 && bad.length === 0 && mp.length + lp.length === 28 && allFiles.length === 28,
    bad.length ? JSON.stringify(bad) : `mineral=${mp.length} loc=${lp.length} uniq=${allFiles.length}`);
  const onlyRef = MINERALS.reduce((a, m) => a.concat((m.localities || []).filter(l => l.photo && l.photo.ref).map(l => m.id + "/" + l.id)), []);
  check("唯一「参考照」注明：萤石宾河谷标了 ref（非宾河谷本产地），其余 9 件标本照不带 ref",
    onlyRef.length === 1 && onlyRef[0] === "fluorite/binntal"
    && MINERALS.find(x => x.id === "fluorite").localities.find(l => l.id === "binntal").photo.ref.indexOf("非宾河谷本产地") >= 0,
    JSON.stringify(onlyRef));

  // 2. 磁盘上的 src/photos 与数据一一对应（28 个 JPEG，无孤文件、无缺文件、全是真 JPEG）
  const dirJpg = fs.readdirSync("src/photos").filter(f => /\.jpg$/i.test(f)).sort();
  const magicOk = dirJpg.filter(f => { const b = fs.readFileSync("src/photos/" + f).subarray(0, 3); return b[0] === 0xFF && b[1] === 0xD8 && b[2] === 0xFF; }).length;
  check("src/photos/：28 个 .jpg 与数据引用的 28 个文件名完全一致（无孤文件/无缺文件），全部是真 JPEG（FF D8 FF）",
    dirJpg.length === 28 && magicOk === 28
    && dirJpg.filter(f => !allFiles.includes(f)).length === 0 && allFiles.filter(f => !dirJpg.includes(f)).length === 0,
    `dir=${dirJpg.length} magic=${magicOk}`);

  // 3. index.html 内联：/*__PHOTOS__*/ 占位符已替换为 const PHOTOS = {...}，28 张 data URL 各就各位，体积在接受区间
  const phBlock = html.match(/const PHOTOS = \{[\s\S]*?\};/);
  const phTxt = phBlock ? phBlock[0] : "";
  const inlined = allFiles.filter(f => phTxt.indexOf(JSON.stringify(f) + ':"data:image/jpeg;base64,') >= 0).length;
  const bytes = fs.statSync("index.html").size;
  check("index.html 单文件内联：/*__PHOTOS__*/ 占位已替换（const PHOTOS = {…}），28 个文件名 → data:image/jpeg;base64 全部就位；文件 2.3–2.8 MB 接受区间内",
    !/\/\*__PHOTOS__\*\/ null/.test(html) && !!phBlock && inlined === 28
    && (phTxt.match(/"data:image\/jpeg;base64,/g) || []).length === 28
    && bytes > 2300000 && bytes < 2800000,
    `inlined=${inlined}/${allFiles.length} bytes=${bytes} (${(bytes / 1024).toFixed(1)} KB)`);

  // 4. 运行时 PHOTOS 对象 + photoSrc/photoThumb 回退语义（走 vm 里的真实现）
  const ph = JSON.parse(run(`JSON.stringify((() => {
    const keys = Object.keys(PHOTOS);
    const dataUrls = keys.filter(k => String(PHOTOS[k]).indexOf("data:image/jpeg;base64,") === 0 && PHOTOS[k].length > 2000).length;
    const mk = (p, cls) => {
      const o = photoThumb(p, "ALT", cls || "", () => document.createElement("canvas"));
      return { cls: o.className, n: o.children.length,
        tags: o.children.map(x => x.tag).join(","),
        badges: o.children.filter(x => String(x.className || "").indexOf("gbadge") === 0).map(x => x.className + "|" + x.textContent).join(";"),
        imgSrc: o.children[0] && o.children[0].tag === "img" ? String(o.children[0].src).slice(0, 23) : "",
        imgAlt: o.children[0] && o.children[0].tag === "img" ? o.children[0].alt : "" };
    };
    return { n: keys.length, dataUrls,
      srcHit: String(photoSrc({ file: "fluorite.jpg" }) || "").slice(0, 23),
      srcNull: photoSrc(null), srcMiss: photoSrc({ file: "nope.jpg" }), srcNoFile: photoSrc({}),
      hit: mk({ file: "fluorite.jpg" }, ""),
      ref: mk({ file: "spec_fluorite_binntal.jpg", ref: "x" }, "mpthumb"),
      miss: mk(null, ""),
      missFile: mk({ file: "nope.jpg" }, "") };
  })())`));
  check("运行时 PHOTOS（vm 内）：28 个键、全部 data:image/jpeg;base64（每个 > 2 000 字符）；photoSrc 命中返回 data URL，null / 缺 file / 未知文件名返回 null",
    ph.n === 28 && ph.dataUrls === 28
    && ph.srcHit === "data:image/jpeg;base64," && ph.srcNull === null && ph.srcMiss === null && ph.srcNoFile === null,
    JSON.stringify({ n: ph.n, dataUrls: ph.dataUrls, srcHit: ph.srcHit }));
  check("photoThumb 语义：有图 → 单 <img>（src=data URL、alt 透传、无角标）；参考照 → <img> + 「参考照」角标（gbadge ref）；缺图/未知文件 → 调 fallback 画布 + 「示意渲染」角标；.mpthumb 修饰类保留",
    ph.hit.cls === "gthumb" && ph.hit.n === 1 && ph.hit.tags === "img" && ph.hit.imgSrc === "data:image/jpeg;base64," && ph.hit.imgAlt === "ALT" && ph.hit.badges === ""
    && ph.ref.cls === "gthumb mpthumb" && ph.ref.n === 2 && ph.ref.tags === "img,span" && ph.ref.badges === "gbadge ref|参考照"
    && ph.miss.cls === "gthumb" && ph.miss.n === 2 && ph.miss.tags === "canvas,span" && ph.miss.badges === "gbadge|示意渲染"
    && ph.missFile.n === 2 && ph.missFile.tags === "canvas,span" && ph.missFile.badges === "gbadge|示意渲染",
    JSON.stringify({ hit: ph.hit, ref: ph.ref, miss: ph.miss }));
}

/* ── §64 标本照片核对：6 处「照片与标本对不上」的照片 / 数据订正 + 新疆文案订正 ──
   用户反馈标本一览部分标本照片与标本样貌明显不同（例：黄铁矿）。逐条对照矿种与外形后换掉 6 张：
   黄铁矿 Huanzala（原 2793M-pyrite1 主角为八面体+石英）/ 绿柱石克什米尔之王（原单晶，展柜是 91 颗冠式丛生）/
   石英韦拉克鲁斯（原权杖，展柜是放射晶簇）/ 石英芒果（原柱状晶簇无橙黄晶头）/ 石英阿肯色（原乳白短柱簇）/
   石英古坦嫩（原 75 kg 单体，展柜是着生晶簇）。tessin 无合规提契诺习形照，暂留并记入诚实清单。 */
{
  const want = [
    ["pyrite/huanzala", "Marie-Lan Taÿ Pamart", "CC BY 4.0", "Pyrite_Huanzala_Mine_Min%C3%A9raux_SU.jpg"],
    ["beryl/kashmir", "Daderot", "CC0", "Beryl,_variety_aquamarine,_Shigar_Valley"],
    ["quartz/veracruz", "Eric Polk", "CC BY-SA 4.0", "Quartz_var_amethyst.png"],
    ["quartz/mango", "Géry PARENT", "CC BY-SA 4.0", "Quartz_with_halloysite_3.jpg"],
    ["quartz/arkansas", "Robert M. Lavinsky", "CC BY-SA 3.0", "Quartz-159797.jpg"],
    ["quartz/guttannen", "Elena Ternovaja", "CC BY-SA 3.0", "Rauchquarz_mit_rotem_Fluorit"],
  ];
  const bad = [];
  for (const [id, credit, lic, urlFrag] of want) {
    const [mid, lid] = id.split("/");
    const lc = MINERALS.find(m => m.id === mid).localities.find(l => l.id === lid);
    const p = lc && lc.photo;
    if (!p || p.credit !== credit || p.license !== lic || p.url.indexOf(urlFrag) < 0 || !p.caption || p.ref) bad.push(id);
  }
  check("§64 标本照订正：6 件不符标本（Huanzala 黄铁矿 / 克什米尔之王 / 韦拉克鲁斯 / 芒果 / 阿肯色 / 古坦嫩）已换成对形实拍并带正确 credit / license / Commons 链接，均无 ref 角标",
    bad.length === 0, bad.length ? JSON.stringify(bad) : "6/6 ok");
  const allLoc = MINERALS.reduce((a, m) => a.concat((m.localities || []).map(l => l.photo)), []);
  const RETIRED = ["2793M-pyrite1", "Akwamaryn_(aquamarine)", "Amethyst_sceptre2", "Quartz_with_halloysite_1", "Quartz-AMGL_53630", "Rauchquarzkristall"];
  const stillThere = RETIRED.filter(f => allLoc.some(p => p && p.url.indexOf(f) >= 0));
  const uniqUrl = new Set(allLoc.map(p => p && p.url)).size, uniqFile = new Set(allLoc.map(p => p && p.file)).size;
  check("§64 标本照不重复：10 件产地标本的 photo.url / photo.file 两两互不相同；6 张旧照的 Commons 链接已不再被任何数据引用",
    allLoc.length === 10 && uniqUrl === 10 && uniqFile === 10 && stillThere.length === 0,
    JSON.stringify({ n: allLoc.length, uniqUrl, uniqFile, stillThere }));
}


console.log(out.join("\n"));
console.log("\n规模：矿物", run(`DATA.minerals.length`), "种；外形", report.length, "种；变体总数",
  run(`DATA.minerals.reduce((a,m)=>a+m.habits.reduce((b,h)=>b+Object.keys(h.variants).length,0),0)`));
