--[[ Extras de plugin > La imagen dentro de la imagen
Herramienta A MANO (Pablo, 2026-12-13: "no puede aplicarse automaticamente a un lote completo"): ya no corre en
Todo en un clic y solo trabaja sobre las fotos ELEGIDAS, hasta LIMITE. Sin seleccion no hace nada.
Sobre las fotos elegidas, incluso las ya rechazadas: busca caras nitidas aunque el
sujeto principal este movido o fuera de foco (rescatar.py, Rescate.lua). Con una cara nitida, la foto se recorta
a esa cara y se le saca el rechazo; con 2 o mas, la original va a la mas nitida y cada otra cara es una copia
virtual "Rescate 2", "Rescate 3". Todas van a la coleccion "After RAW - Imagen dentro de la imagen".
Muestra un resumen con un deslizador de exigencia (el mismo de Todo en un clic) y pide una confirmacion.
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
local Encuadre = require 'Encuadre'
local E = Encuadre.interno
local Rescate = require 'Rescate'

local TITULO = 'La imagen dentro de la imagen'
local TANDA = 60
local LIMITE = 30 -- fotos elegidas como maximo: es para rescatar algunas, no para pasarla por un evento entero

local CUANDO = 'Para qué sirve: una foto que no sirve entera (el sujeto principal movido o fuera de foco, o una foto '
	.. 'de grupo) pero que tiene una o más caras nítidas. Recorta la original a la cara más nítida y arma una copia '
	.. 'virtual por cada otra cara nítida, cada una con su primer plano.\n\n'
	.. 'Cuándo usarla: después de revisar el evento, eligiendo a mano las fotos que querés aprovechar así '
	.. '(hasta ' .. LIMITE .. '). No se aplica sola a todo el lote ni forma parte de Todo en un clic.'
local NOMBRES = { 'muy suave', 'suave', 'normal', 'estricta', 'muy estricta' }

-- el Python del plugin; en la PC donde se desarrollo, el del proyecto hermano rechazar-fotos-malas si esta
local function elegirPython(prefs)
	local proyecto = LrPathUtils.child(LrPathUtils.parent(LrPathUtils.parent(_PLUGIN.path)), 'rechazar-fotos-malas')
	local txt = LrPathUtils.child(LrPathUtils.child(proyecto, 'RechazarFotosMalas.lrplugin'), 'python.txt')
	if LrFileUtils.exists(txt) then
		local ruta = (LrFileUtils.readFile(txt) or ''):gsub('^%s+', ''):gsub('%s+$', '')
		if ruta ~= '' and LrFileUtils.exists(ruta) then return ruta end
	end
	return prefs.python
end

local function rescatar(context)
	LrDialogs.attachErrorDialogToFunctionContext(context)
	if not Cuenta.asegurar() then return end
	local prefs = cargarPrefs()
	local catalogo = LrApplication.activeCatalog()
	local script = Rescate.script()
	if not script then
		LrDialogs.message(TITULO, 'No encontré rescatar.py dentro del plugin. Volvé a instalar After RAW.', nil, 'critical')
		return
	end

	-- solo las fotos elegidas a mano: sin seleccion, getTargetPhotos devolveria toda la vista
	local elegidas = catalogo:getTargetPhoto() and catalogo:getTargetPhotos() or {}
	if #elegidas == 0 then
		LrDialogs.message(TITULO, 'Primero elegí las fotos que querés aprovechar.\n\n' .. CUANDO, nil, 'info')
		return
	end
	if #elegidas > LIMITE then
		LrDialogs.message(TITULO, string.format('Elegiste %d fotos. Esta herramienta es para algunas fotos puntuales '
			.. '(hasta %d), no para un evento entero.\n\n', #elegidas, LIMITE) .. CUANDO, nil, 'warning')
		return
	end
	-- solo originales (las copias virtuales comparten archivo y ya tienen su recorte)
	local rutas, fotoDe, datos = {}, {}, {}
	local otras = 0
	for _, foto in ipairs(elegidas) do
		if foto:getRawMetadata('isVideo') or not Comun.FORMATOS_EDITAR[foto:getRawMetadata('fileFormat')] then
			otras = otras + 1
		elseif not foto:getRawMetadata('isVirtualCopy') then
			local ruta = foto:getRawMetadata('path')
			if not fotoDe[ruta] then
				local okDs, ds = pcall(function() return foto:getDevelopSettings() end)
				fotoDe[ruta] = foto
				rutas[#rutas + 1] = ruta
				datos[ruta] = { orientacion = okDs and ds and type(ds.orientation) == 'string' and ds.orientation or '',
					expo = okDs and ds and E.exposicionValida(ds.Exposure2012) or nil }
			end
		end
	end
	if #rutas == 0 then
		LrDialogs.message(TITULO, 'No hay fotos RAW o JPG para mirar.', nil, 'info')
		return
	end

	-- se mira con la exigencia mas baja; el deslizador del resumen filtra despues sin volver a mirar
	local python = elegirPython(prefs)
	local orient = {}
	for _, ruta in ipairs(rutas) do orient[ruta] = datos[ruta].orientacion end
	local candidatos = {}
	local progreso = LrProgressScope { title = TITULO, functionContext = context }
	Rescate.errores = { n = 0 }
	for inicio = 1, #rutas, TANDA do
		if progreso:isCanceled() then progreso:done(); return end
		local tanda = {}
		for i = inicio, math.min(inicio + TANDA - 1, #rutas) do tanda[#tanda + 1] = rutas[i] end
		progreso:setCaption(string.format('Buscando caras nítidas: fotos %d a %d de %d', inicio, inicio + #tanda - 1, #rutas))
		local res, problema = Rescate.analizar(python, script, tanda, orient, Rescate.NITIDA[1])
		if not res then
			progreso:done()
			LrDialogs.message(TITULO, 'No se pudo buscar caras:\n' .. string.sub(problema or '', 1, 600), nil, 'critical')
			return
		end
		for i, ruta in ipairs(tanda) do candidatos[ruta] = res[i] end
		progreso:setPortionComplete(math.min(inicio + TANDA - 1, #rutas), #rutas)
	end
	progreso:done()
	if next(candidatos) == nil then
		if Rescate.errores.n > 0 and Rescate.errores.n >= #rutas / 2 then
			LrDialogs.message(TITULO, string.format('No pude mirar %d de %d fotos:\n%s', Rescate.errores.n, #rutas,
				string.sub(Rescate.errores.ultimo or '', 1, 400)), nil, 'critical')
			return
		end
		LrDialogs.message(TITULO, string.format('Miré %d fotos y no encontré caras nítidas para recortar.', #rutas), nil, 'info')
		return
	end

	local function calcular(nivel)
		local umbral = Rescate.NITIDA[nivel]
		local plan = { rescates = {}, n = 0, copias = 0 }
		for _, ruta in ipairs(rutas) do
			local pasan = {}
			for _, r in ipairs(candidatos[ruta] or {}) do if (r.nitidez or 1) >= umbral - 1e-6 then pasan[#pasan + 1] = r end end
			if #pasan > 0 then
				plan.rescates[ruta] = pasan
				plan.n = plan.n + 1
				plan.copias = plan.copias + #pasan - 1
			end
		end
		return plan
	end

	local f = LrView.osFactory()
	local p = LrBinding.makePropertyTable(context)
	p.nivel = math.max(1, math.min(5, tonumber(prefs.todoNivelRescate) or 3))
	local plan
	local function actualizar()
		local n = math.max(1, math.min(5, math.floor((tonumber(p.nivel) or 3) + 0.5)))
		if p.nivel ~= n then p.nivel = n end
		plan = calcular(n)
		p.texto = string.format('%d fotos tienen una cara nítida: se recortan a esa cara (+ %d copias virtuales para las otras caras)',
			plan.n, plan.copias)
		p.nombre = 'Exigencia con la nitidez de la cara: ' .. NOMBRES[n]
	end
	actualizar()
	p:addObserver('nivel', actualizar)

	local filas = { bind_to_object = p, spacing = f:control_spacing(),
		f:static_text { title = CUANDO, width_in_chars = 90, height_in_lines = 5 },
		f:separator { fill_horizontal = 1 },
		f:static_text { title = string.format('Miré %d fotos.', #rutas) },
		f:static_text { title = LrView.bind 'texto', width_in_chars = 90 },
		f:row {
			f:static_text { title = 'suave' },
			f:slider { value = LrView.bind 'nivel', min = 1, max = 5, integral = true, width = 160 },
			f:static_text { title = 'estricta' },
			f:static_text { title = LrView.bind 'nombre', width_in_chars = 40 },
		},
		f:static_text { title = 'A las rescatadas se les saca la bandera de rechazo. Van a la colección "'
			.. Rescate.COLECCION .. '". No se borra nada.', fill_horizontal = 1 },
	}
	if otras > 0 then filas[#filas + 1] = f:static_text { title = otras .. ' videos u otros formatos se saltean.' } end
	local respuesta = LrDialogs.presentModalDialog { title = TITULO, contents = f:column(filas),
		actionVerb = 'Recortar', cancelVerb = 'Cancelar' }
	if respuesta ~= 'ok' then return end
	actualizar()
	prefs.todoNivelRescate = p.nivel
	if plan.n == 0 then return end

	local hechas, pendientes = {}, {}
	local estado = catalogo:withWriteAccessDo(TITULO, function()
		for _, ruta in ipairs(rutas) do
			local lista = plan.rescates[ruta]
			if lista then
				local foto, base = fotoDe[ruta], datos[ruta].expo
				foto:applyDevelopSettings(Rescate.ajustes(lista[1], base), TITULO)
				foto:setRawMetadata('pickStatus', 0)
				hechas[#hechas + 1] = foto
				for k = 2, #lista do pendientes[#pendientes + 1] = { foto = foto, k = k, r = lista[k], base = base } end
			end
		end
		local col = E.coleccion(catalogo, Rescate.COLECCION)
		if col and #hechas > 0 then col:addPhotos(hechas) end
	end, { timeout = 300 })
	if estado == 'aborted' then
		LrDialogs.message(TITULO, 'Lightroom no dejó escribir en el catálogo (estaba ocupado). No se cambió nada; probá de nuevo.', nil, 'critical')
		return
	end

	-- copias virtuales para la segunda o tercera cara
	local copias, fallidas = {}, 0
	if #pendientes > 0 then
		Rescate.prepararVista()
		local progreso2 = LrProgressScope { title = TITULO, functionContext = context }
		for i, c in ipairs(pendientes) do
			if progreso2:isCanceled() then break end
			progreso2:setCaption(string.format('Creando copia virtual %d de %d', i, #pendientes))
			local copia = Rescate.copiaVirtual(catalogo, c.foto, 'Rescate ' .. c.k)
			if copia then copias[#copias + 1] = { foto = copia, r = c.r, base = c.base } else fallidas = fallidas + 1 end
			progreso2:setPortionComplete(i, #pendientes)
		end
		progreso2:done()
		if #copias > 0 then
			catalogo:withWriteAccessDo(TITULO .. ': copias virtuales', function()
				local fotos = {}
				for _, c in ipairs(copias) do
					c.foto:applyDevelopSettings(Rescate.ajustes(c.r, c.base), TITULO)
					c.foto:setRawMetadata('pickStatus', 0)
					fotos[#fotos + 1] = c.foto
				end
				local col = E.coleccion(catalogo, Rescate.COLECCION)
				if col then col:addPhotos(fotos) end
			end, { timeout = 120 })
		end
	end

	-- mostrar las rescatadas: con el filtro de rechazadas puesto, desaparecian de la vista y parecia que no
	-- habia hecho nada (Pablo 2026-12-12). Se abre la coleccion con ellas seleccionadas y se avisa con un cartel.
	local todas = {}
	for _, f in ipairs(hechas) do todas[#todas + 1] = f end
	for _, c in ipairs(copias) do todas[#todas + 1] = c.foto end
	pcall(function()
		local col
		catalogo:withReadAccessDo(function()
			for _, c in ipairs(catalogo:getChildCollections()) do
				if c:getName() == Rescate.COLECCION then col = c end
			end
		end)
		if col then catalogo:setActiveSources { col } end
		if #todas > 0 then catalogo:setSelectedPhotos(todas[1], todas) end
	end)
	local msg = string.format('Rescaté %d fotos rechazadas: las recorté a la cara nítida y les saqué la bandera de rechazo.', #hechas)
	if #copias > 0 then msg = msg .. string.format('\n\nArmé %d copias virtuales para las otras caras nítidas.', #copias) end
	msg = msg .. '\n\nEstán en la colección "' .. Rescate.COLECCION .. '", que te dejo abierta.'
	if fallidas > 0 then
		msg = msg .. '\n\n' .. fallidas .. ' copias virtuales no se pudieron crear.'
			.. (Rescate.ultimoError and ('\n\nError de Lightroom: ' .. Rescate.ultimoError) or '')
	end
	LrDialogs.message(TITULO, msg, nil, fallidas > 0 and 'warning' or 'info')
end

LrFunctionContext.postAsyncTaskWithContext(TITULO, rescatar)
