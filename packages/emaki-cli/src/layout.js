// Where every file of a project lives (docs/spec/layout.md): path templates from emaki.config.json `layout`, relative
// to the project root, with {film} {slug} {locale} {scene}. The defaults are the layout emaki has always had, and
// `content`, `production` and `campaign` stay as shorthands for the roots. Every command resolves paths here.
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { MotionError } from './util.js'

/** The film-folder keys: templates relative to a film's folder. */
const IN_FILM = { strings: 'strings/{locale}.json', voice: 'voice/{locale}.json', timing: 'timing.{locale}.json', voiceWeb: 'voice/{locale}/{scene}.m4a' }

/** The tokens each key may use; a template using another would resolve to a wrong path, so it is refused. */
const ALLOWED = { site: [], logos: [], film: ['film'], storyIndex: [], story: ['slug', 'locale'], production: ['slug', 'locale'],
	campaign: [], strings: ['locale'], voice: ['locale'], timing: ['locale'], voiceWeb: ['locale', 'scene'] }

/** Tokens a template must carry, per key. */
const NEEDS = { story: ['{slug}'], production: ['{slug}'], voiceWeb: ['{scene}'] }

/** Keys whose files are per locale: a template without {locale} is a single-language file (validate checks). */
const PER_LOCALE = ['story', 'production', 'strings', 'voice', 'timing', 'voiceWeb']

function defaults(cfg) {
	const content = cfg.content ?? 'content'
	return {
		site: `${content}/site.json`,
		logos: `${content}/logos`,
		film: `${content}/films/{film}`,
		storyIndex: `${content}/stories/index.json`,
		story: `${content}/stories/{locale}/{slug}.json`,
		production: `${cfg.production ?? 'production'}/{slug}/{locale}`,
		campaign: cfg.campaign ?? 'campaign',
		...IN_FILM
	}
}

const fill = (t, v) => t.replace(/\{(film|slug|locale|scene)\}/g, (_, k) => v[k])

/** The layout of the project at `root`, from its config. Throws a MotionError naming a template that cannot work. */
export function layoutOf(root, cfg = {}) {
	const base = defaults(cfg)
	const own = cfg.layout ?? {}
	for (const k of Object.keys(own)) {
		if (!(k in base)) throw new MotionError(`layout.${k} is not a layout key (${Object.keys(base).join(', ')})`)
	}
	const t = { ...base, ...own }
	if (!t.film.endsWith('/{film}')) throw new MotionError('layout.film must end in /{film}')
	for (const [k, ok] of Object.entries(ALLOWED)) {
		const bad = [...t[k].matchAll(/\{(\w+)\}/g)].map((m) => m[1]).find((tok) => !ok.includes(tok))
		if (bad) throw new MotionError(`layout.${k} cannot use {${bad}} (${ok.length ? `only ${ok.map((o) => `{${o}}`).join(' ')}` : 'no tokens'})`)
	}
	for (const [k, tokens] of Object.entries(NEEDS)) {
		for (const tok of tokens) if (!t[k].includes(tok)) throw new MotionError(`layout.${k} needs ${tok}`)
	}
	const at = (rel) => join(root, rel)
	const inFilm = (key) => (dir, locale, scene) => join(dir, fill(t[key], { locale, scene }))
	return {
		templates: t,
		/** Per-locale keys whose template has no {locale}: single-language files. */
		localeless: PER_LOCALE.filter((k) => !t[k].includes('{locale}')),
		site: at(t.site),
		logos: at(t.logos),
		films: at(dirname(t.film)),
		film: (film) => at(fill(t.film, { film })),
		storyIndex: at(t.storyIndex),
		story: (slug, locale) => at(fill(t.story, { slug, locale })),
		prod: (slug, locale, ...parts) => join(at(fill(t.production, { slug, locale })), ...parts),
		campaign: at(t.campaign),
		strings: inFilm('strings'),
		voice: inFilm('voice'),
		timing: inFilm('timing'),
		voiceWeb: inFilm('voiceWeb')
	}
}

const plural = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`

/** `emaki layout`: each key's template and what is there, in the default locale, so a site can check its layout
 *  before anything runs. Rows: { key, template, found }. */
export function layoutReport(p) {
	const L = p.layout, loc = p.site.defaultLocale, t = L.templates
	const films = existsSync(L.films)
		? readdirSync(L.films).filter((f) => existsSync(join(L.film(f), 'film.json'))).sort()
		: []
	const stories = existsSync(L.storyIndex) ? JSON.parse(readFileSync(L.storyIndex, 'utf-8')) : []
	const of = (n, total, what) => `${n} of ${total} ${what} (${loc})`
	const inFilms = (key) => of(films.filter((f) => existsSync(L[key](L.film(f), loc))).length, films.length, 'films')
	const scenes = films.flatMap((f) => JSON.parse(readFileSync(join(L.film(f), 'film.json'), 'utf-8')).scenes.map((s) => [f, s.id]))
	const found = {
		site: existsSync(L.site) ? 'ok' : 'missing',
		logos: existsSync(L.logos) ? 'ok' : 'missing',
		film: plural(films.length, 'film'),
		storyIndex: existsSync(L.storyIndex) ? `${stories.length} ${stories.length === 1 ? 'story' : 'stories'}` : 'missing',
		story: `${stories.filter((s) => existsSync(L.story(s.slug, loc))).length} of ${stories.length} (${loc})`,
		production: of(films.filter((f) => existsSync(L.prod(f, loc))).length, films.length, 'films'),
		campaign: existsSync(L.campaign) ? 'ok' : 'missing',
		strings: inFilms('strings'),
		voice: inFilms('voice'),
		timing: inFilms('timing'),
		voiceWeb: of(scenes.filter(([f, id]) => existsSync(L.voiceWeb(L.film(f), loc, id))).length, scenes.length, 'scenes')
	}
	return Object.keys(t).map((key) => ({ key, template: t[key], found: found[key] }))
}
