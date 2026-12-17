--[[ Puente entre el plugin y la ventana propia en modo noche (D:\PROYECTOS\AfterRAW\after-raw-app, pywebview).
La app no toca el catálogo: junta lo que elige el usuario y lo deja en una cola en 127.0.0.1. Este módulo:
  1. abre la app (pythonw app.py --sesion <archivo>) y lee del archivo el puerto y el token,
  2. cada 0,4 s le pide el próximo comando con LrHttp (ping, ejecutar),
  3. cada ~1,5 s le manda el contexto (catálogo / colección, fotos, preferencias, progreso),
  4. "ejecutar" guarda los pasos en las mismas preferencias que la ventana LrView y llama al Todo en un clic
     de siempre (TodoNucleo.lua). La confirmación (el resumen con una casilla por paso) se muestra en la
     ventana noche en lugar del diálogo gris: el plugin espera "confirmar" y recién con "Hacer todo" toca fotos.
     Si la ventana deja de contestar mientras espera la confirmación, se pregunta con el diálogo de Lightroom.
Cuando la ventana se cierra la app deja de contestar y esta tarea termina sola.
]]
local LrApplication = import 'LrApplication'
local LrDate = import 'LrDate'
local LrDialogs = import 'LrDialogs'
local LrFileUtils = import 'LrFileUtils'
local LrFunctionContext = import 'LrFunctionContext'
local LrHttp = import 'LrHttp'
local LrPathUtils = import 'LrPathUtils'
local LrTasks = import 'LrTasks'

local cargarPrefs = require 'Config'
local Comun = require 'Comun'
local Ganchos = require 'Ganchos'
local Cuenta = require 'Cuenta'
local AprenderNucleo = require 'AprenderNucleo' -- aprender de una selección o de la colección "Para aprender"

local NOMBRE = Comun.NOMBRE
local Puente = { abierto = false }

