import { useEffect, useRef } from "react";

// Hero background: an ASCII field behind the copy of the full-bleed blue hero (default since 27 Oct, Luca).
// ?bg=plain shows the plain blue. One absolutely positioned layer (no layout shift), white at low alpha so the
// white copy keeps its contrast, asleep off-screen and when hidden, and a static frame under reduced motion.
export function heroBgFromUrl(): boolean {
	return new URLSearchParams(location.search).get("bg") !== "plain";
}

export function HeroBg() {
	return (
		<div
			aria-hidden
			className="hero-bg pointer-events-none absolute inset-0 -z-10 overflow-hidden"
		>
			<Glyphs />
		</div>
	);
}

// The ASCII field: an ASCII field on one canvas. Each cell's intensity = slow ambient noise + a "heat" field that the
// pointer paints (soft radius, eased decay ~800ms); intensity picks a character up the density ramp, hot cells
// scramble into Markdown glyphs. Calmer over the copy block. One rAF loop (60fps while heat is live, 30fps ambient),
// asleep off-screen and when the tab is hidden, DPR capped at 2, glyphs blitted from a pre-rendered atlas.
// Reduced motion: one static frame, no pointer. Touch: ambient plus a light trail while dragging.
const RAMP = " .·:-=+*#%@";
const MD = "#[]->*`_";
const CHARS = RAMP + MD;
// tight bounds of the actual copy (pill, headline lines, paragraphs, CTAs), not the full-width column
const COPY_SELECTOR =
	":scope > .min-w-0 > a, :scope > .min-w-0 h1 .ml > span, :scope > .min-w-0 > p, :scope > .min-w-0 > div > a";
const BUTTON_SELECTOR = ":scope > .min-w-0 a";
const INTERACTIVE_SELECTOR = "a, button, h1, p, [role=button]";

type Bounds = { left: number; right: number; top: number; bottom: number };
type Pointer = { x: number; y: number; has: boolean };
type Frame = { t: number; k: number; sw: number; sh: number; boost: number };
type Cell = { x: number; y: number };
type Point = { px: number; py: number };
type Stroke = { x: number; y: number; amt: number };
type SplatSource = { x: number; y: number; amt: number; radius: number };
type Glyph = { x: number; y: number; ci: number; v: number };
type GlyphLevel = { scrambled: number; ht: number; v: number };
type IntensityInput = { amb: number; ht: number; boost: number };

type GlyphField = {
	cv: HTMLCanvasElement;
	host: HTMLElement;
	ctx: CanvasRenderingContext2D;
	atlas: HTMLCanvasElement;
	actx: CanvasRenderingContext2D;
	reduce: boolean;
	w: number;
	h: number;
	dpr: number;
	cw: number;
	ch: number;
	cols: number;
	rows: number;
	heat: Float32Array<ArrayBuffer>;
	scr: Uint8Array<ArrayBuffer>;
	calm: Float32Array<ArrayBuffer>;
	btnm: Float32Array<ArrayBuffer>;
	// pointer gain: eases to 0 over interactive elements and the copy (~300ms), back to 1 over open blue
	gain: number;
	gainT: number;
	raf: number;
	last: number;
	visible: boolean;
	hot: number;
	t0: number;
	ptr: Pointer;
	randomValues: Uint32Array<ArrayBuffer>;
	tick: FrameRequestCallback;
};

function canvasContext(canvas: HTMLCanvasElement | null) {
	if (!canvas) return null;
	const host = canvas.parentElement?.parentElement;
	if (!host) return null;
	const context = canvas.getContext("2d");
	if (!context) return null;
	return { canvas, host, context };
}

