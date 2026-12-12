--[[ Estilo cine como "Ajuste final" de Todo en un clic (y de la ventana en modo noche).
Mismos valores y la misma cuenta que EstiloCine.lua (el comando suelto de antes, que ya no esta en el menu):
  sombras teal suaves, altas luces apenas calidas, HSL verdes -25 / azules +10 / naranja luminancia +5, Blancos +8.
Lo de HSL y Blancos se SUMA a lo que tiene la foto; el teal de sombras se baja en fotos con LED (cine.py medir).
Las fotos van a la coleccion "Estilo cine"; las que ya estaban ahi no lo reciben de nuevo (para no sumar dos veces).
Si se cambian los valores, cambiarlos tambien en EstiloCine.lua y en cine.py (ESTILO).
]]
local LrFileUtils = import 'LrFileUtils'

local Comun = require 'Comun'

local M = {}
M.VALOR = Comun.AJUSTE_CINE
M.COLECCION = 'Estilo cine'
M.ESTILO = {
	sombrasTono = 195, sombrasSat = 12, altasTono = 45, altasSat = 6,
	verdeSat = -25, azulSat = 10, naranjaLum = 5, blancos = 8,
}
local ESTILO = M.ESTILO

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
function M.medirSombras(prefs, rutas, orientacion)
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

-- ds: los ajustes que tiene la foto (o los que va a tener despues del revelado); sombrasSat: lo que midio cine.py
function M.ajustes(ds, sombrasSat)
	return {
		SplitToningShadowHue = ESTILO.sombrasTono, SplitToningShadowSaturation = sombrasSat or ESTILO.sombrasSat,
		SplitToningHighlightHue = ESTILO.altasTono, SplitToningHighlightSaturation = ESTILO.altasSat,
		SaturationAdjustmentGreen = sumar(ds, 'SaturationAdjustmentGreen', ESTILO.verdeSat),
		SaturationAdjustmentBlue = sumar(ds, 'SaturationAdjustmentBlue', ESTILO.azulSat),
		LuminanceAdjustmentOrange = sumar(ds, 'LuminanceAdjustmentOrange', ESTILO.naranjaLum),
		Whites2012 = sumar(ds, 'Whites2012', ESTILO.blancos),
	}
end

-- fotos que ya estan en la coleccion "Estilo cine": { [foto] = true }
function M.yaTienen(catalogo)
	local yaEstan = {}
	for _, col in ipairs(catalogo:getChildCollections()) do
		if col:getName() == M.COLECCION and not col:isSmartCollection() then
			for _, f in ipairs(col:getPhotos()) do yaEstan[f] = true end
		end
	end
	return yaEstan
end

return M
