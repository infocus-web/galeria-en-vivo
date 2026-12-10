return {
	LrSdkVersion = 10.0,
	LrSdkMinimumVersion = 6.0,
	LrToolkitIdentifier = 'ar.lightroom-sin-aftershoot.editar-como-janos',
	LrPluginName = 'After RAW',

	-- Biblioteca > Extras de plugin
	LrLibraryMenuItems = {
		{ title = 'Todo en un clic', file = 'TodoEnUnClic.lua', enabledWhen = 'photosAvailable' },
		{ title = 'Rechazar fotos malas', file = 'RechazarFotos.lua', enabledWhen = 'photosAvailable' },
		{ title = 'La imagen dentro de la imagen', file = 'ImagenDentro.lua', enabledWhen = 'photosAvailable' },
		{ title = 'Editar con After RAW', file = 'EditarComoJanos.lua', enabledWhen = 'photosSelected' },
		{ title = 'Aprender de este evento', file = 'Aprender.lua', enabledWhen = 'photosSelected' },
		{ title = 'Encuadrar automáticamente', file = 'Encuadrar.lua', enabledWhen = 'photosSelected' },
		{ title = 'Blanco y negro para repetidas', file = 'BlancoYNegro.lua', enabledWhen = 'photosSelected' },
		{ title = 'Estilo cine', file = 'EstiloCine.lua', enabledWhen = 'photosSelected' },
		{ title = 'Copiar estilo de una foto', file = 'CopiarEstilo.lua' },
		{ title = 'Enviar una sugerencia…', file = 'Sugerencia.lua' },
	},
	-- Archivo > Extras de plugin (sirve tambien desde Revelar)
	LrExportMenuItems = {
		{ title = 'Todo en un clic', file = 'TodoEnUnClic.lua', enabledWhen = 'photosAvailable' },
		{ title = 'Rechazar fotos malas', file = 'RechazarFotos.lua', enabledWhen = 'photosAvailable' },
		{ title = 'La imagen dentro de la imagen', file = 'ImagenDentro.lua', enabledWhen = 'photosAvailable' },
		{ title = 'Editar con After RAW', file = 'EditarComoJanos.lua', enabledWhen = 'photosSelected' },
		{ title = 'Aprender de este evento', file = 'Aprender.lua', enabledWhen = 'photosSelected' },
		{ title = 'Encuadrar automáticamente', file = 'Encuadrar.lua', enabledWhen = 'photosSelected' },
		{ title = 'Blanco y negro para repetidas', file = 'BlancoYNegro.lua', enabledWhen = 'photosSelected' },
		{ title = 'Estilo cine', file = 'EstiloCine.lua', enabledWhen = 'photosSelected' },
		{ title = 'Copiar estilo de una foto', file = 'CopiarEstilo.lua' },
		{ title = 'Enviar una sugerencia…', file = 'Sugerencia.lua' },
	},

	LrPluginInfoProvider = 'Ajustes.lua',
	LrInitPlugin = 'Inicio.lua', -- al abrir Lightroom: avisa si hay una version nueva
	VERSION = { major = 1, minor = 18, revision = 0, build = 0 }, -- la unica version del plugin (Comun y el instalador la leen de aca)
}
