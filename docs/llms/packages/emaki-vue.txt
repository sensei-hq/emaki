# @senseihq/emaki-vue

Vue 3 components and composables for motion stories, over `@senseihq/emaki`. Written as render functions, so no
SFC compiler is needed. Client-only (in Nuxt, wrap them in `<ClientOnly>`).

```sh
npm i @senseihq/emaki @senseihq/emaki-vue
```

```vue
<script setup lang="ts">
import { MotionScene, MotionShow, ScenePlayer, ShowPage } from '@senseihq/emaki-vue';
</script>

<template>
  <MotionScene film="phishing-101" scene="signs" locale="es" />
  <div style="aspect-ratio:16/10"><MotionShow film="phishing-101" locale="es" @ready="(s) => (show = s)" /></div>
  <ScenePlayer :player="player" controls />
  <ShowPage :film="film" capture layout="portrait" locale="es" />
</template>
```

Every component takes `mode`: `light`, `dark` or `auto` (the default). Auto follows the page's `data-mode` (as rokkit's
`themable` sets it), else the OS, and the scenes redraw when it changes. A film draws dark only if it has a dark look
(see @senseihq/emaki); `ShowPage` captures light unless asked, and its `src` (`json`/`js`) forces where scenes come
from.

`MotionShow` props: `film`, `locale`, `layout`, `mode`, `poster` (cover frame first; `title`, `length` on it), `cover` (an
image URL shown with the play button; the show is created on the first click, sound on), `playerHref` (pop-out link;
`fullscreenHref` is an alias), `controls`, `voiceToggle` (true; false hides the voice button, leaving mute as the single sound control), `slide`, `loop`, `description` (the voiceover script under a Description
button), `icons` (glyph overrides), `renderTick` (custom tick HTML), controlled `sound`/`cc`/`voice`;
`@ready(show)`, `@update:sound`, `@update:cc`, `@update:voice`. The standard icon toolbar
(prev/play/next, ticks, count, CC, mute, voice, full screen; keys Space/arrows/M/V/C/F).

`MotionScene` props: `film`, `scene`, `layout`, `locale`, `mode`, `autoplay`, controlled `sound`/`cc`/`voice`;
`@update:cc`. Figures sound only when the app drives them; a CC toggle + caption overlay appears when the scene
has a voice line.

A defined `sound`/`cc`/`voice` prop drives the player (the app wins over the toggles) while every toggle still
reports through its change event, so one film-level state object can hold a show plus its figures; undefined keeps
per-instance toggles (see One film-level state in the Voice and video guide).

Call `setupMotion({ source, site, logos })` once on the client first. Composables: `useScenePlayer(player)` (a
reactive snapshot of a `ScenePlayerState`) and `useShowState(showRef)` (`{ index, local, playing, sound, voiceOn, layout, started }`, the playhead followed once a frame).

MIT © sensei-hq
