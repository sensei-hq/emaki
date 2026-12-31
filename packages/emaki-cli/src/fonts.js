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

/** A measure over the font files (undefined without any), through fontkit. */
export async function fontMeasure(_entries, _load) {
	throw new Error('not implemented')
}