function ambientIntensity({
	x,
	y,
	t,
	index,
}: {
	x: number;
	y: number;
	t: number;
	index: number;
}) {
	const waves =
		Math.sin(x * 0.11 + t * 0.35) +
		Math.sin(y * 0.17 - t * 0.27 + x * 0.05) +
		Math.sin((x + y) * 0.06 + t * 0.18);
	const jitter = (((index * 2654435761) >>> 0) % 1000) / 1000 - 0.5;
	return Math.max(0, (waves + 3) / 6 + jitter * 0.28) ** 3 * 0.6;
}

function createGlyphField(canvas: HTMLCanvasElement | null): GlyphField | null {
	const canvasState = canvasContext(canvas);
	if (!canvasState) return null;
	const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
	const atlas = document.createElement("canvas");
	const actx = atlas.getContext("2d");
	if (!actx) return null;
	const field: GlyphField = {
		cv: canvasState.canvas,
		host: canvasState.host,
		ctx: canvasState.context,
		atlas,
		actx,
		reduce,
		w: 0,
		h: 0,
		dpr: 1,
		cw: 14,
		ch: 20,
		cols: 0,
		rows: 0,
		heat: new Float32Array(0),
		scr: new Uint8Array(0),
		calm: new Float32Array(0),
		btnm: new Float32Array(0),
		gain: 1,
		gainT: 1,
		raf: 0,
		last: 0,
		visible: true,
		hot: 0,
		t0: performance.now(),
		ptr: { x: 0, y: 0, has: false },
		randomValues: new Uint32Array(512),
		tick: () => undefined,
	};
	field.tick = (now) => tickField(field, now);
	return field;
}

function buildAtlas(f: GlyphField) {
	const { atlas, actx, cw, ch, dpr } = f;
	const fs = f.w < 640 ? 12 : 13;
	const cellWidth = Math.ceil(cw * dpr);
	atlas.width = cellWidth * CHARS.length;
	atlas.height = Math.ceil(ch * dpr);
	actx.setTransform(dpr, 0, 0, dpr, 0, 0);
	actx.clearRect(0, 0, atlas.width, atlas.height);
	actx.font = `500 ${fs}px ui-monospace, SFMono-Regular, Menlo, monospace`;
	actx.textAlign = "center";
	actx.textBaseline = "middle";
	actx.fillStyle = "#fff";
	for (let k = 0; k < CHARS.length; k++)
		actx.fillText(CHARS.charAt(k), (cellWidth / dpr) * k + cw / 2, ch / 2);
}

function layoutField(f: GlyphField) {
	const r = f.host.getBoundingClientRect();
	f.w = r.width;
	f.h = r.height;
	f.dpr = Math.min(2, devicePixelRatio || 1);
	const narrow = f.w < 640;
	f.cw = narrow ? 13 : 14;
	f.ch = narrow ? 19 : 20;
	f.cv.width = Math.round(f.w * f.dpr);
	f.cv.height = Math.round(f.h * f.dpr);
	f.cols = Math.ceil(f.w / f.cw);
	f.rows = Math.ceil(f.h / f.ch);
	const size = f.cols * f.rows;
	f.heat = new Float32Array(size);
	f.scr = new Uint8Array(size);
	f.calm = new Float32Array(size);
	f.btnm = new Float32Array(size).fill(1);
	buildCopyMask(f, r);
	buildButtonMask(f, r);
	buildAtlas(f);
	drawField(f, performance.now(), 0);
}

function forEachCell(f: GlyphField, visit: (x: number, y: number) => void) {
	for (let y = 0; y < f.rows; y++)
		for (let x = 0; x < f.cols; x++) visit(x, y);
}

function cellCenter(f: GlyphField, r: DOMRect, cell: Cell) {
	return {
		px: cell.x * f.cw + f.cw / 2 + r.left,
		py: cell.y * f.ch + f.ch / 2 + r.top,
	};
}

function distanceToRect(b: Bounds, { px, py }: Point) {
	const dx = Math.max(b.left - px, 0, px - b.right),
		dy = Math.max(b.top - py, 0, py - b.bottom);
	return Math.hypot(dx, dy);
}

