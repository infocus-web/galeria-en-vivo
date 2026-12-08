--[[ Extras de plugin > Estilo cine
Encima de la edicion que ya tiene cada foto (no toca la exposicion):
  sombras teal suaves, altas luces apenas calidas (color de sombras / altas luces),
  HSL: verdes -25 de saturacion, azules +10, naranja +5 de luminancia (piel), Blancos +8.
Lo de HSL y Blancos se SUMA a lo que ya tenia la foto. El teal de sombras se baja solo en fotos
con mucha luz de color (LED) en las sombras: lo mide cine.py.
Las fotos quedan en la coleccion "Estilo cine"; las que ya estaban ahi se saltean (para no sumar dos veces).
Todo en un solo paso del historial: un Ctrl+Z lo deshace.
Los valores estan tambien en cine.py (ESTILO): si se cambian, cambiar los dos.
]]
local LrApplication = import 'LrApplication'
local LrDialogs = import 'LrDialogs'
local LrFileUtils = import 'LrFileUtils'
local LrFunctionContext = import 'LrFunctionContext'
local LrProgressScope = import 'LrProgressScope'

local cargarPrefs = require 'Config'
local Comun = require 'Comun'
local Cuenta = require 'Cuenta'

local TITULO = 'Estilo cine'
local COLECCION = 'Estilo cine'
local ESTILO = {
	sombrasTono = 195, sombrasSat = 12, altasTono = 45, altasSat = 6,
	verdeSat = -25, azulSat = 10, naranjaLum = 5, blancos = 8,
}

local function limitar(v, lo, hi) return math.max(lo, math.min(hi, v)) end
local function sumar(ds, clave, delta)
	return limitar((ds and tonumber(ds[clave]) or 0) + delta, -100, 100)
end

