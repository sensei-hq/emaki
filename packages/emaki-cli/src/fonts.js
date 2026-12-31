// The project's font files (emaki.config.json `fonts`), which the geometry checks measure text with:
//   "fonts": [{ "family": "Inter", "weight": 600, "file": "assets/fonts/Inter-SemiBold.woff2" }]
import { join } from 'node:path'
import { die, exists } from './util.js'

/** The configured fonts, files resolved from the project root. */
export function fontFiles(p) {
	const list = p.cfg.fonts ?? []
	if (!Array.isArray(list)) die('emaki.config.json fonts must be a list of { family, weight, file }')
	return list.map((f, i) => {
		if (!f.family || !f.file) die(`emaki.config.json fonts[${i}] needs a family and a file`)
		const file = join(p.root, f.file)
		if (!exists(file)) die(`emaki.config.json fonts[${i}]: no file at ${f.file}`)
		return { family: f.family, weight: f.weight ?? 400, file }
	})
}

/** A measure over the font files (undefined without any), through fontkit: a text's advance width in px, set in the
 *  family's file nearest the weight asked for. */
export async function fontMeasure(entries, load = () => import('fontkit')) {
	if (!entries.length) return undefined
	const fontkit = await load().then((m) => m.default ?? m, () => die('fonts are configured in emaki.config.json but fontkit is not installed: npm i -D fontkit'))
	const fonts = entries.map((e) => ({ ...e, font: fontkit.openSync(e.file) }))
	return (text, { family, weight, size }) => {
		const of = fonts.filter((f) => f.family === family)
		if (!of.length) return undefined
		const { font } = of.reduce((a, b) => (Math.abs(b.weight - weight) < Math.abs(a.weight - weight) ? b : a))
		return (font.layout(text).advanceWidth * size) / font.unitsPerEm
	}
}
