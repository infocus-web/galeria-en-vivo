--[[ Aprender de este evento
Para las fotos seleccionadas (ya editadas y revisadas por el usuario): lee de Lightroom los ajustes
finales de cada una, se los pasa a aprender.py junto con la ruta del RAW, y despues reentrena.
Lo aprendido queda en la carpeta de Comun.carpetaAprendido(); el plugin lo usa con el perfil
"Lo que aprendió de tus ediciones", que se elige solo cuando termina de aprender.
]]
local LrApplication = import 'LrApplication'
local LrBinding = import 'LrBinding'
local LrDialogs = import 'LrDialogs'
local LrFileUtils = import 'LrFileUtils'
local LrFunctionContext = import 'LrFunctionContext'
local LrPathUtils = import 'LrPathUtils'
local LrProgressScope = import 'LrProgressScope'
local LrView = import 'LrView'

local cargarPrefs = require 'Config'
local Comun = require 'Comun'
local Cuenta = require 'Cuenta'

local TITULO = 'Aprender de este evento'
local TANDA = 150 -- fotos por llamada a Python
local AJUSTES = { 'Temperature', 'Tint', 'Exposure2012', 'Contrast2012', 'Highlights2012',
	'Shadows2012', 'Whites2012', 'Blacks2012' }

local function texto(v)
	if v == nil then return '' end
	if type(v) == 'number' then
		-- siempre con punto decimal (Python lo lee asi), aunque Lightroom este en castellano
		local s = string.format('%.4f', v):gsub(',', '.'):gsub('0+$', ''):gsub('%.$', '')
		return s
	end
	return (tostring(v):gsub('[\t\r\n]', ' '))
end

-- la carpeta donde estan la mayoria de las fotos: nombre propuesto para el evento
local function carpetaMasComun(fotos)
	local cuenta, mejor, maximo = {}, nil, 0
	for _, foto in ipairs(fotos) do
		local carpeta = LrPathUtils.leafName(LrPathUtils.parent(foto:getRawMetadata('path')))
		cuenta[carpeta] = (cuenta[carpeta] or 0) + 1
		if cuenta[carpeta] > maximo then mejor, maximo = carpeta, cuenta[carpeta] end
	end
	return mejor or 'Evento'
end

local function pedirNombre(context, fotos, salteadas)
	local props = LrBinding.makePropertyTable(context)
	props.evento = carpetaMasComun(fotos)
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
	local nombre = texto(props.evento):gsub('^%s+', ''):gsub('%s+$', '')
	if nombre == '' then nombre = carpetaMasComun(fotos) end
	return nombre
end

local function escribirLista(ruta, evento, fotos, desde, hasta)
	local fh = assert(io.open(ruta, 'w'))
	fh:write('evento\tclave\truta\tcaptura\tWhiteBalance\t', table.concat(AJUSTES, '\t'), '\tGrayscale\n')
	for i = desde, hasta do
		local foto = fotos[i]
		local ruta_raw = foto:getRawMetadata('path')
		local captura = foto:getRawMetadata('dateTimeOriginal')
		local s = foto:getDevelopSettings() or {}
		local valores = {}
		for c, ajuste in ipairs(AJUSTES) do valores[c] = texto(s[ajuste]) end
		local clave = LrPathUtils.leafName(ruta_raw) .. '|'
			.. (captura and string.format('%.0f', captura) or texto(foto:getRawMetadata('fileSize')))
		fh:write(evento, '\t', clave, '\t', ruta_raw, '\t', captura and string.format('%.0f', captura) or '',
			'\t', texto(s.WhiteBalance), '\t', table.concat(valores, '\t'),
			'\t', texto(s.ConvertToGrayscale), '\n') -- blanco y negro: no se aprende de esas
	end
	fh:close()
end

