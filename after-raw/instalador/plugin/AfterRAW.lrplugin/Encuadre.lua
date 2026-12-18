--[[ Encuadrar automaticamente y Blanco y negro para repetidas
Las dos usan encuadre.py (en el plugin o en la carpeta que lo contiene):
  encuadrar: endereza y ajusta el recorte a las personas (regla de tercios, mismo formato de la foto).
             Saltea fotos que ya tienen un recorte o Upright, para no pisar lo que hiciste a mano.
  byn:       en cada tanda de fotos casi iguales, de cada 3 pasa una a blanco y negro (nunca la mas
             nitida). Saltea las rechazadas.
Todo queda en el historial (Ctrl+Z) y en una coleccion para revisarlo.
]]
local LrApplication = import 'LrApplication'
local LrDialogs = import 'LrDialogs'
local LrFileUtils = import 'LrFileUtils'
local LrPathUtils = import 'LrPathUtils'
local LrProgressScope = import 'LrProgressScope'

local cargarPrefs = require 'Config'
local Comun = require 'Comun'
local Cuenta = require 'Cuenta'

local Encuadre = {}
local SCRIPT = Comun.script('encuadre.py')
local FORMATOS = Comun.FORMATOS_EDITAR
local TANDA = 80

local function partir(linea)
	local campos = {}
	for campo in string.gmatch(linea, '[^\t]+') do campos[#campos + 1] = campo end
	return campos
end

-- fotos elegidas que se pueden analizar, agrupadas por archivo (las copias virtuales comparten archivo)
local function juntarFotos(fotos, soloOriginales)
	local rutas, fotosDe, datos, salteadas = {}, {}, {}, 0
	for _, foto in ipairs(fotos) do
		local ok = FORMATOS[foto:getRawMetadata('fileFormat')] and not foto:getRawMetadata('isVideo')
		if ok and soloOriginales and foto:getRawMetadata('isVirtualCopy') then ok = false end
		if ok then
			local ruta = foto:getRawMetadata('path')
			if not fotosDe[ruta] then
				fotosDe[ruta] = {}
				rutas[#rutas + 1] = ruta
				local orientacion = ''
				local okDs, ds = pcall(function() return foto:getDevelopSettings() end)
				if okDs and ds and type(ds.orientation) == 'string' then orientacion = ds.orientation end
				local hora = foto:getRawMetadata('dateTimeOriginal') or foto:getRawMetadata('dateTime')
				datos[ruta] = { orientacion = orientacion, hora = hora and string.format('%.1f', hora) or '',
					bandera = tostring(foto:getRawMetadata('pickStatus') or 0), ds = okDs and ds or nil }
			end
			table.insert(fotosDe[ruta], foto)
		else
			salteadas = salteadas + 1
		end
	end
	return rutas, fotosDe, datos, salteadas
end

-- corre encuadre.py sobre rutas; devuelve { [indice] = {campos...} } o nil + problema
local function correr(prefs, modo, rutas, datos)
	local base = Comun.temporal('encuadre_' .. modo)
	local lista, salida = base .. '_lista.txt', base .. '_salida.tsv'
	local fh = assert(io.open(lista, 'w'))
	for i, ruta in ipairs(rutas) do
		local d = datos[ruta]
		fh:write(i, '\t', ruta, '\t', d.orientacion, '\t', d.hora, '\t', d.bandera, '\t', d.gesto or '', '\n')
	end
	fh:close()
	local codigo, log = Comun.python(prefs, { SCRIPT, modo, lista, salida })
	local fs = io.open(salida, 'r')
	if not fs then
		LrFileUtils.delete(lista)
		return nil, Comun.problema(log, 'encuadre.py termino con codigo ' .. tostring(codigo))
	end
	local columnas = partir(fs:read('*l') or '')
	local resultado = {}
	for linea in fs:lines() do
		local campos = partir(linea)
		local fila = {}
		for c = 2, #columnas do fila[columnas[c]] = tonumber(campos[c]) or campos[c] end
		resultado[tonumber(campos[1])] = fila
	end
	fs:close()
	LrFileUtils.delete(lista)
	LrFileUtils.delete(salida)
	return resultado
end

-- Blanco y negro como lo termina Pablo: su preset "Blanco y Negro Boda" (gris neutro, sin el sepia del preset de
-- color) y despues su tono, que depende de cuan oscura era la foto. Sus dos ediciones a mano (Eilyn, 2026-12-07):
--   002_3743, de noche con flash (el plugin le habia dado Exposicion +2,05): -0,31 EV, Blancos +39, Negros -5
--   002_3820, letras LOVE iluminadas (el plugin le habia dado -0,07):          -1,10 EV, Blancos +8,  Negros -35
-- Entre esas dos se interpola segun la exposicion que tenia la foto; fuera de ese rango se usa la mas cercana.
-- El preset trae Tono automatico: se apaga, si no Lightroom recalcula la exposicion y quema las fotos claras.
local PRESET_BYN = 'Blanco y Negro Boda'
local OSCURA = { ev = 2.05, dEv = -0.31, Contrast2012 = 52, Highlights2012 = -94, Shadows2012 = 4, Whites2012 = 39, Blacks2012 = -5 }
local CLARA = { ev = -0.07, dEv = -1.10, Contrast2012 = 46, Highlights2012 = -84, Shadows2012 = -2, Whites2012 = 8, Blacks2012 = -35 }
local CANTIDAD_PERFIL = 2 -- 200%
-- 2026-12-07: Pablo prefiere el Tono automatico de Lightroom en el B&N (con el tono interpolado de arriba su foto
-- de las letras AYLU quedo muy oscura). En false vuelve al tono interpolado entre sus dos ediciones.
local TONO_AUTOMATICO = true

local function buscarPreset(nombre)
	for _, carpeta in ipairs(LrApplication.developPresetFolders()) do
		for _, preset in ipairs(carpeta:getDevelopPresets()) do
			if preset:getName() == nombre then return preset end
		end
	end
	return nil
end

local function exposicionValida(v)
	v = tonumber(v)
	if v and v >= -5 and v <= 5 then return v end
	return nil -- -999999 = sin valor (tono automatico, p. ej. si ya se le aplico el preset de B&N)
end

-- Si una foto ya no tiene exposicion propia (quedo en tono automatico), se recalcula la del plugin con
-- predecir.py, para partir del mismo punto que una foto recien editada con Editar como JANOS.
local function completarExposiciones(prefs, fotos, expo)
	local faltan = {}
	for _, foto in ipairs(fotos) do
		if not expo[foto] then faltan[#faltan + 1] = foto end
	end
	if #faltan == 0 then return end
	local base = Comun.temporal('byn_expo')
	local lista, salida = base .. '_lista.txt', base .. '_salida.tsv'
	local fh = assert(io.open(lista, 'w'))
	for i, foto in ipairs(faltan) do fh:write(i, '\t', foto:getRawMetadata('path'), '\n') end
	fh:close()
	LrFileUtils.delete(salida)
	Comun.python(prefs, { Comun.script('predecir.py'), lista, salida, '--perfil', Comun.perfilArg(prefs),
		'--aprendido', Comun.carpetaAprendido() })
	local fs = io.open(salida, 'r')
	if fs then
		local columnas = partir(fs:read('*l') or '')
		for linea in fs:lines() do
			local campos = partir(linea)
			for c = 2, #columnas do
				if columnas[c] == 'Exposure2012' then
					local foto = faltan[tonumber(campos[1])]
					if foto then expo[foto] = exposicionValida(campos[c]) end
				end
			end
		end
		fs:close()
	end
	LrFileUtils.delete(lista)
	LrFileUtils.delete(salida)
end

local function ajustesByN(foto, exp)
	local a = { ConvertToGrayscale = true,
		-- sin tonos de color (el preset de color deja un sepia en las sombras)
		SplitToningShadowSaturation = 0, SplitToningHighlightSaturation = 0,
		ColorGradeShadowSat = 0, ColorGradeMidtoneSat = 0, ColorGradeHighlightSat = 0, ColorGradeGlobalSat = 0 }
	if TONO_AUTOMATICO then
		a.AutoTone = true -- Lightroom calcula Exposicion, Contraste, Altas luces, Sombras, Blancos y Negros
	else
		exp = exp or 0.5 -- solo si no se pudo calcular: una exposicion intermedia
		local t = math.max(0, math.min(1, (exp - CLARA.ev) / (OSCURA.ev - CLARA.ev))) -- 0 = como 3820, 1 = como 3743
		local function mezcla(k) return CLARA[k] + (OSCURA[k] - CLARA[k]) * t end
		a.AutoTone = false
		a.Exposure2012 = math.floor((exp + mezcla('dEv')) * 100 + 0.5) / 100
		for _, k in ipairs({ 'Contrast2012', 'Highlights2012', 'Shadows2012', 'Whites2012', 'Blacks2012' }) do
			a[k] = math.floor(mezcla(k) + 0.5)
		end
	end
	-- en JPG el balance es relativo: +43 calienta y aclara la piel en el gris (en RAW manda el preset, 7000 K)
	if foto:getRawMetadata('fileFormat') == 'JPG' then
		a.IncrementalTemperature = 43
		a.IncrementalTint = -100
	end
	return a
end

local function coleccion(catalogo, nombre)
	return catalogo:createCollection(nombre, nil, true) -- true: si ya existe, la devuelve
end

-- ya tiene un recorte, enderezado o Upright hecho (a mano o por otra herramienta)
-- lo que se aplica de una fila de encuadre.py recortar: el recorte, o (fotos con verticales que se juntan,
-- 2026-12-11) el Upright "Vertical" de Lightroom (4), que rehace solo el recorte
local function ajustesRecorte(r)
	if tonumber(r.upright) == 4 then return { PerspectiveUpright = 4 } end
	return { CropLeft = r.CropLeft, CropTop = r.CropTop, CropRight = r.CropRight,
		CropBottom = r.CropBottom, CropAngle = r.CropAngle, CropConstrainAspectRatio = true }
end

local function yaRecortada(ds)
	if not ds then return false end
	local function n(v, d) return tonumber(v) or d end
	if math.abs(n(ds.CropAngle, 0)) > 0.01 then return true end
	if n(ds.CropLeft, 0) > 0.001 or n(ds.CropTop, 0) > 0.001 then return true end
	if n(ds.CropRight, 1) < 0.999 or n(ds.CropBottom, 1) < 0.999 then return true end
	if n(ds.PerspectiveUpright, 0) ~= 0 then return true end
	return false
end

function Encuadre.encuadrar(context)
	LrDialogs.attachErrorDialogToFunctionContext(context)
	if not Cuenta.asegurar() then return end
	local prefs = cargarPrefs()
	local catalogo = LrApplication.activeCatalog()
	local rutas, fotosDe, datos, salteadas = juntarFotos(catalogo:getTargetPhotos(), false)

	-- no pisar recortes que ya existen
	local libres, conRecorte = {}, 0
	for _, ruta in ipairs(rutas) do
		if yaRecortada(datos[ruta].ds) then conRecorte = conRecorte + #fotosDe[ruta] else libres[#libres + 1] = ruta end
	end
	if #libres == 0 then
		LrDialogs.message('Encuadrar automáticamente', conRecorte > 0
			and 'Todas las fotos elegidas ya tienen un recorte; no toqué nada.'
			or 'Ninguna de las fotos seleccionadas es RAW o JPG.', 'info')
		return
	end

	local progreso = LrProgressScope { title = 'Encuadrar automáticamente', functionContext = context }
	local propuestas = {} -- ruta -> ajustes
	local cuantas, enderezar = 0, 0
	for inicio = 1, #libres, TANDA do
		if progreso:isCanceled() then break end
		local tanda = {}
		for i = inicio, math.min(inicio + TANDA - 1, #libres) do tanda[#tanda + 1] = libres[i] end
		progreso:setCaption(string.format('Mirando fotos %d a %d de %d', inicio, inicio + #tanda - 1, #libres))
		local res, problema = correr(prefs, 'recortar', tanda, datos)
		if not res then
			progreso:done()
			LrDialogs.message('Encuadrar automáticamente', problema, nil, 'critical')
			return
		end
		for i, ruta in ipairs(tanda) do
			local r = res[i]
			if r and r.CropLeft then
				propuestas[ruta] = ajustesRecorte(r)
				cuantas = cuantas + 1
				if math.abs(tonumber(r.CropAngle) or 0) > 0 or tonumber(r.upright) == 4 then enderezar = enderezar + 1 end
			end
		end
		progreso:setPortionComplete(math.min(inicio + TANDA - 1, #libres), #libres)
	end
	if progreso:isCanceled() then progreso:done(); return end
	progreso:done()

	if cuantas == 0 then
		LrDialogs.message('Encuadrar automáticamente', 'Miré ' .. #libres .. ' fotos y ninguna necesita enderezarse ni encuadrarse.', 'info')
		return
	end
	local detalle = string.format('De %d fotos, %d mejoran con un recorte (%d además se enderezan).', #libres, cuantas, enderezar)
		.. (conRecorte > 0 and ('\n' .. conRecorte .. ' ya tenían recorte y no se tocan.') or '')
		.. '\nQuedan en la colección "Encuadre automático". Se deshace con Ctrl+Z o con R > Restablecer.'
	if LrDialogs.confirm('Encuadrar ' .. cuantas .. ' fotos', detalle, 'Encuadrar', 'Cancelar') ~= 'ok' then return end

	local aplicadas = 0
	catalogo:withWriteAccessDo('Encuadrar automáticamente', function()
		local col = coleccion(catalogo, 'Encuadre automático')
		local lista = {}
		for ruta, ajustes in pairs(propuestas) do
			for _, foto in ipairs(fotosDe[ruta]) do
				foto:applyDevelopSettings(ajustes, 'Encuadre automático')
				lista[#lista + 1] = foto
				aplicadas = aplicadas + 1
			end
		end
		if col then col:addPhotos(lista) end
	end, { timeout = 120 })
	LrDialogs.showBezel(aplicadas .. ' fotos encuadradas')
end

function Encuadre.blancoYNegro(context)
	LrDialogs.attachErrorDialogToFunctionContext(context)
	if not Cuenta.asegurar() then return end
	local prefs = cargarPrefs()
	local catalogo = LrApplication.activeCatalog()
	local rutas, fotosDe, datos = juntarFotos(catalogo:getTargetPhotos(), true)
	if #rutas < 3 then
		LrDialogs.message('Blanco y negro para repetidas', 'Elegí las fotos del evento (al menos 3) y volvé a probar.', 'info')
		return
	end
	local progreso = LrProgressScope { title = 'Blanco y negro para repetidas', functionContext = context }
	progreso:setCaption('Buscando fotos repetidas entre ' .. #rutas .. ' (puede tardar un par de minutos)')
	progreso:setIndeterminate()
	local res, problema = correr(prefs, 'byn', rutas, datos)
	progreso:done()
	if not res then
		LrDialogs.message('Blanco y negro para repetidas', problema, nil, 'critical')
		return
	end
	local elegidas, grupos = {}, {}
	for i, fila in pairs(res) do
		if tonumber(fila.mejor) == 0 then -- 1: la mejor (estrellas de Todo en un clic); 2: el resto de la tanda
			elegidas[#elegidas + 1] = fotosDe[rutas[i]][1]
			grupos[fila.grupo] = true
		end
	end
	local nGrupos = 0
	for _ in pairs(grupos) do nGrupos = nGrupos + 1 end
	if #elegidas == 0 then
		LrDialogs.message('Blanco y negro para repetidas', 'No encontré 3 o más fotos casi iguales seguidas.', 'info')
		return
	end
	local detalle = string.format('Encontré %d tandas de fotos casi iguales. De cada 3 paso una a blanco y negro '
		.. '(nunca la más nítida): %d fotos.\nQuedan en la colección "Blanco y negro (repetidas)". '
		.. 'Usa tu preset "' .. PRESET_BYN .. '" y el tono automático de Lightroom. Se deshace con Ctrl+Z o desde el historial.', nGrupos, #elegidas)
	local preset = buscarPreset(PRESET_BYN)
	if not preset then
		detalle = detalle .. '\n(No encontré tu preset "' .. PRESET_BYN .. '": uso el blanco y negro de Lightroom con tono automático.)'
	end
	if LrDialogs.confirm('Pasar ' .. #elegidas .. ' fotos a blanco y negro', detalle, 'Pasar a B&N', 'Cancelar') ~= 'ok' then return end
	-- la exposicion que ya tenia cada foto (la del plugin o la tuya); si quedo en automatico, se recalcula
	local expo = {}
	for _, foto in ipairs(elegidas) do
		local ok, ds = pcall(function() return foto:getDevelopSettings() end)
		expo[foto] = ok and ds and exposicionValida(ds.Exposure2012) or nil
	end
	local progreso = LrProgressScope { title = 'Blanco y negro para repetidas', functionContext = context }
	progreso:setCaption('Calculando la exposición de partida')
	progreso:setIndeterminate()
	if not TONO_AUTOMATICO then completarExposiciones(prefs, elegidas, expo) end
	progreso:done()
	catalogo:withWriteAccessDo('Blanco y negro para repetidas', function()
		local col = coleccion(catalogo, 'Blanco y negro (repetidas)')
		for _, foto in ipairs(elegidas) do
			Encuadre.aplicarByN(foto, preset, expo[foto])
		end
		if col then col:addPhotos(elegidas) end
	end, { timeout = 120 })
	LrDialogs.showBezel(#elegidas .. ' fotos en blanco y negro')
end

-- Pasa una foto a blanco y negro como lo termina Pablo (preset + tono segun la exposicion de partida).
-- Va dentro de withWriteAccessDo. La usan "Blanco y negro para repetidas" y "Todo en un clic".
function Encuadre.aplicarByN(foto, preset, exp)
	if preset then foto:applyDevelopPreset(preset, _PLUGIN) end
	local a = ajustesByN(foto, exp)
	-- el perfil B&W 01 ("B y N 01") que trae el preset, con Cantidad 200 como lo usa Pablo
	local ok, ds = pcall(function() return foto:getDevelopSettings() end)
	if ok and ds and type(ds.Look) == 'table' then
		local look = {}
		for k, v in pairs(ds.Look) do look[k] = v end
		look.Amount = CANTIDAD_PERFIL
		a.Look = look
	end
	local bien = pcall(function() foto:applyDevelopSettings(a, 'Blanco y negro (repetidas)') end)
	if not bien then -- si esta version de Lightroom no acepta el perfil por aca, el resto igual
		a.Look = nil
		foto:applyDevelopSettings(a, 'Blanco y negro (repetidas)')
	end
end

-- piezas que reusa "Todo en un clic" (TodoEnUnClic.lua), para no duplicar la logica
Encuadre.interno = {
	correr = correr, yaRecortada = yaRecortada, ajustesRecorte = ajustesRecorte, buscarPreset = buscarPreset, coleccion = coleccion,
	exposicionValida = exposicionValida, PRESET_BYN = PRESET_BYN,
}

return Encuadre
