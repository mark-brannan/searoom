# Changelog

## [0.1.3](https://github.com/mark-brannan/searoom/compare/v0.1.2...v0.1.3) (2026-12-05)


### Added

* **flashcards:** due deck with Leitner boxes ([#117](https://github.com/mark-brannan/searoom/issues/117)) ([#196](https://github.com/mark-brannan/searoom/issues/196)) ([89a9e6d](https://github.com/mark-brannan/searoom/commit/89a9e6d8af76e9e16c7e64267bb3972fb04a7041))
* **footer:** engine and nav-wright versions; rename evaluateSignalsIn ([#284](https://github.com/mark-brannan/searoom/issues/284)) ([7e8cbc7](https://github.com/mark-brannan/searoom/commit/7e8cbc7752bacffffaea653ec3839b805efefa21))
* **intro:** first-run intro card on the Sandbox ([#108](https://github.com/mark-brannan/searoom/issues/108), item 1) ([#210](https://github.com/mark-brannan/searoom/issues/210)) ([7014c99](https://github.com/mark-brannan/searoom/commit/7014c993668e10046d67020b676d3121954e99f4))
* **quiz:** difficulty slider, Easy / Medium / Hard / Extreme ([#252](https://github.com/mark-brannan/searoom/issues/252)) ([608e1a3](https://github.com/mark-brannan/searoom/commit/608e1a3e6ef209b7e93b7f989744b728e992925c))
* **quiz:** wire the Quiz back in ([#251](https://github.com/mark-brannan/searoom/issues/251)) ([8c335c2](https://github.com/mark-brannan/searoom/commit/8c335c253ab4f54385ac26724a6b7e00637439bb))
* **render:** adopt nav-wright's mesh catalog for the Mesh picker ([#230](https://github.com/mark-brannan/searoom/issues/230)) ([52257be](https://github.com/mark-brannan/searoom/commit/52257be87dd7668883033a2d2bfb34b6ca74316f))
* **sandbox:** preset thumbnails and activity disclosure ([#103](https://github.com/mark-brannan/searoom/issues/103)) ([#262](https://github.com/mark-brannan/searoom/issues/262)) ([dd0b50d](https://github.com/mark-brannan/searoom/commit/dd0b50df426d509203c6a45b40ff7d98fc6d154f))
* **sandbox:** the 3D model is the primary view; Profile and Quiz unwired (refs [#218](https://github.com/mark-brannan/searoom/issues/218)) ([#221](https://github.com/mark-brannan/searoom/issues/221)) ([68f9fe2](https://github.com/mark-brannan/searoom/commit/68f9fe207c441b329c5f3a7220bbab70e9e0c542))
* **settings:** settings sheet with six persisted preferences; one-row header ([#265](https://github.com/mark-brannan/searoom/issues/265)) ([452ada7](https://github.com/mark-brannan/searoom/commit/452ada771f54b73339153890e82de3ce6cea40e0))
* **state:** per-mode view state; back and forward keep each mode's ([#107](https://github.com/mark-brannan/searoom/issues/107), [#111](https://github.com/mark-brannan/searoom/issues/111)) ([#264](https://github.com/mark-brannan/searoom/issues/264)) ([0f2e810](https://github.com/mark-brannan/searoom/commit/0f2e810e923c4bf2b9d19804daf4cf8d48d918e9))
* **try-it:** every rendered PR carries a paste-ready "Try it" dev-server block ([#228](https://github.com/mark-brannan/searoom/issues/228)) ([35be680](https://github.com/mark-brannan/searoom/commit/35be680076dca638da02155afda54719a5d108c8))
* **vessels:** a Vessels mode showing every traced sailing vessel in 3D ([#229](https://github.com/mark-brannan/searoom/issues/229)) ([9233300](https://github.com/mark-brannan/searoom/commit/9233300f62e946207f8b071c640a2caf9c0e3d4d))


### Fixed

* **goldens:** re-baseline traced-hull sandbox goldens, lit floor separates model from no model ([#239](https://github.com/mark-brannan/searoom/issues/239)) ([ac6e061](https://github.com/mark-brannan/searoom/commit/ac6e061462775a76a9ce079ca2b03bdd146ebcce))
* **sandbox:** default hull hint back to 30, check the default hull is dim ([#240](https://github.com/mark-brannan/searoom/issues/240)) ([b2e654f](https://github.com/mark-brannan/searoom/commit/b2e654f1e757efae80635617316459808d451c34))

## [0.1.2](https://github.com/mark-brannan/searoom/compare/v0.1.1...v0.1.2) (2026-10-16)


### Added

* **bearing:** range control in URL state, seascape under Identify's lights ([#93](https://github.com/mark-brannan/searoom/issues/93)) ([#215](https://github.com/mark-brannan/searoom/issues/215)) ([17862cb](https://github.com/mark-brannan/searoom/commit/17862cb5006cf6962fea42f561d92a5617d3547c))
* **profile:** silhouettes from each hull's selected mesh ([#174](https://github.com/mark-brannan/searoom/issues/174), [#99](https://github.com/mark-brannan/searoom/issues/99)) ([#191](https://github.com/mark-brannan/searoom/issues/191)) ([c9226ae](https://github.com/mark-brannan/searoom/commit/c9226ae6b54dd4cc84d34d5fe92685caca83ba9b))
* **sandbox:** layouts A and C under a runtime A/B switch ([#213](https://github.com/mark-brannan/searoom/issues/213)) ([e57d4ad](https://github.com/mark-brannan/searoom/commit/e57d4ad905aa2de0ff045f3947d26c02eb70ca02))
* **scene:** one control set on every tab, grab to rotate, bearing view alongside (refs [#174](https://github.com/mark-brannan/searoom/issues/174)) ([#216](https://github.com/mark-brannan/searoom/issues/216)) ([6a4dbef](https://github.com/mark-brannan/searoom/commit/6a4dbef8f49110a628d6405040a3fa1a30e3c456))
* **scene:** open on a random mesh from the hull's class (refs [#174](https://github.com/mark-brannan/searoom/issues/174)) ([#217](https://github.com/mark-brannan/searoom/issues/217)) ([6b92e61](https://github.com/mark-brannan/searoom/commit/6b92e61135c407fd870cf6bf8e305c8ac269bef7))
* **state:** persist language and jurisdiction, URL wins (refs [#105](https://github.com/mark-brannan/searoom/issues/105)) ([#199](https://github.com/mark-brannan/searoom/issues/199)) ([6cf33c9](https://github.com/mark-brannan/searoom/commit/6cf33c9fd2ce245d64fb8b613c9f601bf1daeba9))

## [0.1.1](https://github.com/mark-brannan/searoom/compare/v0.1.0...v0.1.1) (2026-10-16)


### Added

* **3d:** every hull draws its own mesh in the Model tab ([#176](https://github.com/mark-brannan/searoom/issues/176)) ([bc4105b](https://github.com/mark-brannan/searoom/commit/bc4105b96382622269c9930947f9e6ca12da4e89))
* **a11y:** axe in e2e, keyboard roving on chips and tabs ([#106](https://github.com/mark-brannan/searoom/issues/106)) ([#203](https://github.com/mark-brannan/searoom/issues/203)) ([386764e](https://github.com/mark-brannan/searoom/commit/386764ebde8c73575dd109e61df089674064c09e))
* **build:** lazy modes and a CI bundle budget ([#193](https://github.com/mark-brannan/searoom/issues/193)) ([ecd44d2](https://github.com/mark-brannan/searoom/commit/ecd44d20c6fdaba7397ab66fdf13500f569b2eba))
* favicon and og:image rendered from the bearing view ([#204](https://github.com/mark-brannan/searoom/issues/204)) ([95bb001](https://github.com/mark-brannan/searoom/commit/95bb00187cc7ce12bae506e4dfb54616f817a29a))
* **i18n:** catalog check in CI ([#114](https://github.com/mark-brannan/searoom/issues/114)) ([#202](https://github.com/mark-brannan/searoom/issues/202)) ([95b38c5](https://github.com/mark-brannan/searoom/commit/95b38c516ba89fa79dc3a0b588f10f67c645617b))
* open on the engine's ranked display 0, label chips from the entry ([#158](https://github.com/mark-brannan/searoom/issues/158)) ([88b3c2f](https://github.com/mark-brannan/searoom/commit/88b3c2f8e95addd45dc411196a1ae57ffb8d0827))
* **render:** register Kenney Watercraft Kit meshes for eight hulls ([#180](https://github.com/mark-brannan/searoom/issues/180)) ([94014d2](https://github.com/mark-brannan/searoom/commit/94014d27d9b2cef4dd7a6da2ed91fc62f22319a3))
* **sandbox:** hull hint and sky sliders, Arcs tab last ([#177](https://github.com/mark-brannan/searoom/issues/177)) ([9095c37](https://github.com/mark-brannan/searoom/commit/9095c37cf31d8bc9a8498e7496743ee8872c5343))
* **sandbox:** one Bearing tab, the bearing view and the 3D model merged (alt to [#181](https://github.com/mark-brannan/searoom/issues/181)) ([#182](https://github.com/mark-brannan/searoom/issues/182)) ([21c2b20](https://github.com/mark-brannan/searoom/commit/21c2b208035480700604dcd6cbe03c7692e1c7fa))
* **sandbox:** pick any shipped mesh per hull, lofts and every Kenney variant ([#183](https://github.com/mark-brannan/searoom/issues/183)) ([ea99967](https://github.com/mark-brannan/searoom/commit/ea9996724f466eaeadcf13f1773d0d930fefdcd8))
* **sandbox:** presets gallery, a named vessel in one tap ([#200](https://github.com/mark-brannan/searoom/issues/200)) ([6acec03](https://github.com/mark-brannan/searoom/commit/6acec034a5c920cd4f87a54bf5d778be3df5c06d))
* **sandbox:** random mesh per fact change, stable in the URL ([#174](https://github.com/mark-brannan/searoom/issues/174)) ([#190](https://github.com/mark-brannan/searoom/issues/190)) ([8633c63](https://github.com/mark-brannan/searoom/commit/8633c636b97c09635e0d80cbc164fe92b8e26058))
