--[[
Aprender de las correcciones a mano (2026-12-11). Sin que el fotografo elija nada:
  1. Al terminar "Todo en un clic" se anota lo que After RAW dejo en cada foto editada (exposicion, tono y balance),
     un archivo por catalogo en <aprendido>\correcciones\.
  2. La proxima vez que se corre en ese catalogo, antes de analizar, se compara con lo que la foto tiene ahora:
     lo que el fotografo movio a mano es su correccion. Se promedia sobre TODAS las fotos anotadas (las que no toco
     cuentan como 0), asi no se exagera por mirar solo las que corrigio.
  3. Con 20 fotos anotadas y 5 corregidas o mas, ese promedio queda guardado para el catalogo (sesgo.tsv, una linea
     por catalogo; se reescribe, no se suma dos veces). El sesgo es el promedio de los ultimos 5 catalogos, con tope.
  4. En las ediciones siguientes se suma el 70 % de ese sesgo a lo que calcula el modelo.
"Aprender de este evento" (Aprender.lua) sigue igual: reentrena el modelo con las fotos elegidas.
]]

local LrDate = import 'LrDate'
local LrFileUtils = import 'LrFileUtils'
local LrPathUtils = import 'LrPathUtils'
local LrTasks = import 'LrTasks'

local Comun = require 'Comun'

local Correcciones = {}

local CLAVES = { 'Exposure2012', 'Contrast2012', 'Highlights2012', 'Shadows2012', 'Whites2012', 'Blacks2012',
	'Temperature', 'Tint' }
local BALANCE = { Temperature = true, Tint = true }
local UMBRAL = { Exposure2012 = 0.1, Temperature = 100, Tint = 3 } -- el resto: 5
local TOPE = { Exposure2012 = 0.5, Temperature = 400, Tint = 10 } -- el resto: 20
local MIN_FOTOS, MIN_CORREGIDAS, CATALOGOS, PESO = 20, 5, 5, 0.7
local NOMBRES = { Exposure2012 = 'Exposición', Contrast2012 = 'Contraste', Highlights2012 = 'Altas luces',
	Shadows2012 = 'Sombras', Whites2012 = 'Blancos', Blacks2012 = 'Negros', Temperature = 'Temperatura', Tint = 'Tinte' }

local function carpeta()
	local c = LrPathUtils.child(Comun.carpetaAprendido(), 'correcciones')
	if not LrFileUtils.exists(c) then LrFileUtils.createAllDirectories(c) end
	return c
end

local function claveCatalogo(catalogo)
	local ruta = catalogo:getPath() or 'catalogo'
	return (string.sub(ruta:gsub('[^%w]', '_'), -90))
end

local function archivoRegistro(catalogo)
	return LrPathUtils.child(carpeta(), claveCatalogo(catalogo) .. '.tsv')
end

local function num(v)
	if v == nil or v == '-' then return nil end
	return tonumber((tostring(v):gsub(',', '.')))
end

local function txt(v)
	if type(v) ~= 'number' then return '-' end
	return (string.format('%.4f', v):gsub(',', '.'))
end