local function partir(linea)
	local campos = {}
	for campo in string.gmatch(linea, '[^\t]+') do campos[#campos + 1] = campo end
	return campos
end

-- cine.py medir: { [ruta] = saturacion del teal de sombras } o nil + problema
local function medirSombras(prefs, rutas, orientacion)
	local base = Comun.temporal('estilo_cine')
	local lista, salida = base .. '_lista.txt', base .. '_salida.tsv'
	local fh = assert(io.open(lista, 'w'))
	for i, ruta in ipairs(rutas) do fh:write(i, '\t', ruta, '\t', orientacion[ruta] or '', '\n') end
	fh:close()
	local codigo, log = Comun.python(prefs, { Comun.script('cine.py'), 'medir', lista, salida })
	LrFileUtils.delete(lista)
	local fs = io.open(salida, 'r')
	if not fs then return nil, Comun.problema(log, 'cine.py terminó con código ' .. tostring(codigo)) end
	fs:read('*l')
	local res = {}
	for linea in fs:lines() do
		local c = partir(linea)
		local ruta = rutas[tonumber(c[1])]
		if ruta then res[ruta] = tonumber(c[2]) end
	end
	fs:close()
	LrFileUtils.delete(salida)
	return res
end

local function ajustes(ds, sombrasSat)
	return {
		SplitToningShadowHue = ESTILO.sombrasTono, SplitToningShadowSaturation = sombrasSat,
		SplitToningHighlightHue = ESTILO.altasTono, SplitToningHighlightSaturation = ESTILO.altasSat,
		SaturationAdjustmentGreen = sumar(ds, 'SaturationAdjustmentGreen', ESTILO.verdeSat),
		SaturationAdjustmentBlue = sumar(ds, 'SaturationAdjustmentBlue', ESTILO.azulSat),
		LuminanceAdjustmentOrange = sumar(ds, 'LuminanceAdjustmentOrange', ESTILO.naranjaLum),
		Whites2012 = sumar(ds, 'Whites2012', ESTILO.blancos),
	}
end

local function cine(context)
	LrDialogs.attachErrorDialogToFunctionContext(context)
	if not Cuenta.asegurar() then return end
	local prefs = cargarPrefs()
	local catalogo = LrApplication.activeCatalog()
	local fotos = catalogo:getTargetPhotos()

	local yaEstan = {}
	for _, col in ipairs(catalogo:getChildCollections()) do
		if col:getName() == COLECCION and not col:isSmartCollection() then
			for _, f in ipairs(col:getPhotos()) do yaEstan[f] = true end
		end
	end

	local elegidas, rutas, orientacion, vista = {}, {}, {}, {}
	local otras, repetidas = 0, 0
	for _, foto in ipairs(fotos) do
		if foto:getRawMetadata('isVideo') or not Comun.FORMATOS_EDITAR[foto:getRawMetadata('fileFormat')] then
			otras = otras + 1
		elseif yaEstan[foto] then
			repetidas = repetidas + 1
		else
			elegidas[#elegidas + 1] = foto
			local ruta = foto:getRawMetadata('path')
			if not vista[ruta] then
				vista[ruta] = true
				rutas[#rutas + 1] = ruta
				local ok, ds = pcall(function() return foto:getDevelopSettings() end)
				orientacion[ruta] = ok and ds and type(ds.orientation) == 'string' and ds.orientation or ''
			end
		end
	end
	if #elegidas == 0 then
		LrDialogs.message(TITULO, 'No hay fotos para el estilo cine'
			.. (repetidas > 0 and (' (' .. repetidas .. ' ya lo tenían).') or '.'), 'info')
		return
	end

	local progreso = LrProgressScope { title = TITULO, functionContext = context }
	progreso:setCaption('Mirando las sombras de ' .. #rutas .. ' fotos')
	progreso:setIndeterminate()
	local sat, problema = medirSombras(prefs, rutas, orientacion)
	progreso:done()
	if progreso:isCanceled() then return end

	local frenadas = 0
	if sat then
		for _, v in pairs(sat) do if v < ESTILO.sombrasSat then frenadas = frenadas + 1 end end
	end
	local texto = string.format('Aplicar el estilo cine a %d fotos.\n\n'
		.. 'Sombras teal, altas luces cálidas, verdes -25, azules +10, naranja luminancia +5, Blancos +8.\n'
		.. 'No cambia la exposición. Un Ctrl+Z lo deshace entero.', #elegidas)
	if sat then
		if frenadas > 0 then texto = texto .. string.format('\n\n%d fotos con luces LED en las sombras llevan menos teal.', frenadas) end
	else
		texto = texto .. '\n\nNo pude medir las sombras (van todas con el teal normal):\n' .. string.sub(problema or '', 1, 300)
	end
	if repetidas > 0 then texto = texto .. string.format('\n%d ya tenían el estilo cine: se saltean.', repetidas) end
	if otras > 0 then texto = texto .. string.format('\n%d videos u otros formatos se saltean.', otras) end
	if LrDialogs.confirm(TITULO, texto, 'Aplicar', 'Cancelar') ~= 'ok' then return end

	local estado = catalogo:withWriteAccessDo(TITULO, function()
		for _, foto in ipairs(elegidas) do
			local ok, ds = pcall(function() return foto:getDevelopSettings() end)
			local s = sat and sat[foto:getRawMetadata('path')] or ESTILO.sombrasSat
			foto:applyDevelopSettings(ajustes(ok and ds or nil, s), TITULO)
		end
		local col = catalogo:createCollection(COLECCION, nil, true)
		if col then col:addPhotos(elegidas) end
	end, { timeout = 300 })
	if estado == 'aborted' then
		LrDialogs.message(TITULO, 'Lightroom no dejó escribir en el catálogo (estaba ocupado). No se cambió nada; probá de nuevo.', nil, 'critical')
		return
	end
	LrDialogs.showBezel(string.format('Estilo cine en %d fotos', #elegidas))
end

LrFunctionContext.postAsyncTaskWithContext(TITULO, cine)