local function aprender(context)
	LrDialogs.attachErrorDialogToFunctionContext(context)
	if not Cuenta.asegurar() then return end
	local prefs = cargarPrefs()
	local catalogo = LrApplication.activeCatalog()

	local fotos, salteadas = {}, 0
	for _, foto in ipairs(catalogo:getTargetPhotos()) do
		if Comun.FORMATOS[foto:getRawMetadata('fileFormat')] and not foto:getRawMetadata('isVideo')
			and not foto:getRawMetadata('isVirtualCopy') then
			fotos[#fotos + 1] = foto
		else
			salteadas = salteadas + 1
		end
	end
	if #fotos == 0 then
		LrDialogs.message(TITULO, 'Ninguna de las fotos seleccionadas es un RAW original.', nil, 'info')
		return
	end

	local evento = pedirNombre(context, fotos, salteadas)
	if not evento then return end

	local carpeta = Comun.carpetaAprendido()
	LrFileUtils.createAllDirectories(carpeta)
	local script = Comun.script('aprender.py')
	local progreso = LrProgressScope { title = TITULO .. ': ' .. evento, functionContext = context }
	local lista = Comun.temporal('aprender_como_janos') .. '.tsv'
	local nuevas, actualizadas, sinLeer, sinEditar = 0, 0, 0, 0

	for inicio = 1, #fotos, TANDA do
		if progreso:isCanceled() then break end
		local fin = math.min(inicio + TANDA - 1, #fotos)
		progreso:setCaption(string.format('Leyendo fotos %d a %d de %d', inicio, fin, #fotos))
		escribirLista(lista, evento, fotos, inicio, fin)
		local codigo, salida = Comun.python(prefs, { script, 'agregar', carpeta, lista })
		LrFileUtils.delete(lista)
		local r = Comun.linea(salida, 'RESULTADO')
		if codigo ~= 0 or not r then
			progreso:done()
			LrDialogs.message(TITULO, Comun.problema(salida, 'Falló Python al leer las fotos'), nil, 'critical')
			return
		end
		nuevas = nuevas + tonumber(r[1])
		actualizadas = actualizadas + tonumber(r[2])
		sinLeer = sinLeer + tonumber(r[3])
		sinEditar = sinEditar + tonumber(r[4])
		progreso:setPortionComplete(fin, #fotos + TANDA) -- el ultimo tramo es el entrenamiento
	end
	if progreso:isCanceled() then
		progreso:done()
		LrDialogs.message(TITULO, string.format('Se canceló. Quedaron guardadas %d fotos, pero no reentrenó.\n'
			.. 'Volvé a aprender el evento para terminar.', nuevas + actualizadas), nil, 'info')
		return
	end

	progreso:setCaption('Aprendiendo (puede tardar un par de minutos)')
	local base = (Comun.esDeFabrica(prefs.perfil) and prefs.perfil) or prefs.perfilBase or 'janos4'
	local codigo, salida = Comun.python(prefs, { script, 'entrenar', carpeta, evento, '--base', base })
	progreso:done()
	local r = Comun.linea(salida, 'MODELO')
	if codigo ~= 0 or not r then
		LrDialogs.message(TITULO, Comun.problema(salida, 'Falló Python al aprender'), nil, 'critical')
		return
	end

	local cuenta = string.format('%d fotos nuevas', nuevas)
	if actualizadas > 0 then cuenta = cuenta .. string.format(', %d actualizadas', actualizadas) end
	if sinEditar > 0 then cuenta = cuenta .. string.format(', %d sin editar (no se usan)', sinEditar) end
	if sinLeer > 0 then cuenta = cuenta .. string.format(', %d RAW que no se pudieron leer', sinLeer) end
	local final = ''
	if r[1] == 'si' then
		prefs.perfilBase = base
		prefs.perfil = 'aprendido'
		final = '\n\nDesde ahora "Editar con After RAW" usa lo que aprendió de tus ediciones '
			.. '(se cambia en Archivo > Gestor de plugins).'
	end
	LrDialogs.message(TITULO .. ': ' .. evento, cuenta .. '.\n\n' .. Comun.resumen() .. final, nil, 'info')
end

LrFunctionContext.postAsyncTaskWithContext(TITULO, aprender)