function textRect(e: HTMLElement) {
	const q = e.getBoundingClientRect();
	const rr = document.createRange();
	rr.selectNodeContents(e);
	const t = rr.getBoundingClientRect();
	return t.width ? t : q;
}

function copyBounds(host: HTMLElement): Bounds | null {
	const rs = Array.from(host.querySelectorAll<HTMLElement>(COPY_SELECTOR)).map(
		textRect,
	);
	if (!rs.length) return null;
	return {
		left: Math.min(...rs.map((q) => q.left)),
		right: Math.max(...rs.map((q) => q.right)),
		top: Math.min(...rs.map((q) => q.top)),
		bottom: Math.max(...rs.map((q) => q.bottom)),
	};
}

// calm mask: intensity eases down to 35% over the copy block (with a soft 60px edge)
function buildCopyMask(f: GlyphField, r: DOMRect) {
	const copy = copyBounds(f.host);
	const narrow = f.w < 640;
	const floor = narrow ? 0.42 : 0.3;
	const edge = narrow ? 40 : 80;
	forEachCell(f, (x, y) => {
		let m = 1;
		if (copy) {
			const center = cellCenter(f, r, { x, y });
			m = floor + (1 - floor) * Math.min(1, distanceToRect(copy, center) / edge);
		}
		f.calm[y * f.cols + x] = m;
	});
}

function buttonMaskAt(btns: DOMRect[], center: Point) {
	let m = 1;
	for (const b of btns)
		m = Math.min(m, 0.04 + 0.96 * Math.min(1, distanceToRect(b, center) / 16));
	return m;
}

// buttons and links in the copy: the field fades to ~0 inside each rect with a 16px feather, so nothing shows
// sharply through the translucent buttons
function buildButtonMask(f: GlyphField, r: DOMRect) {
	const btns = Array.from(
		f.host.querySelectorAll<HTMLElement>(BUTTON_SELECTOR),
	).map((e) => e.getBoundingClientRect());
	if (!btns.length) return;
	forEachCell(f, (x, y) => {
		const m = buttonMaskAt(btns, cellCenter(f, r, { x, y }));
		const i = y * f.cols + x;
		f.calm[i] *= m;
		f.btnm[i] = m;
	});
}

function nextRandom(f: GlyphField, index: number) {
	return f.randomValues[index] / 0x100000000;
}

function splatCell(
	f: GlyphField,
	s: SplatSource,
	cell: Cell,
	randomIndex: number,
) {
	const { cw, ch } = f;
	const d2 = (cell.x * cw + cw / 2 - s.x) ** 2 + (cell.y * ch + ch / 2 - s.y) ** 2;
	const v = s.amt * Math.exp(-d2 / (2 * (s.radius * 0.45) ** 2));
	if (v < 0.01) return randomIndex;
	const i = cell.y * f.cols + cell.x;
	f.heat[i] = Math.min(1, f.heat[i] + v);
	if (v <= 0.25) return randomIndex;
	let next = randomIndex;
	if (nextRandom(f, next++) < 0.35) {
		f.scr[i] = 1 + Math.floor(nextRandom(f, next++) * MD.length);
	}
	return next;
}

function splat(f: GlyphField, { x, y, amt }: Stroke) {
	const radius = f.w < 640 ? 70 : 96;
	const source: SplatSource = { x, y, amt, radius };
	const cx0 = Math.max(0, Math.floor((x - radius) / f.cw)),
		cx1 = Math.min(f.cols - 1, Math.ceil((x + radius) / f.cw));
	const cy0 = Math.max(0, Math.floor((y - radius) / f.ch)),
		cy1 = Math.min(f.rows - 1, Math.ceil((y + radius) / f.ch));
	crypto.getRandomValues(f.randomValues);
	let randomIndex = 0;
	for (let cy = cy0; cy <= cy1; cy++)
		for (let cx = cx0; cx <= cx1; cx++)
			randomIndex = splatCell(f, source, { x: cx, y: cy }, randomIndex);
	f.hot = 1;
}

