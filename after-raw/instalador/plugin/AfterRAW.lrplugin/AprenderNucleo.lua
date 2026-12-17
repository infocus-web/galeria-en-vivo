--[[ Nucleo de "Aprender de este evento" (2026-12-11): lo usan el comando del menu (Aprender.lua, con las fotos
seleccionadas) y la ventana noche (Puente.lua: las seleccionadas o las de la coleccion "After RAW - Para aprender").
Lee los ajustes finales de cada foto, se los pasa a aprender.py (agregar) y reentrena (entrenar).
]]
local LrApplication = import 'LrApplication'
local LrFileUtils = import 'LrFileUtils'
local LrPathUtils = import 'LrPathUtils'

local Comun = require 'Comun'

local N = {}

N.COLECCION = 'After RAW - Para aprender'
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
N.texto = texto

-- la carpeta donde estan la mayoria de las fotos: nombre propuesto para el evento
function N.carpetaMasComun(fotos)
	local cuenta, mejor, maximo = {}, nil, 0
	for _, foto in ipairs(fotos) do
		local carpeta = LrPathUtils.leafName(LrPathUtils.parent(foto:getRawMetadata('path')))
		cuenta[carpeta] = (cuenta[carpeta] or 0) + 1
		if cuenta[carpeta] > maximo then mejor, maximo = carpeta, cuenta[carpeta] end
	end
	return mejor or 'Evento'
end

-- solo RAW/JPG originales (sin videos ni copias virtuales)
function N.filtrar(lista)
	local fotos, salteadas = {}, 0
	for _, foto in ipairs(lista or {}) do
		if Comun.FORMATOS[foto:getRawMetadata('fileFormat')] and not foto:getRawMetadata('isVideo')
			and not foto:getRawMetadata('isVirtualCopy') then
			fotos[#fotos + 1] = foto
		else
			salteadas = salteadas + 1
		end
	end
	return fotos, salteadas
end

-- la coleccion "Para aprender" de arriba de todo (nil si no existe)
function N.coleccion(catalogo)
	local col
	pcall(function()
		for _, c in ipairs(catalogo:getChildCollections()) do
			if c:getName() == N.COLECCION then col = c end
		end
	end)
	return col
end

-- fotos elegidas en la cuadricula (no "todas las de la vista" cuando no hay ninguna elegida)
function N.seleccionadas(catalogo)
	if not catalogo:getTargetPhoto() then return {} end
	return catalogo:getTargetPhotos()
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

-- Aprende de fotos (ya filtradas). progreso: LrProgressScope o el de Ganchos (setCaption, setPortionComplete,
-- isCanceled). Devuelve ok, titulo, mensaje.
function N.aprender(prefs, fotos, evento, progreso)
	local carpeta = Comun.carpetaAprendido()
	LrFileUtils.createAllDirectories(carpeta)
	local script = Comun.script('aprender.py')
	local lista = Comun.temporal('aprender_como_janos') .. '.tsv'
	local nuevas, actualizadas, sinLeer, sinEditar = 0, 0, 0, 0

	for inicio = 1, #fotos, TANDA do
		if progreso:isCanceled() then break end
		local fin = math.min(inicio + TANDA - 1, #fotos)
		progreso:setCaption(string.format('Aprender: leyendo fotos %d a %d de %d', inicio, fin, #fotos))
		escribirLista(lista, evento, fotos, inicio, fin)
		local codigo, salida = Comun.python(prefs, { script, 'agregar', carpeta, lista })
		LrFileUtils.delete(lista)
		local r = Comun.linea(salida, 'RESULTADO')
		if codigo ~= 0 or not r then
			return false, 'Falló Python al leer las fotos', Comun.problema(salida, 'Falló Python al leer las fotos')
		end
		nuevas = nuevas + tonumber(r[1])
		actualizadas = actualizadas + tonumber(r[2])
		sinLeer = sinLeer + tonumber(r[3])
		sinEditar = sinEditar + tonumber(r[4])
		progreso:setPortionComplete(fin, #fotos + TANDA) -- el ultimo tramo es el entrenamiento
	end
	if progreso:isCanceled() then
		return false, 'Cancelado', string.format('Se canceló. Quedaron guardadas %d fotos, pero no reentrenó.\n'
			.. 'Volvé a aprender el evento para terminar.', nuevas + actualizadas)
	end

	progreso:setCaption('Aprender: reentrenando (puede tardar un par de minutos)')
	local base = (Comun.esDeFabrica(prefs.perfil) and prefs.perfil) or prefs.perfilBase or 'janos4'
	local codigo, salida = Comun.python(prefs, { script, 'entrenar', carpeta, evento, '--base', base })
	local r = Comun.linea(salida, 'MODELO')
	if codigo ~= 0 or not r then
		return false, 'Falló Python al aprender', Comun.problema(salida, 'Falló Python al aprender')
	end

	local cuenta = string.format('%d fotos nuevas', nuevas)
	if actualizadas > 0 then cuenta = cuenta .. string.format(', %d actualizadas', actualizadas) end
	if sinEditar > 0 then cuenta = cuenta .. string.format(', %d sin editar (no se usan)', sinEditar) end
	if sinLeer > 0 then cuenta = cuenta .. string.format(', %d RAW que no se pudieron leer', sinLeer) end
	local final = ''
	if r[1] == 'si' then
		prefs.perfilBase = base
		prefs.perfil = 'aprendido'
		final = '\n\nDesde ahora Todo en un clic edita con tu estilo ("Lo que aprendió de tus ediciones").'
	end
	-- 2026-12-17: el detalle por ajuste ya se ve en "Lo que aprendió de tus ediciones"; repetirlo aca lo mostraba dos veces
	return true, evento, cuenta .. '.' .. final .. '\nEl detalle de cada ajuste está más abajo, en «Lo que aprendió de tus ediciones».'
end

return N
