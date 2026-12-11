--[[ Aprender de este evento
Para las fotos seleccionadas (ya editadas y revisadas por el usuario): lee de Lightroom los ajustes
finales de cada una, se los pasa a aprender.py junto con la ruta del RAW, y despues reentrena.
Lo aprendido queda en la carpeta de Comun.carpetaAprendido() (o en el servidor, en modo servidor); el plugin lo
usa con el perfil "Lo que aprendió de tus ediciones", que se elige solo cuando termina de aprender.
El trabajo lo hace AprenderNucleo.lua (lo usa tambien la ventana noche, 2026-12-11).
]]
local LrApplication = import 'LrApplication'
local LrBinding = import 'LrBinding'
local LrDialogs = import 'LrDialogs'
local LrFunctionContext = import 'LrFunctionContext'
local LrProgressScope = import 'LrProgressScope'
local LrView = import 'LrView'

local cargarPrefs = require 'Config'
local Cuenta = require 'Cuenta'
local N = require 'AprenderNucleo'

local TITULO = 'Aprender de mis ediciones'

local function pedirNombre(context, fotos, salteadas)
	local props = LrBinding.makePropertyTable(context)
	props.evento = N.carpetaMasComun(fotos)
	local f = LrView.osFactory()
	local aviso = string.format('Va a aprender de %d fotos RAW.', #fotos)
	if salteadas > 0 then aviso = aviso .. string.format(' (%d no RAW o copias virtuales se saltean)', salteadas) end
	local contenido = f:column {
		bind_to_object = props,
		spacing = f:control_spacing(),
		f:static_text { title = aviso },
		f:static_text {
			title = 'Seleccioná solo fotos que ya revisaste y quedaron como las entregarías:\n'
				.. 'aprende de los ajustes finales de cada una (Temperatura, Tinte, Exposición y tono).',
			height_in_lines = 2,
		},
		f:row {
			f:static_text { title = 'Nombre del evento:' },
			f:edit_field { value = LrView.bind 'evento', width_in_chars = 32, immediate = true },
		},
		f:static_text { title = 'Si ya aprendió un evento con este nombre, se actualizan sus fotos.' },
	}
	local r = LrDialogs.presentModalDialog { title = TITULO, contents = contenido, actionVerb = 'Aprender' }
	if r ~= 'ok' then return nil end
	local nombre = N.texto(props.evento):gsub('^%s+', ''):gsub('%s+$', '')
	if nombre == '' then nombre = N.carpetaMasComun(fotos) end
	return nombre
end

local function aprender(context)
	LrDialogs.attachErrorDialogToFunctionContext(context)
	if not Cuenta.asegurar() then return end
	local prefs = cargarPrefs()
	local catalogo = LrApplication.activeCatalog()
	local fotos, salteadas = N.filtrar(catalogo:getTargetPhotos())
	if #fotos == 0 then
		LrDialogs.message(TITULO, 'Ninguna de las fotos seleccionadas es un RAW original.', nil, 'info')
		return
	end
	local evento = pedirNombre(context, fotos, salteadas)
	if not evento then return end
	local progreso = LrProgressScope { title = TITULO .. ': ' .. evento, functionContext = context }
	local ok, titulo, mensaje = N.aprender(prefs, fotos, evento, progreso)
	progreso:done()
	LrDialogs.message(ok and (TITULO .. ': ' .. titulo) or TITULO, mensaje, nil, ok and 'info' or 'critical')
end

LrFunctionContext.postAsyncTaskWithContext(TITULO, aprender)