function decayHeat(f: GlyphField, i: number, k: number) {
	let ht = f.heat[i];
	if (ht <= 0) return ht;
	ht *= k;
	if (ht < 0.004) {
		ht = 0;
		f.scr[i] = 0;
	}
	f.heat[i] = ht;
	return ht;
}

// the copy block calms the ambient field strongly and the pointer trail only gently
function cellIntensity(f: GlyphField, i: number, input: IntensityInput) {
	const calm = f.calm[i];
	return Math.min(
		1,
		input.amb * calm * (calm > 0.9 ? input.boost : 1) +
			input.ht * f.gain * f.btnm[i] * (0.6 + 0.4 * calm),
	);
}

function glyphIndex({ scrambled, ht, v }: GlyphLevel) {
	return scrambled && ht > 0.18
		? RAMP.length + scrambled - 1
		: Math.min(RAMP.length - 1, Math.floor(v * RAMP.length));
}

function blitGlyph(f: GlyphField, glyph: Glyph, frame: Frame) {
	const { sw, sh } = frame;
	f.ctx.globalAlpha = Math.min(0.6, 0.08 + glyph.v * 0.52);
	f.ctx.drawImage(
		f.atlas,
		glyph.ci * sw,
		0,
		sw,
		sh,
		Math.round(glyph.x * f.cw * f.dpr),
		Math.round(glyph.y * f.ch * f.dpr),
		sw,
		sh,
	);
}

function drawCell(f: GlyphField, { x, y }: Cell, frame: Frame) {
	const i = y * f.cols + x;
	const ht = decayHeat(f, i, frame.k);
	const amb = ambientIntensity({ x, y, t: frame.t, index: i });
	const v = cellIntensity(f, i, { amb, ht, boost: frame.boost });
	const live = ht > 0;
	if (v < 0.07) return live;
	const ci = glyphIndex({ scrambled: f.scr[i], ht, v });
	if (ci === 0) return live;
	blitGlyph(f, { x, y, ci, v }, frame);
	return live;
}

function drawGrid(f: GlyphField, frame: Frame) {
	let live = 0;
	forEachCell(f, (x, y) => {
		if (drawCell(f, { x, y }, frame)) live++;
	});
	return live;
}

function updateMotion(f: GlyphField, dt: number) {
	f.gain += (f.gainT - f.gain) * (dt ? 1 - Math.exp(-dt / 100) : 0);
	if (Math.abs(f.gainT - f.gain) > 0.01) f.hot = 1;
}

function drawField(f: GlyphField, now: number, dt: number) {
	const t = f.reduce ? 4 : (now - f.t0) / 1000;
	// eased decay: heat halves every ~220ms, so a stroke fades out over ~800ms
	const k = dt ? 0.5 ** (dt / 220) : 1;
	updateMotion(f, dt);
	f.ctx.setTransform(1, 0, 0, 1, 0, 0);
	f.ctx.clearRect(0, 0, f.cv.width, f.cv.height);
	const sw = Math.ceil(f.cw * f.dpr),
		sh = Math.ceil(f.ch * f.dpr);
	// phones: the copy fills most of the width, so the field outside it runs a little brighter to stay visible
	const boost = f.w < 640 ? 3.4 : 1;
	const live = drawGrid(f, { t, k, sw, sh, boost });
	f.ctx.globalAlpha = 1;
	f.hot = live || Math.abs(f.gainT - f.gain) > 0.01 ? 1 : 0;
}

function tickField(f: GlyphField, now: number) {
	f.raf = 0;
	if (!f.visible || document.hidden) return;
	const dt = now - f.last;
	if (dt > (f.hot ? 15 : 32)) {
		drawField(f, now, f.last ? Math.min(dt, 100) : 0);
		f.last = now;
	}
	f.raf = requestAnimationFrame(f.tick);
}

