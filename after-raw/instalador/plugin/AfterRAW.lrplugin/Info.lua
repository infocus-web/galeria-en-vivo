return {
	LrSdkVersion = 10.0,
	LrSdkMinimumVersion = 6.0,
	LrToolkitIdentifier = 'ar.lightroom-sin-aftershoot.editar-como-janos',
	LrPluginName = 'After RAW',

	-- Biblioteca > Extras de plugin
	LrLibraryMenuItems = {
		{ title = '⚡ Abrir After RAW…', file = 'AbrirNoche.lua' },
		{ title = 'Todo en un clic', file = 'TodoEnUnClic.lua', enabledWhen = 'photosAvailable' },
		{ title = 'Aprender de mis ediciones (fotos seleccionadas)', file = 'Aprender.lua', enabledWhen = 'photosSelected' },
		{ title = 'Rechazar fotos malas', file = 'RechazarFotos.lua', enabledWhen = 'photosAvailable' },
		{ title = 'La imagen dentro de la imagen', file = 'ImagenDentro.lua', enabledWhen = 'photosSelected' },
		{ title = 'Edición básica (sin mi preset)', file = 'EditarComoJanos.lua', enabledWhen = 'photosSelected' },
		{ title = 'Encuadrar automáticamente', file = 'Encuadrar.lua', enabledWhen = 'photosSelected' },
		{ title = 'Blanco y negro para repetidas', file = 'BlancoYNegro.lua', enabledWhen = 'photosSelected' },
		{ title = 'Copiar estilo de una foto', file = 'CopiarEstilo.lua' },
		{ title = 'Copiar mi balance a la escena', file = 'CopiarBalance.lua', enabledWhen = 'photosSelected' },
		{ title = 'Enviar una sugerencia…', file = 'Sugerencia.lua' },
	},
	-- Archivo > Extras de plugin (sirve tambien desde Revelar)
	LrExportMenuItems = {
		{ title = '⚡ Abrir After RAW…', file = 'AbrirNoche.lua' },
		{ title = 'Todo en un clic', file = 'TodoEnUnClic.lua', enabledWhen = 'photosAvailable' },
		{ title = 'Aprender de mis ediciones (fotos seleccionadas)', file = 'Aprender.lua', enabledWhen = 'photosSelected' },
		{ title = 'Rechazar fotos malas', file = 'RechazarFotos.lua', enabledWhen = 'photosAvailable' },
		{ title = 'La imagen dentro de la imagen', file = 'ImagenDentro.lua', enabledWhen = 'photosSelected' },
		{ title = 'Edición básica (sin mi preset)', file = 'EditarComoJanos.lua', enabledWhen = 'photosSelected' },
		{ title = 'Encuadrar automáticamente', file = 'Encuadrar.lua', enabledWhen = 'photosSelected' },
		{ title = 'Blanco y negro para repetidas', file = 'BlancoYNegro.lua', enabledWhen = 'photosSelected' },
		{ title = 'Copiar estilo de una foto', file = 'CopiarEstilo.lua' },
		{ title = 'Copiar mi balance a la escena', file = 'CopiarBalance.lua', enabledWhen = 'photosSelected' },
		{ title = 'Enviar una sugerencia…', file = 'Sugerencia.lua' },
	},

	LrPluginInfoProvider = 'Ajustes.lua',
	LrInitPlugin = 'Inicio.lua', -- al abrir Lightroom: avisa si hay una version nueva
	VERSION = { major = 1, minor = 27, revision = 0, build = 0 }, -- la unica version del plugin (Comun y el instalador la leen de aca)
}
