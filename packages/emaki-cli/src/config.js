// The project a command runs in: emaki.config.json at its root (all optional). Where its files live comes from the
// layout (layout.js): content/ (deployed: films, stories, site.json) and production/ (takes, renders, sheets) by default.
import { join, relative } from 'node:path'
import { layoutOf } from './layout.js'
import { die, exists, load } from './util.js'

export const SIZES = { landscape: [1920, 1080], portrait: [1080, 1920] }
export const SUFFIX = { landscape: '16x9', portrait: '9x16' }
export const KEY = /\{\{\s*([\w.-]+)\s*\}\}/g

/** @param {string} [root] */
export function project(root = process.cwd()) {
	const cfgPath = join(root, 'emaki.config.json')
	const cfg = exists(cfgPath) ? load(cfgPath) : {}
	const layout = layoutOf(root, cfg)
	const content = join(root, cfg.content ?? 'content')
	const production = join(root, cfg.production ?? 'production')
	const films = layout.films
	const site = exists(layout.site) ? load(layout.site) : { locales: ['en'], defaultLocale: 'en' }
	const p = {
		root, cfg, cfgPath, content, production, films, site, layout,
		lead: cfg.lead ?? 0.6,
		tail: cfg.tail ?? 1.2,
		rel: (x) => relative(root, x) || '.',
		filmDir(slug) {
			const d = layout.film(slug)
			if (!exists(join(d, 'film.json'))) die(`no film "${slug}" in ${p.rel(films)}/`)
			return d
		},
		prod: layout.prod
	}
	return p
}