local function partir(linea)
	local t = {}
	for c in string.gmatch(linea, '[^\t]+') do t[#t + 1] = c end
	return t
end

local function leerRegistro(catalogo)
	local reg = {}
	local fh = io.open(archivoRegistro(catalogo), 'r')
	if not fh then return reg end
	for linea in fh:lines() do
		local c = partir((linea:gsub('\r', '')))
		if #c >= #CLAVES + 1 then
			local v = {}
			for i, k in ipairs(CLAVES) do v[k] = num(c[i + 1]) end
			reg[c[1]] = v
		end
	end
	fh:close()
	return reg
end

-- lo que After RAW dejo en cada foto de este catalogo: { [uuid] = { Temperature = .., Tint = .., ... } }
-- (lo usa CopiarBalance para saber cuanto corrio el fotografo el balance de una foto)
function Correcciones.anotado(catalogo) return leerRegistro(catalogo) end

-- anota lo que quedo en cada foto (llamar fuera de withWriteAccessDo: ahi getDevelopSettings falla)
function Correcciones.registrar(catalogo, fotos, esJPG)
	local reg = leerRegistro(catalogo)
	for _, foto in ipairs(fotos) do
		-- 2026-12-16: con pcall comun getDevelopSettings falla siempre (cede el control) y el registro quedaba
		-- vacio en todos los catalogos: nunca se aprendio nada. LrTasks.pcall, como en balancePorPiel.
		local okU, uuid = LrTasks.pcall(function() return foto:getRawMetadata('uuid') end)
		local okD, ds = LrTasks.pcall(function() return foto:getDevelopSettings() end)
		if okU and uuid and okD and type(ds) == 'table' then
			local v = {}
			for _, k in ipairs(CLAVES) do
				if not (BALANCE[k] and esJPG and esJPG[foto]) then v[k] = tonumber(ds[k]) end
			end
			reg[uuid] = v
		end
	end
	local fh = io.open(archivoRegistro(catalogo), 'w')
	if not fh then return 0 end
	local n = 0
	for uuid, v in pairs(reg) do
		local campos = { uuid }
		for _, k in ipairs(CLAVES) do campos[#campos + 1] = txt(v[k]) end
		fh:write(table.concat(campos, '\t'), '\n')
		n = n + 1
	end
	fh:close()
	return n
end

local function archivoSesgo() return LrPathUtils.child(carpeta(), 'sesgo.tsv') end

local function leerSesgos()
	local filas = {}
	local fh = io.open(archivoSesgo(), 'r')
	if not fh then return filas end
	for linea in fh:lines() do
		local c = partir((linea:gsub('\r', '')))
		if #c >= 4 then
			local f = { catalogo = c[1], fecha = tonumber(c[2]) or 0, n = tonumber(c[3]) or 0, corregidas = tonumber(c[4]) or 0, medias = {} }
			for i, k in ipairs(CLAVES) do f.medias[k] = num(c[4 + i]) end
			filas[#filas + 1] = f
		end
	end
	fh:close()
	return filas
end

-- compara lo anotado con lo que las fotos tienen ahora. Devuelve { n, corregidas, guardado }
function Correcciones.revisar(catalogo)
	local reg = leerRegistro(catalogo)
	local n, corregidas, suma = 0, 0, {}
	for _, k in ipairs(CLAVES) do suma[k] = { 0, 0 } end
	for uuid, antes in pairs(reg) do
		local foto = catalogo:findPhotoByUuid(uuid)
		local okD, ds = false, nil
		if foto then okD, ds = LrTasks.pcall(function() return foto:getDevelopSettings() end) end
		if okD and type(ds) == 'table' then
			n = n + 1
			local tocada = false
			for _, k in ipairs(CLAVES) do
				local a, b = antes[k], tonumber(ds[k])
				-- 1.19: valores fuera de escala (el 1500 K / -150 de las fotos verdes) o saltos enormes no son
				-- una correccion del fotografo: no se aprenden
				local raro = a and b and k == 'Temperature' and (a < 2500 or b < 2500 or a > 12000 or b > 12000)
					or a and b and k == 'Tint' and (math.abs(a) > 40 or math.abs(b) > 40)
				if a and b and not raro and math.abs(b - a) > 3 * (TOPE[k] or 20) then raro = true end
				if a and b and not raro and not (BALANCE[k] and ds.ConvertToGrayscale) then
					local d = b - a
					if math.abs(d) >= (UMBRAL[k] or 5) then tocada = true else d = 0 end
					suma[k][1], suma[k][2] = suma[k][1] + d, suma[k][2] + 1
				end
			end
			if tocada then corregidas = corregidas + 1 end
		end
	end
	local res = { n = n, corregidas = corregidas, guardado = false }
	if n < MIN_FOTOS or corregidas < MIN_CORREGIDAS then return res end
	-- 1.19: si cambio casi todo, no son correcciones a mano: deshiciste la corrida (Ctrl+Z) o aplicaste otro ajuste
	-- a todas. No se aprende nada y se olvida lo anotado (el registro nuevo se escribe al terminar esta corrida).
	if corregidas > n * 0.6 then
		LrFileUtils.delete(archivoRegistro(catalogo))
		res.descartado = true
		return res
	end
	local clave = claveCatalogo(catalogo)
	local filas = {}
	for _, f in ipairs(leerSesgos()) do if f.catalogo ~= clave then filas[#filas + 1] = f end end
	local medias = {}
	for _, k in ipairs(CLAVES) do
		if suma[k][2] >= MIN_FOTOS then medias[k] = suma[k][1] / suma[k][2] end
	end
	filas[#filas + 1] = { catalogo = clave, fecha = LrDate.currentTime(), n = n, corregidas = corregidas, medias = medias }
	local fh = io.open(archivoSesgo(), 'w')
	if fh then
		for _, f in ipairs(filas) do
			local campos = { f.catalogo, string.format('%d', f.fecha), tostring(f.n), tostring(f.corregidas) }
			for _, k in ipairs(CLAVES) do campos[#campos + 1] = txt(f.medias[k]) end
			fh:write(table.concat(campos, '\t'), '\n')
		end
		fh:close()
		res.guardado = true
	end
	return res
end

-- el sesgo a sumar (promedio de los ultimos catalogos, con tope) y un texto para el resumen; nil si no hay
function Correcciones.sesgo()
	local filas = leerSesgos()
	if #filas == 0 then return nil, nil end
	table.sort(filas, function(x, y) return x.fecha > y.fecha end)
	local s, partes, nCat, nCorr = {}, {}, 0, 0
	for i = 1, math.min(CATALOGOS, #filas) do
		nCat, nCorr = nCat + 1, nCorr + filas[i].corregidas
		for _, k in ipairs(CLAVES) do
			local v = filas[i].medias[k]
			if v then s[k] = s[k] or { 0, 0 }; s[k][1], s[k][2] = s[k][1] + v, s[k][2] + 1 end
		end
	end
	local sesgo = {}
	for _, k in ipairs(CLAVES) do
		if s[k] then
			local tope = TOPE[k] or 20
			local v = math.max(-tope, math.min(tope, s[k][1] / s[k][2])) * PESO
			if math.abs(v) >= (UMBRAL[k] or 5) / 4 then
				sesgo[k] = v
				local f = k == 'Exposure2012' and '%+.2f EV' or (k == 'Temperature' and '%+.0f K' or '%+.0f')
				partes[#partes + 1] = NOMBRES[k] .. ' ' .. string.format(f, v):gsub(',', '.')
			end
		end
	end
	if #partes == 0 then return nil, nil end
	return sesgo, string.format('Lo que aprendí de tus correcciones a mano (%d fotos corregidas en %d %s): %s.',
		nCorr, nCat, nCat == 1 and 'evento' or 'eventos', table.concat(partes, ', '))
end

-- suma el sesgo a los ajustes calculados (solo lo que el modelo puso; en JPG no toca el balance)
function Correcciones.aplicar(a, sesgo, esJPG)
	if not sesgo or type(a) ~= 'table' then return a end
	for k, v in pairs(sesgo) do
		if a[k] ~= nil and tonumber(a[k]) and not (BALANCE[k] and esJPG) then a[k] = tonumber(a[k]) + v end
	end
	return a
end

return Correcciones
