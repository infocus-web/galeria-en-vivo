--[[ Editar como JANOS
Para las fotos seleccionadas: corre el modelo de Python (predecir.py, en el plugin o en la carpeta
que lo contiene), aplica el preset elegido y escribe encima Temperatura, Tinte, Exposicion y el tono
base del perfil (de fabrica o lo aprendido de las ediciones del usuario, ver Aprender.lua).
Todo queda en el historial y se deshace con Ctrl+Z.
]]
local LrApplication = import 'LrApplication'
local LrDialogs = import 'LrDialogs'
local LrFileUtils = import 'LrFileUtils'
local LrFunctionContext = import 'LrFunctionContext'
local LrPathUtils = import 'LrPathUtils'
local LrProgressScope = import 'LrProgressScope'

local cargarPrefs = require 'Config'
local Comun = require 'Comun'
local Cuenta = require 'Cuenta'

local NOMBRE = Comun.NOMBRE
local TANDA = 60 -- fotos por llamada a Python (cada llamada tarda unos segundos en arrancar)
local SCRIPT = Comun.script('predecir.py')
local FORMATOS = Comun.FORMATOS_EDITAR

local function partir(linea)
	local campos = {}
	for campo in string.gmatch(linea, '[^\t]+') do campos[#campos + 1] = campo end
	return campos
end

local function buscarPreset(nombre)
	for _, carpeta in ipairs(LrApplication.developPresetFolders()) do
		for _, preset in ipairs(carpeta:getDevelopPresets()) do
			if preset:getName() == nombre then return preset end
		end
	end
	return nil
end

-- Corre predecir.py sobre una tanda de rutas. Devuelve { [indice] = ajustes } o nil + mensaje de error.
local function predecirTanda(prefs, rutas, base)
	local lista, salida = base .. '_lista.txt', base .. '_salida.tsv'
	local fh = assert(io.open(lista, 'w'))
	for i, ruta in ipairs(rutas) do fh:write(i, '\t', ruta, '\n') end
	fh:close()
	LrFileUtils.delete(salida)

	local codigo, log = Comun.python(prefs, { SCRIPT, lista, salida, '--perfil', Comun.perfilArg(prefs),
		'--aprendido', Comun.carpetaAprendido() })

	local resultado = {}
	local fs = io.open(salida, 'r')
	if not fs then
		LrFileUtils.delete(lista)
		if Comun.linea(log, 'ERROR') then return nil, Comun.problema(log) end
		return nil, string.format('Python termino con codigo %s y no devolvio ajustes.\n\n%s',
			tostring(codigo), string.sub(log, -1500))
	end
	local columnas = partir(fs:read('*l') or '')
	for linea in fs:lines() do
		local campos = partir(linea)
		local ajustes = { WhiteBalance = 'Custom' }
		for c = 2, #columnas do ajustes[columnas[c]] = tonumber(campos[c]) end
		resultado[tonumber(campos[1])] = ajustes
	end
	fs:close()
	for _, archivo in ipairs { lista, salida } do LrFileUtils.delete(archivo) end
	return resultado
end

local function editar(context)
	LrDialogs.attachErrorDialogToFunctionContext(context)
	if not Cuenta.asegurar() then return end
	local prefs = cargarPrefs()
	local catalogo = LrApplication.activeCatalog()
	local fotos = catalogo:getTargetPhotos()

	-- agrupa por archivo (las copias virtuales comparten archivo) y deja afuera videos y otros formatos
	local rutas, fotosDe, esJPG, salteadas, jpgs = {}, {}, {}, 0, 0
	for _, foto in ipairs(fotos) do
		if FORMATOS[foto:getRawMetadata('fileFormat')] and not foto:getRawMetadata('isVideo') then
			local ruta = foto:getRawMetadata('path')
			if not fotosDe[ruta] then
				fotosDe[ruta] = {}
				rutas[#rutas + 1] = ruta
				esJPG[ruta] = foto:getRawMetadata('fileFormat') == 'JPG'
			end
			if esJPG[ruta] then jpgs = jpgs + 1 end
			table.insert(fotosDe[ruta], foto)
		else
			salteadas = salteadas + 1
		end
	end
	if #rutas == 0 then
		LrDialogs.message(NOMBRE, 'Ninguna de las fotos seleccionadas es RAW o JPG.', 'info')
		return
	end

	local preset
	if prefs.preset and prefs.preset ~= '' then
		preset = Comun.ajusteFinal(prefs.preset)
		if not preset then
			LrDialogs.message(NOMBRE, 'No encontre el preset "' .. prefs.preset .. '".',
				'Revisa el nombre en Archivo > Gestor de plugins > ' .. NOMBRE .. '.', 'critical')
			return
		end
	end

	local total = #fotos - salteadas
	local detalle = (Comun.MODELO_PONE_BALANCE and 'Pisa Temperatura, Tinte, Exposicion y el tono base'
			or 'Pisa Exposicion y el tono base (el balance de blancos lo pone tu ajuste final)')
		.. (prefs.perfil == 'aprendido' and ' (con lo que aprendio de tus ediciones)' or '')
		.. ((prefs.perfil == 'comunidad' and prefs.estiloNombre) and (' (con el estilo "' .. prefs.estiloNombre .. '")') or '')
		.. (preset and (' y aplica "' .. prefs.preset .. '" encima.') or ' (sin preset).')
		.. (jpgs > 0 and ('\n' .. jpgs .. ' son JPG: en esas el balance de blancos queda como lo saco la camara.') or '')
		.. (salteadas > 0 and ('\n' .. salteadas .. ' fotos (videos u otros formatos) se saltean.') or '')
		.. '\nSe puede deshacer desde el historial.'
	if LrDialogs.confirm(NOMBRE .. ': ' .. total .. ' fotos', detalle, 'Editar', 'Cancelar') ~= 'ok' then return end

	local progreso = LrProgressScope { title = NOMBRE, functionContext = context }
	local base = LrPathUtils.child(LrPathUtils.getStandardFilePath('temp'), 'after_raw_' .. os.time())
	local editadas, sinLeer = 0, 0

	for inicio = 1, #rutas, TANDA do
		if progreso:isCanceled() then break end
		local tanda = {}
		for i = inicio, math.min(inicio + TANDA - 1, #rutas) do tanda[#tanda + 1] = rutas[i] end
		progreso:setCaption(string.format('Analizando fotos %d a %d de %d', inicio, inicio + #tanda - 1, #rutas))

		local ajustes, problema = predecirTanda(prefs, tanda, base)
		if not ajustes then
			if Cuenta.faltaSesion(problema) then
				Cuenta.pedir('Tu sesión venció. Entrá de nuevo y volvé a tocar «Editar con After RAW».', 'entrar')
			else
				LrDialogs.message(NOMBRE, problema, nil, 'critical')
			end
			break
		end

		local estado = catalogo:withWriteAccessDo(NOMBRE, function()
			for i, ruta in ipairs(tanda) do
				local a = ajustes[i]
				-- en JPG la Temperatura va de -100 a 100, no en Kelvin; y el balance del modelo esta apagado (Comun)
				if a and (esJPG[ruta] or not Comun.MODELO_PONE_BALANCE) then
					a.WhiteBalance, a.Temperature, a.Tint = nil, nil, nil
				end
				if a then
					for _, foto in ipairs(fotosDe[ruta]) do
						foto:applyDevelopSettings(a, NOMBRE)
						if preset then preset(foto) end -- el ajuste del usuario va despues del revelado
						editadas = editadas + 1
					end
				else
					sinLeer = sinLeer + #fotosDe[ruta]
				end
			end
		end, { timeout = 120 })
		if estado == 'aborted' then
			LrDialogs.message(NOMBRE, 'Lightroom no dejo escribir en el catalogo (estaba ocupado). Proba de nuevo.', nil, 'critical')
			break
		end
		progreso:setPortionComplete(math.min(inicio + TANDA - 1, #rutas), #rutas)
	end
	local cancelado = progreso:isCanceled()
	progreso:done()

	local resumen = editadas .. ' fotos editadas.'
	if cancelado then resumen = resumen .. '\nSe cancelo antes de terminar.' end
	if sinLeer > 0 then resumen = resumen .. '\n' .. sinLeer .. ' fotos no se pudieron leer.' end
	if salteadas > 0 then resumen = resumen .. '\n' .. salteadas .. ' salteadas (videos u otros formatos).' end
	LrDialogs.showBezel(editadas .. ' fotos editadas')
	if sinLeer > 0 or cancelado then LrDialogs.message(NOMBRE, resumen, nil, 'info') end
end

LrFunctionContext.postAsyncTaskWithContext(NOMBRE, editar)
