--[[ "La imagen dentro de la imagen" para Todo en un clic (paso 5).
Misma logica que el plugin ImagenDentroDeImagen (D:\PROYECTOS\imagen-dentro-de-imagen\...\Rescatar.lua):
rescatar.py busca en las fotos rechazadas caras nitidas aunque el sujeto principal este fuera de foco y
devuelve un recorte 3:2 por cara. 1 cara: la original se recorta y se le saca el rechazo. 2 o mas: la
original va a la mas nitida y cada otra cara es una copia virtual "Rescate 2", "Rescate 3".
]]
local LrApplicationView = import 'LrApplicationView'
local LrFileUtils = import 'LrFileUtils'
local LrPathUtils = import 'LrPathUtils'
local LrTasks = import 'LrTasks'

local Comun = require 'Comun'

local Rescate = {}
Rescate.COLECCION = 'After RAW - Imagen dentro de la imagen'
-- nitidez minima de la cara (percentil) segun la "Exigencia" del deslizador; 3 = lo del plugin suelto
Rescate.NITIDA = { 0.30, 0.35, 0.40, 0.47, 0.55 }

-- rescatar.py: dentro de este plugin (instalado con el zip) o en el proyecto hermano imagen-dentro-de-imagen
function Rescate.script()
	local proyecto = LrPathUtils.child(LrPathUtils.parent(LrPathUtils.parent(_PLUGIN.path)), 'imagen-dentro-de-imagen')
	for _, c in ipairs { LrPathUtils.child(_PLUGIN.path, 'rescatar.py'), LrPathUtils.child(proyecto, 'rescatar.py') } do
		if LrFileUtils.exists(c) then return c end
	end
	return nil
end

local function partir(linea)
	local campos = {}
	for campo in string.gmatch(linea .. '\t', '([^\t]*)\t') do campos[#campos + 1] = campo end
	return campos
end

-- corre rescatar.py sobre una tanda de rutas; devuelve { [indice] = { {CropLeft..., ev}, ... } } (la primera
-- es la cara mas nitida) o nil + problema
function Rescate.analizar(python, script, rutas, orient, nitida)
	local base = Comun.temporal('imagen_en_imagen')
	local lista, salida = base .. '_lista.txt', base .. '_salida.tsv'
	local fh = assert(io.open(lista, 'w'))
	for i, ruta in ipairs(rutas) do fh:write(i, '\t', ruta, '\t', orient[ruta] or '', '\n') end
	fh:close()
	LrFileUtils.delete(salida)
	local codigo, log = Comun.python({ python = python }, { script, 'buscar', lista, salida, nitida and string.format('%.2f', nitida) or nil })
	LrFileUtils.delete(lista)
	local fs = io.open(salida, 'r')
	if not fs then return nil, Comun.problema(log, 'rescatar.py terminó con código ' .. tostring(codigo)) end
	fs:read('*l')
	local res = {}
	for linea in fs:lines() do
		local c = partir(linea)
		local n, cara = tonumber(c[1]), tonumber(c[2])
		-- fotos que rescatar.py no pudo mirar (cuentan para avisar si fallaron todas)
		if n and cara == 0 and (c[9] or ''):find('^error') then
			Rescate.errores.n = Rescate.errores.n + 1
			Rescate.errores.ultimo = c[9]
		end
		if n and cara and cara > 0 and tonumber(c[3]) then
			res[n] = res[n] or {}
			table.insert(res[n], { CropLeft = tonumber(c[3]), CropTop = tonumber(c[4]),
				CropRight = tonumber(c[5]), CropBottom = tonumber(c[6]), ev = tonumber(c[7]) or 0, nitidez = tonumber(c[8]) })
		end
	end
	fs:close()
	LrFileUtils.delete(salida)
	return res
end

-- ajustes de recorte (y exposicion: base + ev, nunca la baja) para una cara
function Rescate.ajustes(r, base)
	local a = { CropLeft = r.CropLeft, CropTop = r.CropTop, CropRight = r.CropRight, CropBottom = r.CropBottom,
		CropAngle = 0, CropConstrainAspectRatio = true }
	if r.ev and r.ev > 0 and base then a.Exposure2012 = math.min(5, base + r.ev) end
	return a
end

-- createVirtualCopies a veces crea la copia pero no la devuelve (2026-12-08); Lightroom la deja elegida
local function esCopiaDe(c, foto)
	if not c or c == foto or not c:getRawMetadata('isVirtualCopy') then return false end
	local m = c:getRawMetadata('masterPhoto')
	return m and m.localIdentifier == foto.localIdentifier
end

-- fotos que rescatar.py no pudo leer en la ultima busqueda (se reinicia con Rescate.errores = { n = 0 })
Rescate.errores = { n = 0 }

Rescate.ultimoError = nil
function Rescate.copiaVirtual(catalogo, foto, nombre)
	catalogo:setSelectedPhotos(foto, { foto })
	local ok, copias = pcall(function() return catalogo:createVirtualCopies(nombre) end)
	if not ok then Rescate.ultimoError = tostring(copias) end
	if ok and type(copias) == 'table' then
		if copias[1] then return copias[1] end
		if copias.localIdentifier then return copias end
	end
	for _ = 1, 25 do
		local c = catalogo:getTargetPhoto()
		if esCopiaDe(c, foto) then return c end
		LrTasks.sleep(0.2)
	end
	return nil
end

-- createVirtualCopies anda bien en la cuadricula de Biblioteca
function Rescate.prepararVista()
	LrApplicationView.switchToModule('library')
	pcall(function() LrApplicationView.gridView() end)
end

return Rescate
