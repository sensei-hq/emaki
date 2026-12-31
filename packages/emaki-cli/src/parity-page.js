// The two functions render parity (parity.js) runs inside the capture page. Self-contained (Playwright serialises
// them into the page), so this module imports nothing.

/** In the page: each id's layout box on the stage ([x, y, w, h], border-box), or null when no element has the class. */
export function readBoxes(ids) {
	const roots = [document, ...[...document.querySelectorAll('*')].map((e) => e.shadowRoot).filter(Boolean)]
	const stage = roots.map((r) => r.querySelector('#stage')).find(Boolean)
	const at = (el) => {
		let x = 0, y = 0
		for (let e = el; e && e !== stage;) {
			x += e.offsetLeft
			y += e.offsetTop
			e = e.offsetParent
			if (e && e !== stage) { x += e.clientLeft; y += e.clientTop }
		}
		return [x, y, el.offsetWidth, el.offsetHeight]
	}
	return Object.fromEntries(ids.map((id) => {
		const el = stage?.querySelector(`.${CSS.escape(id)}`)
		return [id, el ? at(el) : null]
	}))
}

/** In the page: the film's font faces, loaded (a face that fails is skipped), then the document's fonts settled. */
export async function loadFonts(faces) {
	await Promise.all(faces.map((f) => document.fonts.load(f, 'Aa').catch(() => [])))
	await document.fonts.ready
}