-- ------------------------------------------------------------------ JSON mínimo (solo para mandar)
local function json(v)
	local t = type(v)
	if t == 'nil' then return 'null' end
	if t == 'boolean' then return v and 'true' or 'false' end
	if t == 'number' then
		if v ~= v or v == math.huge or v == -math.huge then return 'null' end
		return string.format('%.6g', v)
	end
	if t == 'string' then
		return '"' .. v:gsub('[%c"\\]', function(c)
			local esc = { ['"'] = '\\"', ['\\'] = '\\\\', ['\n'] = '\\n', ['\r'] = '\\r', ['\t'] = '\\t' }
			return esc[c] or string.format('\\u%04x', c:byte())
		end) .. '"'
	end
	if t == 'table' then
		local partes = {}
		if v[1] ~= nil then
			for _, x in ipairs(v) do partes[#partes + 1] = json(x) end
			return '[' .. table.concat(partes, ',') .. ']'
		end
		for k, x in pairs(v) do
			if type(x) ~= 'function' then partes[#partes + 1] = json(tostring(k)) .. ':' .. json(x) end
		end
		return '{' .. table.concat(partes, ',') .. '}'
	end
	return 'null'
end

-- ------------------------------------------------------------------ dónde está la app y con qué Python
local function carpetaApp()
	-- la app viaja dentro del plugin (instalador 1.19+); prefs.appCarpeta solo para probar una copia de desarrollo
	local candidatas = { LrPathUtils.child(_PLUGIN.path, 'app'), cargarPrefs().appCarpeta }
	for _, c in pairs(candidatas) do
		if c and c ~= '' and LrFileUtils.exists(LrPathUtils.child(c, 'app.py')) then return c end
	end
end

local function pythonDeLaApp(carpeta, prefs)
	local lista = {
		-- el Python que trae el instalador (con pywebview); pythonw: sin la consola negra
		LrPathUtils.child(LrPathUtils.child(_PLUGIN.path, 'python'), 'pythonw.exe'),
		LrPathUtils.child(LrPathUtils.child(carpeta, 'python'), 'pythonw.exe'),
		prefs.appPython,
		LrPathUtils.child(LrPathUtils.getStandardFilePath('home'), 'AppData\\Local\\Programs\\Python\\Python312\\pythonw.exe'),
	}
	for _, p in ipairs(lista) do
		if p and p ~= '' and LrFileUtils.exists(p) then return p end
	end
	return 'pythonw'
end

-- ------------------------------------------------------------------ lo que se le muestra a la app
local COLECCIONES = {
	{ 'After RAW - Rechazadas', 'Rechazada (bandera X)' },
	{ 'After RAW - Dudosas (revisar)', 'Marcada como dudosa (sin tocar)' },
	{ 'Encuadre automático', 'Encuadrada automáticamente' },
	{ 'Blanco y negro (repetidas)', 'Pasada a blanco y negro (repetida)' },
	{ 'After RAW - Imagen dentro de la imagen', 'Rescatada: recortada a una cara nítida' },
	{ 'Estilo cine', 'Estilo cine aplicado' },
}
local NOMBRES_PERFIL = {
	aprendido = 'Lo que aprendió de tus ediciones', janos4 = 'Estilo After RAW (de fábrica)',
	graicard = 'Estilo alternativo (de fábrica)', comunidad = 'Un estilo de la comunidad',
}

local function donde(catalogo)
	local d
	pcall(function()
		local f = catalogo:getActiveSources()[1]
		if f and type(f) ~= 'string' and f.getName then d = f:getName() end
	end)
	return d or LrPathUtils.removeExtension(LrPathUtils.leafName(catalogo:getPath() or '')) or 'Catálogo'
end

local function conteoColecciones(catalogo)
	local porNombre, lineas = {}, {}
	pcall(function() for _, c in ipairs(catalogo:getChildCollections()) do porNombre[c:getName()] = c end end)
	for _, c in ipairs(COLECCIONES) do
		local col = porNombre[c[1]]
		if col then
			local ok, fotos = pcall(function() return col:getPhotos() end)
			lineas[#lineas + 1] = string.format('%s: %d', c[1], ok and #fotos or 0)
		end
	end
	return #lineas > 0 and table.concat(lineas, '\n') or ('En este catálogo todavía no hay colecciones de ' .. NOMBRE .. '.')
end

local function fotoElegida(catalogo)
	local foto = catalogo:getTargetPhoto()
	if not foto then return { nombre = 'Ninguna foto elegida', cambios = 'Elegí una foto en la cuadrícula de Lightroom.' } end
	local nombre = foto:getFormattedMetadata('fileName') or '?'
	local dentro, lineas = {}, {}
	pcall(function() for _, c in ipairs(foto:getContainedCollections()) do dentro[c:getName()] = true end end)
	for _, c in ipairs(COLECCIONES) do if dentro[c[1]] then lineas[#lineas + 1] = '•  ' .. c[2] end end
	if #lineas == 0 then lineas[1] = '•  ' .. NOMBRE .. ' todavía no le cambió nada a esta foto.' end
	local b = foto:getRawMetadata('pickStatus')
	lineas[#lineas + 1] = '•  Bandera ahora: ' .. (b == -1 and 'rechazada' or b == 1 and 'elegida' or 'sin bandera')
	return { nombre = nombre, cambios = table.concat(lineas, '\n') }
end

-- ------------------------------------------------------------------ la tarea de fondo
local function correr(context)
	LrDialogs.attachErrorDialogToFunctionContext(context)
	local prefs = cargarPrefs()
	local carpeta = carpetaApp()
	if not carpeta or not WIN_ENV then
		-- sin la ventana noche (o en Mac): la ventana de Lightroom de siempre, con las mismas pestañas
		require 'Ventana' (context)
		return
	end
	local sesion = Comun.temporal('after_raw_sesion') .. '.json'
	local py = pythonDeLaApp(carpeta, prefs)
	local cmd = string.format('start "" "%s" "%s" --sesion "%s"', py, LrPathUtils.child(carpeta, 'app.py'), sesion)
	LrTasks.execute(WIN_ENV and ('"' .. cmd .. '"') or cmd)

	-- esperar que la app escriba puerto y token (hasta 20 s)
	local puerto, token
	for _ = 1, 80 do
		if LrFileUtils.exists(sesion) then
			local t = LrFileUtils.readFile(sesion) or ''
			puerto, token = t:match('"puerto"%s*:%s*(%d+)'), t:match('"token"%s*:%s*"(%x+)"')
			if puerto and token then break end
		end
		LrTasks.sleep(0.25)
	end
	if not puerto then
		LrDialogs.message(NOMBRE, 'La ventana en modo noche no arrancó.', 'Python: ' .. py, 'critical')
		return
	end
	Puente.abierto = true
	local base = 'http://127.0.0.1:' .. puerto .. '/plugin/'
	local q = '?t=' .. token
	local function post(ruta, tabla) return LrHttp.post(base .. ruta .. q, json(tabla), { { field = 'Content-Type', value = 'application/json' } }, 'POST', 3) end

	local prog = { activo = false, texto = '', fraccion = 0 }
	local pendiente, respConfirmacion = nil, nil -- resumen que espera confirmación en la ventana / lo que contestó
	local ultimoContacto = LrDate.currentTime() -- ultima vez que la ventana contesto
	-- segundos sin respuesta hasta descartar el analisis. Era 600: Pablo (2026-12-12, Cintia y Alex) dejo correr 47
	-- minutos de analisis, no estaba en la compu justo al terminar y a los 10 minutos se perdio todo. Ahora espera
	-- mientras la ventana siga abierta (12 horas como tope).
	local ESPERA_MAXIMA = 12 * 3600
	local cambioProg = true
	-- mientras TodoNucleo escribe en el catálogo (withWriteAccessDo no deja ceder) este bucle no corre y la ventana no
	-- recibe nada: el avance va además a este archivo, que app.py lee solo (porcentaje de "Aplicar", 2026-12-11)
	local archivoAvance = sesion .. '.prog'
	local function escribirAvance()
		local fh = io.open(archivoAvance, 'w')
		if fh then
			fh:write(json { texto = prog.texto, fraccion = prog.fraccion, indeterminado = prog.indeterminado == true })
			fh:close()
		end
	end
	local function borrarAvance()
		if LrFileUtils.exists(archivoAvance) then LrFileUtils.delete(archivoAvance) end
	end
	local catalogo = LrApplication.activeCatalog()
	local colecciones = conteoColecciones(catalogo)

	local ultimoAprendizaje = ''
	local function aprenderContexto()
		local nSel, nCol = 0, -1
		pcall(function() nSel = #AprenderNucleo.seleccionadas(catalogo) end)
		pcall(function()
			local col = AprenderNucleo.coleccion(catalogo)
			if col then nCol = #col:getPhotos() end
		end)
		return { seleccionadas = nSel, coleccion = nCol, nombreColeccion = AprenderNucleo.COLECCION,
			ultimo = ultimoAprendizaje }
	end

	local function contexto()
		local n = 0
		pcall(function() n = #catalogo:getTargetPhotos() end)
		local perfiles = {}
		for _, v in ipairs { 'aprendido', 'janos4', 'graicard' } do perfiles[#perfiles + 1] = { title = NOMBRES_PERFIL[v], value = v } end
		if Comun.remoto() then perfiles[#perfiles + 1] = { title = NOMBRES_PERFIL.comunidad, value = 'comunidad' } end
		local presets = Comun.opcionesPreset(prefs.preset)
		return {
			nombre = NOMBRE, version = Comun.VERSION[1] .. '.' .. Comun.VERSION[2], donde = donde(catalogo), nFotos = n,
			prefs = { rechazar = prefs.todoRechazar ~= false, revelar = prefs.todoRevelar ~= false,
				encuadrar = prefs.todoEncuadrar ~= false, byn = prefs.todoByn ~= false, rescatar = prefs.todoRescatar ~= false,
				nivelRechazo = tonumber(prefs.todoNivelRechazo) or 3, nivelRescate = tonumber(prefs.todoNivelRescate) or 3,
				piel = prefs.todoPiel ~= false, nivelPiel = tonumber(prefs.todoNivelPiel) or 2, luz = prefs.todoLuz ~= false,
				bynCuantas = tonumber(prefs.todoBynCuantas) or 1, bynDe = tonumber(prefs.todoBynDe) or 3,
				perfil = prefs.perfil, preset = prefs.preset or '',
				intensidad = math.floor(Comun.intensidad(prefs) * 100 + 0.5) },
			perfiles = perfiles, presets = presets, progreso = prog, confirmacion = pendiente,
			ultimoResumen = prefs.ultimoResumen or '', foto = fotoElegida(catalogo), colecciones = colecciones,
			aprendido = Comun.resumen(),
			aprender = aprenderContexto(),
			estilo = 'Estilo activo: ' .. (NOMBRES_PERFIL[prefs.perfil] or tostring(prefs.perfil))
				.. '\nAjuste final después del revelado: ' .. Comun.nombreAjuste(prefs.preset),
			licencia = NOMBRE .. ' ' .. Comun.VERSION[1] .. '.' .. Comun.VERSION[2]
				.. (Comun.remoto() and (Comun.conSesion() and ' · sesión iniciada' or ' · sin sesión') or ''),
		}
	end

	local function ejecutar(c)
		local si = function(k) return c[k] == '1' end
		prefs.todoRechazar, prefs.todoRevelar, prefs.todoByn = si('rechazar'), si('revelar'), si('byn')
		prefs.todoEncuadrar, prefs.todoRescatar = si('encuadrar'), si('rescatar')
		prefs.todoNivelRechazo = math.max(1, math.min(5, tonumber(c.nivelRechazo) or 3))
		prefs.todoNivelRescate = math.max(1, math.min(5, tonumber(c.nivelRescate) or 3))
		if c.piel then prefs.todoPiel = si('piel') end -- ventana vieja sin la casilla: se deja como estaba
		if c.luz then prefs.todoLuz = si('luz') end
		if tonumber(c.bynDe) then prefs.todoBynDe = math.max(2, math.min(20, math.floor(tonumber(c.bynDe) + 0.5))) end
		if tonumber(c.bynCuantas) then
			prefs.todoBynCuantas = math.max(0, math.min(9, (tonumber(prefs.todoBynDe) or 3) - 1, math.floor(tonumber(c.bynCuantas) + 0.5)))
		end
		if tonumber(c.nivelPiel) then prefs.todoNivelPiel = math.max(1, math.min(3, math.floor(tonumber(c.nivelPiel) + 0.5))) end
		if NOMBRES_PERFIL[c.perfil] then prefs.perfil = c.perfil end
		if c.preset then prefs.preset = c.preset end
		if tonumber(c.intensidad) then prefs.intensidad = math.max(0, math.min(100, math.floor(tonumber(c.intensidad) + 0.5))) end
		post('respuesta', { id = c.id, estado = 'empezado' })
		prog.activo, prog.texto, prog.fraccion, cambioProg = true, 'Analizando las fotos…', 0, true
		prog.tipo, prog.corrida = 'todo', tostring(c.id)
		LrFunctionContext.postAsyncTaskWithContext('Todo en un clic', function(ctx2)
			-- el resumen va a la ventana noche; se espera la respuesta (nunca se aplica sin "Hacer todo")
			Ganchos.confirmar = function(resumen)
				resumen.id = tostring(c.id)
				respConfirmacion = nil
				pendiente = resumen
				prog.texto, prog.fraccion, cambioProg = 'Esperando tu confirmación', 0, true
				-- aviso tambien en Lightroom: si la ventana quedo tapada, sin esto parecia que no habia pasado nada
				LrDialogs.showBezel('After RAW: revisá su ventana y tocá «Hacer todo» para aplicar', 6)
				local limite = LrDate.currentTime() + ESPERA_MAXIMA
				while respConfirmacion == nil and LrDate.currentTime() < limite do
					-- la ventana no contesta hace mas de 2 minutos (cerrada o colgada): se pregunta en Lightroom
					if LrDate.currentTime() - ultimoContacto > 120 then
						pendiente, cambioProg = nil, true
						return 'dialogo'
					end
					LrTasks.sleep(0.3)
				end
				local r = respConfirmacion
				pendiente, respConfirmacion, cambioProg = nil, nil, true
				if not r or r.decision ~= 'hacer' then
					prog.texto = (not r and Puente.abierto) and 'Pasaron 12 horas sin confirmar: no se cambió nada.' or prog.texto
					return nil
				end
				prog.texto = 'Aplicando los cambios…'
				local si = function(k) return r[k] == '1' end
				return { rechazar = si('rechazar'), revelar = si('revelar'), byn = si('byn'), encuadrar = si('encuadrar'),
					rescatar = si('rescatar'), nivelRechazo = tonumber(r.nivelRechazo), nivelRescate = tonumber(r.nivelRescate),
					ajusteFinal = r.ajusteFinal or '', piel = si('piel'), nivelPiel = tonumber(r.nivelPiel), luz = si('luz'),
					bynCuantas = tonumber(r.bynCuantas), bynDe = tonumber(r.bynDe) }
			end
			Ganchos.progreso = function(tipo, a, b)
				if tipo == 'titulo' then prog.indeterminado = true -- barra nueva: no se sabe cuánto falta hasta el primer avance
				elseif tipo == 'caption' then prog.texto = a
				elseif tipo == 'portion' then
					prog.fraccion = (tonumber(b) or 1) > 0 and (tonumber(a) or 0) / tonumber(b) or 0
					prog.indeterminado = false
				elseif tipo == 'indeterminado' then prog.fraccion, prog.indeterminado = 0.5, true end
				cambioProg = true
				pcall(escribirAvance)
			end
			local ok, res = LrTasks.pcall(require 'TodoNucleo', ctx2, 'todo')
			Ganchos.progreso, Ganchos.confirmar = nil, nil
			prog.indeterminado = nil
			pcall(borrarAvance)
			pendiente = nil
			-- 1.19: primero la respuesta (con los conteos) y recien despues "activo = false". Al reves, la ventana
			-- podia ver el progreso terminado antes que la respuesta y mostraba "0 editadas" (caso cintia y alex)
			prog.fraccion = ok and type(res) == 'table' and 1 or 0
			if not ok then
				prog.texto = 'Error: ' .. tostring(res)
				post('respuesta', { id = c.id, estado = 'error', mensaje = tostring(res) })
			elseif type(res) ~= 'table' then
				prog.texto = 'No se cambió nada (cancelado o sin fotos para trabajar).'
				post('respuesta', { id = c.id, estado = 'cancelado' })
			else
				prefs.ultimoResumen = string.format('%s · %s\n\nRechazadas: %d\nEditadas: %d\nPasadas a blanco y negro: %d\n'
					.. 'Encuadradas: %d\nRescatadas (caras nítidas): %d   + %d copias virtuales\n\n'
					.. 'Para volver atrás: Ctrl+Z (todo en un paso del historial; las copias virtuales, otro).',
					os.date('%d/%m/%Y %H:%M'), donde(catalogo), res.rechazadas or 0, res.editadas or 0, res.byn or 0,
					res.encuadradas or 0, res.rescatadas or 0, res.copias or 0)
				prog.texto = 'Terminado.'
				colecciones = conteoColecciones(catalogo)
				post('respuesta', { id = c.id, estado = 'terminado', resultado = res })
			end
			prog.activo, cambioProg = false, true
		end)
	end

	-- aprender de fotos editadas por el fotografo: las seleccionadas en Lightroom o las de la coleccion "Para aprender"
	local function aprender(c)
		post('respuesta', { id = c.id, estado = 'empezado' })
		prog.activo, prog.texto, prog.fraccion, cambioProg = true, 'Aprender: preparando…', 0, true
		prog.tipo, prog.corrida = 'aprender', tostring(c.id)
		LrFunctionContext.postAsyncTaskWithContext('Aprender', function(ctx2)
			Ganchos.progreso = function(tipo, a, b)
				if tipo == 'caption' then prog.texto = a
				elseif tipo == 'portion' then prog.fraccion = (tonumber(b) or 1) > 0 and (tonumber(a) or 0) / tonumber(b) or 0
				elseif tipo == 'indeterminado' then prog.fraccion = 0.5 end
				cambioProg = true
			end
			local ok, bien, titulo, mensaje = LrTasks.pcall(function()
				if not Cuenta.asegurar() then return false, 'Sin sesión', 'Para aprender hace falta entrar con tu cuenta de After RAW.' end
				local lista
				if c.origen == 'coleccion' then
					local col = AprenderNucleo.coleccion(catalogo)
					lista = col and col:getPhotos() or {}
				else
					lista = AprenderNucleo.seleccionadas(catalogo)
				end
				local fotos, salteadas = AprenderNucleo.filtrar(lista)
				if #fotos == 0 then
					return false, 'Sin fotos', c.origen == 'coleccion'
						and ('La colección "' .. AprenderNucleo.COLECCION .. '" está vacía: arrastrá ahí las fotos que ya editaste.')
						or 'No hay fotos seleccionadas en Lightroom (o ninguna es un RAW o JPG original).'
				end
				local evento = tostring(c.evento or ''):gsub('[\t\r\n]', ' '):gsub('^%s+', ''):gsub('%s+$', '')
				if evento == '' then evento = AprenderNucleo.carpetaMasComun(fotos) end
				local progreso = Ganchos.progresoScope { title = 'Aprender: ' .. evento, functionContext = ctx2 }
				local r1, r2, r3 = AprenderNucleo.aprender(prefs, fotos, evento, progreso)
				progreso:done()
				if r1 and salteadas > 0 then r3 = r3 .. string.format('\n(%d copias virtuales, videos u otros formatos se saltearon.)', salteadas) end
				return r1, r2, r3
			end)
			Ganchos.progreso = nil
			if not ok then bien, mensaje = false, tostring(bien) end
			ultimoAprendizaje = os.date('%d/%m/%Y %H:%M') .. ' · ' .. (bien and ('Evento "' .. tostring(titulo) .. '"\n') or 'No se aprendió nada\n')
				.. tostring(mensaje or '')
			prog.activo, prog.fraccion = false, bien and 1 or 0
			prog.texto = bien and 'Aprendido.' or 'No se aprendió nada.'
			cambioProg = true
			post('respuesta', { id = c.id, estado = bien and 'terminado' or 'error', mensaje = tostring(mensaje or '') })
		end)
	end

	local function crearColeccion(c)
		local okW = pcall(function()
			catalogo:withWriteAccessDo(NOMBRE .. ': colección para aprender', function()
				catalogo:createCollection(AprenderNucleo.COLECCION, nil, true)
			end, { timeout = 10 })
		end)
		post('respuesta', { id = c.id, estado = okW and 'terminado' or 'error' })
		cambioProg = true
	end

	local fallas, ultimoEnvio = 0, 0
	while true do
		local cuerpo = LrHttp.get(base .. 'siguiente' .. q, nil, 10)
		if not cuerpo then
			fallas = fallas + 1
			-- la ventana se cerro. Mientras hay algo corriendo no se corta nunca: con la compu muy cargada la ventana
			-- tarda en contestar, y antes con 4 fallas (12 s) se daba por cerrada y se perdia el analisis (Pablo
			-- 2026-12-12, Cintia y Alex a las 4:44). Si de verdad se cerro, la confirmacion pasa al dialogo de Lightroom.
			if fallas >= 4 and not prog.activo then break end
		else
			fallas = 0
			ultimoContacto = LrDate.currentTime()
			local lineas = {}
			for l in cuerpo:gmatch('[^\r\n]+') do lineas[#lineas + 1] = l end
			if lineas[1] then
				local c = {}
				for i = 2, #lineas do
					local k, v = lineas[i]:match('^([%w_]+)=(.*)$')
					if k then c[k] = v end
				end
				if lineas[1] == 'ping' then
					post('respuesta', { id = c.id, estado = 'pong', enviado = tonumber(c.enviado) })
				elseif lineas[1] == 'confirmar' then
					-- solo vale para el resumen que está esperando (no una respuesta vieja)
					if pendiente and c.para == pendiente.id then
						respConfirmacion = c
						post('respuesta', { id = c.id, estado = 'recibido' })
					else
						post('respuesta', { id = c.id, estado = 'error', mensaje = 'Esa confirmación ya no está pendiente.' })
					end
					cambioProg = true
				elseif lineas[1] == 'aprender' then
					if prog.activo then post('respuesta', { id = c.id, estado = 'error', mensaje = 'Ya hay algo corriendo.' })
					else aprender(c) end
				elseif lineas[1] == 'intensidad' then
					-- 2026-12-17: la intensidad se guarda sola al moverla (antes solo al tocar Ejecutar, y nadie lo entendia)
					if tonumber(c.valor) then prefs.intensidad = math.max(0, math.min(100, math.floor(tonumber(c.valor) + 0.5))) end
					post('respuesta', { id = c.id, estado = 'guardado' })
				elseif lineas[1] == 'crearColeccion' then
					crearColeccion(c)
				elseif lineas[1] == 'ejecutar' then
					if prog.activo then post('respuesta', { id = c.id, estado = 'error', mensaje = 'Ya hay algo corriendo.' })
					else ejecutar(c) end
				end
			end
			if cambioProg or LrDate.currentTime() - ultimoEnvio > 1.5 then
				post('estado', contexto())
				ultimoEnvio, cambioProg = LrDate.currentTime(), false
			end
		end
		LrTasks.sleep(0.4)
	end
	Puente.abierto = false
	if LrFileUtils.exists(sesion) then LrFileUtils.delete(sesion) end
	pcall(borrarAvance)
end

function Puente.abrir()
	if Puente.abierto then
		LrDialogs.showBezel(NOMBRE .. ' ya está abierto')
		return
	end
	LrFunctionContext.postAsyncTaskWithContext(NOMBRE, correr)
end

return Puente