function canStart(f: GlyphField) {
	return !f.reduce && !f.raf && f.visible && !document.hidden;
}

function startField(f: GlyphField) {
	if (canStart(f)) {
		f.last = 0;
		f.raf = requestAnimationFrame(f.tick);
	}
}

function stopField(f: GlyphField) {
	cancelAnimationFrame(f.raf);
	f.raf = 0;
}

// pointer paints along its path (segment-interpolated so fast moves leave a continuous trail)
function paintTrail(f: GlyphField, stroke: Stroke) {
	const { ptr } = f;
	const { x, y, amt } = stroke;
	if (!ptr.has) {
		splat(f, stroke);
		return;
	}
	const d = Math.hypot(x - ptr.x, y - ptr.y),
		n = Math.min(12, Math.ceil(d / 24));
	for (let s = 1; s <= n; s++)
		splat(f, {
			x: ptr.x + ((x - ptr.x) * s) / n,
			y: ptr.y + ((y - ptr.y) * s) / n,
			amt: amt / Math.max(1, n * 0.6),
		});
}

function handlePointerMove(f: GlyphField, e: PointerEvent) {
	const r = f.host.getBoundingClientRect(),
		x = e.clientX - r.left,
		y = e.clientY - r.top;
	const over = (e.target as Element | null)?.closest?.(INTERACTIVE_SELECTOR);
	f.gainT = over ? 0 : 1;
	if (!over)
		paintTrail(f, { x, y, amt: e.pointerType === "touch" ? 0.25 : 0.5 });
	f.ptr.x = x;
	f.ptr.y = y;
	f.ptr.has = true;
}

function bindResize(f: GlyphField, layout: () => void) {
	const ro = new ResizeObserver(layout);
	ro.observe(f.host);
	return () => ro.disconnect();
}

function bindVisibility(f: GlyphField) {
	const io = new IntersectionObserver(([e]) => {
		f.visible = e.isIntersecting;
		if (f.visible) startField(f);
		else stopField(f);
	});
	io.observe(f.host);
	const onVis = () => (document.hidden ? stopField(f) : startField(f));
	document.addEventListener("visibilitychange", onVis);
	return () => {
		io.disconnect();
		document.removeEventListener("visibilitychange", onVis);
	};
}

function bindPointer(f: GlyphField) {
	const onMove = (e: PointerEvent) => handlePointerMove(f, e);
	const onLeave = () => {
		f.ptr.has = false;
		f.gainT = 1;
	};
	if (!f.reduce) {
		f.host.addEventListener("pointermove", onMove, { passive: true });
		f.host.addEventListener("pointerleave", onLeave);
	}
	return () => {
		f.host.removeEventListener("pointermove", onMove);
		f.host.removeEventListener("pointerleave", onLeave);
	};
}

function bindFonts(layout: () => void) {
	document.fonts?.ready.then(layout);
	document.fonts?.addEventListener?.("loadingdone", layout); // the gated display face can arrive after first paint
	const settle = setTimeout(layout, 1600); // after the copy's rise-in, so button rects are final
	return () => {
		clearTimeout(settle);
		document.fonts?.removeEventListener?.("loadingdone", layout);
	};
}

function mountGlyphField(canvas: HTMLCanvasElement | null) {
	const field = createGlyphField(canvas);
	if (!field) return undefined;
	const layout = () => layoutField(field);
	const unbindResize = bindResize(field, layout);
	const unbindVisibility = bindVisibility(field);
	const unbindPointer = bindPointer(field);
	const unbindFonts = bindFonts(layout);
	startField(field);
	return () => {
		unbindFonts();
		stopField(field);
		unbindResize();
		unbindVisibility();
		unbindPointer();
	};
}

function Glyphs() {
	const ref = useRef<HTMLCanvasElement>(null);
	useEffect(() => mountGlyphField(ref.current), []);
	return <canvas ref={ref} className="glyph-cv absolute inset-0 size-full" />;
}
